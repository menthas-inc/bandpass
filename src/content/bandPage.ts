// A band's or a label's own page on its Bandcamp subdomain (011): the grid's cards, the player and the cart.
// Mounts only where the discography grid is; an album or track page falls through to the watcher.
import { findMusicGrid, isBandHost } from "../host/bandpage";
import { loadScenes } from "../research/scenes";
import { readLoggedInFanId } from "../host/pagedata";
import { startBandPage, type BandPageHandles } from "../band/wiring";
import { followSettings, type PageModule } from "./pages";

export const bandPage: PageModule = {
  name: "band",
  matches: (loc) => isBandHost(loc),
  async mount(doc, loc, ctx) {
    if (!findMusicGrid(doc)) return false;
    const fanId = readLoggedInFanId(doc);
    if (!fanId) return false;
    const origin = `https://${loc.hostname}`;
    let band: BandPageHandles | null = null;
    const mount = (s: { background: boolean }) => { if (!band) band = startBandPage(doc, { enabled: true, background: s.background }, { fanId, origin }, ctx.getURL, { alive: ctx.alive, onDead: () => { ctx.debug("extension context gone; tearing down"); ctx.teardown(); }, ...(import.meta.env.DEV ? { scenes: () => loadScenes() } : {}) }); else band.setBackground(s.background); };
    const unmount = () => { band?.stop(); band = null; };
    ctx.cleanups.push(unmount);
    await followSettings(ctx, (s) => { if (s.enabled) mount(s); else unmount(); });
    return true;
  },
};
