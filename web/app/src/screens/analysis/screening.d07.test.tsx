import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { emptyQuery, type AnalysisQuery, type AnalysisResult, type ScreeningDxPair } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { FilterBar } from "./FilterBar";
import { Quality } from "./Quality";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER_TINH: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const DATASET = { fileName: "Query76_AnHoa.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(node);
  });
  return container;
}

afterEach(async () => {
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function fakeBridge(): Bridge {
  return {
    call: vi.fn(async (method: string) => {
      if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
      return { ok: true };
    }) as Bridge["call"],
    on: () => () => {},
  };
}

function ControlledFilterBar({ missingCols }: { missingCols?: Set<string> }) {
  const [query, setQuery] = useState<AnalysisQuery>(emptyQuery);
  const result = mockAnalysis(query, TIER_TINH, DATASET, undefined, missingCols);
  return <FilterBar result={result} query={query} update={(change) => setQuery((q) => ({ ...q, ...change }))} />;
}

describe("D07 (LECH-39): Bộ lọc Nơi sàng lọc, Tỉnh sàng lọc và thẻ đối chiếu trên màn Chất lượng", () => {
  it("FilterBar hiện Nơi sàng lọc và Tỉnh sàng lọc khi có cột, kèm ô tìm kiếm, và chọn lọc được", async () => {
    const el = await render(<ControlledFilterBar />);
    const advBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("Bộ lọc nâng cao"))!;
    await act(async () => {
      advBtn.click();
    });

    expect(el.textContent).toContain("Nơi sàng lọc");
    expect(el.textContent).toContain("Tỉnh sàng lọc");

    for (const [caption, ariaSearch, firstOpt] of [
      ["Nơi sàng lọc", "Tìm trong nơi sàng lọc", "BV Đa khoa tỉnh An Hòa"],
      ["Tỉnh sàng lọc", "Tìm trong tỉnh sàng lọc", "Tỉnh Bình Sơn"],
    ] as const) {
      const pill = el.querySelector<HTMLButtonElement>(`button[aria-label^="${caption}:"]`)!;
      await act(async () => {
        pill.click();
      });
      expect(el.querySelector(`input[aria-label="${ariaSearch}"]`)).not.toBeNull();
      const selectAll = el.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')[0]!;
      await act(async () => {
        selectAll.click();
      });
      const box = el.querySelector<HTMLInputElement>(`input[aria-label="${firstOpt}"]`)!;
      await act(async () => {
        box.click();
      });
      expect(pill.getAttribute("aria-label")).toBe(`${caption}: ${firstOpt}`);
      await act(async () => {
        pill.click();
      });
    }
    expect(advBtn.textContent).toContain("2");
  });

  it("FilterBar ẩn Nơi sàng lọc và Tỉnh sàng lọc khi tệp thiếu các cột tương ứng", async () => {
    const el = await render(<ControlledFilterBar missingCols={new Set(["screeningFacility", "screeningProvince"])} />);
    const advBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("Bộ lọc nâng cao"))!;
    await act(async () => {
      advBtn.click();
    });

    expect(el.textContent).toContain("Đường lây");
    expect(el.textContent).not.toContain("Nơi sàng lọc");
    expect(el.textContent).not.toContain("Tỉnh sàng lọc");
  });

  it("Quality ẩn hoàn toàn thẻ đối chiếu khi thiếu cột tỉnh sàng lọc hoặc tỉnh XNKĐ", async () => {
    for (const missing of [new Set(["screeningProvince"]), new Set(["provinceDx"])]) {
      const result = mockAnalysis({}, TIER_TINH, DATASET, undefined, missing);
      expect(result.quality.screeningVsDx).toBeNull();

      const el = await render(
        <Quality
          bridge={fakeBridge()}
          result={result}
          tier={TIER_TINH}
          query={emptyQuery()}
          update={() => {}}
          refresh={() => {}}
          mapField="flag"
          onMapField={() => {}}
        />,
      );
      expect(el.textContent).not.toContain("Nơi sàng lọc và nơi xét nghiệm khẳng định");

      await act(async () => {
        root!.unmount();
      });
      container!.remove();
      root = null;
      container = null;
    }
  });

  it("Quality hiện tóm tắt khác tỉnh, bảng cặp tỉnh và nút Xem tất cả / Thu gọn khi có hơn 10 cặp", async () => {
    const base = mockAnalysis({}, TIER_TINH, DATASET);
    const pairs: ScreeningDxPair[] = [
      { screening: "Tỉnh An Hòa", dx: "Tỉnh An Hòa", count: 500, different: false },
      { screening: "Tỉnh Bình Sơn", dx: "Tỉnh An Hòa", count: 120, different: true },
      { screening: "Thành phố Hải Đông", dx: "Tỉnh An Hòa", count: 80, different: true },
      { screening: "Tỉnh Long Phú", dx: "Tỉnh An Hòa", count: 40, different: true },
      { screening: "Tỉnh Tân Lập", dx: "Tỉnh An Hòa", count: 30, different: true },
      { screening: "Tỉnh Đông Giang", dx: "Tỉnh An Hòa", count: 25, different: true },
      { screening: "Tỉnh Phước Long", dx: "Tỉnh An Hòa", count: 20, different: true },
      { screening: "Tỉnh Hòa Mỹ", dx: "Tỉnh An Hòa", count: 15, different: true },
      { screening: "Tỉnh Bắc Sơn", dx: "Tỉnh An Hòa", count: 12, different: true },
      { screening: "Tỉnh Nam Lộc", dx: "Tỉnh An Hòa", count: 10, different: true },
      { screening: "Tỉnh Kim Thành", dx: "Tỉnh An Hòa", count: 8, different: true },
      { screening: "Không xác định", dx: "Tỉnh An Hòa", count: 140, different: false },
    ];
    const patched: AnalysisResult = {
      ...base,
      quality: {
        ...base.quality,
        screeningVsDx: {
          total: 1000,
          same: 500,
          different: 360,
          unknown: 140,
          pairs,
        },
      },
    };

    const el = await render(
      <Quality
        bridge={fakeBridge()}
        result={patched}
        tier={TIER_TINH}
        query={emptyQuery()}
        update={() => {}}
        refresh={() => {}}
        mapField="flag"
        onMapField={() => {}}
      />,
    );

    const card = Array.from(el.querySelectorAll("section")).find((s) =>
      s.textContent?.includes("Nơi sàng lọc và nơi xét nghiệm khẳng định"),
    )!;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain("Khác tỉnh:");
    expect(card.textContent).toContain("360");
    expect(card.textContent).toContain("1.000 ca");
    expect(card.textContent).toContain("36%");
    expect(card.textContent).toContain("Cùng tỉnh: 500");
    expect(card.textContent).toContain("Chưa đủ tỉnh: 140");

    const headers = Array.from(card.querySelectorAll("thead th")).map((th) => th.textContent);
    expect(headers).toEqual(["Tỉnh sàng lọc", "Tỉnh XNKĐ", "Phân loại", "Số ca", "Tỷ lệ"]);

    // Mặc định chỉ hiện 10 dòng đầu, ẩn cặp thứ 11-12 cho đến khi bấm "Xem tất cả 12 cặp".
    expect(card.querySelectorAll("tbody tr")).toHaveLength(10);
    expect(card.textContent).not.toContain("Tỉnh Kim Thành");

    const toggleBtn = Array.from(card.querySelectorAll("button")).find((b) => b.textContent === "Xem tất cả 12 cặp")!;
    expect(toggleBtn).toBeTruthy();
    await act(async () => {
      toggleBtn.click();
    });

    expect(card.querySelectorAll("tbody tr")).toHaveLength(12);
    expect(card.textContent).toContain("Tỉnh Kim Thành");
    expect(card.textContent).toContain("Chưa đủ tỉnh");
    expect(toggleBtn.textContent).toBe("Thu gọn");

    await act(async () => {
      toggleBtn.click();
    });
    expect(card.querySelectorAll("tbody tr")).toHaveLength(10);
    expect(toggleBtn.textContent).toBe("Xem tất cả 12 cặp");
  });
});
