// Cut the adapter fixture from the captured feed snapshot: #dash-container and its
// subtree, no scripts, templates, styles or image bytes. Re-run after a re-capture.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "research/feed/feed-snapshot.html");
const out = path.join(root, "src/host/__fixtures__/feed.html");

const html = readFileSync(src, "utf8");
const anchor = html.indexOf('id="dash-container"');
if (anchor < 0) throw new Error("dash-container not found in the snapshot");
const start = html.lastIndexOf("<div", anchor);
const re = /<div\b[^>]*>|<\/div>/g;
re.lastIndex = start;
let depth = 0;
let end = -1;
for (let m; (m = re.exec(html)); ) {
  depth += m[0].startsWith("</") ? -1 : 1;
  if (depth === 0) { end = m.index + m[0].length; break; }
}
if (end < 0) throw new Error("unbalanced dash-container");
let cut = html.slice(start, end);
cut = cut
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
  .replace(/<template\b[^>]*>[\s\S]*?<\/template>/gi, "")
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
  .replace(/\s(src|data-original|srcset)="[^"]*"/g, "")
  // JSON blobs Bandcamp hangs on elements (data-tralbum, data-band, data-embed): they
  // carry stream urls and nothing an adapter reads from the DOM.
  .replace(/\s(data-tralbum|data-band|data-embed|data-blob)="[^"]*"/g, "")
  .replace(/\s[a-zA-Z0-9_-]+="[^"]*streaming_url[^"]*"/g, "")
  .replace(/<!--[\s\S]*?-->/g, "");
// The fan's own username shows in their wishlist link; the fixture carries a placeholder.
const user = cut.match(/bandcamp\.com\/([^/"?#]+)\/wishlist/)?.[1];
if (user) cut = cut.split(user).join("fan");
mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, `<!-- Cut from research/feed/feed-snapshot.html by scripts/make-fixture.mjs. Do not edit.\n     The capture was taken with Bandcamp Enhancement Suite installed (data-bes-preview attributes are its); no selector may depend on them. -->\n${cut}\n`);
console.log(`fixture: ${out} (${cut.length} bytes)`);
