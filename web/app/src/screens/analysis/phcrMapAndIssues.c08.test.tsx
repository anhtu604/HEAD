import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { mockIssues } from "../../dev/mockIssues";
import { emptyQuery } from "../../work/analysis";
import { PHCR_METRIC_ID } from "../../work/communeMap";
import type { PhcrParams } from "../../work/issues";
import type { TierSelection } from "../../work/work";
import { Issues } from "./Issues";
import { EpiMapCard, EpiMapTopCard } from "./MapCards";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER_TINH: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const TIER_TW: TierSelection = {
  id: "TW",
  area: { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: null },
  label: "Tuyến Trung ương",
  shortLabel: "Tuyến Trung ương",
  areaLabel: "Toàn quốc",
};

const DATASET = { fileName: "GSCB_AnHoa_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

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
  vi.useRealTimers();
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function MapHarness() {
  const [metric, setMetric] = useState("cumulative");
  const result = mockAnalysis({}, TIER_TINH, DATASET);
  const bridge: Bridge = {
    call: vi.fn(async (method: string) => {
      if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
      return null;
    }) as Bridge["call"],
    on: () => () => {},
  };
  return (
    <>
      <EpiMapCard bridge={bridge} result={result} query={emptyQuery()} update={() => {}} canFilter metricId={metric} onMetric={setMetric} />
      <EpiMapTopCard bridge={bridge} result={result} metricId={metric} />
    </>
  );
}

describe("C08: Bản đồ cảnh báo dịch PHCR và bảng PHCR trên màn Vấn đề", () => {
  it("EpiMapCard có nút ⚠ Cảnh báo dịch bật chế độ tô màu PHCR, chú giải, ghi chú dự thảo và danh sách xã cảnh báo", async () => {
    const el = await render(<MapHarness />);

    const btn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("Cảnh báo dịch"))!;
    expect(btn).toBeTruthy();
    expect(btn.getAttribute("aria-pressed")).toBe("false");

    await act(async () => {
      btn.click();
    });
    expect(btn.getAttribute("aria-pressed")).toBe("true");

    const text = el.textContent ?? "";
    expect(text).toContain("Cảnh báo dịch (PHCR)");
    expect(text).toContain("Đỏ: X > μ+2σ & X > μ+2");
    expect(text).toContain("Vàng: tháng T ≥ ngưỡng tỉnh");
    expect(text).toContain("Không vượt ngưỡng");
    expect(text).toContain("Theo dự thảo HD PHCR 01/12/2026");
    expect(text).toContain("Xã, phường cảnh báo dịch (PHCR)");
    expect(text).toContain("Phường An Lạc");
    expect(text).toContain("Xã Bình Minh");

    // Tô màu các path xã theo biến màu PHCR (đỏ, vàng, xanh).
    const paths = Array.from(el.querySelectorAll('svg path[fill^="var(--color-map-alert-"]')).map((p) => p.getAttribute("fill"));
    expect(paths).toContain("var(--color-map-alert-red)");
    expect(paths).toContain("var(--color-map-alert-yellow)");
    expect(paths).toContain("var(--color-map-alert-ok)");

    // Bấm lại nút Cảnh báo dịch -> quay lại chỉ số trước.
    await act(async () => {
      btn.click();
    });
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    expect(el.textContent).toContain("Xã, phường cao nhất theo bản đồ");
  });

  it("Issues hiện bảng PHCR theo xã/phường cho tuyến 1 tỉnh, PHCR theo tỉnh cho tuyến nhiều tỉnh và gọi onPhcrChanged khi lưu", async () => {
    vi.useFakeTimers();
    let phcrParams: PhcrParams = { minExcess: 2, sdMode: "sample", evalMonth: "", minMonthlyByProvince: {} };
    let currentTier = TIER_TINH;
    const onPhcrChanged = vi.fn();

    const bridge: Bridge = {
      call: vi.fn(async (method: string, params?: unknown) => {
        if (method === "analysis.phcrSet") {
          phcrParams = params as PhcrParams;
          return phcrParams;
        }
        if (method === "analysis.issues") {
          return mockIssues(null, currentTier, phcrParams);
        }
        return null;
      }) as Bridge["call"],
      on: () => () => {},
    };

    const el = await render(<Issues bridge={bridge} tier={TIER_TINH} query={emptyQuery()} onPhcrChanged={onPhcrChanged} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300);
    });

    // Tuyến tỉnh (1 tỉnh): hiện bảng PHCR theo xã, phường.
    expect(el.textContent).toContain("PHCR theo xã, phường");
    expect(el.textContent).not.toContain("PHCR theo tỉnh");
    expect(el.textContent).toContain("Phường An Lạc");
    expect(el.textContent).toContain("Xã Bình Minh");

    // Chỉnh tham số PHCR -> lưu gọi onPhcrChanged để đồng bộ bản đồ dịch tễ.
    const editBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Chỉnh")!;
    await act(async () => {
      editBtn.click();
    });
    const saveBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Lưu")!;
    await act(async () => {
      saveBtn.click();
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(onPhcrChanged).toHaveBeenCalledTimes(1);

    // Tuyến Trung ương (nhiều tỉnh): hiện bảng PHCR theo tỉnh.
    currentTier = TIER_TW;
    await act(async () => {
      root!.render(<Issues bridge={bridge} tier={TIER_TW} query={emptyQuery()} onPhcrChanged={onPhcrChanged} />);
      await vi.advanceTimersByTimeAsync(300);
    });
    expect(el.textContent).toContain("PHCR theo tỉnh");
    expect(el.textContent).not.toContain("PHCR theo xã, phường");
    expect(PHCR_METRIC_ID).toBe("phcr");
  });
});
