// The worker's entry (spec 024), bundled into one file by `pnpm build:worker`: the loop (worker.mjs) wired to the host
// adapter's mapping, the server's strip and guard, and a real Chrome.
//   QUEUE        https://<the server>   or   unix:<socket> for the trial (the Mac's service behind trial-door.mjs, through a tunnel)
//   KEY_FILE     a file holding the worker's key (https only); never a variable or an argument, which other users of a shared host can read
//   PROFILE_DIR  the one logged-out profile, kept across restarts
import fs from "node:fs";
import { answerOf, researchRequest } from "../../../src/host/research.ts";
import { GUARD, strip } from "../../../server/guard.mjs";
import { trim } from "../../../server/queue.mjs";
import { client, launch, serve, session } from "./worker.mjs";

export { researchRequest };   // worker.test.mjs holds the bundle to the adapter's fixture

async function main(env) {
  // In the container this is process 1, which ignores a signal it has no handler for: a stop would wait ten seconds for the kill.
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));
  const unix = env.QUEUE.startsWith("unix:");
  const ask = client(env.QUEUE, unix ? undefined : fs.readFileSync(env.KEY_FILE, "utf8").trim());
  const { default: puppeteer } = await import("puppeteer");   // in the container's image, not in this repo
  const browser = await launch(puppeteer, env.PROFILE_DIR);
  console.log(`worker: started, ${await browser.version()}, queue ${unix ? "over a socket" : "over https"}`);
  const end = await serve({ ask, call: session(browser), toRequest: researchRequest, toAnswer: answerOf, strip: (endpoint, b) => strip(endpoint, b, { keepPrivate: true }), trim, guard: GUARD, prefix: unix ? "/api" : "/crawl", ownClock: unix });
  console.log(`worker: stopping: ${end}`);
  await browser.close();
  process.exit(1);
}

if (process.env.QUEUE) main(process.env).catch((e) => { console.error(`worker: ${String(e?.message ?? e).slice(0, 200)}`); process.exit(1); });
