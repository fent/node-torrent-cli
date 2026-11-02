import chalk from 'chalk';

/**
 * Progress bar constants.
 */
const BAR = '♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥';
const NOBAR = '♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡♡';
const CLEAR = '                                        ';

/**
 * Prints a progress bar at the given percent.
 */
const progressBar = (
  percent: number,
  speed: string,
  color?: 'green' | 'red' | string,
): void => {
  const chosenColor = color || 'green';
  const rounded = Math.round(percent / (100 / BAR.length));

  // Pad percent.
  const percentStr = percent.toFixed(2);
  const paddedPercent = CLEAR.slice(0, 6 - percentStr.length) + percentStr;

  // Print to stdout.
  const chalkColor = chosenColor === 'red' ? chalk.bold.red : chalk.bold.green;
  process.stdout.write(
    chalk.gray(' [') +
      chalkColor(BAR.slice(0, rounded)) +
      NOBAR.slice(0, BAR.length - rounded) +
      chalk.gray('] ') +
      chalk.bold(paddedPercent) +
      chalk.gray('%') +
      ' ' +
      chalk.bold(speed) +
      '  \r',
  );
};

export = progressBar;
