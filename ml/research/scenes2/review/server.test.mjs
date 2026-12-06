// The review page's local server (scenes round, task 6). Run: node --test ml/research/scenes2/review/server.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createReview } from "./server.mjs";

const SET = {
  name: "c-arm1-recognise", title: "Arm 1: your ten", minutes: 8,
  nodes: [
    { id: 41, ask: "recognise", names: ["dub techno", "basic channel"], items: [{ key: "a1", title: "One", artist: "A", art: 11, url: "https://x.bandcamp.com/album/one" }, { key: "a2", title: "Two", artist: "B", art: 12, url: "https://y.bandcamp.com/album/two" }] },
    { id: 7, ask: "intrusion", names: ["free jazz"], items: [{ key: "a3", title: "Three", artist: "C", art: 13, url: "https://z.bandcamp.com/album/three" }] },
  ],
};

async function serve(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "review-"));
  fs.writeFileSync(path.join(dir, `${SET.name}.json`), JSON.stringify(SET));
  const srv = createReview(dir).listen(0, "127.0.0.1");
  await new Promise((r) => srv.once("listening", r));
  t.after(() => srv.close());
  const base = `http://127.0.0.1:${srv.address().port}`;
  const post = (p, body, headers = {}) => fetch(base + p, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { dir, base, post };
}

test("a set is listed and served with what was answered and where to resume", async (t) => {
  const { base } = await serve(t);
  const sets = await (await fetch(`${base}/review/api/sets`)).json();
  assert.deepEqual(sets, [{ name: SET.name, title: SET.title, minutes: 8, nodes: 2, done: 0 }]);
  const one = await (await fetch(`${base}/review/api/sets/${SET.name}`)).json();
  assert.deepEqual(one.set, SET);
  assert.deepEqual(one.answers, {});
  assert.equal(one.next, 0);
});

test("an answer is appended as given; a node answered moves the resume point; the last answer wins", async (t) => {
  const { dir, base, post } = await serve(t);
  assert.equal((await post(`/review/api/sets/${SET.name}/answers`, { target: "item:41:a2", answer: "no" })).status, 200);
  assert.equal((await post(`/review/api/sets/${SET.name}/answers`, { target: "node:41", answer: "partly", name: "dub, the cold kind" })).status, 200);
  assert.equal((await post(`/review/api/sets/${SET.name}/answers`, { target: "node:41", answer: "yes" })).status, 200);
  const lines = fs.readFileSync(path.join(dir, `${SET.name}.answers.jsonl`), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.equal(lines.length, 3);
  assert.deepEqual({ ...lines[1], at: 0 }, { at: 0, set: SET.name, target: "node:41", answer: "partly", name: "dub, the cold kind" });
  assert.equal(typeof lines[0].at, "number");
  const one = await (await fetch(`${base}/review/api/sets/${SET.name}`)).json();
  assert.equal(one.answers["node:41"].answer, "yes");
  assert.equal(one.answers["item:41:a2"].answer, "no");
  assert.equal(one.next, 1);
  const sets = await (await fetch(`${base}/review/api/sets`)).json();
  assert.equal(sets[0].done, 1);
});

test("refused: another site's page, an unknown set, a target or an answer out of shape", async (t) => {
  const { dir, base, post } = await serve(t);
  const p = `/review/api/sets/${SET.name}/answers`;
  assert.equal((await post(p, { target: "node:41", answer: "yes" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await post("/review/api/sets/nope/answers", { target: "node:41", answer: "yes" })).status, 404);
  assert.equal((await fetch(`${base}/review/api/sets/..%2Fetc`)).status, 404);
  assert.equal((await post(p, { target: "node:41; rm", answer: "yes" })).status, 400);
  assert.equal((await post(p, { target: "node:41", answer: "x".repeat(400) })).status, 400);
  assert.equal(fs.existsSync(path.join(dir, `${SET.name}.answers.jsonl`)), false);
});

test("a node seen twice (a recognise and an intrusion screen) has a letter before its number", async (t) => {
  const { post } = await serve(t);
  const p = `/review/api/sets/${SET.name}/answers`;
  assert.equal((await post(p, { target: "node:i1187", answer: "a63124430" })).status, 200);
  assert.equal((await post(p, { target: "item:r1187:a63124430", answer: "yes" })).status, 200);
  assert.equal((await post(p, { target: "node:ri1187", answer: "yes" })).status, 400);
});

test("the page itself is served", async (t) => {
  const { base } = await serve(t);
  const r = await fetch(`${base}/review/`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /text\/html/);
  assert.match(await r.text(), /<title>Scenes review<\/title>/);
});
