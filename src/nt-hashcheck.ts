import chalk from 'chalk';
import ss from 'streamspeed';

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
  continue: {
    alias: 'c',
    boolean: true,
    describe: 'Continue checking on file read or length errors',
  },
  verbose: {
    alias: 'v',
    boolean: true,
    describe: 'Show all mismatched pieces and file errors',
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
  continue?: boolean;
  verbose?: boolean;
  dir: string;
}

const MAX_MISMATCHES_SHOWN = 10;

const summarizeErrors = (errors: Error[]): string => {
  let missing = 0;
  let sizeMismatch = 0;
  let other = 0;
  for (const e of errors) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') {
      missing++;
    } else if (e.message.startsWith('Stream length mismatch')) {
      sizeMismatch++;
    } else {
      other++;
    }
  }
  const parts: string[] = [];
  if (missing > 0) parts.push(`${missing} missing`);
  if (sizeMismatch > 0) parts.push(`${sizeMismatch} size mismatch`);
  if (other > 0) parts.push(`${other} other`);
  return parts.join(', ');
};

export const handler = (argv: HashCheckArgv): void => {
  nt.read(argv.torrent, (err, torrent) => {
    if (err) logerr(err);

    const hasher = (torrent as nt.Torrent).hashCheck(argv.dir, argv);
    const startTime = Date.now();
    let percentMatched = 0;
    let matchedPieces = 0;
    const mismatchedPieces: number[] = [];
    const errors: Error[] = [];

    const progress = createProgress(hasher, argv.dir, {
      bars: argv.bars,
      mode: 'hashcheck',
    });

    hasher.on('match', (_index: number, _hash: Buffer, percent: number) => {
      percentMatched = percent;
      matchedPieces++;
    });

    hasher.on('matcherror', (index: number) => {
      mismatchedPieces.push(index);
    });

    hasher.on('error', (hashErr: Error) => {
      if (argv.continue) {
        errors.push(hashErr);
        progress.markError();
        return;
      }
      progress.stop();
      logerr(hashErr);
    });

    // Prevent node from exiting.
    const iid = setInterval(() => {}, 500000);

    hasher.on('end', () => {
      clearInterval(iid);
      progress.finish();
      console.log('\nFinished hash checking torrent');
      console.log('Matched:', chalk.bold(`${percentMatched}%`));
      if (mismatchedPieces.length > 0) {
        const shown = argv.verbose
          ? mismatchedPieces
          : mismatchedPieces.slice(0, MAX_MISMATCHES_SHOWN);
        const extra = mismatchedPieces.length - shown.length;
        const list = shown.map((i) => `#${i}`).join(', ');
        const suffix = extra > 0 ? `, and ${extra} more (use -v to list)` : '';
        console.log(
          'Mismatched pieces:',
          chalk.bold.red(mismatchedPieces.length),
          `(${list}${suffix})`,
        );
      }
      const unchecked = Math.max(
        0,
        (hasher.pieces || 0) - matchedPieces - mismatchedPieces.length,
      );
      if (unchecked > 0) {
        console.log('Unchecked pieces:', chalk.bold.yellow(unchecked));
      }
      if (errors.length > 0) {
        const summary = summarizeErrors(errors);
        const hint = argv.verbose ? '' : ' (use -v to list)';
        console.log(
          'Errors:',
          chalk.bold.red(errors.length),
          `(${summary})${hint}`,
        );
        if (argv.verbose) {
          for (const e of errors) {
            console.error(chalk.red(`  ${e.message}`));
          }
        }
      }
      console.log('Total size:', chalk.bold(ss.toHuman(hasher.totalSize || 0)));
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
