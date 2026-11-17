import { afterEach, describe, expect, it } from "vitest";
import { likeHref, readLikeLink } from "./likeLink";

const menubar = (ctx: unknown) => `<menu-bar page-context="${JSON.stringify(ctx).replace(/"/g, "&quot;")}"></menu-bar>`;

describe("More like this links (2026-11-17)", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  const seed = { key: "a42", bandId: 7, title: "Spiral 2 the Other Side", artist: "Maara & co" };

  it("points at the person's own feed with the seed in the fragment, read from the menubar's identity, and reads back as a release seed", () => {
    document.body.innerHTML = menubar({ identity: { fanUsername: "somefan", isLoggedIn: true } });
    const href = likeHref(document, seed)!;
    expect(href.startsWith("https://bandcamp.com/somefan/feed#bandpass-like=")).toBe(true);
    expect(new URL(href).search).toBe(""); // nothing about the seed reaches the server
    expect(readLikeLink(new URL(href).hash)).toEqual({ kind: "release", ...seed });
  });
  it("falls back to the page data's fan_url; with neither, no link", () => {
    document.body.innerHTML = `<div id="pagedata" data-blob="${JSON.stringify({ menubar: { fan_url: "https://bandcamp.com/otherfan" } }).replace(/"/g, "&quot;")}"></div>`;
    expect(likeHref(document, seed)!.startsWith("https://bandcamp.com/otherfan/feed#")).toBe(true);
    document.body.innerHTML = menubar({ identity: { fanUsername: "../evil", isLoggedIn: true } });
    expect(likeHref(document, seed)).toBeNull();
    document.body.innerHTML = "";
    expect(likeHref(document, seed)).toBeNull();
  });
  it("refuses a fragment that is not a well-formed release seed", () => {
    for (const h of ["", "#other", "#bandpass-like=", "#bandpass-like=k%3Db1%26b%3D7", "#bandpass-like=k%3Da1%26b%3D-3%26t%3Dx%26a%3Dy", `#bandpass-like=k%3Da1%26b%3D7%26t%3D${"x".repeat(600)}%26a%3Dy`]) expect(readLikeLink(h)).toBeNull();
  });
});
