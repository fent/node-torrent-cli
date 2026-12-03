import fs from 'node:fs';
import path from 'node:path';
import chalk from 'chalk';

import confirmOverwrite = require('./confirm-overwrite');
import logerr = require('./logerr');

import nt = require('nt');

export const command = 'edit <torrent>';
export const describe = "Edit a torrent'ts metainfo, can't change its files";
export const builder = {
  announce: {
    alias: 'a',
    describe: 'Announce URL of the tracker',
  },
  announceList: {
    describe: 'Announce URL list',
    array: true,
    nargs: 1,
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
    default: '',
    normalize: true,
  },
  yes: {
    alias: 'y',
    boolean: true,
    describe: 'Overwrite without asking',
  },
};

export interface EditArgv {
  torrent: string;
  announce?: string;
  announceList?: string[];
  comment?: string;
  name?: string;
  private?: boolean;
  moreInfo?: Record<string, unknown>;
  output?: string;
  yes?: boolean;
}

export const handler = async (argv: EditArgv): Promise<void> => {
  let output = argv.output || argv.torrent;
  if (path.extname(output) !== '.torrent') output += '.torrent';
  const tmpOutput = `${output}.tmp`;
  if (!argv.yes && !(await confirmOverwrite(output))) return;

  nt.read(argv.torrent, (err, torrent) => {
    if (err) logerr(err);

    // Edit torrent object.
    const t = torrent as nt.Torrent;
    const metadata = t.metadata;

    if (argv.announce) {
      metadata.announce = argv.announce;
    }

    if (argv.announceList) {
      metadata['announce-list'] = argv.announceList.map((url) => [url]);
    }

    if (argv.comment) {
      metadata.comment = argv.comment;
    }

    if (argv.name && metadata.info.files?.length) {
      metadata.info.name = argv.name;
    }

    if (argv.private) {
      if (metadata.info.private) {
        delete metadata.info.private;
      } else {
        metadata.info.private = 1;
      }
    }

    // Add additional `moreInfo` to `info`.
    if (argv.moreInfo) {
      for (const [moreKey, value] of Object.entries(argv.moreInfo)) {
        // Only add `moreInfo` if it doesn't overwrite `info`.
        if (!Object.hasOwn(metadata.info, moreKey)) {
          metadata.info[moreKey] = value;
        }
      }
    }

    // Write new torrent file.
    const ws = t.createWriteStream(tmpOutput);

    ws.on('error', logerr);
    ws.on('close', () => {
      fs.rename(tmpOutput, output, (err) => {
        if (err) logerr(err);

        console.log(`File written to ${chalk.bold(output)}`);
      });
    });
  });
};
