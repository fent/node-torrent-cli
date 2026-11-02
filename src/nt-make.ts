import fs from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';
import ss from 'streamspeed';

import nt = require('nt');

import confirmOverwrite = require('./confirm-overwrite');
import logerr = require('./logerr');
import progressBar = require('./progress-bar');

export const command = 'make <file> [files...]';
export const describe = 'Make a torrent';
export const builder = {
  announceList: {
    alias: 'a',
    describe: 'Announce URLs',
    array: true,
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
    describe: 'Outfile file',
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
  pieceLength?: string;
  private?: boolean;
  moreInfo?: Record<string, unknown>;
  output?: string;
  yes?: boolean;
  maxFiles?: number;
  dir: string;
}

export const handler = async (argv: MakeArgv): Promise<void> => {
  const announce = (() => {
    let ann: string | null = null;
    if (!argv.announceList) return null;
    if (argv.announceList.length > 1) {
      ann = argv.announceList[0];
      argv.announceList.shift();
    } else {
      ann = argv.announceList[0];
      delete argv.announceList;
    }
    return ann;
  })();

  let output = argv.output || argv.name || argv.file;
  if (path.extname(output) !== '.torrent') output += '.torrent';
  if (!argv.yes && !(await confirmOverwrite(output))) return;

  const tmpOutput = `${output}.tmp`;
  const hasher = nt.makeWrite(
    tmpOutput,
    announce,
    argv.dir,
    [argv.file].concat(argv.files),
    argv,
  );
  let infohash: string | undefined;

  nt.read(hasher, (err, torrent) => {
    if (err) logerr(err);
    infohash = torrent?.infoHash();
  });

  console.time('Time taken');

  hasher.on('error', logerr);
  hasher.on('progress', (percent: number, _speed: number, avg: number) => {
    progressBar(percent, ss.toHuman(avg, { timeUnit: 's' }));
  });

  // Prevent node from exiting.
  const iid = setInterval(() => {}, 500000);

  hasher.on('end', () => {
    clearInterval(iid);
    fs.rename(tmpOutput, output, (err) => {
      if (err) logerr(err);
      console.log(`\nFile written to \`${chalk.bold(output)}\``);
      console.log('Info hash:', chalk.bold(infohash));
      console.timeEnd('Time taken');
    });
  });

  // Clean up on forced exit.
  process.on('SIGINT', () => {
    clearInterval(iid);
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
