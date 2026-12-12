import fs from 'node:fs';
import path from 'node:path';
import { styleText } from 'node:util';
import ss from 'streamspeed';

import nt = require('nt');

import confirmOverwrite = require('./confirm-overwrite');
import logerr = require('./logerr');
import createProgress = require('./progress-bar');

export const command = 'make <file> [files...]';
export const describe = 'Make a torrent';
export const builder = {
  announceList: {
    alias: 'a',
    describe: 'Announce URLs',
    array: true,
    nargs: 1,
    demandOption: true,
  },
  comment: {
    alias: 'c',
    describe: 'Add a comment to the metainfo',
  },
  name: {
    alias: 'n',
    describe: 'Name of torrent',
    defaultDescription: 'first file found',
  },
  pieceLength: {
    alias: 'i',
    describe: 'Set piece to 2^n bytes',
    number: true,
    defaultDescription: '256KB',
  },
  private: {
    alias: 'p',
    boolean: true,
    describe: 'Make this a private torrent',
  },
  moreInfo: {
    alias: 's',
    describe: 'Add more info to metainfo',
  },
  output: {
    alias: 'o',
    describe: 'Output file',
    defaultDescription: 'torrent name',
    normalize: true,
  },
  yes: {
    alias: 'y',
    boolean: true,
    describe: 'Overwrite without asking',
  },
  maxFiles: {
    alias: 'f',
    describe: 'Max simultaneous files to open',
    number: true,
  },
  bars: {
    alias: 'b',
    describe: 'Max parallel progress bars',
    number: true,
  },
  dir: {
    alias: 'd',
    describe: 'Torrent root directory',
    normalize: true,
    default: process.cwd(),
    defaultDescription: 'cwd',
  },
};

export interface MakeArgv {
  file: string;
  files: string[];
  announceList?: string[];
  comment?: string;
  name?: string;
  pieceLength?: number;
  private?: boolean;
  moreInfo?: Record<string, unknown>;
  output?: string;
  yes?: boolean;
  maxFiles?: number;
  bars?: number;
  dir: string;
}

export const handler = async (argv: MakeArgv): Promise<void> => {
  let announceList: Buffer[][] | undefined;
  const announce = (() => {
    if (!argv.announceList) return null;
    const [first, ...rest] = argv.announceList;
    if (rest.length > 0) {
      announceList = rest.map((url) => [Buffer.from(url)]);
    }
    return first;
  })();

  const rawFiles = [argv.file].concat(argv.files);
  const baseDir = path.resolve(argv.dir);
  const resolvedFiles = rawFiles.map((f) => path.resolve(baseDir, f));
  const outsideBase = resolvedFiles.some((f) =>
    path.relative(baseDir, f).startsWith('..'),
  );

  let dir = baseDir;
  if (outsideBase) {
    let common = path.dirname(resolvedFiles[0]);
    for (let i = 1; i < resolvedFiles.length; i++) {
      const parent = path.dirname(resolvedFiles[i]);
      while (path.relative(common, parent).startsWith('..')) {
        common = path.dirname(common);
      }
    }
    dir = common;
  }
  const files = resolvedFiles.map((f) => path.relative(dir, f) || '.');

  let output = argv.output || argv.name || path.basename(resolvedFiles[0]);
  if (path.extname(output) !== '.torrent') output += '.torrent';
  if (!argv.yes && !(await confirmOverwrite(output))) return;

  const tmpOutput = `${output}.tmp`;
  const hasher = nt.makeWrite(tmpOutput, announce as string, dir, files, {
    ...argv,
    announceList,
  });

  const startTime = Date.now();
  const progress = createProgress(hasher, dir, { bars: argv.bars });

  // Prevent node from exiting.
  const iid = setInterval(() => {}, 500000);

  // Clean up on forced exit.
  process.on('SIGINT', async () => {
    clearInterval(iid);
    progress.stop();
    await fs.promises.unlink(tmpOutput).catch(logerr);
    process.stdout.write('\n');
    process.exit(1);
  });

  process.on('SIGTSTP', () => {
    hasher.toggle();
  });

  const torrent = await hasher.catch((err) => {
    clearInterval(iid);
    progress.stop();
    return logerr(err as Error);
  });

  clearInterval(iid);
  progress.finish();
  await fs.promises.rename(tmpOutput, output).catch(logerr);
  console.log(`\nFile written to ${styleText('bold', output)}`);
  console.log('Info hash:', styleText('bold', torrent.infoHash()));
  console.log(
    'Total size:',
    styleText('bold', ss.toHuman(hasher.totalSize || 0)),
  );
  console.log(
    'Time taken:',
    styleText('bold', `${((Date.now() - startTime) / 1000).toFixed(2)}s`),
  );
};
