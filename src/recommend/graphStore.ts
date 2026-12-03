// The listen log's database (009; 027: the graph left it). IndexedDB in the extension origin, opened only in the worker and
// the extension's own pages, never in a content script (which sees the host page's databases). It was the graph's
// database and keeps its name, its version and the graph's four stores, empty and unread since 027 (a version bump is a
// one-way door for an older unpacked build, and an empty store costs nothing). Registered never-sync as
// `idb:bandpass-graph` (src/storage/registry.ts).
export const GRAPH_DB = "bandpass-graph";
const VERSION = 2;

export interface ListenRow { id?: number; key: string; at: number; seconds: number; outcome: "ended" | "skipped"; /** 012: the algorithm whose list the play came from. */ origin?: string; followed?: "wishlist" | "purchase" | "none"; checkedAt?: number; /** 2026-11-20: the track that sounded, its album, its length in seconds. */ track?: number; album?: number; duration?: number }

const GRAPH = ["fans", "fetches", "items", "follows"] as const;
const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const done = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
const size = (v: unknown): number => JSON.stringify(v).length;

export class GraphStore {
  private constructor(private db: IDBDatabase) {}

  static open(): Promise<GraphStore> {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(GRAPH_DB, VERSION);
      r.onupgradeneeded = (e) => {
        const db = r.result;
        if (e.oldVersion < 1) {
          const fans = db.createObjectStore("fans", { keyPath: "fanId" });
          fans.createIndex("shared", "shared"); fans.createIndex("fetchedAt", "fetchedAt");
          db.createObjectStore("fetches", { keyPath: "fanId" });
          db.createObjectStore("items", { keyPath: "key" });
          const listen = db.createObjectStore("listen", { keyPath: "id", autoIncrement: true });
          listen.createIndex("at", "at");
        }
        if (e.oldVersion < 2) db.createObjectStore("follows", { keyPath: "fanId" });
      };
      r.onsuccess = () => resolve(new GraphStore(r.result));
      r.onerror = () => reject(r.error);
    });
  }

  private tx(stores: string | string[], mode: IDBTransactionMode = "readonly"): IDBTransaction { return this.db.transaction(stores, mode); }

  /** Appends a play; then drops rows older than `maxAgeMs` before it and the oldest beyond `cap`. */
  async putListen(row: ListenRow, o: { cap: number; maxAgeMs: number }): Promise<void> {
    const tx = this.tx("listen", "readwrite"); const st = tx.objectStore("listen");
    st.add(row);
    const idx = st.index("at");
    const old = await req(idx.getAllKeys(IDBKeyRange.upperBound(row.at - o.maxAgeMs, true)));
    for (const k of old) st.delete(k);
    const keys = await req(idx.getAllKeys());
    const live = keys.filter((k) => !old.includes(k));
    for (const k of live.slice(0, Math.max(0, live.length - o.cap))) st.delete(k);
    await done(tx);
  }
  async listens(since: number): Promise<ListenRow[]> {
    return req(this.tx("listen").objectStore("listen").index("at").getAll(IDBKeyRange.lowerBound(since)) as IDBRequest<ListenRow[]>);
  }

  /** A JSON-size estimate of the listen log, for Forget's confirmation line. */
  async bytes(): Promise<number> { return (await this.listens(0)).reduce((n, r) => n + size(r), 0); }
  /** Forget (AC-5): every store emptied. */
  async forget(): Promise<void> {
    const tx = this.tx([...GRAPH, "listen"], "readwrite");
    for (const s of [...GRAPH, "listen"]) tx.objectStore(s).clear();
    await done(tx);
  }
  /** 027 AC-3: the graph's four kinds of record emptied in one transaction; the listen log is not named and not touched. */
  async clearGraph(): Promise<void> {
    const tx = this.tx([...GRAPH], "readwrite");
    for (const s of GRAPH) tx.objectStore(s).clear();
    await done(tx);
  }
  close(): void { this.db.close(); }
}
