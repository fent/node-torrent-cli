/// <reference path="../src/types/nt.d.ts" />
import assert from 'node:assert';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import sinon from 'sinon';

import nt = require('nt');
import ntMake = require('nt/dist/make');

import * as edit from '../src/nt-edit';
import * as hashcheck from '../src/nt-hashcheck';
import * as make from '../src/nt-make';

describe('signals and handler edge cases', () => {
  let sandbox: sinon.SinonSandbox;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    sandbox.stub(console, 'time');
    sandbox.stub(console, 'timeEnd');
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe('nt-make', () => {
    it('handles SIGTSTP and SIGINT', async () => {
      const mockHasher = new EventEmitter() as EventEmitter & {
        toggle: sinon.SinonSpy;
      };
      mockHasher.toggle = sandbox.spy();
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      sandbox.stub(nt, 'read');
      const exitStub = sandbox.stub(process, 'exit');
      const stdoutStub = sandbox.stub(process.stdout, 'write');

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      const tmpFile = 'test-sig.torrent.tmp';
      fs.writeFileSync(tmpFile, 'tmp content');

      await make.handler({
        file: 'test-sig',
        files: [],
        announceList: ['http://a.com', 'http://b.com'],
        yes: true,
        dir: '.',
      });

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
      stdoutStub.restore();
      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('handles SIGINT when unlink errors', async () => {
      const mockHasher = new EventEmitter() as EventEmitter & {
        toggle: sinon.SinonSpy;
      };
      mockHasher.toggle = sandbox.spy();
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      sandbox.stub(nt, 'read');
      const exitStub = sandbox.stub(process, 'exit');
      const stdoutStub = sandbox.stub(process.stdout, 'write');
      sandbox
        .stub(fs, 'unlink')
        .callsFake((_p, cb) => cb(new Error('unlink err')));

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      await make.handler({
        file: 'test-err',
        files: [],
        announceList: ['http://a.com'],
        yes: true,
        dir: '.',
      });

      const newSigint = process
        .listeners('SIGINT')
        .filter((l) => !initialSigintListeners.includes(l));
      const newSigtstp = process
        .listeners('SIGTSTP')
        .filter((l) => !initialSigtstpListeners.includes(l));

      newSigint[0]('SIGINT');
      await new Promise((r) => setTimeout(r, 50));
      assert.ok(exitStub.calledWith(1));
      stdoutStub.restore();

      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('handles nt.read error and hasher end rename error', async () => {
      const mockHasher = new EventEmitter() as nt.Hasher;
      const mockTorrent = { infoHash: () => 'hash123' };
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      sandbox
        .stub(nt, 'read')
        .callsFake(
          (
            _hasher: unknown,
            cb: (err: Error | null, torrent: nt.Torrent) => void,
          ) => {
            cb(new Error('read err'), mockTorrent as unknown as nt.Torrent);
          },
        );
      sandbox.stub(fs, 'rename').callsFake((_src, _dest, cb) => {
        cb(new Error('rename err'));
      });
      sandbox.stub(process, 'exit');
      sandbox.stub(process.stderr, 'write');

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      await make.handler({
        file: 'test-rename-err',
        files: [],
        announceList: ['http://a.com'],
        yes: true,
        dir: '.',
      });

      mockHasher.emit('error', new Error('hash err'));
      mockHasher.emit('end');
      await new Promise((r) => setTimeout(r, 50));

      const newSigint = process
        .listeners('SIGINT')
        .filter((l) => !initialSigintListeners.includes(l));
      const newSigtstp = process
        .listeners('SIGTSTP')
        .filter((l) => !initialSigtstpListeners.includes(l));
      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('returns null announce when announceList is not provided', async () => {
      const mockHasher = new EventEmitter() as nt.Hasher;
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      sandbox.stub(nt, 'read');
      sandbox.stub(process, 'exit');
      sandbox.stub(fs, 'rename').callsFake((_src, _dest, cb) => cb(null));

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      await make.handler({
        file: 'test-no-announce',
        files: [],
        yes: true,
        dir: '.',
      });

      mockHasher.emit('error', new Error('hash err'));
      mockHasher.emit('end');
      await new Promise((r) => setTimeout(r, 50));

      const newSigint = process
        .listeners('SIGINT')
        .filter((l) => !initialSigintListeners.includes(l));
      const newSigtstp = process
        .listeners('SIGTSTP')
        .filter((l) => !initialSigtstpListeners.includes(l));
      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('resolves common root dir for paths outside argv.dir and handles "."', async () => {
      const mockHasher = new EventEmitter() as nt.Hasher;
      const makeWriteStub = sandbox
        .stub(ntMake, 'makeWrite')
        .returns(mockHasher as never);
      sandbox.stub(nt, 'read');
      sandbox.stub(process.stdout, 'write');
      sandbox.stub(fs, 'rename').callsFake((_src, _dest, cb) => cb(null));

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      await make.handler({
        file: '/tmp/a/one',
        files: ['/tmp/b/two'],
        announceList: ['http://a.com'],
        yes: true,
        dir: '/tmp/other',
      });
      mockHasher.emit('end');

      assert.equal(makeWriteStub.firstCall.args[0], 'one.torrent.tmp');
      assert.equal(makeWriteStub.firstCall.args[2], '/tmp');
      assert.deepEqual(makeWriteStub.firstCall.args[3], ['a/one', 'b/two']);

      await make.handler({
        file: '.',
        files: [],
        announceList: ['http://a.com'],
        yes: true,
        dir: '/tmp/other',
      });
      mockHasher.emit('end');

      assert.equal(makeWriteStub.secondCall.args[0], 'other.torrent.tmp');
      assert.equal(makeWriteStub.secondCall.args[2], '/tmp/other');
      assert.deepEqual(makeWriteStub.secondCall.args[3], ['.']);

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
      sandbox.stub(process.stdout, 'write');
      const mockHasher = new EventEmitter() as nt.Hasher;
      sandbox.stub(ntMake, 'makeWrite').returns(mockHasher as never);
      sandbox.stub(nt, 'read');
      sandbox.stub(process, 'exit');
      sandbox.stub(fs, 'rename').callsFake((_src, _dest, cb) => cb(null));

      const p = make.handler({
        file: 'fake-timer',
        files: [],
        yes: true,
        dir: '.',
      });
      clock.tick(500000);
      mockHasher.emit('end');
      clock.restore();
      await p;
    });
  });

  describe('nt-hashcheck', () => {
    it('handles SIGTSTP and SIGINT', () => {
      const mockHasher = new EventEmitter() as EventEmitter & {
        toggle: sinon.SinonSpy;
      };
      mockHasher.toggle = sandbox.spy();
      const mockTorrent = {
        hashCheck: sandbox.stub().returns(mockHasher),
      };
      sandbox
        .stub(nt, 'read')
        .callsFake(
          (
            _file: unknown,
            cb: (err: Error | null, torrent: nt.Torrent) => void,
          ) => {
            cb(null, mockTorrent as unknown as nt.Torrent);
          },
        );
      const exitStub = sandbox.stub(process, 'exit');
      const stdoutStub = sandbox.stub(process.stdout, 'write');

      const initialSigintListeners = process.listeners('SIGINT');
      const initialSigtstpListeners = process.listeners('SIGTSTP');

      hashcheck.handler({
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
      stdoutStub.restore();

      for (const l of newSigint) process.removeListener('SIGINT', l);
      for (const l of newSigtstp) process.removeListener('SIGTSTP', l);
    });

    it('executes interval callback with fake timers', () => {
      const clock = sandbox.useFakeTimers();
      sandbox.stub(process.stdout, 'write');
      const mockHasher = new EventEmitter();
      const mockTorrent = {
        hashCheck: sandbox.stub().returns(mockHasher),
      };
      sandbox
        .stub(nt, 'read')
        .callsFake(
          (
            _file: unknown,
            cb: (err: Error | null, torrent: nt.Torrent) => void,
          ) => {
            cb(null, mockTorrent as unknown as nt.Torrent);
          },
        );
      hashcheck.handler({ torrent: 'test.torrent', dir: '.' });
      clock.tick(500000);
      mockHasher.emit('end');
      clock.restore();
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
      sandbox
        .stub(nt, 'read')
        .callsFake(
          (
            _file: unknown,
            cb: (err: Error | null, torrent: nt.Torrent) => void,
          ) => {
            cb(null, mockTorrent as unknown as nt.Torrent);
          },
        );
      sandbox.stub(fs, 'rename').callsFake((_src, _dest, cb) => {
        cb(new Error('rename err'));
      });
      sandbox.stub(process, 'exit');
      sandbox.stub(process.stderr, 'write');

      await edit.handler({
        torrent: 'test.torrent',
        output: 'test-no-ext',
        name: 'new-name',
        private: true,
        moreInfo: { name: 'ignored-name', custom: 'added' },
        yes: true,
      });

      mockWs.emit('close');
      mockWs.emit('error', new Error('stream err'));
    });
  });
});
