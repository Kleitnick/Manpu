declare module 'hyperdht' {
  type Pair = { publicKey: Buffer; secretKey: Buffer }
  import type { Duplex } from 'node:stream'
  export type Socket = Duplex & { remotePublicKey: Buffer; setKeepAlive(ms: number): void; setTimeout(ms: number): void }
  type Server = { listen(pair: Pair): Promise<unknown>; close(): Promise<void> }
  export default class DHT {
    static keyPair(seed?: Buffer): Pair
    createServer(options: { firewall(key: Buffer): boolean }, open: (s: Socket) => void): Server
    connect(key: Buffer, options: { keyPair: Pair }): Socket
    destroy(options?: { force?: boolean }): Promise<void>
    on(event: string, fn: () => void): void
  }
}
