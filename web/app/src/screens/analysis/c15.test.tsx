import { act, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { emptyQuery } from "../../work/analysis";
import { epiLayer, formatMapValue, PHCR_METRIC_ID, type MapLayer } from "../../work/communeMap";
import type { TierSelection } from "../../work/work";
import { Epidemic } from "./Epidemic";
import { EpiMapCard, EpiMapTopCard } from "./MapCards";
import { Quality } from "./Quality";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER_TW: TierSelection = {
  id: "TW",
  area: { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: null },
  label: "Tuyến Trung ương",
  shortLabel: "Tuyến Trung ương",
  areaLabel: "Toàn quốc (34 tỉnh/TP · 4 Viện)",
};

const DATASET = { fileName: "GSCB_ToanQuoc_30112026.xlsx", exportDate: "2026-11-30", rowCount: 32500 };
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

function createTwBridge(calls: { method: string; params: Record<string, unknown> }[] = []): Bridge {
  return {
    call: vi.fn(async (method: string, params?: unknown) => {
      const p = (params ?? {}) as Record<string, unknown>;
      calls.push({ method, params: p });
      if (method === "analysis.mapShapes") return mockMapShapes(undefined, String(p.key ?? "01,02,03,04"));
      if (method === "analysis.exportCharts") return { saved: true, fileName: "HEAD_BieuDo_TW_20261218.xlsx", folder: "D:\\Bao cao" };
      if (method === "prefs.get") return null;
      if (method === "prefs.set") return null;
      return null;
    }) as Bridge["call"],
    on: () => () => {},
  };
}

function radio(el: HTMLElement, groupLabel: string, text: string): HTMLButtonElement {
  const btn = Array.from(el.querySelectorAll<HTMLButtonElement>(`[aria-label="${groupLabel}"] button[role="radio"]`)).find(
    (b) => b.textContent?.trim() === text,
  );
  if (!btn) throw new Error(`Không tìm thấy nút "${text}" trong nhóm "${groupLabel}"`);
  return btn;
}

/** Đếm số đường lưới xã trong SVG ảnh xuất (nét màu nền trắng #ffffff của LIGHT_COLORS["--color-surface"]). */
function gridStrokeCount(svg: string): number {
  return (svg.match(/<path [^>]*fill="none"[^>]*stroke="#ffffff"/g) ?? []).length;
}

describe("C15: Giao nhau lớp tỉnh (PR #3) – PHCR – Excel – nhãn số liệu", () => {
  it("(a) Lớp tỉnh bật ⚠ Cảnh báo dịch tự chuyển sang lớp xã + chú giải PHCR; chuyển về Tỉnh khôi phục chỉ số trước", async () => {
    const result = mockAnalysis({}, TIER_TW, DATASET);
    expect(result.map.epi?.byProvince?.provinces).toHaveLength(4);
    expect(result.map.epi?.phcr?.units).toHaveLength(44);

    // Quy tắc 3a trong epiLayer: khi đang ở PHCR thì luôn trả prov: null và inFilter theo xã.
    const forced = epiLayer(result.map.epi!, PHCR_METRIC_ID, "province");
    expect(forced.prov).toBeNull();
    expect(forced.inFilter).toBe(result.map.epi!.inFilter);

    const bridge = createTwBridge();
    const layerChanges: MapLayer[] = [];

    function TwMapHarness() {
      const [metric, setMetric] = useState("cumulative");
      const [layer, setLayer] = useState<MapLayer>("province");
      return (
        <>
          <EpiMapCard
            bridge={bridge}
            result={result}
            query={emptyQuery()}
            update={() => {}}
            canFilter
            metricId={metric}
            onMetric={setMetric}
            layer={layer}
            onLayer={(l) => {
              layerChanges.push(l);
              setLayer(l);
            }}
          />
          <EpiMapTopCard bridge={bridge} result={result} metricId={metric} layer={layer} />
        </>
      );
    }

    const el = await render(<TwMapHarness />);

    // Ban đầu ở lớp Tỉnh: tiêu đề theo tỉnh, thẻ top theo tỉnh, không có lưới xã.
    expect(el.textContent).toContain("Bản đồ theo tỉnh, thành phố");
    expect(el.textContent).toContain("Tỉnh/TP cao nhất theo bản đồ");
    expect(radio(el, "Lớp bản đồ", "Tỉnh").getAttribute("aria-checked")).toBe("true");
    expect(el.querySelectorAll('svg path[stroke="var(--color-surface)"]')).toHaveLength(0);

    // Bấm "⚠ Cảnh báo dịch": tự chuyển lớp sang Xã, hiện chú giải PHCR và danh sách xã cảnh báo.
    const phcrBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("Cảnh báo dịch"))!;
    expect(phcrBtn.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      phcrBtn.click();
    });

    expect(layerChanges).toEqual(["commune"]);
    expect(phcrBtn.getAttribute("aria-pressed")).toBe("true");
    expect(radio(el, "Lớp bản đồ", "Xã").getAttribute("aria-checked")).toBe("true");
    expect(el.textContent).toContain("Bản đồ theo xã, phường");
    expect(el.textContent).toContain("Xã, phường cảnh báo dịch (PHCR)");
    expect(el.textContent).toContain("Đỏ: X > μ+2σ & X > μ+2");
    expect(el.textContent).toContain("Vàng: tháng T ≥ ngưỡng tỉnh");
    expect(el.textContent).toContain("Không vượt ngưỡng");
    expect(el.querySelectorAll('svg path[stroke="var(--color-surface)"]')).toHaveLength(44);
    expect(el.querySelectorAll('svg path[fill="var(--color-map-alert-red)"]').length).toBeGreaterThan(0);

    // Đang bật PHCR mà bấm chuyển "Lớp bản đồ" sang "Tỉnh" -> quay lại chỉ số trước đó ở lớp Tỉnh.
    await act(async () => {
      radio(el, "Lớp bản đồ", "Tỉnh").click();
    });

    expect(layerChanges).toEqual(["commune", "province"]);
    expect(phcrBtn.getAttribute("aria-pressed")).toBe("false");
    expect(radio(el, "Lớp bản đồ", "Tỉnh").getAttribute("aria-checked")).toBe("true");
    expect(el.textContent).toContain("Bản đồ theo tỉnh, thành phố");
    expect(el.textContent).toContain("Tỉnh/TP cao nhất theo bản đồ");
    expect(el.querySelectorAll('svg path[stroke="var(--color-surface)"]')).toHaveLength(0);
  });

  it("(b) Nút ⤓ Excel (mapSvg, qmapSvg) hiện ở cả 2 lớp và vẽ SVG tương ứng (lớp tỉnh không lưới xã, lớp xã & PHCR có lưới xã)", async () => {
    const stub = stubMapCanvas();
    try {
      const calls: { method: string; params: Record<string, unknown> }[] = [];
      const bridge = createTwBridge(calls);
      const result = mockAnalysis({}, TIER_TW, DATASET);

      function BothMapsHarness() {
        const [metric, setMetric] = useState("cumulative");
        const [field, setField] = useState("flag");
        const [layer, setLayer] = useState<MapLayer>("province");
        const query = useMemo(() => emptyQuery(), []);
        return (
          <>
            <div data-zone="epi">
              <EpiMapCard
                bridge={bridge}
                result={result}
                query={query}
                update={() => {}}
                canFilter
                metricId={metric}
                onMetric={setMetric}
                layer={layer}
                onLayer={setLayer}
              />
            </div>
            <div data-zone="quality">
              <Quality
                bridge={bridge}
                result={result}
                tier={TIER_TW}
                query={query}
                update={() => {}}
                refresh={() => {}}
                mapField={field}
                onMapField={setField}
                layer={layer}
                onLayer={setLayer}
              />
            </div>
          </>
        );
      }

      const el = await render(<BothMapsHarness />);
      const epiZone = el.querySelector<HTMLElement>('[data-zone="epi"]')!;
      const qualityZone = el.querySelector<HTMLElement>('[data-zone="quality"]')!;

      // 1. Lớp Tỉnh: cả mapSvg và qmapSvg đều hiện nút ⤓ Excel và vẽ SVG không có lưới xã (!groups === false).
      const epiBtn = () => epiZone.querySelector<HTMLButtonElement>('button[data-export-chart="mapSvg"]')!;
      const qBtn = () => qualityZone.querySelector<HTMLButtonElement>('button[data-export-chart="qmapSvg"]')!;
      expect(epiBtn().textContent).toBe("⤓ Excel");
      expect(qBtn().textContent).toBe("⤓ Excel");

      await act(async () => {
        epiBtn().click();
      });
      const epiProvinceSvg = stub.svgs.at(-1)!;
      expect(gridStrokeCount(epiProvinceSvg)).toBe(0);
      expect(calls.filter((c) => c.method === "analysis.exportCharts").at(-1)?.params).toMatchObject({
        only: "mapSvg",
        maps: { epi: { metric: "cumulative" } },
      });

      await act(async () => {
        qBtn().click();
      });
      const qProvinceSvg = stub.svgs.at(-1)!;
      expect(gridStrokeCount(qProvinceSvg)).toBe(0);
      expect(calls.filter((c) => c.method === "analysis.exportCharts").at(-1)?.params).toMatchObject({
        only: "qmapSvg",
        maps: { quality: { metric: "flag" } },
      });

      // 2. Chuyển sang lớp Xã: cả mapSvg và qmapSvg vẽ SVG có đủ 44 đường lưới xã (!groups === true).
      await act(async () => {
        radio(epiZone, "Lớp bản đồ", "Xã").click();
      });
      expect(epiBtn().textContent).toBe("⤓ Excel");
      expect(qBtn().textContent).toBe("⤓ Excel");

      await act(async () => {
        epiBtn().click();
      });
      const epiCommuneSvg = stub.svgs.at(-1)!;
      expect(gridStrokeCount(epiCommuneSvg)).toBe(44);

      await act(async () => {
        qBtn().click();
      });
      const qCommuneSvg = stub.svgs.at(-1)!;
      expect(gridStrokeCount(qCommuneSvg)).toBe(44);

      // 3. Bật PHCR từ lớp Tỉnh: xuất mapSvg luôn vẽ theo lớp xã (44 đường lưới xã) với metric="phcr" và chú giải PHCR.
      await act(async () => {
        radio(epiZone, "Lớp bản đồ", "Tỉnh").click();
      });
      const phcrBtn = Array.from(epiZone.querySelectorAll("button")).find((b) => b.textContent?.includes("Cảnh báo dịch"))!;
      await act(async () => {
        phcrBtn.click();
      });
      await act(async () => {
        epiBtn().click();
      });
      const phcrSvg = stub.svgs.at(-1)!;
      expect(gridStrokeCount(phcrSvg)).toBe(44);
      expect(phcrSvg).toContain("Đỏ: X &gt; μ+2σ &amp; X &gt; μ+2");
      expect(calls.filter((c) => c.method === "analysis.exportCharts").at(-1)?.params).toMatchObject({
        only: "mapSvg",
        maps: { epi: { metric: PHCR_METRIC_ID } },
      });
    } finally {
      stub.restore();
    }
  });

  it("(d) Công tắc Nhãn số liệu (showLabels C10) bật/tắt không làm hỏng chú thích tên tỉnh & số liệu khi rê chuột ở lớp tỉnh", async () => {
    const bridge = createTwBridge();
    const result = mockAnalysis({}, TIER_TW, DATASET);
    const provLayer = result.map.epi!.byProvince!;
    const prov0Name = provLayer.provinces[0]!;
    const prov0Val = formatMapValue(provLayer.metrics[0]!.values[0] ?? null, provLayer.metrics[0]!.kind);
    const prov1Name = provLayer.provinces[1]!;
    const prov1Val = formatMapValue(provLayer.metrics[0]!.values[1] ?? null, provLayer.metrics[0]!.kind);

    function EpidemicTwHarness() {
      const [metric, setMetric] = useState("cumulative");
      const [layer, setLayer] = useState<MapLayer>("province");
      const [showLabels, setShowLabels] = useState(true);
      const query = useMemo(() => emptyQuery(), []);
      return (
        <Epidemic
          bridge={bridge}
          result={result}
          tier={TIER_TW}
          query={query}
          update={() => {}}
          refresh={() => {}}
          metric={metric}
          onMetric={setMetric}
          layer={layer}
          onLayer={setLayer}
          showLabels={showLabels}
          onShowLabels={setShowLabels}
        />
      );
    }

    const el = await render(<EpidemicTwHarness />);

    const hoverProvinceUnit = async (unitIndex: number) => {
      const path = el.querySelector<SVGPathElement>(`svg[aria-label^="Bản đồ theo tỉnh"] path[data-i="${unitIndex}"]`);
      expect(path, `thiếu path data-i=${unitIndex}`).not.toBeNull();
      await act(async () => {
        path!.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 120, clientY: 160 }));
        path!.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 120, clientY: 160 }));
      });
      const tip = el.querySelector<HTMLElement>('[role="presentation"]');
      expect(tip, "chú thích bản đồ phải hiện khi rê chuột").not.toBeNull();
      return tip!.textContent ?? "";
    };

    // 1. Nhãn số liệu đang BẬT: biểu đồ có nhãn, rê chuột lên lớp tỉnh hiện đúng tên tỉnh và số liệu.
    const sw = () => el.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(sw().getAttribute("aria-checked")).toBe("true");
    expect(el.querySelectorAll("[data-chart-label]").length).toBeGreaterThan(20);

    const tipOn0 = await hoverProvinceUnit(0);
    expect(tipOn0).toContain(prov0Name);
    expect(tipOn0).toContain(prov0Val);

    const tipOn1 = await hoverProvinceUnit(11);
    expect(tipOn1).toContain(prov1Name);
    expect(tipOn1).toContain(prov1Val);

    // 2. Tắt Nhãn số liệu: ẩn nhãn trên biểu đồ, nhưng chú thích tên tỉnh & số liệu khi rê chuột vẫn hoạt động nguyên vẹn.
    await act(async () => {
      sw().click();
    });
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(el.querySelectorAll("[data-chart-label]")).toHaveLength(0);

    const tipOff0 = await hoverProvinceUnit(0);
    expect(tipOff0).toContain(prov0Name);
    expect(tipOff0).toContain(prov0Val);

    const tipOff1 = await hoverProvinceUnit(11);
    expect(tipOff1).toContain(prov1Name);
    expect(tipOff1).toContain(prov1Val);
  });
});
