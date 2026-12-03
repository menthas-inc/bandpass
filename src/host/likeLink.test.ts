import { afterEach, describe, expect, it } from "vitest";
import { feedSlug, likeHash, likeHref, readLikeLink } from "./likeLink";

const menubar = (ctx: unknown) => `<menu-bar page-context="${JSON.stringify(ctx).replace(/"/g, "&quot;")}"></menu-bar>`;
const ID = "0123456789abcdef";

describe("More like this links (2026-11-17; 027 A4: the fragment is an id this device wrote, and nothing else)", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("points at the person's own feed, read from the menubar's identity, with the list's id alone in the fragment", () => {
    document.body.innerHTML = menubar({ identity: { fanUsername: "somefan", isLoggedIn: true } });
    const slug = feedSlug(document)!;
    const href = likeHref(slug, ID)!;
    expect(href).toBe(`https://bandcamp.com/somefan/feed#bandpass-like=${ID}`);
    expect(new URL(href).search).toBe("");                                         // nothing about the list reaches Bandcamp
    expect(readLikeLink(new URL(href).hash)).toBe(ID);
    expect(likeHash(ID)).toBe(`#bandpass-like=${ID}`);
  });
  it("falls back to the page data's fan_url; with neither, no feed and no link", () => {
    document.body.innerHTML = `<div id="pagedata" data-blob="${JSON.stringify({ menubar: { fan_url: "https://bandcamp.com/otherfan" } }).replace(/"/g, "&quot;")}"></div>`;
    expect(likeHref(feedSlug(document), ID)).toBe(`https://bandcamp.com/otherfan/feed#bandpass-like=${ID}`);
    document.body.innerHTML = menubar({ identity: { fanUsername: "../evil", isLoggedIn: true } });
    expect(feedSlug(document)).toBeNull(); expect(likeHref(feedSlug(document), ID)).toBeNull();
    document.body.innerHTML = "";
    expect(likeHref(feedSlug(document), ID)).toBeNull();
  });
  it("an id is sixteen lowercase hex and nothing else: a fragment of any other shape reads as none, and no link is built from one", () => {
    const old = `#bandpass-like=${encodeURIComponent(new URLSearchParams({ k: "a42", b: "7", t: "Spiral 2 the Other Side", a: "Maara" }).toString())}`;   // the fragment before 027: a seed's ids and words
    for (const h of ["", "#other", "#bandpass-like=", old, `#bandpass-like=${ID}0`, `#bandpass-like=${ID.slice(1)}`, `#bandpass-like=${ID.toUpperCase()}`, `#bandpass-like=${ID}&t=Title`, `#bandpass-like=${ID}%20`, `#x=1&bandpass-like=${ID}`, "#bandpass-like=a42"]) expect(readLikeLink(h), h).toBeNull();
    for (const id of ["", "a42", `${ID}0`, "Spiral 2 the Other Side", "0123456789abcdeg", `${ID}#t=Title`]) expect(likeHref("somefan", id), id).toBeNull();
    expect(likeHref("../evil", ID)).toBeNull();
  });
  it("BP-6: no title or artist can be put in the address: the two builders take a slug and an id, and what they make holds only those", () => {
    expect(likeHref.length).toBe(2); expect(likeHash.length).toBe(1);
    const href = likeHref("somefan", ID)!;
    expect(href.replace("https://bandcamp.com/somefan/feed#bandpass-like=", "")).toBe(ID);
  });
});
