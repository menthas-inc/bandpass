// The graph store (009): IndexedDB in the extension origin, opened only in the worker and the model
// worker, never in a content script (which sees the host page's databases). Fans, their fetch
// records (which outlive eviction, AC-4), the items they bought as public catalogue fields, and the
// listen log. Every write is one transaction, so a worker death between ticks loses one fan at most
// (BP-8). Registered never-sync as `idb:bandpass-graph` (src/storage/registry.ts). 012 (version 2): the
// follow ids of close fans, an evicted fan's going with it; exploration fans evicted last.
export const GRAPH_DB = "bandpass-graph";
const VERSION = 2;

export interface FanRow { fanId: number; slug?: string; /** The fan's photo id when a list carried it (2026-09-10 night). */ imageId?: number; fetchedAt: number; items: Array<{ key: string; month: number | null }>; shared: number; source: "buyers" | "followed" | "explore" | "opened" | /** 019 */ "like"; total?: number }
export interface FetchRow { fanId: number; fetchedAt: number; state: "ok" | "nodata" }
export interface ItemRow { key: string; type: "a" | "t"; id: number; bandId: number; artId: number; title: string; artist: string; supporters: number; releasedAt?: number; seenAt: number; /** 010: from a band's discography, no buyer list yet. */ source?: "band"; /** 012: the album (an album's own id, a track's album), the label and the genre, when the page said. */ albumId?: number; labelId?: number; labelName?: string; genreId?: number; /** 012: the person's own item, from their collection pages: never an orphan to the sweep. */ own?: true }
/** 012: the fans a close fan follows, ids only (at most a hundred). */
export interface FollowsRow { fanId: number; ids: number[]; fetchedAt: number }
export interface ListenRow { id?: number; key: string; at: number; seconds: number; outcome: "ended" | "skipped"; /** 012: the algorithm whose list the play came from. */ origin?: string; followed?: "wishlist" | "purchase" | "none"; checkedAt?: number; /** 2026-11-20: the track that sounded, its album, its length in seconds. */ track?: number; album?: number; duration?: number }

const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
const done = (tx: IDBTransaction): Promise<void> => new Promise((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error); });
const size = (v: unknown): number => JSON.stringify(v).length;

/** Who goes first: buyers (and 013's opened fans) before exploration fans (their share is bounded by the pass), then fewest shared, then oldest. */
const evictionOrder = (a: FanRow, b: FanRow): number => (a.source === "explore" ? 1 : 0) - (b.source === "explore" ? 1 : 0) || a.shared - b.shared || a.fetchedAt - b.fetchedAt;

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

  async putFan(row: FanRow): Promise<void> {
    const tx = this.tx(["fans", "fetches"], "readwrite");
    tx.objectStore("fans").put(row);
    tx.objectStore("fetches").put({ fanId: row.fanId, fetchedAt: row.fetchedAt, state: "ok" } satisfies FetchRow);
    await done(tx);
  }
  async getFans(ids: number[]): Promise<FanRow[]> {
    const tx = this.tx("fans"); const st = tx.objectStore("fans");
    const rows = await Promise.all(ids.map((id) => req(st.get(id) as IDBRequest<FanRow | undefined>)));
    return rows.filter((r): r is FanRow => !!r);
  }
  async allFans(): Promise<FanRow[]> { return req(this.tx("fans").objectStore("fans").getAll() as IDBRequest<FanRow[]>); }
  async evict(ids: number[]): Promise<void> {
    const tx = this.tx(["fans", "follows"], "readwrite");
    for (const id of ids) { tx.objectStore("fans").delete(id); tx.objectStore("follows").delete(id); }
    await done(tx);
  }
  async putFollows(row: FollowsRow): Promise<void> { const tx = this.tx("follows", "readwrite"); tx.objectStore("follows").put(row); await done(tx); }
  async allFollows(): Promise<FollowsRow[]> { return req(this.tx("follows").objectStore("follows").getAll() as IDBRequest<FollowsRow[]>); }
  async fetchState(fanId: number): Promise<FetchRow | null> { return (await req(this.tx("fetches").objectStore("fetches").get(fanId) as IDBRequest<FetchRow | undefined>)) ?? null; }
  async allFetches(): Promise<FetchRow[]> { return req(this.tx("fetches").objectStore("fetches").getAll() as IDBRequest<FetchRow[]>); }
  async putFetch(fanId: number, fetchedAt: number, state: FetchRow["state"]): Promise<void> {
    const tx = this.tx("fetches", "readwrite"); tx.objectStore("fetches").put({ fanId, fetchedAt, state } satisfies FetchRow); await done(tx);
  }

  /** 012: a write keeps what the row it replaces knew and it does not: the person's own flag, the album, label and genre (a band's discography or another fan's page carries less). */
  async putItems(items: ItemRow[]): Promise<void> {
    const tx = this.tx("items", "readwrite"); const st = tx.objectStore("items");
    const was = await Promise.all(items.map((it) => req(st.get(it.key) as IDBRequest<ItemRow | undefined>)));
    items.forEach((it, i) => {
      const old = was[i];
      st.put(old ? { ...it, ...(old.own || it.own ? { own: true as const } : {}), ...(it.albumId ?? old.albumId ? { albumId: it.albumId ?? old.albumId } : {}), ...(it.labelId ?? old.labelId ? { labelId: it.labelId ?? old.labelId, labelName: it.labelName ?? old.labelName } : {}), ...(it.genreId ?? old.genreId ? { genreId: it.genreId ?? old.genreId } : {}) } : it);
    });
    await done(tx);
  }
  async getItems(keys: string[]): Promise<ItemRow[]> {
    const tx = this.tx("items"); const st = tx.objectStore("items");
    const rows = await Promise.all(keys.map((k) => req(st.get(k) as IDBRequest<ItemRow | undefined>)));
    return rows.filter((r): r is ItemRow => !!r);
  }
  async allItems(): Promise<ItemRow[]> { return req(this.tx("items").objectStore("items").getAll() as IDBRequest<ItemRow[]>); }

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
  async updateListen(row: ListenRow): Promise<void> { const tx = this.tx("listen", "readwrite"); tx.objectStore("listen").put(row); await done(tx); }

  /** A JSON-size estimate of fans and items; the budget is judged against it. */
  async bytes(): Promise<number> {
    const [fans, items] = await Promise.all([this.allFans(), this.allItems()]);
    return fans.reduce((n, f) => n + size(f), 0) + items.reduce((n, i) => n + size(i), 0);
  }
  /** Over the budget: whole fans go, lowest `shared` first then oldest, each with the items only it referenced, down to 80 percent; then any item nobody references. Returns the evicted fan ids. */
  async sweep(budgetBytes: number): Promise<number[]> {
    const target = budgetBytes * 0.8;
    const fans = await this.allFans();
    const items = await this.allItems();
    const refs = new Map<string, number>();
    for (const f of fans) for (const it of f.items) refs.set(it.key, (refs.get(it.key) ?? 0) + 1);
    const itemSize = new Map(items.map((i) => [i.key, size(i)]));
    const ownKeys = new Set(items.filter((i) => i.own).map((i) => i.key));
    let total = fans.reduce((n, f) => n + size(f), 0) + items.reduce((n, i) => n + size(i), 0);
    const order = fans.slice().sort(evictionOrder);
    const gone: number[] = []; const dropItems = new Set<string>();
    if (total > budgetBytes) {
      for (const f of order) {
        if (total <= target) break;
        gone.push(f.fanId); total -= size(f);
        for (const it of f.items) { const n = (refs.get(it.key) ?? 1) - 1; refs.set(it.key, n); if (n <= 0 && itemSize.has(it.key) && !ownKeys.has(it.key)) { dropItems.add(it.key); total -= itemSize.get(it.key)!; } }
      }
    }
    for (const i of items) if (!refs.get(i.key) && !i.own) dropItems.add(i.key);
    if (gone.length || dropItems.size) {
      const tx = this.tx(["fans", "items", "follows"], "readwrite");
      for (const id of gone) { tx.objectStore("fans").delete(id); tx.objectStore("follows").delete(id); }
      for (const k of dropItems) tx.objectStore("items").delete(k);
      await done(tx);
    }
    return gone;
  }
  /** The Exploration level's cap (AC-3): fans beyond it go, lowest `shared` first then oldest, with the items only they referenced. Returns the evicted ids. */
  async capFans(cap: number): Promise<number[]> {
    const fans = await this.allFans();
    if (fans.length <= cap) return [];
    const order = fans.slice().sort(evictionOrder);
    const gone = order.slice(0, fans.length - cap).map((f) => f.fanId);
    await this.evict(gone);
    await this.sweep(Number.POSITIVE_INFINITY);
    return gone;
  }
  async counts(): Promise<{ fans: number; items: number }> {
    const tx = this.tx(["fans", "items"]);
    const [fans, items] = await Promise.all([req(tx.objectStore("fans").count()), req(tx.objectStore("items").count())]);
    return { fans, items };
  }
  /** Forget (AC-5): every store emptied. */
  async forget(): Promise<void> {
    const tx = this.tx(["fans", "fetches", "items", "listen", "follows"], "readwrite");
    for (const s of ["fans", "fetches", "items", "listen", "follows"]) tx.objectStore(s).clear();
    await done(tx);
  }
  /** 027 AC-3: the graph's four kinds of record emptied in one transaction; the listen log is not named and not touched. */
  async clearGraph(): Promise<void> {
    const tx = this.tx(["fans", "fetches", "items", "follows"], "readwrite");
    for (const s of ["fans", "fetches", "items", "follows"]) tx.objectStore(s).clear();
    await done(tx);
  }
  close(): void { this.db.close(); }
}
