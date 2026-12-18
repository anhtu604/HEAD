import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { Donut, prepareDonutSlices } from "../../ui/charts";
import { emptyQuery, type AnalysisResult, type Count } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { Epidemic } from "./Epidemic";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER_TINH: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const DATASET = { fileName: "GSCB_AnHoa_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

function fakeBridge(): Bridge {
  return {
    call: vi.fn(async (method: string) => {
      if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
      return null;
    }) as Bridge["call"],
    on: () => () => {},
  };
}

function makeResult(patch?: Partial<{ periodNew: number; newSex: Count[]; newRoute: Count[] }>): AnalysisResult {
  const base = mockAnalysis({}, TIER_TINH, DATASET);
  if (!patch) return base;
  return {
    ...base,
    epi: {
      ...base.epi,
      ...(patch.periodNew !== undefined ? { periodNew: patch.periodNew } : {}),
      ...(patch.newSex !== undefined ? { newSex: patch.newSex } : {}),
      ...(patch.newRoute !== undefined ? { newRoute: patch.newRoute } : {}),
    },
  };
}

function renderEpidemic(result: AnalysisResult, showLabels?: boolean) {
  return (
    <Epidemic
      bridge={fakeBridge()}
      result={result}
      tier={TIER_TINH}
      query={emptyQuery()}
      update={() => {}}
      refresh={() => {}}
      metric="cumulative"
      onMetric={() => {}}
      {...(showLabels !== undefined ? { showLabels } : {})}
    />
  );
}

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
  vi.restoreAllMocks();
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

describe("C16: Biểu đồ vành khuyên (Donut) cho Giới tính và Đường lây chế độ Trong kỳ", () => {
  it("(a) 2 nhóm Nam/Nữ: 2 lát màu chuẩn, giữa vành hiện đúng tổng và 'ca mới'; 1 lát 100% vẽ 2 cung nửa vòng", async () => {
    const result = makeResult({
      periodNew: 1766,
      newSex: [
        { label: "Nam", value: 1260 },
        { label: "Nữ", value: 506 },
      ],
    });
    const el = await render(renderEpidemic(result));

    const svg = el.querySelector<SVGSVGElement>('svg[role="img"][aria-label="Ca mới theo giới tính"]');
    expect(svg).toBeTruthy();
    const paths = Array.from(svg!.querySelectorAll<SVGPathElement>("path[data-donut-slice]"));
    expect(paths).toHaveLength(2);
    expect(paths[0]!.getAttribute("data-donut-slice")).toBe("Nam");
    expect(paths[0]!.getAttribute("fill")).toBe("var(--color-s-a)");
    expect(paths[0]!.querySelector("title")?.textContent).toBe("Nam: 1.260 ca (71,3%)");
    expect(paths[1]!.getAttribute("data-donut-slice")).toBe("Nữ");
    expect(paths[1]!.getAttribute("fill")).toBe("var(--color-s-c)");
    expect(paths[1]!.querySelector("title")?.textContent).toBe("Nữ: 506 ca (28,7%)");

    expect(svg!.querySelector("[data-donut-total]")?.textContent).toBe("1.766");
    expect(svg!.textContent).toContain("ca mới");

    // 1 lát 100%: vẽ 2 cung nửa vòng cho vành ngoài và 2 cung nửa vòng cho lỗ trong (4 lệnh A), không suy biến.
    await act(async () => {
      root!.render(
        <Donut
          rows={[
            { label: "Nam", value: 42 },
            { label: "Nữ", value: 0 },
          ]}
          colors={{ Nam: "var(--color-s-a)", Nữ: "var(--color-s-c)" }}
          label="Một giới tính"
        />,
      );
    });
    const singlePaths = el.querySelectorAll<SVGPathElement>("path[data-donut-slice]");
    expect(singlePaths).toHaveLength(1);
    const d = singlePaths[0]!.getAttribute("d") ?? "";
    expect(d.match(/\bA\b/g)).toHaveLength(4);
    expect(el.querySelector("[data-donut-total]")?.textContent).toBe("42");
    expect(el.querySelector('[data-chart-label="donut"]')?.textContent).toBe("100,0%");
  });

  it("(b) 7 nhóm đường lây (có 'Không rõ' lớn nhất): gom tối đa 5 lát gồm 'Khác' và 'Không rõ' đứng cuối màu xám", async () => {
    const result = makeResult({
      periodNew: 800,
      newRoute: [
        { label: "Không rõ", value: 300 },
        { label: "Tình dục", value: 200 },
        { label: "Đường máu", value: 120 },
        { label: "Mẹ truyền sang con", value: 80 },
        { label: "Tai nạn nghề nghiệp", value: 50 },
        { label: "Truyền máu", value: 30 },
        { label: "Nhóm phụ", value: 20 },
      ],
    });
    const el = await render(renderEpidemic(result));

    const svg = el.querySelector<SVGSVGElement>('svg[role="img"][aria-label="Ca mới theo đường lây"]');
    expect(svg).toBeTruthy();
    const paths = Array.from(svg!.querySelectorAll<SVGPathElement>("path[data-donut-slice]"));
    expect(paths).toHaveLength(5);
    expect(paths.map((p) => p.getAttribute("data-donut-slice"))).toEqual([
      "Tình dục",
      "Đường máu",
      "Mẹ truyền sang con",
      "Khác",
      "Không rõ",
    ]);
    // "Không rõ" đứng cuối (lát thứ 5) và luôn màu xám; 4 lát đầu không bao giờ dùng --color-s-e.
    expect(paths[4]!.getAttribute("fill")).toBe("var(--color-s-e)");
    expect(paths.slice(0, 4).map((p) => p.getAttribute("fill"))).toEqual([
      "var(--color-s-a)",
      "var(--color-s-c)",
      "var(--color-s-b)",
      "var(--color-s-d)",
    ]);
    expect(paths.slice(0, 4).every((p) => p.getAttribute("fill") !== "var(--color-s-e)")).toBe(true);

    // Chú giải phản ánh đúng giá trị gộp "Khác" = 50 + 30 + 20 = 100 và "Không rõ" = 300 ở cuối.
    const routeCard = svg!.closest("section")!;
    const legendLabels = Array.from(routeCard.querySelectorAll<HTMLElement>("[data-donut-legend]")).map((n) =>
      n.getAttribute("data-donut-legend"),
    );
    expect(legendLabels).toEqual(["Tình dục", "Đường máu", "Mẹ truyền sang con", "Khác", "Không rõ"]);
    expect(routeCard.querySelector('[data-donut-legend="Khác"]')?.textContent).toContain("100 · 12,5%");
    expect(routeCard.querySelector('[data-donut-legend="Không rõ"]')?.textContent).toContain("300 · 37,5%");

    // Khi dữ liệu đã có sẵn "Khác" trong 7 nhóm + "không rõ" chữ thường: chỉ còn đúng 1 lát "Khác" và "không rõ" ở cuối.
    const merged = prepareDonutSlices(
      [
        { label: " không rõ ", value: 400 },
        { label: "Khác", value: 150 },
        { label: "Nhóm 1", value: 110 },
        { label: "Nhóm 2", value: 90 },
        { label: "Nhóm 3", value: 90 },
        { label: "Nhóm 4", value: 40 },
        { label: "Nhóm 5", value: 10 },
      ],
      { "Nhóm 1": "var(--color-s-a)" },
    );
    expect(merged).toHaveLength(5);
    expect(merged.map((s) => [s.label, s.value])).toEqual([
      ["Nhóm 1", 110],
      ["Nhóm 2", 90],
      ["Nhóm 3", 90],
      ["Khác", 200],
      ["không rõ", 400],
    ]);
    expect(merged[4]!.color).toBe("var(--color-s-e)");
    expect(merged.slice(0, 4).every((s) => s.color !== "var(--color-s-e)")).toBe(true);
  });

  it("(c) Lát < 5% không ghi nhãn [data-chart-label='donut'] trên lát nhưng vẫn hiện đủ trong chú giải", async () => {
    const result = makeResult({
      periodNew: 400,
      newRoute: [
        { label: "Tình dục", value: 300 },
        { label: "Đường máu", value: 56 },
        { label: "Mẹ truyền sang con", value: 4 },
        { label: "Không rõ", value: 40 },
      ],
    });
    const el = await render(renderEpidemic(result));

    const svg = el.querySelector<SVGSVGElement>('svg[role="img"][aria-label="Ca mới theo đường lây"]')!;
    const labels = Array.from(svg.querySelectorAll('text[data-chart-label="donut"]')).map((n) => n.textContent);
    expect(labels).toEqual(["75,0%", "14,0%", "10,0%"]);
    expect(labels).not.toContain("1,0%");

    const routeCard = svg.closest("section")!;
    expect(routeCard.querySelectorAll("[data-donut-legend]")).toHaveLength(4);
    expect(routeCard.querySelector('[data-donut-legend="Mẹ truyền sang con"]')?.textContent).toContain("4 · 1,0%");
  });

  it("(d) Tắt 'Nhãn số liệu' ẩn toàn bộ nhãn trên lát vành khuyên, vẫn giữ tổng giữa vành và chú giải đầy đủ", async () => {
    const result = makeResult();
    const el = await render(renderEpidemic(result));

    // Mặc định bật: Giới tính có 2 nhãn (71,3%, 28,7%), Đường lây có 4 nhãn (Mẹ truyền sang con 1,0% < 5% ẩn trên lát).
    expect(el.querySelectorAll('text[data-chart-label="donut"]')).toHaveLength(6);

    const sw = el.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(sw.getAttribute("aria-checked")).toBe("true");
    await act(async () => {
      sw.click();
    });
    expect(sw.getAttribute("aria-checked")).toBe("false");
    expect(el.querySelectorAll('text[data-chart-label="donut"]')).toHaveLength(0);

    // Tổng giữa vành, dòng phụ "ca mới" và đầy đủ chú giải vẫn giữ nguyên ở cả hai thẻ.
    for (const aria of ["Ca mới theo giới tính", "Ca mới theo đường lây"]) {
      const svg = el.querySelector<SVGSVGElement>(`svg[role="img"][aria-label="${aria}"]`)!;
      expect(svg.querySelector("[data-donut-total]")?.textContent).toBe("1.766");
      expect(svg.textContent).toContain("ca mới");
      const card = svg.closest("section")!;
      expect(card.querySelectorAll("[data-donut-legend]").length).toBeGreaterThanOrEqual(2);
    }
    expect(el.querySelector('[data-donut-legend="Mẹ truyền sang con"]')).toBeTruthy();
    expect(el.querySelector('[data-donut-legend="Không rõ"]')).toBeTruthy();
  });

  it("(e) Chú giải cả 'Giới tính' và 'Đường lây' thống nhất định dạng 'số ca · %' (1 chữ số thập phân dấu phẩy, không ép tổng 100,0%)", async () => {
    const result = makeResult({
      periodNew: 1766,
      newSex: [
        { label: "Nam", value: 1260 },
        { label: "Nữ", value: 506 },
      ],
      newRoute: [
        { label: "Tình dục", value: 1320 },
        { label: "Đường máu", value: 266 },
        { label: "Mẹ truyền sang con", value: 18 },
        { label: "Không rõ", value: 162 },
      ],
    });
    const el = await render(renderEpidemic(result));

    expect(el.querySelector('[data-donut-legend="Nam"]')?.textContent).toContain("1.260 · 71,3%");
    expect(el.querySelector('[data-donut-legend="Nữ"]')?.textContent).toContain("506 · 28,7%");
    expect(el.querySelector('[data-donut-legend="Tình dục"]')?.textContent).toContain("1.320 · 74,7%");
    expect(el.querySelector('[data-donut-legend="Mẹ truyền sang con"]')?.textContent).toContain("18 · 1,0%");

    // Kiểm tra thêm ví dụ 4 / 400 = 1,0% và trường hợp 3 lát bằng nhau (33,3% × 3 = 99,9%, không ép tròn 100,0%).
    const exactResult = makeResult({
      periodNew: 400,
      newRoute: [
        { label: "Tình dục", value: 300 },
        { label: "Đường máu", value: 56 },
        { label: "Mẹ truyền sang con", value: 4 },
        { label: "Không rõ", value: 40 },
      ],
    });
    await act(async () => {
      root!.render(renderEpidemic(exactResult));
    });
    expect(el.querySelector('[data-donut-legend="Mẹ truyền sang con"]')?.textContent).toContain("4 · 1,0%");

    await act(async () => {
      root!.render(
        <Donut
          rows={[
            { label: "A", value: 1 },
            { label: "B", value: 1 },
            { label: "C", value: 1 },
          ]}
          label="Ba lát bằng nhau"
        />,
      );
    });
    const thirds = Array.from(el.querySelectorAll('text[data-chart-label="donut"]')).map((n) => n.textContent);
    expect(thirds).toEqual(["33,3%", "33,3%", "33,3%"]);
  });

  it("(f) 'Nhóm tuổi' (Columns), 'Nhóm đối tượng' (BarList), chế độ 'Theo năm' (ShareColumns) và các nút '⤓ Excel' không đổi", async () => {
    const el = await render(renderEpidemic(makeResult()));

    // Nhóm tuổi giữ nguyên Columns (div[role="img"] + data-chart-label="column").
    const ageChart = el.querySelector('div[role="img"][aria-label="Ca mới theo nhóm tuổi"]');
    expect(ageChart).toBeTruthy();
    expect(ageChart!.querySelectorAll('[data-chart-label="column"]')).toHaveLength(5);

    // Nhóm đối tượng giữ nguyên BarList (không có donut).
    const riskBtn = el.querySelector<HTMLButtonElement>('button[data-export-chart="riskChart"]');
    expect(riskBtn?.textContent).toBe("⤓ Excel");
    const riskCard = riskBtn!.closest("section")!;
    expect(riskCard.querySelector("svg")).toBeNull();
    expect(riskCard.textContent).toContain("MSM");

    // Đủ nút "⤓ Excel" cho cả 4 thẻ Trong kỳ.
    for (const id of ["newSexPeriod", "newAgePeriod", "newRoutePeriod", "riskChart"]) {
      const btn = el.querySelector<HTMLButtonElement>(`button[data-export-chart="${id}"]`);
      expect(btn, `thiếu nút ${id}`).toBeTruthy();
      expect(btn?.textContent).toBe("⤓ Excel");
    }

    // Đổi sang chế độ "Theo năm": 4 thẻ ShareColumns (không có donut) và 4 nút Excel cũ giữ nguyên.
    const yearsRadio = Array.from(el.querySelectorAll<HTMLButtonElement>('[aria-label="Cách xem ca mới"] button[role="radio"]')).find(
      (b) => b.textContent === "Theo năm",
    )!;
    await act(async () => {
      yearsRadio.click();
    });
    expect(el.querySelectorAll("path[data-donut-slice]")).toHaveLength(0);
    expect(el.querySelectorAll('text[data-chart-label="share"]').length).toBeGreaterThan(0);
    for (const id of ["sexNew", "ageChart", "routeChart", "riskTrend2"]) {
      expect(el.querySelector(`button[data-export-chart="${id}"]`)).toBeTruthy();
    }
  });
});
