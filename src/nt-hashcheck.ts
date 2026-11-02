import ss from 'streamspeed';

import logerr = require('./logerr');
import progressBar = require('./progress-bar');

import nt = require('nt');

export const command = 'hashcheck <torrent>';
export const describe = 'Hash checks torrent file';
export const builder = {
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

export interface HashCheckArgv {
  torrent: string;
  maxFiles?: number;
  dir: string;
}

export const handler = (argv: HashCheckArgv): void => {
  nt.read(argv.torrent, (err, torrent) => {
    if (err) logerr(err);

    const hasher = torrent.hashCheck(argv.dir, argv);
    console.time('Time taken');

    hasher.on('error', logerr);

    let color: string | undefined;
    let avg = 0;
    hasher.on('progress', (_percent: number, _speed: number, a: number) => {
      avg = a;
    });

    hasher.on('match', (_i: number, _hash: string, percent: number) => {
      progressBar(percent, ss.toHuman(avg, { timeUnit: 's' }), color);
    });

    // Change progress bar color to read on match error.
    hasher.on('matcherror', () => {
      color = 'red';
    });

    // Prevent node from exiting.
    const iid = setInterval(() => {}, 500000);

    hasher.on('end', () => {
      clearInterval(iid);
      console.log('\nFinished hash checking torrent');
      console.timeEnd('Time taken');
    });

    process.on('SIGINT', () => {
      clearInterval(iid);
      process.stdout.write('\n');
      process.exit(1);
    });

    process.on('SIGTSTP', () => {
      hasher.toggle();
    });
  });
};
