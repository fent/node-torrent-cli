import fs from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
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
  let infohash: string | undefined;

  nt.read(hasher, (err, torrent) => {
    if (err) logerr(err);
    infohash = torrent?.infoHash();
  });

  const startTime = Date.now();

  const progress = createProgress(hasher, dir, { bars: argv.bars });

  hasher.on('error', (err: Error) => {
    progress.stop();
    logerr(err);
  });

  // Prevent node from exiting.
  const iid = setInterval(() => {}, 500000);

  hasher.on('end', () => {
    clearInterval(iid);
    progress.finish();
    fs.rename(tmpOutput, output, (err) => {
      if (err) logerr(err);
      console.log(`\nFile written to ${chalk.bold(output)}`);
      console.log('Info hash:', chalk.bold(infohash));
      console.log('Total size:', chalk.bold(ss.toHuman(hasher.totalSize || 0)));
      console.log(
        'Time taken:',
        chalk.bold(`${((Date.now() - startTime) / 1000).toFixed(2)}s`),
      );
    });
  });

  // Clean up on forced exit.
  process.on('SIGINT', () => {
    clearInterval(iid);
    progress.stop();
    fs.unlink(tmpOutput, (err) => {
      if (err) logerr(err);
      process.stdout.write('\n');
      process.exit(1);
    });
  });

  process.on('SIGTSTP', () => {
    hasher.toggle();
  });
};
