// Display names for the rail's "Who bought" list, by fan id. Name only: no
// username, no image id (003 AC-6). Local only, capped, oldest writes out first.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SCHEDULER } from "../scheduler/config";

const Schema = z.object({ writtenAt: z.number(), names: z.record(z.string(), z.string()), order: z.array(z.string()) });
const key = (fanId: number) => `fans:${fanId}`;

export async function readFans(fanId: number): Promise<Record<number, string>> {
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Schema.safeParse(raw[key(fanId)]);
    if (!p.success) return {};
    const out: Record<number, string> = {};
    for (const [id, name] of Object.entries(p.data.names)) out[Number(id)] = name;
    return out;
  } catch { return {}; }
}

export async function rememberFans(fanId: number, names: Record<number, string>, now = Date.now()): Promise<void> {
  let current: z.infer<typeof Schema> = { writtenAt: now, names: {}, order: [] };
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Schema.safeParse(raw[key(fanId)]);
    if (p.success) current = p.data;
  } catch { /* start fresh */ }
  const merged = { ...current.names };
  const order = current.order.filter((id) => !(id in names));
  for (const [id, name] of Object.entries(names)) { if (name) { merged[id] = name; order.push(id); } }
  while (order.length > SCHEDULER.fansCap) { const drop = order.shift()!; delete merged[drop]; }
  await browser.storage.local.set({ [key(fanId)]: { writtenAt: now, names: merged, order } });
}
