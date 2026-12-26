// @vitest-environment jsdom
// UX05: đầu thẻ bản đồ hai hàng. Nút xuất ở hàng tiêu đề, "Màu, thang" chỉ ghi giá trị khi khác mặc định.
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { mockAnalysis } from "../../dev/mockAnalysis";
import { emptyQuery } from "../../work/analysis";
import { Quality } from "./Quality";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("nút xuất nằm cạnh tiêu đề, các nút chọn ở hàng riêng", async () => {
  const tier = {
    id: "TINH" as const,
    area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
    label: "Tuyến Tỉnh / Thành phố",
    shortLabel: "Tuyến tỉnh",
    areaLabel: "Tỉnh An Hòa",
  };
  const result = mockAnalysis({}, tier, { fileName: "gia.xlsx", exportDate: "2026-11-30", rowCount: 9126 });
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  try {
    await act(async () =>
      root.render(
        <Quality
          bridge={{ call: vi.fn(async () => null), on: () => () => {} } as never}
          result={result}
          tier={tier}
          query={emptyQuery()}
          update={() => {}}
          refresh={() => {}}
          mapField="issue"
          onMapField={() => {}}
          onStyle={() => {}}
          canCopyImage
        />,
      ),
    );
    const title = [...el.querySelectorAll("h2")].find((h) => h.textContent!.startsWith("Bản đồ chất lượng theo"))!;
    const [exports, tools] = [title.nextElementSibling!, title.nextElementSibling!.nextElementSibling!];
    expect(exports.textContent).toContain("Excel");
    expect(exports.textContent).toContain("Chép ảnh");
    expect(exports.querySelector('[aria-label^="Chỉ số:"]')).toBeNull();
    const metric = tools.querySelector<HTMLButtonElement>('[aria-label^="Chỉ số:"]')!;
    expect(metric.getAttribute("aria-label")).toBe(`Chỉ số: ${metric.title}`);
    const style = tools.querySelector('[aria-label^="Màu, thang:"]')!;
    expect(style.getAttribute("aria-label")).toBe("Màu, thang: Mặc định");
    expect(style.textContent).toBe("Màu, thang");
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});
