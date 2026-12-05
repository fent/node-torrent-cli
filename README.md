# node-torrent-cli

Read, make, and hash check torrents with node.js in the command line!

[![npm](https://img.shields.io/npm/v/nt-cli)](https://www.npmjs.com/package/nt-cli)
[![Node.js CI](https://github.com/fent/node-torrent-cli/actions/workflows/nodejs.yml/badge.svg)](https://github.com/fent/node-torrent-cli/actions/workflows/nodejs.yml)
[![codecov](https://codecov.io/gh/fent/node-torrent-cli/branch/master/graph/badge.svg)](https://codecov.io/gh/fent/node-torrent-cli)

```
nt <command>

Commands:
  nt make <file> [files...]  Make a torrent
  nt edit <torrent>          Edit a torrent's metainfo, can't change its files
  nt hashcheck <torrent>     Hash checks torrent file
  nt get <field> <torrent>   Prints field from torrent

Options:
  --version  Show version number                                       [boolean]
  --help     Show help                                                 [boolean]
```

![nt make demo](./demo.gif)

## Subcommands

### `nt make`

```
nt make <file> [files...]

Make a torrent

Options:
      --help          Show help                                        [boolean]
  -a, --announceList  Announce URLs                           [array] [required]
  -c, --comment       Add a comment to the metainfo
  -n, --name          Name of torrent                [default: first file found]
  -i, --pieceLength   Set piece to 2^n bytes           [number] [default: 256KB]
  -p, --private       Make this a private torrent                      [boolean]
  -s, --moreInfo      Add more info to metainfo
  -o, --output        Output file               [string] [default: torrent name]
  -y, --yes           Overwrite without asking                         [boolean]
  -f, --maxFiles      Max simultaneous files to open                    [number]
  -b, --bars          Max parallel progress bars                        [number]
  -d, --dir           Torrent root directory             [string] [default: cwd]
```

### `nt edit`

```
nt edit <torrent>

Edit a torrent's metainfo, can't change its files

Options:
      --help          Show help                                        [boolean]
  -a, --announce      Announce URL of the tracker
      --announceList  Announce URL list                                  [array]
  -c, --comment       Add a comment to the metainfo
  -n, --name          Name of torrent                [default: first file found]
  -p, --private       Make this a private torrent                      [boolean]
  -s, --moreInfo      Add more info to metainfo
  -o, --output        Output file               [string] [default: torrent name]
  -y, --yes           Overwrite without asking                         [boolean]
```

### `nt hashcheck`

```
nt hashcheck <torrent>

Hash checks torrent file

Options:
      --help      Show help                                            [boolean]
  -f, --maxFiles  Max simultaneous files to open                        [number]
  -b, --bars      Max parallel progress bars                            [number]
  -c, --continue  Continue checking on file read or length errors      [boolean]
  -v, --verbose   Show all mismatched pieces and file errors           [boolean]
  -d, --dir       Torrent root directory                 [string] [default: cwd]
```

### `nt get`

```
nt get <field> <torrent>

Prints field from torrent

Commands:
  nt get infohash <torrent>       Prints info hash from torrent
  nt get pieces <torrent>         Prints piece hashes from torrent
  nt get name <torrent>           Prints name from torrent
  nt get announce <torrent>       Prints announce url from torrent
  nt get announce-list <torrent>  Prints announce-list urls from torrent
  nt get files <torrent>          Prints file paths and lengths from torrent
  nt get urllist <torrent>        Prints web seed urls from torrent

Options:
  --help  Show help                                                    [boolean]
```

# Install

```bash
npm -g install nt-cli
```
