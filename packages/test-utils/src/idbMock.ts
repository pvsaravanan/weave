/** In-memory stand-in for idb-keyval. Survives vi.resetModules() (simulated reloads). */
const g = globalThis as unknown as { __weaveIdb?: Map<string, unknown>; __weaveIdbWrites?: string[] };
export const idb = (g.__weaveIdb ??= new Map<string, unknown>());
/** keys written by setMany / set since the last reset */
export const writes = (g.__weaveIdbWrites ??= []);
const clone = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));

export const idbMock = {
  get: async (k: string) => clone(idb.get(k)),
  set: async (k: string, v: unknown) => {
    writes.push(k);
    idb.set(k, clone(v));
  },
  del: async (k: string) => void idb.delete(k),
  keys: async () => [...idb.keys()],
  getMany: async (ks: string[]) => ks.map((k) => clone(idb.get(k))),
  setMany: async (entries: [string, unknown][]) => {
    for (const [k, v] of entries) {
      writes.push(k);
      idb.set(k, clone(v));
    }
  },
  delMany: async (ks: string[]) => ks.forEach((k) => idb.delete(k)),
};
