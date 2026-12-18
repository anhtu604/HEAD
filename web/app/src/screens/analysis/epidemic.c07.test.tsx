import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { emptyQuery } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { Epidemic } from "./Epidemic";
import { Quality } from "./Quality";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER_XA: TierSelection = {
  id: "XA",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: "90001", communeName: "Phường An Lạc", institute: null },
  label: "Tuyến Xã / Phường",
  shortLabel: "Tuyến xã",
  areaLabel: "Phường An Lạc, Tỉnh An Hòa",
};

const TIER_TINH: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const TIER_VIEN: TierSelection = {
  id: "VIEN",
  area: { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: "IPHCM" },
  label: "Tuyến Viện (Khu vực)",
  shortLabel: "Tuyến Viện",
  areaLabel: "Viện Pasteur TP. Hồ Chí Minh",
};

const TIER_TW: TierSelection = {
  id: "TW",
  area: { provinceCode: null, provinceName: null, communeCode: null, communeName: null, institute: null },
  label: "Tuyến Trung ương",
  shortLabel: "Tuyến Trung ương",
  areaLabel: "Toàn quốc (34 tỉnh/TP · 4 Viện)",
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
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

function createFakeBridge() {
  const calls: { method: string; params: unknown }[] = [];
  const bridge: Bridge = {
    call: vi.fn(async (method: string, params?: unknown) => {
      calls.push({ method, params });
      if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
      return { ok: true };
    }) as Bridge["call"],
    on: () => () => {},
  };
  return { bridge, calls };
}

async function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  await act(async () => {
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("C07: Dân số nhập tay và bảng so sánh ở màn Chất lượng", () => {
  it("Epidemic hiển thị ô Dân số, nút ↺ Mặc định, lưu số nhập tay, báo lỗi số âm và xóa về mặc định", async () => {
    const { bridge, calls } = createFakeBridge();
    const overrides = new Map<string, number>();
    const refresh = vi.fn();

    const resultDefault = mockAnalysis({}, TIER_TINH, DATASET, undefined, new Set(), overrides);
    const el = await render(
      <Epidemic
        bridge={bridge}
        result={resultDefault}
        tier={TIER_TINH}
        query={emptyQuery()}
        update={() => {}}
        refresh={refresh}
        metric="cumulative"
        onMetric={() => {}}
      />,
    );

    expect(el.textContent).toContain("dân số TB 2025 (Cục Thống kê)");
    const input = () => el.querySelector<HTMLInputElement>('input[aria-label="Dân số"]')!;
    const resetBtn = () => Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("↺ Mặc định"))!;

    expect(input().value).toBe("3.000.000");
    expect(resetBtn().disabled).toBe(true);

    // Nhập số sai -> báo lỗi, không gọi cầu nối.
    await setInputValue(input(), "0");
    await act(async () => {
      input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(el.querySelector('[role="alert"]')?.textContent).toContain("số nguyên dương");
    expect(calls.filter((c) => c.method === "analysis.populationSet")).toHaveLength(0);

    // Nhập số hợp lệ -> gọi analysis.populationSet và refresh.
    await setInputValue(input(), "2500000");
    await act(async () => {
      input().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    });
    expect(calls.filter((c) => c.method === "analysis.populationSet")).toEqual([
      { method: "analysis.populationSet", params: { key: "Tỉnh An Hòa", value: 2500000 } },
    ]);
    expect(refresh).toHaveBeenCalledTimes(1);

    // Khi dữ liệu trả lại overridden=true -> hiện "dân số nhập tay", tỷ lệ mới và bật nút ↺ Mặc định.
    overrides.set("Tỉnh An Hòa", 2500000);
    const resultOverridden = mockAnalysis({}, TIER_TINH, DATASET, undefined, new Set(), overrides);
    await act(async () => {
      root!.render(
        <Epidemic
          bridge={bridge}
          result={resultOverridden}
          tier={TIER_TINH}
          query={emptyQuery()}
          update={() => {}}
          refresh={refresh}
          metric="cumulative"
          onMetric={() => {}}
        />,
      );
    });

    expect(el.textContent).toContain("dân số nhập tay");
    expect(el.textContent).toContain("241,4");
    expect(resetBtn().disabled).toBe(false);

    // Bấm ↺ Mặc định -> gửi value: null và refresh.
    await act(async () => {
      resetBtn().click();
    });
    expect(calls.filter((c) => c.method === "analysis.populationSet").at(-1)).toEqual({
      method: "analysis.populationSet",
      params: { key: "Tỉnh An Hòa", value: null },
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("Quality ẩn bảng so sánh ở tuyến xã (XA) và hiện bảng so sánh ở tuyến TINH, VIEN, TW đồng bộ analysis.kvpnSet", async () => {
    const { bridge, calls } = createFakeBridge();
    const refresh = vi.fn();

    // 1. Tuyến xã (XA): ẩn CompareCard.
    const xaResult = mockAnalysis({}, TIER_XA, DATASET);
    const el = await render(
      <Quality
        bridge={bridge}
        result={xaResult}
        tier={TIER_XA}
        query={emptyQuery()}
        update={() => {}}
        refresh={refresh}
        mapField="flag"
        onMapField={() => {}}
      />,
    );
    expect(el.textContent).not.toContain("So với khu vực và cả nước");
    expect(el.textContent).not.toContain("So với cả nước");

    // 2. Tuyến tỉnh (TINH): hiện CompareCard và gọi được analysis.kvpnSet + refresh.
    const tinhResult = mockAnalysis({}, TIER_TINH, DATASET);
    await act(async () => {
      root!.render(
        <Quality
          bridge={bridge}
          result={tinhResult}
          tier={TIER_TINH}
          query={emptyQuery()}
          update={() => {}}
          refresh={refresh}
          mapField="flag"
          onMapField={() => {}}
        />,
      );
    });
    expect(el.textContent).toContain("So với khu vực và cả nước");

    const openBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent?.includes("Nhập số"))!;
    await act(async () => {
      openBtn.click();
    });
    const saveBtn = Array.from(el.querySelectorAll("button")).find((b) => b.textContent === "Lưu")!;
    await act(async () => {
      saveBtn.click();
    });
    expect(calls.some((c) => c.method === "analysis.kvpnSet")).toBe(true);
    expect(refresh).toHaveBeenCalled();

    // 3. Tuyến Viện (VIEN) và Trung ương (TW): hiện CompareCard "So với cả nước".
    for (const tier of [TIER_VIEN, TIER_TW]) {
      const r = mockAnalysis({}, tier, DATASET);
      await act(async () => {
        root!.render(
          <Quality
            bridge={bridge}
            result={r}
            tier={tier}
            query={emptyQuery()}
            update={() => {}}
            refresh={refresh}
            mapField="flag"
            onMapField={() => {}}
          />,
        );
      });
      expect(el.textContent).toContain("So với cả nước");
    }
  });
});

describe("C17-A1: dân số dưới cấp tỉnh", () => {
  it.each([
    [TIER_XA, {}],
    [TIER_TINH, { communeKey: ["Tỉnh An Hòa|Xã Bình Minh"] }],
    [TIER_TINH, { region: ["Bình Minh cũ"] }],
  ])("không lấy số cấp tỉnh khi thiếu dân số địa bàn (%#)", async (tier, filter) => {
    const { bridge } = createFakeBridge();
    const query = { ...emptyQuery(), filter };
    const result = mockAnalysis(query, tier, DATASET, undefined, new Set(), new Map([["Tỉnh An Hòa", 3500000]]));
    const el = await render(
      <Epidemic bridge={bridge} result={result} tier={tier} query={query} update={() => {}} refresh={() => {}}
        metric="cumulative" onMetric={() => {}} />,
    );
    expect(el.textContent).toContain("Chưa có dân số cho phạm vi này — nhập dân số để tính tỷ lệ");
    expect(el.textContent).not.toContain("Chưa có dân số mặc định");
    expect(el.querySelector<HTMLInputElement>('input[aria-label="Dân số"]')!.value).toBe("");
  });
});

describe("D03: Chuỗi 95-95-95", () => {
  it.each([TIER_XA, TIER_TINH, TIER_VIEN, TIER_TW])("phạm vi $id", async tier => {
    const { bridge, calls } = createFakeBridge();
    const result = mockAnalysis({}, tier, DATASET);
    const el = await render(<Epidemic bridge={bridge} result={result} tier={tier} query={emptyQuery()}
      update={() => {}} refresh={() => {}} metric="cumulative" onMetric={() => {}} />);
    if (tier.id === "XA") {
      expect(el.textContent).not.toContain("Chuỗi 95-95-95");
      return;
    }
    expect(el.textContent).toContain("Chưa có số ước tính cho phạm vi này — nhập để tính");
    expect(el.textContent).toContain("95 thứ 1—");
    const input = el.querySelector<HTMLInputElement>('input[aria-label="Số ước tính"]')!;
    await setInputValue(input, "6700");
    await act(async () => { input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
    expect(calls).toContainEqual({ method: "analysis.estimateSet", params: { key: result.epi.populationInfo!.key, value: 6700 } });
  });
});

it("D04 hiện ghi chú tử vong thiếu ngày dưới miền tháng và ẩn lựa chọn xu hướng năm", async () => {
  const period = { y1: 2026, y2: 2026, m1: 3, m2: 4, full: true };
  const result = mockAnalysis({ period }, TIER_TINH, DATASET, undefined, new Set());
  const warning = "2 ca tử vong không rõ ngày, không xếp được theo tháng";
  delete result.epi.charts.trend;
  result.epi.charts.deadAge = {
    kind: "area", title: "Tử vong theo nhóm tuổi theo tháng, năm 2026", warning,
    note: "", empty: "", labels: ["Tháng 3", "Tháng 4"],
    series: [{ name: "Không rõ", color: "#c3cad3", data: [2, 3] }],
  };
  const el = await render(
    <Epidemic bridge={createFakeBridge().bridge} result={result} tier={TIER_TINH}
      query={{ ...emptyQuery(), period }} update={() => {}} refresh={() => {}}
      metric="cumulative" onMetric={() => {}} />,
  );
  expect(el.querySelector('svg[aria-label^="Tử vong theo nhóm tuổi"] polygon')).toBeTruthy();
  expect(el.textContent).toContain(warning);
  expect(el.querySelector('[aria-label="Cách xem"]')).toBeNull();
});
