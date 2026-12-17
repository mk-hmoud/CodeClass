/**
 * In-memory stand-in for the node-redis client, covering only the commands the
 * server uses. Installed for every test file by test/setup.ts, so no test needs
 * a Redis server and none can touch a real one.
 */
type Value = string | string[] | Record<string, string>;

export class FakeRedis {
  isReady = true;
  private data = new Map<string, Value>();
  private ttls = new Map<string, number>();

  reset(): void {
    this.data.clear();
    this.ttls.clear();
    this.isReady = true;
  }

  ttl(key: string): number | undefined {
    return this.ttls.get(key);
  }

  async get(key: string): Promise<string | null> {
    const v = this.data.get(key);
    return typeof v === 'string' ? v : null;
  }
  async set(key: string, value: string): Promise<'OK'> {
    this.data.set(key, value);
    return 'OK';
  }
  async del(key: string): Promise<number> {
    return this.data.delete(key) ? 1 : 0;
  }
  async incr(key: string): Promise<number> {
    const n = parseInt((this.data.get(key) as string) ?? '0', 10) + 1;
    this.data.set(key, String(n));
    return n;
  }
  async expire(key: string, seconds: number): Promise<boolean> {
    if (!this.data.has(key)) return false;
    this.ttls.set(key, seconds);
    return true;
  }
  async hSet(key: string, fields: Record<string, string>): Promise<number> {
    const h = (this.data.get(key) as Record<string, string>) ?? {};
    Object.assign(h, fields);
    this.data.set(key, h);
    return Object.keys(fields).length;
  }
  async hGet(key: string, field: string): Promise<string | undefined> {
    const h = this.data.get(key) as Record<string, string> | undefined;
    return h?.[field];
  }
  async lPush(key: string, value: string): Promise<number> {
    const l = (this.data.get(key) as string[]) ?? [];
    l.unshift(value);
    this.data.set(key, l);
    return l.length;
  }
  async lLen(key: string): Promise<number> {
    return ((this.data.get(key) as string[]) ?? []).length;
  }
  async sendCommand(args: string[]): Promise<unknown> {
    const [cmd, key, value] = args;
    if (cmd === 'LPOS') {
      const i = ((this.data.get(key) as string[]) ?? []).indexOf(value);
      return i === -1 ? null : i;
    }
    throw new Error(`FakeRedis: unsupported command ${cmd}`);
  }
  multi() {
    const ops: (() => Promise<unknown>)[] = [];
    const chain = {
      incr: (key: string) => (ops.push(() => this.incr(key)), chain),
      expire: (key: string, s: number) => (ops.push(() => this.expire(key, s)), chain),
      exec: async () => {
        const out: unknown[] = [];
        for (const op of ops) out.push(await op());
        return out;
      },
    };
    return chain;
  }
}

export const fakeRedis = new FakeRedis();
