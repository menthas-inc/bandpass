// The feed page (002 onwards): the rail, the marks, the receipt, the player, the recommendations tab.
import { countStories, findStoryList, isFeedUrl } from "../host/feed";
import { readPageData } from "../host/pagedata";
import { startFeedData, type FeedDataHandles } from "../feed/wiring";
import { followSettings, type PageModule } from "./pages";

export const feedPage: PageModule = {
  name: "feed",
  matches: (loc) => isFeedUrl(loc),
  async mount(doc, _loc, ctx) {
    const list = findStoryList(doc);
    if (!list) {
      ctx.setState(() => ({ kind: "feed-unreadable" }));
      ctx.debug("feed url without a story list; nothing mounted");
      return true;
    }
    let feedData: FeedDataHandles | null = null;
    const count = () => countStories(list);
    ctx.setState(() => ({ kind: "feed", stories: count(), mounted: feedData !== null }));
    // Page data gates everything: the rail needs the fan id, the marks need the track list.
    const pageData = readPageData(doc);
    const mount = (settings: { background: boolean }) => {
      if (pageData && !feedData) feedData = startFeedData(doc, { enabled: true, background: settings.background }, pageData, ctx.getURL, { alive: ctx.alive, onDead: () => { ctx.debug("extension context gone; tearing down"); ctx.teardown(); } });
      else feedData?.setBackground(settings.background);
    };
    const unmount = () => { feedData?.stop(); feedData = null; };
    ctx.cleanups.push(unmount);
    await followSettings(ctx, (s) => { if (s.enabled) mount(s); else unmount(); });
    return true;
  },
};
