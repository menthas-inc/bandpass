import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { BP } from "@kit/theme";
import { Badge } from "./Badge";

describe("Badge", () => {
  afterEach(cleanup);
  it.each([
    [10, "10 stories"],
    [1, "1 story"],
    [0, "0 stories"],
  ])("reads the count with its unit: %s", (n, text) => {
    const { getByText, getByRole } = render(<Badge stories={n} />);
    const count = getByText(text);
    expect(count.style.color).toBe(BP.ink);
    expect(getByRole("status").getAttribute("aria-label")).toBe(`${text} loaded`);
  });
  it("shows the wordmark and is not interactive", () => {
    const { container, getByText } = render(<Badge stories={4} />);
    expect(getByText("bandpass")).toBeTruthy();
    expect(container.querySelectorAll("button, a, input, [tabindex]").length).toBe(0);
  });
  it("draws as the rail header: ochre top edge, hairline, warm ground", () => {
    const { container } = render(<Badge stories={4} />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.style.borderTop).toContain(BP.ochre);
    expect(root.style.background).toBe(BP.ground);
    expect(root.style.width).toBe("216px");
  });
});
