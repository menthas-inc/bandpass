// 011 A2-A4: the band page adapter against the fixtures cut from research/band/.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { extrasMountPoint, findMusicGrid, gridCards, interceptBandPlay, isBandHost, observeGrid, playingTrackOf, readTralbumPage, treatBandCard } from "./bandpage";

const fx = (f: string) => readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__", f), "utf8");
const ORIGIN = "https://robsoulrecordings.bandcamp.com";
function mountGrid(): HTMLElement { document.body.innerHTML = fx("bandpage.html"); return findMusicGrid(document)!; }
function albumDoc(edit?: (html: string) => string): Document { const html = fx("bandpage-album.html"); return new DOMParser().parseFromString(edit ? edit(html) : html, "text/html"); }

describe("band page adapter (011 A2)", () => {
  afterEach(() => { document.body.innerHTML = ""; });

  it("knows a band's own subdomain and nothing else", () => {
    expect(isBandHost(new URL("https://jialing.bandcamp.com/"))).toBe(true);
    expect(isBandHost(new URL("https://jialing.bandcamp.com/music"))).toBe(true);
    expect(isBandHost(new URL("https://jialing.bandcamp.com/album/formosa"))).toBe(true);
    for (const href of ["https://bandcamp.com/discover", "https://a.b.bandcamp.com/music", "http://jialing.bandcamp.com/music", "https://jialing.bandcamp.com:8443/music", "https://music.someband.com/", "https://jialing.bandcamp.com.evil.test/"]) expect(isBandHost(new URL(href)), href).toBe(false);
  });
  it("reads the grid's cards: both ids, album or track, shown; the art id from the lazy image's pending source", () => {
    const grid = mountGrid();
    const cards = gridCards(grid, ORIGIN);
    expect(cards.map((c) => c.key)).toEqual(["a1428626305", "t1203017367", "a3301830414"]);
    const [label, track, album] = cards;
    expect(label).toMatchObject({ type: "a", tralbumId: 1428626305, bandId: 3172996493, artId: 3757001104, title: "Some Too Suspect - Excusas", itemUrl: `${ORIGIN}/album/some-too-suspect-excusas-2` });
    expect(label!.artist).toMatch(/^Excusas, some too suspec/);
    expect(track).toMatchObject({ type: "t", tralbumId: 1203017367, bandId: 3850193321, artId: 1736611545, title: "what it is (BIG J's flip)", artist: "Doechii", itemUrl: `${ORIGIN}/track/what-it-is-big-js-flip` });
    expect(album).toMatchObject({ artist: "", title: "WHISTLE TIP", artId: 1690507626 });
    expect(label!.art?.matches("div.art")).toBe(true);
    expect(label!.header.matches("p.title")).toBe(true);
  });
  it("leaves the hidden featured duplicate, a card without a band id and a package alone", () => {
    const grid = mountGrid();
    const keys = gridCards(grid, ORIGIN).map((c) => c.key);
    expect(keys).not.toContain("a4166876003");
    expect(keys).not.toContain("a55");
    expect(keys.some((k) => k.endsWith("66"))).toBe(false);
  });
  it("refuses an id that is not a plain integer, and a link that is not the release's page", () => {
    const grid = mountGrid();
    const li = grid.querySelector<HTMLElement>('li[data-item-id="album-3301830414"]')!;
    li.setAttribute("data-band-id", "38501x");
    expect(gridCards(grid, ORIGIN).map((c) => c.key)).not.toContain("a3301830414");
    li.setAttribute("data-band-id", "3850193321");
    li.querySelector("a")!.setAttribute("href", "javascript:alert(1)");
    expect(gridCards(grid, ORIGIN).find((c) => c.key === "a3301830414")?.itemUrl).toBeNull();
  });
  it("mounts the extras inside the card after its link; treats the art's position and restores it exactly", () => {
    const grid = mountGrid();
    const card = gridCards(grid, ORIGIN)[0]!;
    const at = extrasMountPoint(card);
    expect(at.parent).toBe(card.li);
    expect(at.before).toBeNull();
    card.art!.setAttribute("style", "color: red;");
    treatBandCard(card, true);
    expect(card.art!.style.position).toBe("relative");
    treatBandCard(card, false);
    expect(card.art!.getAttribute("style")).toBe("color: red;");
    card.art!.removeAttribute("style");
    treatBandCard(card, true); treatBandCard(card, false);
    expect(card.art!.hasAttribute("style")).toBe(false);
  });
});

describe("the art press (011 A3)", () => {
  afterEach(() => { document.body.innerHTML = ""; });
  const press = (el: Element, init: MouseEventInit = {}) => { const e = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ...init }); el.dispatchEvent(e); return e; };

  it("a plain primary press on a treated card's art plays it and does not navigate", () => {
    const grid = mountGrid();
    const played: string[] = [];
    const stop = interceptBandPlay(grid, (c) => played.push(c.key), { trusted: () => true, origin: ORIGIN });
    const e = press(grid.querySelector('li[data-item-id="album-3301830414"] div.art img')!);
    expect(played).toEqual(["a3301830414"]);
    expect(e.defaultPrevented).toBe(true);
    stop();
    const after = press(grid.querySelector('li[data-item-id="album-3301830414"] div.art img')!);
    expect(after.defaultPrevented).toBe(false);
    expect(played.length).toBe(1);
  });
  it("a modified, middle or untrusted press, a press on the title, and a press on an untreated card go to Bandcamp", () => {
    const grid = mountGrid();
    const played: string[] = [];
    let trusted = true;
    interceptBandPlay(grid, (c) => played.push(c.key), { trusted: () => trusted, origin: ORIGIN });
    const art = grid.querySelector('li[data-item-id="album-3301830414"] div.art')!;
    for (const init of [{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }]) expect(press(art, init).defaultPrevented).toBe(false);
    expect(press(grid.querySelector('li[data-item-id="album-3301830414"] p.title')!).defaultPrevented).toBe(false);
    expect(press(grid.querySelector('li[data-item-id="album-55"] div.art')!).defaultPrevented).toBe(false);
    expect(press(grid.querySelector('li[data-item-id="album-4166876003"] div.art')!).defaultPrevented).toBe(false);
    trusted = false;
    expect(press(art).defaultPrevented).toBe(false);
    expect(played).toEqual([]);
  });
  it("a press inside Bandpass's own host on the art is left to that host", () => {
    const grid = mountGrid();
    const played: string[] = [];
    interceptBandPlay(grid, (c) => played.push(c.key), { trusted: () => true, origin: ORIGIN });
    const host = document.createElement("div"); host.setAttribute("data-bandpass", "wl-art");
    grid.querySelector('li[data-item-id="album-3301830414"] div.art')!.append(host);
    expect(press(host).defaultPrevented).toBe(false);
    expect(played).toEqual([]);
  });
  it("tells the caller when the page adds cards, once per burst", async () => {
    vi.useFakeTimers();
    const grid = mountGrid();
    const cb = vi.fn();
    const stop = observeGrid(grid, cb, 50);
    grid.insertAdjacentHTML("beforeend", '<li data-item-id="album-7" data-band-id="8" class="music-grid-item square"><a href="/album/x"><div class="art"></div><p class="title">X</p></a></li>');
    grid.insertAdjacentHTML("beforeend", '<li data-item-id="album-9" data-band-id="8" class="music-grid-item square"><a href="/album/y"><div class="art"></div><p class="title">Y</p></a></li>');
    await vi.advanceTimersByTimeAsync(60);
    expect(cb).toHaveBeenCalledTimes(1);
    stop();
    vi.useRealTimers();
  });
});

describe("the album page's release data (011 A4)", () => {
  it("projects the release's key and its tracks by number, and nothing else", () => {
    const page = readTralbumPage(albumDoc())!;
    expect(page.key).toBe("a2103265278");
    expect(page.albumKey).toBeUndefined();
    expect([...page.tracks.entries()]).toEqual([[1, 1811419018], [2, 1245141080], [3, 997430117], [4, 2835855981]]);
    expect(Object.keys(page).sort()).toEqual(["key", "tracks"]);
    expect(JSON.stringify([...page.tracks])).not.toMatch(/REDACTED|mp3|Track/);
  });
  it("a track page answers its own key and its album's", () => {
    const doc = albumDoc((h) => h.replace("&quot;type&quot;: &quot;album&quot;", "&quot;type&quot;: &quot;track&quot;, &quot;album_id&quot;: 2103265278").replace("&quot;id&quot;: 2103265278, &quot;type&quot;", "&quot;id&quot;: 1811419018, &quot;type&quot;"));
    const page = readTralbumPage(doc)!;
    expect(page.key).toBe("t1811419018");
    expect(page.albumKey).toBe("a2103265278");
  });
  it("answers null for a missing, unparseable or odd release", () => {
    expect(readTralbumPage(albumDoc((h) => h.replace("data-tralbum=", "data-other=")))).toBeNull();
    expect(readTralbumPage(albumDoc((h) => h.replace(/data-tralbum="[^"]*"/, 'data-tralbum="{nope"')))).toBeNull();
    expect(readTralbumPage(albumDoc((h) => h.replace("&quot;type&quot;: &quot;album&quot;", "&quot;type&quot;: &quot;merch&quot;")))).toBeNull();
  });
  it("the playing track is the current row's number mapped through the release; a track page is its own track; nothing when no row is current", () => {
    const doc = albumDoc();
    const page = readTralbumPage(doc)!;
    expect(playingTrackOf(doc, page)).toBe("t1245141080");
    doc.querySelector("tr.current_track")!.setAttribute("rel", "tracknum=9");
    expect(playingTrackOf(doc, page)).toBeNull();
    doc.querySelector("tr.current_track")!.classList.remove("current_track");
    expect(playingTrackOf(doc, page)).toBeNull();
    expect(playingTrackOf(doc, { key: "t5", albumKey: "a6", tracks: new Map([[1, 5]]) })).toBe("t5");
  });
});
