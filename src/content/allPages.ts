// Every page module in dispatch order, for the tests; a shipped entrypoint bundles one.
import { bandPage } from "./bandPage";
import { discoverPage } from "./discoverPage";
import { fanPage } from "./fanPage";
import { feedPage } from "./feedPage";
import type { PageModule } from "./pages";

export const ALL_PAGES: PageModule[] = [discoverPage, fanPage, feedPage, bandPage];
