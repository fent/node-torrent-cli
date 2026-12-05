#!/usr/bin/env node

import yargs = require('yargs');
import logerr = require('./logerr');
import ntEdit = require('./nt-edit');
import ntHashcheck = require('./nt-hashcheck');
import ntMake = require('./nt-make');

import nt = require('nt');

type CliCommand<T> = yargs.CommandModule<Record<string, unknown>, T>;

yargs
  .command(ntMake as CliCommand<ntMake.MakeArgv>)
  .command(ntEdit as CliCommand<ntEdit.EditArgv>)
  .command(ntHashcheck as CliCommand<ntHashcheck.HashCheckArgv>)
  .command(
    'get <field> <torrent>',
    'Prints field from torrent',
    (yargsInstance) => {
      const get =
        (cb: (torrent: nt.Torrent) => unknown) =>
        (argv: Record<string, unknown>) => {
          const torrentPath = argv.torrent as string;
          nt.read(torrentPath, (err, torrent) => {
            if (err) logerr(err);
            const results = cb(torrent as nt.Torrent);
            if (results) {
              console.log(
                Array.isArray(results) ? results.join('\n') : results,
              );
            }
          });
        };
      return yargsInstance
        .command(
          'infohash <torrent>',
          'Prints info hash from torrent',
          {},
          get((torrent) => torrent.infoHash()),
        )
        .command(
          'pieces <torrent>',
          'Prints piece hashes from torrent',
          {},
          get((torrent) => {
            const piece = 20;
            const pieces = torrent.metadata.info.pieces as Buffer;
            const len = pieces.length / piece;
            const results: string[] = [];
            for (let i = 0; i < len; i++) {
              const from = i * piece;
              const to = (i + 1) * piece;
              results.push(pieces.toString('hex', from, to));
            }
            return results;
          }),
        )
        .command(
          'name <torrent>',
          'Prints name from torrent',
          {},
          get((torrent) => torrent.metadata.info.name),
        )
        .command(
          'announce <torrent>',
          'Prints announce url from torrent',
          {},
          get((torrent) => {
            return torrent.metadata.announce;
          }),
        )
        .command(
          'announce-list <torrent>',
          'Prints announce-list urls from torrent',
          {},
          get((torrent) => {
            return torrent.metadata['announce-list'];
          }),
        )
        .command(
          'files <torrent>',
          'Prints file paths and lengths from torrent',
          {},
          get((torrent) => {
            const files = torrent.metadata.info.files;
            return files
              ? files.map((file) => `${file.path}\t${file.length}`)
              : `${torrent.metadata.info.name}\t${torrent.metadata.info.length}`;
          }),
        )
        .command(
          'urllist <torrent>',
          'Prints web seed urls from torrent',
          {},
          get((torrent) => {
            return torrent.metadata['url-list'];
          }),
        );
    },
  )
  .demandCommand()
  .option('version', {
    describe: 'Show version number',
    global: false,
  })
  .help().argv;
