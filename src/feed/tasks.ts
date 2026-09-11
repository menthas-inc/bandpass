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
import { putRelease } from "./releaseCache";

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
      const r = await fetchCollectors(task.tralbumType, task.tralbumId);
      if (!r.ok) return r;
      rememberFans(r.value.fans ?? []);
      if (r.value.thumbs) rememberThumbs(`${task.tralbumType}${task.tralbumId}`, r.value.thumbs);
      await putCollectors(`${task.tralbumType}${task.tralbumId}`, r.value, Date.now(), task.bandId);
      return { ok: true };
    }
  }
}
