import fs from 'node:fs';
import readline from 'node:readline/promises';

/**
 * Checks if output file already exists, and asks user for
 * confirmation to overwrite.
 */
const confirmOverwrite = async (output: string): Promise<boolean> => {
  try {
    await fs.promises.access(output, fs.constants.F_OK);
  } catch {
    return true;
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  try {
    const answer = await rl.question(
      `File \`${output}\` already exists, overwrite it? (y/n) `,
    );
    return /^y(?:es)?$/i.test(answer.trim());
  } finally {
    rl.close();
  }
};

export = confirmOverwrite;
