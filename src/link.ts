import DHT, { type Socket } from 'hyperdht'

// Direct encrypted lines between two computers. A key is both the address and the proof of who is there.
export type Wire = { key: string; ours: boolean; send(message: object): void; close(): void }
export type Events = {
  allow(key: string): boolean
  open(wire: Wire): void
  message(wire: Wire, data: unknown): void
  close(wire: Wire): void
}
export interface Link {
  key: string
  start(seed: Buffer, events: Events): Promise<void>
  dial(key: string): Promise<void>
  stop(): Promise<void>
}
const BIGGEST = 512 * 1024

export class DirectLink implements Link {
  key = ''
  private dht?: DHT
  private pair?: ReturnType<typeof DHT.keyPair>
  private events?: Events
  async start(seed: Buffer, events: Events) {
    this.pair = DHT.keyPair(seed)
    this.key = this.pair.publicKey.toString('hex')
    this.events = events
    const dht = (this.dht = new DHT())
    // Without a network it keeps trying by itself, an unheard error would stop the whole app.
    dht.on('error', () => {})
    const server = dht.createServer({ firewall: (k) => !events.allow(k.toString('hex')) }, (s) => this.tune(s, false))
    await server.listen(this.pair)
  }
  dial(key: string) {
    return new Promise<void>((done) => {
      if (!this.dht || !this.pair) return done()
      const s = this.dht.connect(Buffer.from(key, 'hex'), { keyPair: this.pair })
      s.on('open', () => {
        this.tune(s, true)
        done()
      })
      s.on('error', () => done())
      s.on('close', () => done())
    })
  }
  private tune(s: Socket, ours: boolean) {
    const events = this.events!
    let parts: Buffer[] = [], size = 0, budget = 400, last = Date.now(), closed = false
    s.setKeepAlive(4000)
    s.setTimeout(15000)
    const wire: Wire = {
      key: s.remotePublicKey.toString('hex'), ours,
      send(message) {
        if (!closed) s.write(Buffer.from(JSON.stringify(message) + '\n'))
      },
      close() {
        s.end()
        setTimeout(() => s.destroy(), 2000)
      },
    }
    s.on('data', (chunk: Buffer) => {
      let from = 0
      for (let at = chunk.indexOf(10); at >= 0; at = chunk.indexOf(10, from)) {
        const line = Buffer.concat([...parts, chunk.subarray(from, at)])
        parts = []
        size = 0
        from = at + 1
        // A friend's broken app must not keep this one busy.
        const now = Date.now()
        budget = Math.min(400, budget + (now - last) / 20) - 1
        last = now
        if (budget < 0) return void s.destroy()
        try {
          events.message(wire, JSON.parse(line.toString('utf8')))
        } catch {}
      }
      parts.push(chunk.subarray(from))
      size += chunk.length - from
      if (size > BIGGEST) s.destroy()
    })
    s.on('error', () => {})
    s.on('close', () => {
      if (closed) return
      closed = true
      events.close(wire)
    })
    events.open(wire)
  }
  async stop() {
    const dht = this.dht
    this.dht = undefined
    if (dht) await Promise.race([dht.destroy(), new Promise((r) => setTimeout(r, 1500))]).catch(() => {})
  }
}
