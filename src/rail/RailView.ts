// The rail's one view: the filter rail from the kit. The receipt left the rail on
// 2026-09-09 for a row above the story list (`src/feed/receiptMount.ts`).
import { createElement } from "react";
import { FilterRail, type FilterRailProps } from "@kit/FilterRail/FilterRail";

export interface RailViewProps { rail: FilterRailProps }

export function RailView({ rail }: RailViewProps) {
  return createElement(FilterRail, rail);
}
