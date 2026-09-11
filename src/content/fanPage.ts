// The person's own fan page (005): the wishlist and collection grids get the toolbar, the cards and the player.
import { isFanPageUrl, readFanPageData } from "../host/fanpage";
import { startFanPage, type FanPageHandles } from "../wishlist/wiring";
import { followSettings, type PageModule } from "./pages";

export const fanPage: PageModule = {
  name: "fan",
  matches: (loc) => isFanPageUrl(loc),
  async mount(doc, _loc, ctx) {
    const fanData = readFanPageData(doc);
    if (!fanData) return false;
    let fan: FanPageHandles | null = null;
    const mount = (s: { background: boolean }) => { if (!fan) fan = startFanPage(doc, { enabled: true, background: s.background }, fanData, ctx.getURL, { alive: ctx.alive, onDead: () => { ctx.debug("extension context gone; tearing down"); ctx.teardown(); } }); else fan.setBackground(s.background); };
    const unmount = () => { fan?.stop(); fan = null; };
    ctx.cleanups.push(unmount);
    await followSettings(ctx, (s) => { if (s.enabled) mount(s); else unmount(); });
    return true;
  },
};
