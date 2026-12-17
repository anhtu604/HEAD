import { act, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBridge, type Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { mockTransport } from "../../dev/mockHost";
import { emptyQuery } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { Epidemic } from "./Epidemic";
import { Quality } from "./Quality";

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
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

/** Giả lập decode ảnh SVG và canvas 2D trong jsdom để epiMapPicture/qualityMapPicture chạy thật qua mapSvg. */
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

describe("C09: Xuất Excel từng biểu đồ và hai bản đồ", () => {
  it("Epidemic đặt nút ⤓ Excel trên mọi thẻ biểu đồ, gửi đúng only và không vẽ ảnh bản đồ khi là biểu đồ thường", async () => {
    const calls: { method: string; params: Record<string, unknown> }[] = [];
    const bridge: Bridge = {
      call: vi.fn(async (method: string, params?: unknown) => {
        calls.push({ method, params: (params ?? {}) as Record<string, unknown> });
        if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
        if (method === "analysis.exportCharts") return { saved: true, fileName: "HEAD_BieuDo_TINH_20261217.xlsx", folder: "D:\\Bao cao" };
        return null;
      }) as Bridge["call"],
      on: () => () => {},
    };

    const el = await render(<EpidemicHarness bridge={bridge} />);
    const exportBtn = (id: string) => el.querySelector<HTMLButtonElement>(`button[data-export-chart="${id}"]`);

    // Các biểu đồ mặc định có nút ⤓ Excel ở màn Tình hình dịch.
    for (const id of [
      "mapSvg",
      "trend",
      "kvpnChart",
      "regionChart",
      "periodCompare",
      "riskTrend",
      "riskChart",
      "communeTrend",
      "aliveAgeSex",
      "aliveRisk",
      "aliveEthnicity",
      "deadAge",
      "deadRisk",
      "deadCause",
    ]) {
      expect(exportBtn(id), `thiếu nút xuất ${id}`).toBeTruthy();
      expect(exportBtn(id)?.textContent).toBe("⤓ Excel");
    }

    // Bấm xuất trend -> gửi only: "trend", không có maps.
    await act(async () => {
      exportBtn("trend")!.click();
    });
    const lastExport = () => calls.filter((c) => c.method === "analysis.exportCharts").at(-1)!.params;
    expect(lastExport().only).toBe("trend");
    expect(lastExport().maps).toBeUndefined();
    expect(el.textContent).toContain("Đã lưu HEAD_BieuDo_TINH_20261217.xlsx vào D:\\Bao cao");

    // Chuyển "Ca mới phát hiện và tử vong" sang Theo tháng -> nút đổi sang monthlyPeriod.
    const monthRadio = Array.from(el.querySelectorAll<HTMLButtonElement>('button[role="radio"]')).find((b) => b.textContent === "Theo tháng")!;
    await act(async () => {
      monthRadio.click();
    });
    expect(exportBtn("monthlyPeriod")).toBeTruthy();
    await act(async () => {
      exportBtn("monthlyPeriod")!.click();
    });
    expect(lastExport().only).toBe("monthlyPeriod");
    expect(lastExport().maps).toBeUndefined();

    // Bấm xuất riskChart (chế độ Trong kỳ), kvpnChart, aliveAgeSex, aliveEthnicity, deadCause.
    for (const id of ["riskChart", "kvpnChart", "aliveAgeSex", "aliveEthnicity", "deadCause"]) {
      await act(async () => {
        exportBtn(id)!.click();
      });
      expect(lastExport().only).toBe(id);
      expect(lastExport().maps).toBeUndefined();
    }

    // Chuyển "Ca mới phát hiện" sang Theo năm -> có đủ 4 nút sexNew, ageChart, routeChart, riskTrend2.
    const newYearsRadio = Array.from(el.querySelectorAll<HTMLButtonElement>('[aria-label="Cách xem ca mới"] button[role="radio"]')).find(
      (b) => b.textContent === "Theo năm",
    )!;
    await act(async () => {
      newYearsRadio.click();
    });
    for (const id of ["sexNew", "ageChart", "routeChart", "riskTrend2"]) {
      expect(exportBtn(id), `thiếu nút ${id}`).toBeTruthy();
      await act(async () => {
        exportBtn(id)!.click();
      });
      expect(lastExport().only).toBe(id);
      expect(lastExport().maps).toBeUndefined();
    }
  }, 15_000);

  it("EpiMapCard vẽ PNG bản đồ khi xuất mapSvg ở cả chế độ chỉ số thường lẫn chế độ Cảnh báo dịch PHCR", async () => {
    const stub = stubMapCanvas();
    try {
      const calls: { method: string; params: Record<string, unknown> }[] = [];
      const bridge: Bridge = {
        call: vi.fn(async (method: string, params?: unknown) => {
          calls.push({ method, params: (params ?? {}) as Record<string, unknown> });
          if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
          if (method === "analysis.exportCharts") return { saved: true, fileName: "HEAD_BieuDo_TINH_20261217.xlsx", folder: "D:\\Bao cao" };
          return null;
        }) as Bridge["call"],
        on: () => () => {},
      };

      const el = await render(<EpidemicHarness bridge={bridge} />);
      const mapBtn = () => el.querySelector<HTMLButtonElement>('button[data-export-chart="mapSvg"]')!;

      // 1. Chế độ chỉ số thường (cumulative).
      await act(async () => {
        mapBtn().click();
      });
      const first = calls.filter((c) => c.method === "analysis.exportCharts").at(-1)!.params;
      expect(first.only).toBe("mapSvg");
      const firstEpi = (first.maps as { epi?: { metric: string; png: string; ratio: number } }).epi!;
      expect(firstEpi.metric).toBe("cumulative");
      expect(firstEpi.png).toBe(FAKE_PNG_BASE64);
      expect(firstEpi.ratio).toBeGreaterThan(0.5);

      // 2. Bật chế độ Cảnh báo dịch PHCR -> bấm ⤓ Excel gửi metric: "phcr" và SVG mang màu cảnh báo đỏ/vàng.
      const phcrBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("Cảnh báo dịch"))!;
      await act(async () => {
        phcrBtn.click();
      });
      expect(phcrBtn.getAttribute("aria-pressed")).toBe("true");

      await act(async () => {
        mapBtn().click();
      });
      const second = calls.filter((c) => c.method === "analysis.exportCharts").at(-1)!.params;
      expect(second.only).toBe("mapSvg");
      const secondEpi = (second.maps as { epi?: { metric: string; png: string; ratio: number } }).epi!;
      expect(secondEpi.metric).toBe("phcr");
      expect(secondEpi.png).toBe(FAKE_PNG_BASE64);
      expect(stub.svgs.at(-1)).toContain("#c62828");
      expect(stub.svgs.at(-1)).toContain("#e6a100");
    } finally {
      stub.restore();
    }
  });

  it("Quality xuất riêng qualityRecentChart, kvpnChart và bản đồ chất lượng qmapSvg kèm PNG, báo lỗi rõ khi export.busy", async () => {
    const stub = stubMapCanvas();
    try {
      let failNext = false;
      const calls: { method: string; params: Record<string, unknown> }[] = [];
      const bridge: Bridge = {
        call: vi.fn(async (method: string, params?: unknown) => {
          calls.push({ method, params: (params ?? {}) as Record<string, unknown> });
          if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
          if (method === "analysis.exportCharts") {
            if (failNext) throw new Error("Đang lưu một tệp khác.");
            return { saved: true, fileName: "HEAD_BieuDo_TINH_20261217.xlsx", folder: "D:\\Bao cao" };
          }
          return null;
        }) as Bridge["call"],
        on: () => () => {},
      };

      const result = mockAnalysis({}, TIER_TINH, DATASET);
      const el = await render(
        <Quality
          bridge={bridge}
          result={result}
          tier={TIER_TINH}
          query={emptyQuery()}
          update={() => {}}
          refresh={() => {}}
          mapField="flag"
          onMapField={() => {}}
        />,
      );

      // Xuất XNNM cascade (qualityRecentChart) -> không gửi maps.
      const xnnmBtn = el.querySelector<HTMLButtonElement>('button[data-export-chart="qualityRecentChart"]')!;
      expect(xnnmBtn).toBeTruthy();
      await act(async () => {
        xnnmBtn.click();
      });
      const xnnmCall = calls.filter((c) => c.method === "analysis.exportCharts").at(-1)!.params;
      expect(xnnmCall.only).toBe("qualityRecentChart");
      expect(xnnmCall.maps).toBeUndefined();

      // Xuất CompareCard (kvpnChart).
      const kvpnBtn = el.querySelector<HTMLButtonElement>('button[data-export-chart="kvpnChart"]')!;
      expect(kvpnBtn).toBeTruthy();
      await act(async () => {
        kvpnBtn.click();
      });
      expect(calls.filter((c) => c.method === "analysis.exportCharts").at(-1)!.params.only).toBe("kvpnChart");

      // Xuất bản đồ chất lượng (qmapSvg) -> gửi maps.quality PNG.
      const qmapBtn = el.querySelector<HTMLButtonElement>('button[data-export-chart="qmapSvg"]')!;
      expect(qmapBtn).toBeTruthy();
      await act(async () => {
        qmapBtn.click();
      });
      const qmapCall = calls.filter((c) => c.method === "analysis.exportCharts").at(-1)!.params;
      expect(qmapCall.only).toBe("qmapSvg");
      const qPic = (qmapCall.maps as { quality?: { metric: string; png: string } }).quality!;
      expect(qPic.metric).toBe("flag");
      expect(qPic.png).toBe(FAKE_PNG_BASE64);

      // Khi C# trả export.busy -> hiện thông báo lỗi và mở khóa lại nút.
      failNext = true;
      await act(async () => {
        xnnmBtn.click();
      });
      expect(el.querySelector('[role="alert"]')?.textContent).toContain("Đang lưu một tệp khác.");
      expect(xnnmBtn.disabled).toBe(false);
    } finally {
      stub.restore();
    }
  });

  it("mockHost kiểm tra mã only đồng bộ C# và từ chối mã sai hoặc bản đồ thiếu ảnh", async () => {
    window.history.replaceState({}, "", "/?state=unlocked&data=1");
    const bridge = createBridge(mockTransport());

    const okChart = await bridge.call<{ saved: boolean; fileName: string }>("analysis.exportCharts", { only: "trend" });
    expect(okChart.saved).toBe(true);
    expect(okChart.fileName).toMatch(/^HEAD_BieuDo_TINH_\d{8}\.xlsx$/);

    const okMap = await bridge.call<{ saved: boolean }>("analysis.exportCharts", {
      only: "mapSvg",
      maps: { epi: { metric: "phcr", png: FAKE_PNG_BASE64, ratio: 0.7 } },
    });
    expect(okMap.saved).toBe(true);

    await expect(bridge.call("analysis.exportCharts", { only: "" })).rejects.toThrow("Mã biểu đồ không hợp lệ.");
    await expect(bridge.call("analysis.exportCharts", { only: "sai-ma" })).rejects.toThrow("Mã biểu đồ không hợp lệ.");
    await expect(bridge.call("analysis.exportCharts", { only: "mapSvg" })).rejects.toThrow("Thiếu ảnh bản đồ để xuất.");
    await expect(bridge.call("analysis.exportCharts", { only: "qmapSvg" })).rejects.toThrow("Thiếu ảnh bản đồ để xuất.");
  });
});
