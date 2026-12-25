import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import sinon from 'sinon';

import nt = require('nt');
import ntMake = require('nt/dist/make');

import * as edit from '../src/nt-edit';
import * as hashcheck from '../src/nt-hashcheck';
import * as make from '../src/nt-make';

const stubRead = (
  sandbox: sinon.SinonSandbox,
  err: Error | null,
  torrent: unknown,
) => {
  sandbox
    .stub(nt, 'read')
    .returns((err ? Promise.reject(err) : Promise.resolve(torrent)) as never);
};

const createMockHasher = (sandbox: sinon.SinonSandbox) => {
  let resolve!: (t: nt.Torrent) => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<nt.Torrent>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return Object.assign(new EventEmitter(), {
    toggle: sandbox.spy(),
    // biome-ignore lint/suspicious/noThenProperty: mock Hasher implements PromiseLike
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
    resolve,
    reject,
  });
};

const muteOutput = (sandbox: sinon.SinonSandbox) => {
  const stubs = [
    sandbox.stub(process.stdout, 'write'),
    sandbox.stub(process.stderr, 'write'),
    sandbox.stub(console, 'log'),
    sandbox.stub(console, 'error'),
  ];
  return () => {
    for (const s of stubs) s.restore();
  };
};

describe('signals and handler edge cases', () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe('nt-make', () => {
    it('handles SIGTSTP and SIGINT', async () => {
      const mockHasher = createMockHasher(sandbox);
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      const exitStub = sandbox.stub(process, 'exit');
      const unmute = muteOutput(sandbox);

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      const tmpFile = 'test-sig.torrent.tmp';
      fs.writeFileSync(tmpFile, 'tmp content');

      void make.handler({
        file: 'test-sig',
        files: [],
        announceList: ['http://a.com', 'http://b.com'],
        yes: true,
        dir: '.',
      });
      await new Promise((r) => setTimeout(r, 10));

      const newSigint = process
        .listeners('SIGINT')
        .filter((l) => !initialSigintListeners.includes(l));
      const newSigtstp = process
        .listeners('SIGTSTP')
        .filter((l) => !initialSigtstpListeners.includes(l));

      assert.equal(newSigint.length, 1);
      assert.equal(newSigtstp.length, 1);

      newSigtstp[0]('SIGTSTP');
      assert.ok(mockHasher.toggle.calledOnce);

      newSigint[0]('SIGINT');
      await new Promise((r) => setTimeout(r, 50));
      assert.ok(exitStub.calledWith(1));
      assert.ok(!fs.existsSync(tmpFile));
      unmute();
      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('handles SIGINT when unlink errors', async () => {
      const mockHasher = createMockHasher(sandbox);
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      const exitStub = sandbox.stub(process, 'exit');
      const unmute = muteOutput(sandbox);
      sandbox.stub(fs.promises, 'unlink').rejects(new Error('unlink err'));

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      void make.handler({
        file: 'test-err',
        files: [],
        announceList: ['http://a.com'],
        yes: true,
        dir: '.',
      });
      await new Promise((r) => setTimeout(r, 10));

      const newSigint = process
        .listeners('SIGINT')
        .filter((l) => !initialSigintListeners.includes(l));
      const newSigtstp = process
        .listeners('SIGTSTP')
        .filter((l) => !initialSigtstpListeners.includes(l));

      newSigint[0]('SIGINT');
      await new Promise((r) => setTimeout(r, 50));
      assert.ok(exitStub.calledWith(1));
      unmute();

      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('handles hasher error and rename error', async () => {
      const mockTorrent = {
        infoHash: () => 'hash123',
      } as unknown as nt.Torrent;
      const errHasher = createMockHasher(sandbox);
      const okHasher = createMockHasher(sandbox);
      const makeWriteStub = sandbox.stub(ntMake, 'makeWrite');
      makeWriteStub.onFirstCall().returns(errHasher as never);
      makeWriteStub.onSecondCall().returns(okHasher as never);
      sandbox.stub(fs.promises, 'rename').rejects(new Error('rename err'));
      const exitStub = sandbox.stub(process, 'exit');
      exitStub.onFirstCall().throws(new Error('exit'));
      const unmute = muteOutput(sandbox);

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      errHasher.reject(new Error('hash err'));
      await assert.rejects(
        () =>
          make.handler({
            file: 'test-hash-err',
            files: [],
            announceList: ['http://a.com'],
            yes: true,
            dir: '.',
          }),
        /exit/,
      );

      okHasher.resolve(mockTorrent);
      await make.handler({
        file: 'test-rename-err',
        files: [],
        announceList: ['http://a.com'],
        yes: true,
        dir: '.',
      });
      unmute();

      for (const l of process
        .listeners('SIGINT')
        .filter((x) => !initialSigintListeners.includes(x))) {
        process.removeListener('SIGINT', l);
      }
      for (const l of process
        .listeners('SIGTSTP')
        .filter((x) => !initialSigtstpListeners.includes(x))) {
        process.removeListener('SIGTSTP', l);
      }
    });

    it('returns null announce when announceList is not provided', async () => {
      const mockHasher = createMockHasher(sandbox);
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      sandbox.stub(fs.promises, 'rename').resolves();
      const unmute = muteOutput(sandbox);

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      mockHasher.resolve({ infoHash: () => 'abc' } as unknown as nt.Torrent);
      await make.handler({
        file: 'test-no-announce',
        files: [],
        yes: true,
        dir: '.',
      });
      unmute();

      for (const l of process
        .listeners('SIGINT')
        .filter((x) => !initialSigintListeners.includes(x))) {
        process.removeListener('SIGINT', l);
      }
      for (const l of process
        .listeners('SIGTSTP')
        .filter((x) => !initialSigtstpListeners.includes(x))) {
        process.removeListener('SIGTSTP', l);
      }
    });

    it('resolves common root dir for paths outside argv.dir and handles "."', async () => {
      const mockHasher1 = createMockHasher(sandbox);
      const mockHasher2 = createMockHasher(sandbox);
      const makeWriteStub = sandbox.stub(ntMake, 'makeWrite');
      makeWriteStub.onFirstCall().returns(mockHasher1 as never);
      makeWriteStub.onSecondCall().returns(mockHasher2 as never);
      const unmute = muteOutput(sandbox);
      sandbox.stub(fs.promises, 'rename').resolves();

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      mockHasher1.resolve({ infoHash: () => 'h1' } as unknown as nt.Torrent);
      await make.handler({
        file: '/tmp/a/one',
        files: ['/tmp/b/two'],
        announceList: ['http://a.com'],
        yes: true,
        dir: '/tmp/other',
      });

      assert.equal(makeWriteStub.firstCall.args[0], 'one.torrent.tmp');
      assert.equal(makeWriteStub.firstCall.args[2], '/tmp');
      assert.deepEqual(makeWriteStub.firstCall.args[3], ['a/one', 'b/two']);

      mockHasher2.resolve({ infoHash: () => 'h2' } as unknown as nt.Torrent);
      await make.handler({
        file: '.',
        files: [],
        announceList: ['http://a.com'],
        yes: true,
        dir: '/tmp/other',
      });

      assert.equal(makeWriteStub.secondCall.args[0], 'other.torrent.tmp');
      assert.equal(makeWriteStub.secondCall.args[2], '/tmp/other');
      assert.deepEqual(makeWriteStub.secondCall.args[3], ['.']);
      unmute();

      for (const l of process
        .listeners('SIGINT')
        .filter((x) => !initialSigintListeners.includes(x))) {
        process.removeListener('SIGINT', l);
      }
      for (const l of process
        .listeners('SIGTSTP')
        .filter((x) => !initialSigtstpListeners.includes(x))) {
        process.removeListener('SIGTSTP', l);
      }
    });

    it('executes interval callback with fake timers', async () => {
      const clock = sandbox.useFakeTimers();
      const unmute = muteOutput(sandbox);
      const mockHasher = createMockHasher(sandbox);
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      sandbox.stub(fs.promises, 'rename').resolves();

      const p = make.handler({
        file: 'fake-timer',
        files: [],
        yes: true,
        dir: '.',
      });
      clock.tick(500000);
      mockHasher.resolve({ infoHash: () => 'h' } as unknown as nt.Torrent);
      clock.restore();
      await p;
      unmute();
    });
  });

  describe('nt-hashcheck', () => {
    it('handles SIGTSTP and SIGINT', async () => {
      const mockHasher = new EventEmitter() as EventEmitter & {
        toggle: sinon.SinonSpy;
      };
      mockHasher.toggle = sandbox.spy();
      const mockTorrent = {
        hashCheck: sandbox.stub().returns(mockHasher),
      };
      stubRead(sandbox, null, mockTorrent);
      const exitStub = sandbox.stub(process, 'exit');
      const unmute = muteOutput(sandbox);

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      await hashcheck.handler({
        torrent: 'test.torrent',
        dir: '.',
      });

      mockHasher.emit('progress', 50, 1000, 1000);
      mockHasher.emit('matcherror');
      mockHasher.emit('match', 0, 'hash', 50);
      mockHasher.emit('error', new Error('check err'));

      const newSigint = process
        .listeners('SIGINT')
        .filter((l) => !initialSigintListeners.includes(l));
      const newSigtstp = process
        .listeners('SIGTSTP')
        .filter((l) => !initialSigtstpListeners.includes(l));

      assert.equal(newSigint.length, 1);
      assert.equal(newSigtstp.length, 1);

      newSigtstp[0]('SIGTSTP');
      assert.ok(mockHasher.toggle.calledOnce);

      newSigint[0]('SIGINT');
      assert.ok(exitStub.calledWith(1));
      unmute();

      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('executes interval callback with fake timers', async () => {
      const clock = sandbox.useFakeTimers();
      const unmute = muteOutput(sandbox);
      const mockHasher = new EventEmitter();
      const mockTorrent = {
        hashCheck: sandbox.stub().returns(mockHasher),
      };
      stubRead(sandbox, null, mockTorrent);
      await hashcheck.handler({ torrent: 'test.torrent', dir: '.' });
      clock.tick(500000);
      mockHasher.emit('end');
      clock.restore();
      unmute();
    });

    it('summarizes >10 mismatches and grouped errors with and without verbose', async () => {
      const logs: string[] = [];
      const errs: string[] = [];
      const initialSigint = process.listeners('SIGINT');
      const initialSigtstp = process.listeners('SIGTSTP');

      for (const verbose of [false, true]) {
        const mockHasher = new EventEmitter();
        const mockTorrent = {
          hashCheck: sandbox.stub().returns(mockHasher),
        };
        sandbox.restore();
        sandbox.stub(process.stdout, 'write');
        sandbox.stub(console, 'log').callsFake((...args: unknown[]) => {
          logs.push(args.join(' '));
        });
        sandbox.stub(console, 'error').callsFake((...args: unknown[]) => {
          errs.push(args.join(' '));
        });
        stubRead(sandbox, null, mockTorrent);

        await hashcheck.handler({
          torrent: 'test.torrent',
          dir: '.',
          continue: true,
          verbose,
        });
        for (let i = 0; i < 12; i++) {
          mockHasher.emit('matcherror', i);
        }
        const enoent = Object.assign(new Error('ENOENT: missing'), {
          code: 'ENOENT',
        });
        mockHasher.emit('error', enoent);
        mockHasher.emit('error', new Error('Stream length mismatch for x'));
        mockHasher.emit('error', new Error('EACCES: denied'));
        mockHasher.emit('end');
      }
      sandbox.restore();

      const out = logs.join('\n');
      assert.ok(out.includes('and 2 more (use -v to list)'));
      assert.ok(out.includes('#11'));
      assert.ok(out.includes('1 missing, 1 size mismatch, 1 other'));
      assert.ok(errs.join('\n').includes('EACCES: denied'));

      for (const l of process
        .listeners('SIGINT')
        .filter((x) => !initialSigint.includes(x))) {
        process.removeListener('SIGINT', l);
      }
      for (const l of process
        .listeners('SIGTSTP')
        .filter((x) => !initialSigtstp.includes(x))) {
        process.removeListener('SIGTSTP', l);
      }
    });
  });

  describe('nt-edit', () => {
    it('handles ws error and rename error', async () => {
      const mockWs = new EventEmitter();
      const mockTorrent = {
        metadata: {
          announce: 'http://a.com',
          info: {
            name: 'pkg',
            files: [{ path: 'pkg', length: 100 }],
            private: 1,
          },
        },
        createWriteStream: sandbox.stub().returns(mockWs),
      };
      stubRead(sandbox, null, mockTorrent);
      sandbox.stub(fs.promises, 'rename').rejects(new Error('rename err'));
      sandbox.stub(process, 'exit');
      const unmute = muteOutput(sandbox);

      await edit.handler({
        torrent: 'test.torrent',
        output: 'test-no-ext',
        name: 'new-name',
        private: true,
        moreInfo: { name: 'ignored-name', custom: 'added' },
        yes: true,
      });

      mockWs.emit('close');
      await new Promise((r) => setTimeout(r, 10));
      mockWs.emit('error', new Error('stream err'));
      unmute();
    });
  });
});
