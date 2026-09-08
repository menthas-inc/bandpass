// The rail's one view: the receipt (or Rebuild's progress) as the first row, the
// filter rail below. Both come from the kit; both stick with the rail's fixed host.
import { createElement } from "react";
import { FilterRail, type FilterRailProps } from "@kit/FilterRail/FilterRail";
import { FeedReceipt, type FeedReceiptProps } from "@kit/FeedMarks/FeedMarks";

export interface RailViewProps { rail: FilterRailProps; receipt: FeedReceiptProps | null }

export function RailView({ rail, receipt }: RailViewProps) {
  return createElement(FilterRail, { ...rail, receipt: receipt ? createElement(FeedReceipt, { ...receipt, compact: true }) : null });
}
