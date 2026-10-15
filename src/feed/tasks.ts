// The background runners, one per task kind. Each fetches through its adapter and
// writes its cache; nothing else (BP-6: the adapters already dropped what must not
// be kept).
import { fetchRelease } from "../host/release";
import { fetchCollectors } from "../host/supporters";
import type { Failure } from "../host/http";
import type { Task } from "../scheduler/queue";
import { putCollectors } from "./collectorsStore";
import { rememberFans } from "./fanDirectory";
import { rememberThumbs } from "./supportersPreview";
import { getRelease, putRelease } from "./releaseCache";

export type TaskResult = { ok: true } | { ok: false; failure: Failure };

export async function runTask(task: Task): Promise<TaskResult> {
  switch (task.kind) {
    case "release": {
      const r = await fetchRelease(task.tralbumType, task.tralbumId, task.bandId);
      if (!r.ok) return r;
      await putRelease(r.value);
      return { ok: true };
    }
    case "collectors": {
      const r = await fetchCollectors(task.tralbumType, task.tralbumId, task.pages === 1 ? { pageCap: 1 } : {});
      if (!r.ok) return r;
      rememberFans(r.value.fans ?? []);
      if (r.value.thumbs) rememberThumbs(`${task.tralbumType}${task.tralbumId}`, r.value.thumbs);
      // The release date the cache knows (an album's release task usually lands first) shortens a young release's list to seven days (tweak 2026-09-14).
      const rel = await getRelease(`${task.tralbumType}${task.tralbumId}`).catch(() => null);
      await putCollectors(`${task.tralbumType}${task.tralbumId}`, r.value, Date.now(), task.bandId, rel && rel.releaseDate > 0 ? rel.releaseDate * 1000 : undefined);
      return { ok: true };
    }
  }
}
