// @vitest-environment jsdom
// UX04, UX05: mục lục ghim của màn Tình hình dịch và Chất lượng dữ liệu.
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAIN_ID } from "../../ui/focus";
import { mockAnalysis } from "../../dev/mockAnalysis";
import { emptyQuery } from "../../work/analysis";
import { mockReview } from "../../dev/mockReview";
import { Epidemic } from "./Epidemic";
import { Quality } from "./Quality";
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

  const base = { result: mockAnalysis({}, TIER, DATASET), tier: TIER, query: emptyQuery(), update: () => {}, refresh: () => {} };
  const bridge = {
    call: vi.fn(async (method: string) => (method === "analysis.review" ? mockReview("TINH") : null)),
    on: () => () => {},
  } as never;

  const show = async (node: ReactNode) => {
    main = document.createElement("main");
    main.id = MAIN_ID;
    document.body.appendChild(main);
    root = createRoot(main);
    await act(async () => root!.render(node));
    return main;
  };

  it.each<[string, ReactNode, [string, string][]]>([
    [
      "Tình hình dịch",
      <Epidemic {...base} bridge={bridge} metric="cumulative" onMetric={() => {}} />,
      [
        ["Bản đồ", "Bản đồ theo"],
        ["Diễn biến", "Ca mới phát hiện và tử vong"],
        ["So sánh", "Tình hình chung"],
        ["Ca mới", "Ca mới phát hiện ·"],
        ["Còn sống", "Người nhiễm còn sống"],
        ["Tử vong", "Tử vong ·"],
      ],
    ],
    [
      "Chất lượng dữ liệu",
      <Quality {...base} bridge={bridge} mapField="issue" onMapField={() => {}} />,
      [
        ["Rà soát", "Rà soát theo trách nhiệm"],
        ["Thiếu, trùng", "Thiếu thông tin trong số còn sống"],
        ["Lỗi logic", "Cờ lỗi logic"],
        ["Nhiễm mới", "Xét nghiệm nhiễm mới"],
        ["Bản đồ", "Theo xã, phường"],
      ],
    ],
  ])("%s: mỗi mục có đích đúng thứ tự, bấm thì tô mục đó và đưa tiêu điểm vào tiêu đề", async (_, node, expected) => {
    const page = await show(node);
    const buttons = [...page.querySelectorAll<HTMLButtonElement>('nav[aria-label="Mục lục trang"] button:not([role="switch"])')];
    expect(buttons.map((b) => b.textContent)).toEqual(["Tổng quan", ...expected.map(([label]) => label)]);
    let before: Element | null = null;
    for (const [label, heading] of expected) {
      const button = buttons.find((b) => b.textContent === label)!;
      await act(async () => button.click());
      const at = document.activeElement!;
      expect(at.tagName).toBe("H2");
      expect(at.textContent?.startsWith(heading)).toBe(true);
      if (before) expect(before.compareDocumentPosition(at) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      before = at;
      expect(page.querySelectorAll('nav [aria-current="true"]')).toHaveLength(1);
      expect(button.getAttribute("aria-current")).toBe("true");
    }
  });

  it("UX05: Chất lượng dữ liệu đặt tổng quan trước cảnh báo cột ngày và bảng rà soát", async () => {
    const text = (await show(<Quality {...base} bridge={bridge} mapField="issue" onMapField={() => {}} />)).textContent!;
    const at = ["Hồ sơ còn sống không có vấn đề", "Cột ngày sai định dạng", "Rà soát theo trách nhiệm"].map((t) => text.indexOf(t));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
});
