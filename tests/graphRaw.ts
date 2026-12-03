// Test helper (027 task 0.1): the graph's four stores, written and counted through the database itself, so the listen log's fence outlives the store's own methods for them.
import { GRAPH_DB } from "../src/recommend/graphStore";

const GRAPH = ["fans", "fetches", "items", "follows"] as const;
const openRaw = () => new Promise<IDBDatabase>((resolve, reject) => { const r = indexedDB.open(GRAPH_DB); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
export async function seedGraph(): Promise<void> {
  const db = await openRaw(); const tx = db.transaction([...GRAPH], "readwrite");
  tx.objectStore("fans").put({ fanId: 1, fetchedAt: 1, shared: 1, source: "buyers", items: [] }); tx.objectStore("fetches").put({ fanId: 1, fetchedAt: 1, state: "ok" });
  tx.objectStore("items").put({ key: "a1", type: "a", id: 1 }); tx.objectStore("follows").put({ fanId: 1, ids: [2], fetchedAt: 1 });
  await new Promise<void>((resolve, reject) => { tx.oncomplete = () => resolve(); tx.onerror = () => reject(tx.error); }); db.close();
}
export async function graphCounts(): Promise<number[]> {
  const db = await openRaw(); const tx = db.transaction([...GRAPH]);
  const out = await Promise.all(GRAPH.map((n) => new Promise<number>((resolve, reject) => { const r = tx.objectStore(n).count(); r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); })));
  db.close(); return out;
}

