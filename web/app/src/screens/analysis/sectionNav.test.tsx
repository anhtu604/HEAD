// @vitest-environment jsdom
// UX04: mục lục ghim của màn Tình hình dịch.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAIN_ID } from "../../ui/focus";
import { mockAnalysis } from "../../dev/mockAnalysis";
import { emptyQuery } from "../../work/analysis";
import { Epidemic } from "./Epidemic";
import { activeSection } from "./SectionNav";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER = {
  id: "TINH" as const,
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};
const DATASET = { fileName: "gia.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

let main: HTMLElement | null = null;
let root: Root | null = null;

afterEach(async () => {
  await act(async () => root?.unmount());
  main?.remove();
  root = main = null;
});

describe("UX04: mục lục ghim", () => {
  it("mục đang xem là phần cuối cùng đã lên tới vạch; cuối trang là phần cuối", () => {
    expect(activeSection([100, 900, 2000], 80, false)).toBe(0);
    expect(activeSection([-900, 70, 1100], 80, false)).toBe(1);
    expect(activeSection([-900, 200, 500], 80, true)).toBe(2);
    // Phần không có trên trang không bao giờ được chọn.
    expect(activeSection([-900, 70, null], 80, true)).toBe(1);
  });

  it("mỗi mục có đích trên trang, bấm thì nhảy tới, tô mục đó và đưa tiêu điểm vào tiêu đề", async () => {
    main = document.createElement("main");
    main.id = MAIN_ID;
    document.body.appendChild(main);
    root = createRoot(main);
    const bridge = { call: vi.fn(async () => null), on: () => () => {} } as never;
    await act(async () =>
      root!.render(
        <Epidemic
          bridge={bridge}
          result={mockAnalysis({}, TIER, DATASET)}
          tier={TIER}
          query={emptyQuery()}
          update={() => {}}
          refresh={() => {}}
          metric="cumulative"
          onMetric={() => {}}
        />,
      ),
    );
    const buttons = [...main.querySelectorAll<HTMLButtonElement>('nav[aria-label="Mục lục trang"] button:not([role="switch"])')];
    const expected: [string, string][] = [
      ["Bản đồ", "Bản đồ theo"],
      ["Diễn biến", "Ca mới phát hiện và tử vong"],
      ["So sánh", "Tình hình chung"],
      ["Ca mới", "Ca mới phát hiện ·"],
      ["Còn sống", "Người nhiễm còn sống"],
      ["Tử vong", "Tử vong ·"],
    ];
    expect(buttons.map((b) => b.textContent)).toEqual(["Tổng quan", ...expected.map(([label]) => label)]);
    for (const [label, heading] of expected) {
      const button = buttons.find((b) => b.textContent === label)!;
      await act(async () => button.click());
      expect(document.activeElement?.tagName).toBe("H2");
      expect(document.activeElement?.textContent?.startsWith(heading)).toBe(true);
      expect(main.querySelectorAll('nav [aria-current="true"]')).toHaveLength(1);
      expect(button.getAttribute("aria-current")).toBe("true");
    }
  });
});
