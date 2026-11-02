declare module 'bncode' {
  export function encode(data: unknown): Buffer;
  export function decode(buf: Buffer): Record<string, unknown>;
}
