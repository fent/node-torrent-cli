import { styleText } from 'node:util';

/**
 * Print any errors to stdout with colors and exit the script.
 */
const logerr = (err: Error | string): never => {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(`${styleText(['bold', 'red'], 'Error: ')}${msg}\n`);
  process.exit(1);
};

export = logerr;
