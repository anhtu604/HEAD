import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createBridge, type Bridge } from "../bridge";
import { mockAnalysis, mockMapShapes } from "../dev/mockAnalysis";
import { mockTransport } from "../dev/mockHost";
import { Epidemic } from "../screens/analysis/Epidemic";
import { emptyQuery } from "../work/analysis";
import type { TierSelection } from "../work/work";
import { Columns, Pyramid, Ring, StackBar, YearChart } from "./charts";
import { denseKeyIndices, LabelPlacer } from "./chartLabels";
import { ComboChart, GroupedColumns, PairColumns, ShareColumns } from "./trendCharts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER_TINH: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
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

describe("C10: Nhãn số liệu trên biểu đồ, chống chồng chữ và công tắc bật/tắt", () => {
  it("denseKeyIndices chọn đúng đầu, cuối, cao nhất; LabelPlacer lật vị trí và không bao giờ đặt chồng hộp", () => {
    expect([...denseKeyIndices([12, 30, 95, 40, 22])].sort((a, b) => a - b)).toEqual([0, 2, 4]);
    expect([...denseKeyIndices([null, 5, 18, 9, null])].sort((a, b) => a - b)).toEqual([1, 2, 3]);

    const placer = new LabelPlacer(40, 580, 4, 210);
    const p1 = placer.tryPlace(100, [50, 72], "342", 10.5);
    const p2 = placer.tryPlace(100, [52, 74], "32,0%", 10);
    const p3 = placer.tryPlace(100, [52, 74], "999", 10);
    expect(p1?.y).toBe(50);
    // p2 đụng p1 tại y=52 -> tự lật xuống y=74.
    expect(p2?.y).toBe(74);
    // p3 đụng cả hai ứng viên -> bỏ qua thay vì đè chữ.
    expect(p3).toBeNull();

    const boxes = placer.placedBoxes();
    expect(boxes).toHaveLength(2);
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]!;
        const b = boxes[j]!;
        const overlaps = a.x2 > b.x1 && a.x1 < b.x2 && a.y2 > b.y1 && a.y1 < b.y2;
        expect(overlaps).toBe(false);
      }
    }
  });

  it("YearChart hiện đủ nhãn cột, đường, tỷ lệ với halo; khi dày (20 quý) chỉ hiện đầu, cuối và cao nhất; tắt khi showLabels=false", async () => {
    const sparse = [
      { label: "2022", bar: 310, line: 95 },
      { label: "2023", bar: 342, line: 102 },
      { label: "2024", bar: 360, line: 98 },
      { label: "2025", bar: 355, line: 90 },
      { label: "2026", bar: 378, line: 84 },
    ];
    const rate = [30.6, 29.8, 27.2, 25.4, 22.2];
    const el = await render(<YearChart rows={sparse} rate={rate} label="Ca mới và tử vong" />);

    const barLabels = el.querySelectorAll('text[data-chart-label="bar"]');
    const lineLabels = el.querySelectorAll('text[data-chart-label="line"]');
    const rateLabels = el.querySelectorAll('text[data-chart-label="rate"]');
    expect(barLabels).toHaveLength(5);
    expect(lineLabels).toHaveLength(5);
    expect(rateLabels).toHaveLength(5);
    expect(barLabels[0]?.getAttribute("stroke")).toBe("var(--color-surface)");

    // Dày 20 quý (giống HMED): chỉ giữ tối đa 3 nhãn cột và 3 nhãn đường (đầu, cuối, cao nhất).
    const dense = Array.from({ length: 20 }, (_, i) => ({
      label: `Q${(i % 4) + 1}/${22 + Math.floor(i / 4)}`,
      bar: i === 11 ? 520 : 180 + i * 7,
      line: i === 11 ? 610 : 260 + i * 5,
    }));
    await act(async () => {
      root!.render(<YearChart rows={dense} label="20 quý HMED" />);
    });
    expect(el.querySelectorAll('text[data-chart-label="bar"]').length).toBeLessThanOrEqual(3);
    expect(el.querySelectorAll('text[data-chart-label="bar"]').length).toBeGreaterThanOrEqual(2);
    expect(el.querySelectorAll('text[data-chart-label="line"]').length).toBeLessThanOrEqual(3);
    expect(el.textContent).toContain("520");

    // Tắt nhãn -> ẩn toàn bộ data-chart-label.
    await act(async () => {
      root!.render(<YearChart rows={sparse} rate={rate} showLabels={false} label="Ẩn nhãn" />);
    });
    expect(el.querySelectorAll("[data-chart-label]")).toHaveLength(0);
  });

  it("GroupedColumns hiện nhãn ngang cho cột rộng, xoay -90° cho cột hẹp và chỉ hiện đỉnh nhóm khi quá hẹp", async () => {
    const el = await render(
      <GroupedColumns
        labels={["An Lạc", "Bình Minh", "Tân Phú"]}
        series={[
          { name: "2024", data: [42, 31, 25] },
          { name: "2025", data: [55, 39, 30] },
          { name: "2026", data: [61, 44, 28] },
        ]}
        label="Nhóm cột rộng"
      />,
    );
    const wideLabels = el.querySelectorAll('text[data-chart-label="grouped"]');
    expect(wideLabels).toHaveLength(9);
    expect(el.querySelectorAll('text[data-rotated="true"]')).toHaveLength(0);

    // 8 địa bàn × 6 năm -> cột hẹp (bw ~ 12.6px) -> tự xoay -90° trên đỉnh cột.
    const narrowLabels = Array.from({ length: 8 }, (_, i) => `Xã ${i + 1}`);
    const narrowSeries = Array.from({ length: 6 }, (_, j) => ({
      name: String(2021 + j),
      data: narrowLabels.map((_, i) => 20 + i * 7 + j * 4),
    }));
    await act(async () => {
      root!.render(<GroupedColumns labels={narrowLabels} series={narrowSeries} label="Nhóm cột hẹp" />);
    });
    const rotated = el.querySelectorAll('text[data-chart-label="grouped"][data-rotated="true"]');
    expect(rotated.length).toBeGreaterThan(20);
    expect(rotated[0]?.getAttribute("transform")).toContain("rotate(-90");

    // 8 địa bàn × 10 năm -> cực hẹp (bw < 11px) -> chỉ hiện tối đa 1 cột cao nhất mỗi nhóm (<= 8 nhãn).
    const ultraSeries = Array.from({ length: 10 }, (_, j) => ({
      name: String(2017 + j),
      data: narrowLabels.map((_, i) => 10 + i * 5 + j * 3),
    }));
    await act(async () => {
      root!.render(<GroupedColumns labels={narrowLabels} series={ultraSeries} label="Nhóm cột cực hẹp" />);
    });
    const ultraLabels = el.querySelectorAll('text[data-chart-label="grouped"]');
    expect(ultraLabels.length).toBeGreaterThan(0);
    expect(ultraLabels.length).toBeLessThanOrEqual(8);

    // Tắt nhãn -> ẩn sạch.
    await act(async () => {
      root!.render(<GroupedColumns labels={narrowLabels} series={narrowSeries} showLabels={false} label="Tắt nhãn" />);
    });
    expect(el.querySelectorAll("[data-chart-label]")).toHaveLength(0);
  });

  it("ComboChart, ShareColumns, PairColumns, Columns, StackBar, Pyramid và Ring hiện nhãn mặc định và ẩn đồng bộ khi showLabels=false", async () => {
    const view = (showLabels: boolean) => (
      <div>
        <Ring part={82} whole={100} showLabels={showLabels} label="Vòng ARV" />
        <Columns rows={[{ label: "15-24", value: 45 }, { label: "25-49", value: 180 }]} showLabels={showLabels} label="Cột tuổi" />
        <StackBar rows={[{ label: "Nam", value: 75 }, { label: "Nữ", value: 25 }]} showLabels={showLabels} label="Thanh giới tính" format={(v) => String(v)} />
        <Pyramid rows={[{ label: "25–44", male: 420, female: 185 }]} showLabels={showLabels} label="Tháp tuổi" />
        <ShareColumns
          labels={["2025", "2026"]}
          groups={[{ name: "Nam", values: [70, 75] }, { name: "Nữ", values: [30, 25] }]}
          colors={["var(--color-s-a)", "var(--color-s-c)"]}
          showLabels={showLabels}
          label="Cột chồng"
        />
        <PairColumns
          groups={["Ca mới", "Tử vong"]}
          series={[{ name: "2025", data: [350, 95] }, { name: "2026", data: [378, 90] }]}
          showLabels={showLabels}
          label="Cặp cột"
        />
        <ComboChart
          labels={["2022", "2023", "2024", "2025", "2026"]}
          bars={{ name: "Tổng", data: [320, 340, 360, 355, 378] }}
          lines={[
            { name: "TDKG", data: [140, 135, 130, 120, 118], color: "var(--color-s-b)" },
            { name: "MSM", data: [90, 110, 132, 150, 175], color: "var(--color-s-a)" },
            { name: "Khác", data: [90, 95, 98, 85, 85], color: "var(--color-s-d)" },
          ]}
          showLabels={showLabels}
          label="Đa chuỗi"
        />
      </div>
    );

    const el = await render(view(true));
    expect(el.querySelectorAll('[data-chart-label="ring"]')).toHaveLength(1);
    expect(el.querySelector('[data-chart-label="ring"]')?.textContent).toBe("82%");
    expect(el.querySelectorAll('[data-chart-label="column"]')).toHaveLength(2);
    expect(el.querySelectorAll('[data-chart-label="stackbar"]')).toHaveLength(2);
    expect(el.querySelectorAll('[data-chart-label="pyramid"]')).toHaveLength(2);
    expect(el.querySelectorAll('[data-chart-label="share"]')).toHaveLength(4);
    expect(el.querySelectorAll('[data-chart-label="pair"]')).toHaveLength(4);
    expect(el.querySelectorAll('[data-chart-label="combo-bar"]')).toHaveLength(5);
    expect(el.querySelectorAll('[data-chart-label="combo-line"]').length).toBeGreaterThanOrEqual(6);

    await act(async () => {
      root!.render(view(false));
    });
    expect(el.querySelectorAll("[data-chart-label]")).toHaveLength(0);
  });

  it("Epidemic có công tắc Nhãn số liệu mặc định bật, lưu prefs ui.chartLabels và khôi phục trạng thái tắt khi mở lại", async () => {
    let savedPref: string | null = null;
    const setCalls: unknown[] = [];
    const bridge: Bridge = {
      call: vi.fn(async (method: string, params?: unknown) => {
        if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
        if (method === "prefs.get") return savedPref;
        if (method === "prefs.set") {
          setCalls.push(params);
          savedPref = String((params as { value: string }).value);
          return null;
        }
        return null;
      }) as Bridge["call"],
      on: () => () => {},
    };

    const result = mockAnalysis({}, TIER_TINH, DATASET);
    const el = await render(
      <Epidemic
        bridge={bridge}
        result={result}
        tier={TIER_TINH}
        query={emptyQuery()}
        update={() => {}}
        refresh={() => {}}
        metric="cumulative"
        onMetric={() => {}}
      />,
    );

    const sw = () => el.querySelector<HTMLButtonElement>('button[role="switch"]')!;
    expect(sw()).toBeTruthy();
    expect(sw().textContent).toContain("Nhãn số liệu");
    expect(sw().getAttribute("aria-checked")).toBe("true");
    expect(el.querySelectorAll("[data-chart-label]").length).toBeGreaterThan(20);

    // Tắt công tắc -> lưu prefs "off" và ẩn toàn bộ nhãn trên các biểu đồ.
    await act(async () => {
      sw().click();
    });
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(setCalls.at(-1)).toEqual({ key: "ui.chartLabels", value: "off" });
    expect(el.querySelectorAll("[data-chart-label]")).toHaveLength(0);

    // Dựng lại Epidemic với savedPref = "off" -> đọc prefs.get và tự bắt đầu ở trạng thái tắt.
    await act(async () => {
      root!.unmount();
    });
    root = createRoot(container!);
    await act(async () => {
      root!.render(
        <Epidemic
          bridge={bridge}
          result={result}
          tier={TIER_TINH}
          query={emptyQuery()}
          update={() => {}}
          refresh={() => {}}
          metric="cumulative"
          onMetric={() => {}}
        />,
      );
    });
    expect(sw().getAttribute("aria-checked")).toBe("false");
    expect(el.querySelectorAll("[data-chart-label]")).toHaveLength(0);

    // Kiểm tra mockHost đồng bộ danh sách giá trị hợp lệ của ui.chartLabels.
    window.history.replaceState({}, "", "/?state=unlocked&data=1");
    const mockBridge = createBridge(mockTransport());
    await mockBridge.call("prefs.set", { key: "ui.chartLabels", value: "off" });
    expect(await mockBridge.call("prefs.get", { key: "ui.chartLabels" })).toBe("off");
    await expect(mockBridge.call("prefs.set", { key: "ui.chartLabels", value: "yes" })).rejects.toThrow("Giá trị không hợp lệ");
  });
});
