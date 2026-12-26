import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis, mockMapShapes } from "../../dev/mockAnalysis";
import { mockRecord, mockRecords } from "../../dev/mockRecords";
import { emptyQuery, type FunnelStepId } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { DataFunnelBar } from "./DataFunnelBar";
import { Epidemic } from "./Epidemic";
import { RecordsPanel } from "./RecordsPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TIER: TierSelection = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const DATASET = { fileName: "GSCB_AnHoa_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

function fakeBridge(): Bridge {
  return {
    call: vi.fn(async (method: string, params?: unknown) => {
      if (method === "analysis.mapShapes") return mockMapShapes("Tỉnh An Hòa");
      if (method === "analysis.records") return mockRecords(params as Parameters<typeof mockRecords>[0], "Tỉnh An Hòa");
      if (method === "analysis.record") return mockRecord(params as Parameters<typeof mockRecord>[0], "Tỉnh An Hòa");
      return null;
    }) as Bridge["call"],
    on: () => () => {},
  };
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
  if (root) {
    await act(async () => {
      root!.unmount();
    });
    root = null;
  }
  container?.remove();
  container = null;
});

describe("C03: Tình hình dịch, Phễu dữ liệu và Thẻ dân số", () => {
  it("hiện đủ Thẻ dân số gồm tỷ lệ /100.000 dân, Số xã/phường và Chưa xác định địa bàn", async () => {
    const result = mockAnalysis({}, TIER, DATASET);
    const el = await render(
      <Epidemic
        bridge={fakeBridge()}
        result={result}
        tier={TIER}
        query={emptyQuery()}
        update={() => {}}
        refresh={() => {}}
        metric="cumulative"
        onMetric={() => {}}
      />,
    );

    const text = el.textContent ?? "";
    expect(text).toContain("Tỷ lệ nhiễm HIV / 100.000 dân");
    expect(text).toContain("201,2");
    expect(text).toContain("Số xã/phường");
    expect(text).toContain("11");
    expect(text).toContain("Chưa xác định địa bàn");
    expect(text).toContain("37");
    expect(text).not.toContain("Không có dữ liệu");
  });

  it("hiện Không có dữ liệu kèm tên cột cần thay vì 0 hoặc 0% khi thiếu cột KPI", async () => {
    const result = mockAnalysis({}, TIER, DATASET, undefined, new Set(["arv", "death"]));
    const el = await render(
      <Epidemic
        bridge={fakeBridge()}
        result={result}
        tier={TIER}
        query={emptyQuery()}
        update={() => {}}
        refresh={() => {}}
        metric="cumulative"
        onMetric={() => {}}
      />,
    );

    const text = el.textContent ?? "";
    expect(text).toContain("Không có dữ liệu");
    expect(text).toContain("Thiếu cột: Ngày tử vong");
    expect(text).toContain("Thiếu cột: Ngày điều trị ARV");
    expect(text).not.toContain("0 / 6.035 còn sống");
    expect(text).not.toContain("Đang điều trị ARV 0%");
  });

  it("DataFunnelBar cho bấm 6 bước khi có quyền định danh và tắt nút bấm khi không có quyền", async () => {
    const steps = mockAnalysis({}, TIER, DATASET).epi.funnel;
    const picked: FunnelStepId[] = [];
    const el = await render(<DataFunnelBar steps={steps} fileRowCount={DATASET.rowCount} canOpen onOpen={(id) => picked.push(id)} />);

    // Thu gọn: một dòng, đủ số vào, số tính và số đã bỏ.
    const text = (el.textContent ?? "").replace(/\s+/g, " ");
    expect(text).toContain("8.590 dòng trong phạm vi → 8.214 ca được tính · bỏ 376");
    const toggle = el.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
    expect(el.querySelectorAll("button")).toHaveLength(1);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>("button:not([aria-expanded])"));
    expect(buttons).toHaveLength(6);
    expect(buttons[0]!.textContent).toContain("Dòng trong phạm vi");
    expect(buttons[0]!.textContent).toContain("trên 9.126 dòng của tệp");
    expect(buttons[0]!.title).toContain("Số dòng trong phạm vi");
    expect(buttons[0]!.title).toContain("trên 9.126 dòng của tệp");
    await act(async () => {
      buttons[2]!.click();
    });
    expect(picked).toEqual(["funnel.dedup"]);

    // Tuyến không được xem định danh: vẫn mở được các bước nhưng bước không bấm được.
    await act(async () => {
      root!.render(<DataFunnelBar steps={steps} fileRowCount={DATASET.rowCount} canOpen={false} onOpen={() => {}} />);
    });
    expect(el.querySelectorAll("button:not([aria-expanded])")).toHaveLength(0);
    expect(el.textContent).toContain("Dòng trong phạm vi");
    expect(el.textContent).toContain("trên 9.126 dòng của tệp");
    expect(el.textContent).toContain("Số tính");
  });

  it("DataFunnelBar giữ công tắc gộp trùng khi thu gọn", async () => {
    const steps = mockAnalysis({}, TIER, DATASET).epi.funnel;
    const el = await render(
      <DataFunnelBar steps={steps} canOpen onOpen={() => {}}>
        <input type="checkbox" role="switch" aria-label="Gộp trùng bằng HEAD" />
      </DataFunnelBar>,
    );
    expect(el.querySelector('button[aria-expanded="false"]')).not.toBeNull();
    expect(el.querySelector('[role="switch"]')).not.toBeNull();
  });

  it("RecordsPanel hiện tiêu đề Phễu dữ liệu và ẩn nút Xuất Excel cho mục funnel.*", async () => {
    const bridge = fakeBridge();
    const el = await render(
      <RecordsPanel bridge={bridge} query={emptyQuery()} cutoff="2026-11-30" item="funnel.read" onItem={() => {}} onClose={() => {}} />,
    );

    expect(el.textContent).toContain("Tình hình dịch · Phễu dữ liệu");
    expect(el.textContent).toContain("Số dòng trong phạm vi");
    expect(el.textContent).not.toContain("Xuất Excel");

    await act(async () => {
      root!.render(
        <RecordsPanel bridge={bridge} query={emptyQuery()} cutoff="2026-11-30" item="funnel.dedup" onItem={() => {}} onClose={() => {}} />,
      );
    });
    expect(el.textContent).toContain("Bản ghi trùng đã gộp");
    expect(el.textContent).not.toContain("Xuất Excel");

    // Với mục chất lượng thông thường (dup), nút Xuất Excel vẫn hiển thị.
    await act(async () => {
      root!.render(
        <RecordsPanel bridge={bridge} query={emptyQuery()} cutoff="2026-11-30" item="dup" onItem={() => {}} onClose={() => {}} />,
      );
    });
    expect(el.textContent).toContain("Xuất Excel");
  });
});
