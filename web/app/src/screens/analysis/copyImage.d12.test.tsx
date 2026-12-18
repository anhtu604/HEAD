import { act, useMemo, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBridge, type Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { mockTransport } from "../../dev/mockHost";
import { emptyQuery } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { COPIED_MESSAGE } from "./ChartExcelButton";
import { Epidemic } from "./Epidemic";
import { Quality } from "./Quality";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};
const DATASET = { fileName: "GSCB_AnHoa_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a8m0AAAAASUVORK5CYII=";

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => root!.render(node));
  return container;
}

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (root) await act(async () => root!.unmount());
  root = null;
  container?.remove();
  container = null;
});

function stubCanvas() {
  const svgs: string[] = [];
  class FakeImage {
    set src(v: string) {
      if (v.startsWith("data:image/svg+xml")) svgs.push(decodeURIComponent(v.slice(v.indexOf(",") + 1)));
    }
    decode() {
      return Promise.resolve();
    }
  }
  vi.stubGlobal("Image", FakeImage as unknown as typeof Image);
  const ctx = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(`data:image/png;base64,${PNG}`);
  return svgs;
}

function fakeBridge(fail?: string) {
  const calls: { method: string; params: Record<string, unknown> }[] = [];
  const bridge: Bridge = {
    call: vi.fn(async (method: string, params?: unknown) => {
      calls.push({ method, params: (params ?? {}) as Record<string, unknown> });
      if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
      if (method === "app.copyImage" && fail) throw new Error(fail);
      return { copied: true };
    }) as Bridge["call"],
    on: () => () => {},
  };
  return { bridge, calls };
}

function EpiHarness({ bridge, can }: { bridge: Bridge; can: boolean }) {
  const [metric, setMetric] = useState("cumulative");
  const result = useMemo(() => mockAnalysis({}, TIER, DATASET), []);
  const query = useMemo(() => emptyQuery(), []);
  return (
    <Epidemic bridge={bridge} result={result} tier={TIER} query={query} update={() => {}} refresh={() => {}} metric={metric} onMetric={setMetric} canCopyImage={can} />
  );
}

function QualityHarness({ bridge, can }: { bridge: Bridge; can: boolean }) {
  const [field, setField] = useState("flag");
  const result = useMemo(() => mockAnalysis({}, TIER, DATASET), []);
  const query = useMemo(() => emptyQuery(), []);
  return (
    <Quality bridge={bridge} result={result} tier={TIER} query={query} update={() => {}} refresh={() => {}} mapField={field} onMapField={setField} canCopyImage={can} />
  );
}

const click = async (b: HTMLElement) => {
  await act(async () => {
    b.click();
    await new Promise((r) => setTimeout(r, 0));
  });
};

describe("D12: Chép ảnh bản đồ", () => {
  it("nút Chép ảnh nằm ngay sau nút Excel của bản đồ dịch tễ, gửi PNG qua app.copyImage và báo đã chép", async () => {
    const svgs = stubCanvas();
    const { bridge, calls } = fakeBridge();
    const el = await render(<EpiHarness bridge={bridge} can />);
    const copy = el.querySelector<HTMLButtonElement>('button[data-copy-chart="mapSvg"]')!;
    expect(copy.textContent).toBe("⧉ Chép ảnh");
    expect(copy.previousElementSibling?.getAttribute("data-export-chart")).toBe("mapSvg");
    // Biểu đồ thường không có nút chép ảnh.
    expect(el.querySelectorAll("button[data-copy-chart]").length).toBe(1);
    await click(copy);
    const sent = calls.filter((c) => c.method === "app.copyImage");
    expect(sent).toEqual([{ method: "app.copyImage", params: { png: PNG } }]);
    expect(calls.some((c) => c.method === "analysis.exportCharts")).toBe(false);
    expect(svgs.length).toBe(1);
    expect(el.ownerDocument.body.textContent).toContain(COPIED_MESSAGE);
  });

  it("bản đồ chất lượng cũng có nút; lỗi chép báo đúng việc, không nói là xuất Excel", async () => {
    stubCanvas();
    const { bridge } = fakeBridge("Không chép được ảnh. Thử lại sau giây lát.");
    const el = await render(<QualityHarness bridge={bridge} can />);
    await click(el.querySelector<HTMLButtonElement>('button[data-copy-chart="qmapSvg"]')!);
    const alert = el.ownerDocument.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Không chép được ảnh: Không chép được ảnh. Thử lại sau giây lát.");
    expect(alert?.textContent).not.toContain("Excel");
  });

  it("máy không chép được ảnh (host.info clipboardImage khác true) thì không có nút", async () => {
    const { bridge } = fakeBridge();
    const el = await render(
      <>
        <EpiHarness bridge={bridge} can={false} />
        <QualityHarness bridge={bridge} can={false} />
      </>,
    );
    expect(el.querySelectorAll("button[data-copy-chart]").length).toBe(0);
    expect(el.querySelector('button[data-export-chart="mapSvg"]')).toBeTruthy();
  });

  it("máy chủ giả: chỉ chép khi phiên mở và nội dung là PNG", async () => {
    const bridge = createBridge(mockTransport(), 5_000);
    const info = await bridge.call<{ clipboardImage?: boolean }>("host.info");
    expect(info.clipboardImage).toBe(true);
    await expect(bridge.call("app.copyImage", { png: PNG })).rejects.toThrow();
  });
});
