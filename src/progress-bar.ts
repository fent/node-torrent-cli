import path from 'node:path';
import { stripVTControlCharacters, styleText } from 'node:util';
import ss from 'streamspeed';

import type nt = require('nt');

const BAR_WIDTH = 22;
const DEFAULT_BARS = 10;

interface FileState {
  id: string;
  label: string;
  length: number;
  hashed: number;
  status: 'queued' | 'active' | 'done';
}

interface ProgressOptions {
  bars?: number;
  mode?: 'make' | 'hashcheck';
}

interface ProgressDisplay {
  render(): void;
  finish(): void;
  stop(): void;
  markError(): void;
}

const renderBar = (ratio: number): string => {
  const clamped = Math.max(0, Math.min(1, ratio));
  const filled = Math.round(clamped * BAR_WIDTH);
  return `${'█'.repeat(filled)}${'░'.repeat(BAR_WIDTH - filled)}`;
};

const truncate = (text: string, maxLen: number): string => {
  if (text.length <= maxLen) return text.padEnd(maxLen, ' ');
  return `...${text.slice(text.length - (maxLen - 3))}`;
};

const fitLine = (line: string): string => {
  const maxWidth = (process.stdout.columns || 80) - 1;
  const plain = stripVTControlCharacters(line);
  if (plain.length <= maxWidth) return line;
  return `${plain.slice(0, Math.max(0, maxWidth - 3))}...`;
};

/**
 * Renders parallel file hashing progress bars for a Hasher instance.
 */
const createProgress = (
  hasher: nt.Hasher<unknown>,
  dir: string,
  options: ProgressOptions = {},
): ProgressDisplay => {
  const maxBars = Math.max(1, options.bars || DEFAULT_BARS);
  const isHashCheck = options.mode === 'hashcheck';
  const action = isHashCheck ? 'Checking' : 'Hashing';
  const baseDir = path.resolve(dir);
  const isTTY = Boolean(process.stdout.isTTY);

  const fileMap = new Map<string, FileState>();
  const pieceToFiles = new Map<number, FileState[]>();
  const slots: Array<FileState | null> = Array.from(
    { length: maxBars },
    () => null,
  );

  let scanDone = isHashCheck;
  let hashingStarted = isHashCheck;
  let foundFiles = 0;
  let pendingStats = 0;
  let lastStatFile = '';
  let totalFiles = 0;
  let completedFiles = 0;
  let overallPercent = 0;
  let currentSpeed = 0;
  let pieceSize = hasher.pieceLength || 1 << 18;
  let renderedLines = 0;
  let syncedTasks = 0;
  let hasMatchError = false;
  let stopped = false;
  let lastTermProgress = '';

  const setTermProgress = (state: number, percent?: number): void => {
    if (!isTTY) return;
    const seq =
      percent == null
        ? `\x1b]9;4;${state}\x07`
        : `\x1b]9;4;${state};${Math.max(0, Math.min(100, Math.round(percent)))}\x07`;
    if (seq === lastTermProgress) return;
    lastTermProgress = seq;
    process.stdout.write(seq);
  };

  const assignSlot = (state: FileState): void => {
    if (slots.includes(state)) return;
    const emptyIdx = slots.indexOf(null);
    if (emptyIdx !== -1) {
      slots[emptyIdx] = state;
      return;
    }
    const doneIdx = slots.findIndex((s) => s?.status === 'done');
    if (doneIdx !== -1) {
      slots[doneIdx] = state;
    }
  };

  const syncTasks = (): void => {
    const tasks = hasher.filetasks;
    if (!tasks) return;
    if (hasher.pieceLength) {
      pieceSize = hasher.pieceLength;
    }
    while (syncedTasks < tasks.length) {
      const task = tasks[syncedTasks++];
      const fullPath = path.resolve(baseDir, ...task.path);
      const startPiece = task.piece;
      const endPiece =
        task.length === 0
          ? startPiece
          : Math.floor((task.offset + task.length - 1) / pieceSize) +
            startPiece;

      const state: FileState = {
        id: fullPath,
        label: task.path.join('/'),
        length: task.length,
        hashed: 0,
        status: task.length === 0 ? 'done' : 'queued',
      };
      if (state.status === 'done') completedFiles++;
      fileMap.set(fullPath, state);

      for (let p = startPiece; p <= endPiece; p++) {
        const list = pieceToFiles.get(p);
        if (list) list.push(state);
        else pieceToFiles.set(p, [state]);
      }
    }
    totalFiles = Math.max(foundFiles, tasks.length);
  };

  const render = (): void => {
    if (!isTTY) return;
    const scanLine = (): string => {
      const totalKnown = foundFiles + pendingStats;
      const pct =
        totalKnown === 0 ? 0 : Math.round((foundFiles / totalKnown) * 100);
      const label = lastStatFile ? `  ${lastStatFile}` : '';
      return `▶ Scanning... ${foundFiles.toLocaleString()} / ${totalKnown.toLocaleString()} (${pct}%)${label}`;
    };

    if (!hashingStarted && !scanDone) {
      setTermProgress(3);
      process.stdout.write(`\r\x1b[2K${fitLine(scanLine())}`);
      return;
    }

    if (!stopped) {
      const state = hasher.paused ? 4 : hasMatchError ? 2 : 1;
      setTermProgress(state, overallPercent);
    }

    const lines: string[] = [];
    if (!scanDone) {
      lines.push(scanLine());
    }
    const totalBar = hasMatchError
      ? styleText(['bold', 'red'], renderBar(overallPercent / 100))
      : renderBar(overallPercent / 100);
    const speedStr = ss.toHuman(currentSpeed, { timeUnit: 's', fixed: 2 });
    const header = truncate(
      `${action} ${completedFiles.toLocaleString()}/${totalFiles.toLocaleString()} files`,
      30,
    );
    lines.push(
      `▶ ${header}  [${totalBar}] ${overallPercent.toFixed(1).padStart(5)}%  ${speedStr}`,
    );

    for (const slot of slots) {
      if (!slot) continue;
      const icon = slot.status === 'done' ? '✔' : '●';
      const ratio = slot.hashed / slot.length;
      const pct = `${(Math.min(1, ratio) * 100).toFixed(1).padStart(5)}%`;
      const sizeStr = ss.toHuman(slot.length).padStart(8);
      lines.push(
        `  ${icon} ${truncate(slot.label, 28)}  [${renderBar(ratio)}] ${pct}  ${sizeStr}`,
      );
    }

    if (renderedLines > 0) {
      process.stdout.write(`\x1b[${renderedLines}A`);
    }
    for (const line of lines) {
      process.stdout.write(`\r\x1b[2K${fitLine(line)}\n`);
    }
    for (let i = lines.length; i < renderedLines; i++) {
      process.stdout.write('\r\x1b[2K\n');
    }
    if (lines.length < renderedLines) {
      process.stdout.write(`\x1b[${renderedLines - lines.length}A`);
    }
    renderedLines = lines.length;
  };

  let timer: NodeJS.Timeout | null = null;
  if (isTTY) {
    render();
    timer = setInterval(render, 50);
    timer.unref();
  }

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    setTermProgress(0);
  };

  const finish = (): void => {
    stop();
    scanDone = true;
    hashingStarted = true;
    syncTasks();
    overallPercent = 100;
    for (const state of fileMap.values()) {
      state.hashed = state.length;
      state.status = 'done';
    }
    completedFiles = totalFiles;
    render();
  };

  hasher.on('stat', (file: string, found: number, pending: number) => {
    foundFiles = found;
    pendingStats = pending;
    lastStatFile = path.relative(baseDir, file) || '.';
    syncTasks();
  });

  hasher.on('ready', () => {
    scanDone = true;
    hashingStarted = true;
    syncTasks();
    if (hasher.filetasks) {
      totalFiles = hasher.filetasks.length;
    }
    render();
  });

  hasher.on('open', (file: string) => {
    hashingStarted = true;
    syncTasks();
    const state = fileMap.get(file);
    if (!state || state.status === 'done') return;
    state.status = 'active';
    assignSlot(state);
  });

  hasher.on('hash', (index: number) => {
    hashingStarted = true;
    syncTasks();
    const states = pieceToFiles.get(index);
    if (!states) return;
    for (const state of states) {
      if (state.status === 'done') continue;
      state.status = 'active';
      assignSlot(state);
      state.hashed = Math.min(state.length, state.hashed + pieceSize);
      if (state.hashed >= state.length) {
        state.status = 'done';
        completedFiles++;
      }
    }
  });

  hasher.on('progress', (percent: number, speed: number) => {
    overallPercent = percent;
    currentSpeed = speed;
  });

  const markError = (): void => {
    hasMatchError = true;
  };

  hasher.on('matcherror', markError);

  return { render, finish, stop, markError };
};

export = createProgress;
