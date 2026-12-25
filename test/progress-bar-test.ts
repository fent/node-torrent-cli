import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import path from 'node:path';
import sinon from 'sinon';

import type nt = require('nt');
import createProgress = require('../src/progress-bar');

const makeMockHasher = (
  filetasks?: nt.FileTask[],
  pieceLength?: number,
): nt.Hasher => {
  const hasher = new EventEmitter() as nt.Hasher;
  hasher.filetasks = filetasks as nt.FileTask[];
  hasher.pieceLength = pieceLength as number;
  hasher.toggle = () => true;
  return hasher;
};

describe('progress-bar', () => {
  let sandbox: sinon.SinonSandbox;
  let origIsTTY: boolean | undefined;
  let origColumns: number | undefined;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    origIsTTY = process.stdout.isTTY;
    origColumns = process.stdout.columns;
  });

  afterEach(() => {
    sandbox.restore();
    Object.defineProperty(process.stdout, 'isTTY', {
      value: origIsTTY,
      configurable: true,
    });
    Object.defineProperty(process.stdout, 'columns', {
      value: origColumns,
      configurable: true,
    });
  });

  it('does not write ANSI output when stdout is not a TTY', () => {
    Object.defineProperty(process.stdout, 'isTTY', {
      value: false,
      configurable: true,
    });
    const writeStub = sandbox.stub(process.stdout, 'write');
    const hasher = makeMockHasher(undefined, undefined);
    const progress = createProgress(hasher, '.');

    hasher.emit('stat', path.resolve('.'), 1, 0);
    hasher.emit('ready');
    hasher.emit('open', path.resolve('missing.txt'));
    hasher.emit('hash', 99);
    hasher.emit('progress', 50, 1000, 1000);
    progress.finish();
    progress.stop();

    writeStub.restore();
    assert.equal(writeStub.callCount, 0);
  });

  it('renders scanning, parallel file bars, slot reuse, and completion on TTY', () => {
    const clock = sandbox.useFakeTimers();
    Object.defineProperty(process.stdout, 'isTTY', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(process.stdout, 'columns', {
      value: 120,
      configurable: true,
    });
    const chunks: string[] = [];
    const writeStub = sandbox
      .stub(process.stdout, 'write')
      .callsFake((chunk: unknown) => {
        chunks.push(String(chunk));
        return true;
      });

    const baseDir = path.resolve('/tmp/nt-progress-test');
    const tasks: nt.FileTask[] = [
      { path: ['empty.bin'], length: 0, piece: 0, offset: 0 },
      {
        path: ['very/deeply/nested/directory/structure/file-one.bin'],
        length: 2048,
        piece: 0,
        offset: 0,
      },
      { path: ['file-two.bin'], length: 1024, piece: 2, offset: 0 },
      { path: ['file-three.bin'], length: 1024, piece: 3, offset: 0 },
    ];
    const hasher = makeMockHasher([], 1024);
    const progress = createProgress(hasher, baseDir, { bars: 2 });

    // Scanning with 0 known, then with files & pending stats
    hasher.emit('stat', baseDir, 0, 0);
    progress.render();
    hasher.filetasks?.push(tasks[0], tasks[1]);
    hasher.emit('stat', path.join(baseDir, ...tasks[1].path), 2, 2);
    progress.render();

    // Start hashing while scan is still in progress (renders scan line + bars)
    hasher.emit('open', path.join(baseDir, 'empty.bin'));
    hasher.emit('open', path.join(baseDir, 'not-in-map.bin'));
    hasher.emit('open', path.join(baseDir, ...tasks[1].path));
    // Re-opening active file keeps same slot
    hasher.emit('open', path.join(baseDir, ...tasks[1].path));
    hasher.emit('progress', 25, 1024, 1024);
    clock.tick(50);

    // Paused state emits OSC 9;4;4;<pct>
    hasher.paused = true;
    progress.render();
    hasher.paused = false;

    // Finish scanning (line count shrinks by 1, triggering clear-extra-lines branch)
    hasher.filetasks?.push(tasks[2], tasks[3]);
    hasher.emit('ready');

    // Hash piece 0 (shared by empty.bin [done] and file-one.bin) & piece 1 -> completes file-one.bin
    hasher.emit('hash', 0);
    hasher.emit('hash', 1);
    // Open file-two and file-three -> fills empty slot then reuses done slot
    hasher.emit('open', path.join(baseDir, 'file-two.bin'));
    hasher.emit('open', path.join(baseDir, 'file-three.bin'));
    // Unmapped piece index is ignored
    hasher.emit('hash', 999);
    // Also test when all slots are active (no empty or done slot available)
    hasher.filetasks?.push({
      path: ['file-four.bin'],
      length: 1024,
      piece: 4,
      offset: 0,
    });
    hasher.emit('open', path.join(baseDir, 'file-four.bin'));

    progress.finish();
    writeStub.restore();
    const output = chunks.join('');
    assert.ok(output.includes('Scanning...'));
    assert.ok(output.includes('Hashing'));
    assert.ok(!output.includes('(idle)'));
    assert.ok(output.includes('100.0%'));
    assert.ok(output.includes('1.00KB/s'));
    assert.ok(output.includes('\x1b]9;4;3\x07'));
    assert.ok(output.includes('\x1b]9;4;1;25\x07'));
    assert.ok(output.includes('\x1b]9;4;4;25\x07'));
    assert.ok(output.includes('\x1b]9;4;0\x07'));
    clock.restore();
  });

  it('renders hashcheck mode with matcherror and truncates lines on narrow terminals', () => {
    Object.defineProperty(process.stdout, 'isTTY', {
      value: true,
      configurable: true,
    });
    Object.defineProperty(process.stdout, 'columns', {
      value: 20,
      configurable: true,
    });
    const chunks: string[] = [];
    const writeStub = sandbox
      .stub(process.stdout, 'write')
      .callsFake((chunk: unknown) => {
        chunks.push(String(chunk));
        return true;
      });

    const hasher = makeMockHasher(
      [{ path: ['a.bin'], length: 0, piece: 0, offset: 0 }],
      1024,
    );
    const progress = createProgress(hasher, '.', {
      bars: 1,
      mode: 'hashcheck',
    });

    hasher.emit('matcherror');
    hasher.emit('ready');
    // Force empty slot with 0-length file already done
    hasher.emit('hash', 0);
    progress.render();
    progress.finish();

    // Also test default columns fallback (columns = 0) and ANSI-colored line fitting within 80 cols
    Object.defineProperty(process.stdout, 'columns', {
      value: 0,
      configurable: true,
    });
    hasher.emit('progress', 50, 123.4 * 1024 * 1024, 0);
    progress.render();
    writeStub.restore();

    const output = chunks.join('');
    assert.ok(output.includes('Checking'));
    assert.ok(output.includes('...'));
    assert.ok(output.includes('123.40MB/s'));
    assert.ok(output.includes('\x1b]9;4;2;0\x07'));
    assert.ok(output.includes('\x1b]9;4;0\x07'));
  });
});
