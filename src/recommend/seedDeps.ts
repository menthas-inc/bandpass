// What Like this's seed read (likeRead.ts) is built from in a tab: the buyer lists and their store, the band store
// and the discography call under its daily cap, and the scheduler's state. These were the collection pass's own
// parts (009); the pass, its driver and its graph are gone (027), and this is what the thin-seed read still needs.
import { fetchBandDetails } from "../host/band";
import { allBandRecords, storeBand } from "./bandStore";
import { getCollectorsMany, putCollectorsPage } from "../feed/collectorsStore";
import { rememberFans } from "../feed/fanDirectory";
import { fetchCollectors } from "../host/supporters";
import { nextRunAt, bandCallsToday, recordBandCall } from "../scheduler/queue";
import { readState, updateState } from "../scheduler/store";
import type { LikeReadDeps } from "./likeRead";
import { recordRateLimit } from "./stores";

/** The real buyer-list, band and scheduler parts of a seed read; the caller adds the fan, the lease and the release cache's album lookup. */
export function seedReadDeps(o: { signal: AbortSignal }): Pick<LikeReadDeps, "signal" | "now" | "collectors" | "fetchBand" | "bands" | "scheduler" | "onRateLimit"> {
  let bandPuts = 0;
  const now = () => Date.now();
  return {
    signal: o.signal, now,
    collectors: {
      getMany: (keys) => getCollectorsMany(keys),
      fetch: async (key, bandId) => {
        const type = key[0] as "a" | "t"; const id = Number(key.slice(1));
        const r = await fetchCollectors(type, id, { pageCap: 1 });
        if (r.ok) { rememberFans(r.value.fans ?? []); await putCollectorsPage(key, r.value, now(), bandId); }
        return r;
      },
    },
    fetchBand: (bandId) => fetchBandDetails(bandId, now()),
    // The sweep reads the whole band store: every twenty-fifth put, not every one (host-page review 2026-09-15); the first put sweeps.
    bands: { all: () => allBandRecords(now()), put: (b) => storeBand(b, now(), { sweep: bandPuts++ % 25 === 0 }) },
    scheduler: {
      bandCallsToday: async () => bandCallsToday(await readState(), now()),
      recordBandCall: async () => { await updateState((s) => recordBandCall(s, now())); },
      nextRunAt: async () => nextRunAt(await readState(), now()),
    },
    onRateLimit: (ev) => recordRateLimit(ev),
  };
}
