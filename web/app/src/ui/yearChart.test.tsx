// @vitest-environment jsdom
// Biểu đồ ca mới và tử vong (UX03): số ở chân cột khi có đường tỷ lệ, không đường nào gạch qua số.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { estimateTextWidth, LabelPlacer, segmentHitsBox, type Point } from "./chartLabels";
import { YearChart } from "./charts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
async function render(node: React.ReactNode) {
  const el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
  await act(async () => root!.render(node));
  return el;
}
afterEach(async () => {
  if (root) await act(async () => root!.unmount());
  root = null;
  document.body.innerHTML = "";
});

const YEARS: [number, number][] = [[298, 140], [312, 137], [305, 131], [331, 128], [347, 126], [268, 119], [281, 122], [329, 116], [341, 109], [362, 104], [356, 95], [378, 90]];
const rows = (data: [number, number][]) => data.map(([bar, line], i) => ({ label: String(2015 + i), bar, line }));
const rates = (data: [number, number][]) => data.map(([bar, line]) => (100 * line) / bar);

/** Các số bị một đường trong biểu đồ đi qua. */
function crossed(el: Element) {
  const lines = [...el.querySelectorAll("polyline")].map((p) => p.getAttribute("points")!.split(" ").map((q) => q.split(",").map(Number) as unknown as Point));
  return [...el.querySelectorAll("text[data-chart-label]")].filter((t) => {
    const [x, y, size] = [Number(t.getAttribute("x")), Number(t.getAttribute("y")), parseFloat((t as SVGTextElement).style.fontSize)];
    const half = estimateTextWidth(t.textContent!, size) / 2;
    const box = { x1: x - half, x2: x + half, y1: y - size * 0.85, y2: y + size * 0.25 };
    return lines.some((p) => p.some((b, i) => i > 0 && segmentHitsBox(p[i - 1]!, b, box)));
  }).map((t) => t.textContent);
}

describe("YearChart", () => {
  it("có đường tỷ lệ: đủ số, số ca mới ở chân cột, không số nào bị đường gạch qua", async () => {
    for (const data of [YEARS.slice(-5), YEARS]) {
      const el = await render(<YearChart rows={rows(data)} rate={rates(data)} label="Ca mới và tử vong" />);
      expect(el.querySelectorAll("text[data-chart-label]")).toHaveLength(data.length * 3);
      const ys = new Set([...el.querySelectorAll('text[data-chart-label="bar"]')].map((t) => t.getAttribute("y")));
      expect(ys).toEqual(new Set(["216"]));
      expect(crossed(el)).toEqual([]);
      await act(async () => root!.unmount());
      root = null;
    }
  });

  it("tử vong thấp sát chân cột thì số ca mới lên trên, hai số không đè nhau", async () => {
    const data: [number, number][] = [[300, 8], [320, 12], [310, 9]];
    const el = await render(<YearChart rows={rows(data)} rate={rates(data)} label="Tử vong thấp" />);
    expect(el.querySelectorAll('text[data-chart-label="bar"]')).toHaveLength(3);
    expect([...el.querySelectorAll('text[data-chart-label="bar"]')].every((t) => Number(t.getAttribute("y")) < 200)).toBe(true);
    expect(crossed(el)).toEqual([]);
  });

  it("không có đường tỷ lệ (theo tháng, HMED): số vẫn ở đầu cột", async () => {
    const el = await render(<YearChart rows={rows(YEARS.slice(-5))} label="Theo tháng" />);
    expect([...el.querySelectorAll('text[data-chart-label="bar"]')].every((t) => Number(t.getAttribute("y")) < 100)).toBe(true);
  });
});

it("LabelPlacer: tránh đường khi còn chỗ khác, hết chỗ thì vẫn hiện số", () => {
  const placer = new LabelPlacer(0, 200, 0, 200);
  placer.avoidLine([[0, 50], [200, 50]]);
  expect(placer.tryPlace(100, [53, 80], "329")?.y).toBe(80);
  expect(placer.tryPlace(40, [53], "329")?.y).toBe(53);
});
