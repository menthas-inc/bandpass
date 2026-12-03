// The worker's entry (spec 024), bundled into one file by `pnpm build:worker`: the loop (worker.mjs) wired to the host
// adapter's mapping, the server's strip and guard, and a real Chrome.
//   QUEUE        https://<the server>   or   unix:<socket> for the trial (the Mac's service behind trial-door.mjs, through a tunnel)
//   KEY_FILE     a file holding the worker's key (https only); never a variable or an argument, which other users of a shared host can read
//   PROFILE_DIR  the one logged-out profile, kept across restarts
//   CHROME       on the slot: the loopback address of a Chrome running in a container of its own (ROLE=chrome there)
//   ROLE=chrome  that other container: it starts Chrome and nothing else; it is given no queue and no key
import fs from "node:fs";
import { answerOf, researchRequest } from "../../../src/host/research.ts";
import { GUARD, strip } from "../../../server/guard.mjs";
import { trim } from "../../../server/queue.mjs";
import { browserFor, client, host, serve, session } from "./worker.mjs";

export { researchRequest };   // worker.test.mjs holds the bundle to the adapter's fixture

/** Chrome's own container: the browser, until it goes away. */
async function chrome(env) {
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));
  const { default: puppeteer } = await import("puppeteer");
  const browser = await host(puppeteer, env.PROFILE_DIR);
  console.log(`chrome: started, ${await browser.version()}`);
  await new Promise((gone) => browser.on("disconnected", gone));
  console.log("chrome: the browser went away"); process.exit(1);
}

async function main(env) {
  // In the container this is process 1, which ignores a signal it has no handler for: a stop would wait ten seconds for the kill.
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => process.exit(0));
  const unix = env.QUEUE.startsWith("unix:");
  const ask = client(env.QUEUE, unix ? undefined : fs.readFileSync(env.KEY_FILE, "utf8").trim());
  const { default: puppeteer } = await import("puppeteer");   // in the container's image, not in this repo
  const browser = await browserFor(puppeteer, env);
  // A browser in another container that goes away takes the worker with it: whatever started the two starts them again.
  browser.on("disconnected", () => { console.log("worker: the browser went away"); process.exit(1); });
  console.log(`worker: started, ${await browser.version()}${env.CHROME ? " in its own container" : ""}, queue ${unix ? "over a socket" : "over https"}`);
  const end = await serve({ ask, call: session(browser), toRequest: researchRequest, toAnswer: answerOf, strip: (endpoint, b) => strip(endpoint, b, { keepPrivate: true }), trim, guard: GUARD, prefix: unix ? "/api" : "/crawl", ownClock: unix });
  console.log(`worker: stopping: ${end}`);
  await browser.close();
  process.exit(1);
}

if (process.env.ROLE === "chrome") chrome(process.env).catch((e) => { console.error(`chrome: ${String(e?.message ?? e).slice(0, 200)}`); process.exit(1); });
else if (process.env.QUEUE) main(process.env).catch((e) => { console.error(`worker: ${String(e?.message ?? e).slice(0, 200)}`); process.exit(1); });
