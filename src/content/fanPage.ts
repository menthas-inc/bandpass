// Any fan page (005, 013): the wishlist and collection grids get the cards and the player, on the person's own page and on anyone else's; the collection tab gets the orders and filters.
import { isFanPageUrl, readFanPageData } from "../host/fanpage";
import { startFanPage, type FanPageHandles } from "../wishlist/wiring";
import { startCollection, type CollectionHandle } from "../collection/wiring";
import { getSettings, onSettingsChanged } from "../storage/settings";
import { loadScenes } from "../research/scenes";
import { followSettings, type PageModule } from "./pages";

export const fanPage: PageModule = {
  name: "fan",
  matches: (loc) => isFanPageUrl(loc),
  async mount(doc, _loc, ctx) {
    const fanData = readFanPageData(doc);
    if (!fanData) return false;
    let fan: FanPageHandles | null = null;
    let coll: CollectionHandle | null = null;
    let background = true;
    let recommend = false;
    void getSettings().then((s) => { recommend = s.recommend; }).catch(() => undefined);
    ctx.cleanups.push(onSettingsChanged((s) => { recommend = s.recommend; }));
    const mount = (s: { background: boolean }) => {
      background = s.background;
      if (!fan) {
        fan = startFanPage(doc, { enabled: true, background: s.background }, fanData, ctx.getURL, { alive: ctx.alive, onDead: () => { ctx.debug("extension context gone; tearing down"); ctx.teardown(); } });
        coll = startCollection({ doc, data: fanData, fan, background: () => background, recommendOn: () => recommend, ...(import.meta.env.DEV ? { scenes: () => loadScenes() } : {}) });
      } else fan.setBackground(s.background);
    };
    const unmount = () => { coll?.stop(); coll = null; fan?.stop(); fan = null; };
    ctx.cleanups.push(unmount);
    await followSettings(ctx, (s) => { if (s.enabled) mount(s); else unmount(); });
    return true;
  },
};
