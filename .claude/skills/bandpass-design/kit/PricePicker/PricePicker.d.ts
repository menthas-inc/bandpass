export interface PricePickerProps {
  /** The amount shown, in the currency's major unit; the caller holds it. */
  amount: number;
  /** The item's minimum; Less never goes under it. */
  min?: number;
  /** ISO code, for the symbol. */
  currency?: string;
  /** One unit of the currency by default. */
  step?: number;
  /** What is being bought when the control is not beside its name (a track's title in a list). */
  label?: string;
  /** On the bar's ink rather than our ground. */
  dark?: boolean;
  onChange?: (amount: number) => void;
  /** Posts at the shown amount. */
  onConfirm?: () => void;
  onCancel?: () => void;
}
/** The price picker (2026-09-14): opens beside a cart control when "Buy at the minimum" is off; the amount is a text field too (`Amount in <ISO>`), the currency sign drawn outside it, committed on blur or Enter and clamped to the minimum; Escape cancels; focus lands on Add. */
export declare function PricePicker(props: PricePickerProps): JSX.Element;
