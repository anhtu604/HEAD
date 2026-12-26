// Biểu đồ rộng vẽ lại theo chỗ thật có, không co chữ.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { GroupedColumns } from "./trendCharts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it.each([
  [732, 732],
  [1400, 980],
  [300, 560],
])("chỗ rộng %i px thì vẽ ở bề rộng %i", async (room, drawn) => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(SVGElement.prototype, "getBoundingClientRect").mockReturnValue({ width: room } as DOMRect);
  const box = document.createElement("div");
  const root = createRoot(box);
  await act(async () => root.render(<GroupedColumns label="Ca" labels={["A", "B"]} series={[{ name: "2026", data: [3, 5] }]} />));
  expect(box.querySelector("svg")!.getAttribute("viewBox")).toBe(`0 0 ${drawn} 252`);
  await act(async () => root.unmount());
});
