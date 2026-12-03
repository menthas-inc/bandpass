// Whom the crawl works for (spec 029), from the Mac, with the operator's key:
//   node ml/crawler/users.mjs                  the users, what the planner holds for each, the names it could not find
//   node ml/crawler/users.mjs add minim        a Bandcamp username, or a fan id
//   node ml/crawler/users.mjs remove minim
import { call, readConfig } from "./upload.mjs";

const [cmd, who] = process.argv.slice(2); const cfg = readConfig();
if (!cfg || (cmd && !(["add", "remove"].includes(cmd) && who))) { console.error(cfg ? "usage: node ml/crawler/users.mjs [add|remove <username or fan id>]" : "no server is set"); process.exit(2); }
const body = cmd ? { ...(/^\d+$/.test(who) ? { fan_id: Number(who) } : { name: who }), ...(cmd === "remove" ? { remove: true } : {}) } : undefined;
const r = await call(cfg, cmd ? "POST" : "GET", "/crawl/users", body);
console.log(r.status === 200 ? JSON.stringify(r.body, null, 1) : `${r.status} ${JSON.stringify(r.body)}`);
