// The discover page (007): the layout, the cards and the player, joined to the page's own results call.
import { isDiscoverUrl, readDiscoverContext } from "../host/discover";
import { startDiscover, type DiscoverHandles } from "../discover/wiring";
import { followSettings, type PageModule } from "./pages";

export const discoverPage: PageModule = {
  name: "discover",
  matches: (loc) => isDiscoverUrl(loc),
  async mount(doc, _loc, ctx) {
    const discoverCtx = readDiscoverContext(doc);
    if (!discoverCtx) return false;
    let disc: DiscoverHandles | null = null;
    const mount = (s: { background: boolean }) => { if (!disc) disc = startDiscover(doc, { enabled: true, background: s.background }, discoverCtx, ctx.getURL, { alive: ctx.alive, onDead: () => { ctx.debug("extension context gone; tearing down"); ctx.teardown(); } }); else disc.setBackground(s.background); };
    const unmount = () => { disc?.stop(); disc = null; };
    ctx.cleanups.push(unmount);
    await followSettings(ctx, (s) => { if (s.enabled) mount(s); else unmount(); });
    return true;
  },
};
