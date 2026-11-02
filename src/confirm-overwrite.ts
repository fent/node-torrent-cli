import fs from 'node:fs';
import yesno from 'yesno';

/**
 * Checks if output file already exists, and asks user for
 * confirmation to overwrite.
 */
const confirmOverwrite = (output: string): Promise<boolean> =>
  new Promise((resolve) => {
    fs.access(output, fs.constants.F_OK, (err) => {
      if (err) return resolve(true);
      resolve(
        yesno({
          question: `File \`${output}\` already exists, overwrite it?`,
        }),
      );
    });
  });

export = confirmOverwrite;
