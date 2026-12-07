import { createHash } from 'node:crypto';
/** Minimal vault abstraction. A put is "stored" only when it returns a generation (GCS: object generation number). */
export interface ObjectStore {
  /** create-only (ifGenerationMatch=0): fails if the object exists, so a retry can never overwrite an archived segment */
  putIfAbsent(name: string, data: Buffer): Promise<{ generation: string }>;
  get(name: string): Promise<Buffer | null>;
}
export class ObjectExistsError extends Error {}
export class InMemoryObjectStore implements ObjectStore {
  objects = new Map<string, { data: Buffer; generation: string }>(); private gen = 1000; failNextPut = 0; corrupt = new Set<string>();
  async putIfAbsent(name: string, data: Buffer) {
    if (this.failNextPut > 0) { this.failNextPut--; throw new Error('simulated storage outage'); }
    if (this.objects.has(name)) throw new ObjectExistsError(name);
    const generation = String(++this.gen); this.objects.set(name, { data: Buffer.from(data), generation }); return { generation };
  }
  async get(name: string) { const o = this.objects.get(name); if (!o) return null; return this.corrupt.has(name) ? Buffer.concat([o.data, Buffer.from('x')]) : o.data; }
}
export const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');
