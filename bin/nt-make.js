exports.command = 'make <file> [files...]';
exports.describe = 'Make a torrent';
exports.builder = {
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
exports.handler = async (argv) => {
  const fs = require('node:fs');
  const path = require('node:path');
  const ss = require('streamspeed');
  const nt = require('nt');
  const logerr = require('./logerr');
  const progressBar = require('./progress-bar');
  const confirmOverwrite = require('./confirm-overwrite');
  const chalk = require('chalk');

  const announce = (() => {
    let announce;
    if (!argv.announceList) return null;
    if (argv.announceList.length > 1) {
      announce = argv.announceList.shift();
    } else {
      announce = argv.announceList[0];
      delete argv.announceList;
    }
    return announce;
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
  let infohash;

  nt.read(hasher, (err, torrent) => {
    if (err) logerr(err);
    infohash = torrent.infoHash();
  });

  console.time('Time taken');

  hasher.on('error', logerr);
  hasher.on('progress', (percent, _speed, avg) => {
    progressBar(percent, ss.toHuman(avg, 's'));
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
