import { act, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBridge, type Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { mockTransport } from "../../dev/mockHost";
import { emptyQuery, type AnalysisResult } from "../../work/analysis";
import { PHCR_METRIC_ID } from "../../work/communeMap";
import { epiMapPicture } from "../../work/mapPicture";
import type { TierSelection } from "../../work/work";
import { Epidemic } from "./Epidemic";
import { EpiMapCard } from "./MapCards";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER_TINH: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const DATASET = { fileName: "GSCB_AnHoa_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };
const FAKE_PNG_BASE64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8m0AAAAASUVORK5CYII=";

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
  window.history.replaceState({}, "", "/");
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function stubMapCanvas() {
  const svgs: string[] = [];
  const origImage = globalThis.Image;
  class FakeImage {
    private _src = "";
    set src(v: string) {
      this._src = v;
      if (v.startsWith("data:image/svg+xml")) {
        svgs.push(decodeURIComponent(v.slice(v.indexOf(",") + 1)));
      }
    }
    get src() {
      return this._src;
    }
    decode() {
      return Promise.resolve();
    }
  }
  vi.stubGlobal("Image", FakeImage as unknown as typeof Image);
  const ctx = {
    fillStyle: "",
    fillRect: vi.fn(),
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(`data:image/png;base64,${FAKE_PNG_BASE64}`);
  return {
    svgs,
    restore: () => {
      vi.stubGlobal("Image", origImage);
    },
  };
}

function EpidemicHarness({ bridge }: { bridge: Bridge }) {
  const [metric, setMetric] = useState("cumulative");
  const result = useMemo(() => mockAnalysis({}, TIER_TINH, DATASET), []);
  const query = useMemo(() => emptyQuery(), []);
  return (
    <Epidemic
      bridge={bridge}
      result={result}
      tier={TIER_TINH}
      query={query}
      update={() => {}}
      refresh={() => {}}
      metric={metric}
      onMetric={setMetric}
    />
  );
}

describe("C14: Nút Excel 3 thẻ Trong kỳ và chú giải mức xám bản đồ PHCR", () => {
  it("C14a: 3 thẻ Giới tính, Nhóm tuổi, Đường lây ở chế độ Trong kỳ có nút ⤓ Excel gửi đúng only, không gửi maps; Theo năm giữ nguyên", async () => {
    const calls: { method: string; params: Record<string, unknown> }[] = [];
    const bridge: Bridge = {
      call: vi.fn(async (method: string, params?: unknown) => {
        calls.push({ method, params: (params ?? {}) as Record<string, unknown> });
        if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
        if (method === "analysis.exportCharts") return { saved: true, fileName: "HEAD_BieuDo_TINH_20261218.xlsx", folder: "D:\\Bao cao" };
        return null;
      }) as Bridge["call"],
      on: () => () => {},
    };

    const el = await render(<EpidemicHarness bridge={bridge} />);
    const exportBtn = (id: string) => el.querySelector<HTMLButtonElement>(`button[data-export-chart="${id}"]`);

    // Chế độ mặc định "Trong kỳ": đủ cả 4 thẻ đều có nút ⤓ Excel.
    for (const id of ["newSexPeriod", "newAgePeriod", "newRoutePeriod", "riskChart"]) {
      expect(exportBtn(id), `thiếu nút xuất ${id}`).toBeTruthy();
      expect(exportBtn(id)?.textContent).toBe("⤓ Excel");
    }

    const lastExport = () => calls.filter((c) => c.method === "analysis.exportCharts").at(-1)!.params;
    for (const id of ["newSexPeriod", "newAgePeriod", "newRoutePeriod"]) {
      await act(async () => {
        exportBtn(id)!.click();
      });
      expect(lastExport().only).toBe(id);
      expect(lastExport().maps).toBeUndefined();
    }

    // Chuyển sang "Theo năm": giữ nguyên 4 nút cũ, ẩn 3 nút Trong kỳ.
    const yearsRadio = Array.from(el.querySelectorAll<HTMLButtonElement>('[aria-label="Cách xem ca mới"] button[role="radio"]')).find(
      (b) => b.textContent === "Theo năm",
    )!;
    await act(async () => {
      yearsRadio.click();
    });
    for (const id of ["sexNew", "ageChart", "routeChart", "riskTrend2"]) {
      expect(exportBtn(id), `thiếu nút ${id} ở chế độ Theo năm`).toBeTruthy();
    }
    for (const id of ["newSexPeriod", "newAgePeriod", "newRoutePeriod"]) {
      expect(exportBtn(id), `không được hiện ${id} ở chế độ Theo năm`).toBeNull();
    }
  });

  it("C14a: mockTransport chấp nhận 3 mã mới newSexPeriod, newAgePeriod, newRoutePeriod", async () => {
    window.history.replaceState({}, "", "/?state=unlocked&data=1");
    const bridge = createBridge(mockTransport());

    for (const id of ["newSexPeriod", "newAgePeriod", "newRoutePeriod"]) {
      const res = await bridge.call<{ saved: boolean; fileName: string }>("analysis.exportCharts", { only: id });
      expect(res.saved).toBe(true);
      expect(res.fileName).toMatch(/^HEAD_BieuDo_TINH_\d{8}\.xlsx$/);
    }

    await expect(bridge.call("analysis.exportCharts", { only: "newUnknownPeriod" })).rejects.toThrow("Mã biểu đồ không hợp lệ.");
  });

  it("C14b: EpiMapCard và epiMapPicture hiện đủ 2 mục xám Không đủ 48 tháng nền (#dfe5ec) và Không có dữ liệu (#e3e8ee) trên nền tỉnh đủ 48 tháng", async () => {
    const stub = stubMapCanvas();
    try {
      const base = mockAnalysis({}, TIER_TINH, DATASET);
      const baseMap = base.map.epi!;
      const basePhcr = baseMap.phcr!;
      expect(basePhcr.hasSufficientBaseline).toBe(true);

      // Tỉnh đủ 48 tháng nền, có 1 xã noBase trong bộ lọc (idx=4) và 1 xã thiếu bản ghi PHCR trong bộ lọc (cắt bỏ phần tử cuối).
      const unitsWithNoBaseAndGap = basePhcr.units.slice(0, -1).map((u, i) =>
        i === 4 ? { ...u, level: "noBase" as const, criteriaStatus: "Không đủ nền" } : u,
      );
      const patchedResult: AnalysisResult = {
        ...base,
        map: {
          ...base.map,
          epi: {
            ...baseMap,
            phcr: {
              ...basePhcr,
              hasSufficientBaseline: true,
              units: unitsWithNoBaseAndGap,
            },
          },
        },
      };

      const shapes = mockMapShapes("Tỉnh An Hòa");
      const bridge: Bridge = {
        call: vi.fn(async (method: string) => {
          if (method === "analysis.mapShapes") return shapes;
          return null;
        }) as Bridge["call"],
        on: () => () => {},
      };

      const el = await render(
        <EpiMapCard
          bridge={bridge}
          result={patchedResult}
          query={emptyQuery()}
          update={() => {}}
          canFilter
          metricId={PHCR_METRIC_ID}
          onMetric={() => {}}
        />,
      );

      // Trên màn hình: có đủ 2 mục chú giải xám.
      expect(el.textContent).toContain("Không đủ 48 tháng nền");
      expect(el.textContent).toContain("Không có dữ liệu");

      // Trong ảnh SVG xuất ra qua epiMapPicture: có đủ 2 nhãn và đủ 2 màu sáng #dfe5ec & #e3e8ee.
      const pic = await epiMapPicture(patchedResult.map.epi, shapes, PHCR_METRIC_ID);
      expect(pic).not.toBeNull();
      const svg = stub.svgs.at(-1) ?? "";
      expect(svg).toContain("Không đủ 48 tháng nền");
      expect(svg).toContain("Không có dữ liệu");
      expect(svg).toContain("#dfe5ec");
      expect(svg).toContain("#e3e8ee");
    } finally {
      stub.restore();
    }
  });
});
