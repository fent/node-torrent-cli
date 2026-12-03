import chalk from 'chalk';

import logerr = require('./logerr');
import createProgress = require('./progress-bar');

import nt = require('nt');

export const command = 'hashcheck <torrent>';
export const describe = 'Hash checks torrent file';
export const builder = {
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

export interface HashCheckArgv {
  torrent: string;
  maxFiles?: number;
  bars?: number;
  dir: string;
}

export const handler = (argv: HashCheckArgv): void => {
  nt.read(argv.torrent, (err, torrent) => {
    if (err) logerr(err);

    const hasher = torrent.hashCheck(argv.dir, argv);
    const startTime = Date.now();

    const progress = createProgress(hasher, argv.dir, {
      bars: argv.bars,
      mode: 'hashcheck',
    });

    hasher.on('error', (hashErr: Error) => {
      progress.stop();
      logerr(hashErr);
    });

    // Prevent node from exiting.
    const iid = setInterval(() => {}, 500000);

    hasher.on('end', () => {
      clearInterval(iid);
      progress.finish();
      console.log('\nFinished hash checking torrent');
      console.log(
        'Time taken:',
        chalk.bold(`${((Date.now() - startTime) / 1000).toFixed(2)}s`),
      );
    });

    process.on('SIGINT', () => {
      clearInterval(iid);
      progress.stop();
      process.stdout.write('\n');
      process.exit(1);
    });

    process.on('SIGTSTP', () => {
      hasher.toggle();
    });
  });
};
