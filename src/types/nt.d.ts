declare module 'nt' {
  import { EventEmitter } from 'node:events';
  import { Writable } from 'node:stream';

  export interface TorrentFile {
    path: string;
    length: number;
  }

  export interface TorrentInfo {
    pieces: Buffer;
    name: string;
    length?: number;
    files?: TorrentFile[];
    private?: number;
    [key: string]: unknown;
  }

  export interface TorrentMetadata {
    info: TorrentInfo;
    announce?: string;
    'announce-list'?: string[][];
    'url-list'?: string[];
    comment?: string;
    [key: string]: unknown;
  }

  export interface FileTask {
    path: string[];
    length: number;
    piece: number;
    offset: number;
  }

  export interface Hasher extends EventEmitter {
    pieceLength?: number;
    filetasks?: FileTask[];
    totalSize?: number;
    pieces?: number;
    paused?: boolean;
    toggle(): void;
  }

  export interface Torrent {
    metadata: TorrentMetadata;
    infoHash(): string;
    createWriteStream(path: string): Writable;
    hashCheck(dir: string, options?: { maxFiles?: number }): Hasher;
  }

  export function read(
    fileOrStream: string | NodeJS.ReadableStream | Hasher,
    callback: (err: Error | null, torrent: Torrent) => void,
  ): void;

  export function makeWrite(
    output: string,
    announce: string | null | undefined,
    dir: string,
    files: string[],
    options?: {
      announceList?: Array<Array<string | Buffer>>;
      pieceLength?: string;
      maxFiles?: number;
      comment?: string;
      name?: string;
      private?: boolean;
      moreInfo?: Record<string, unknown>;
    },
  ): Hasher;
}
