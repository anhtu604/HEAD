import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis } from "../../dev/mockAnalysis";
import { mockReports, mockTt07 } from "../../dev/mockReports";
import { emptyQuery } from "../../work/analysis";
import { DEFAULT_TT07_OPTIONS, tt07TableText, type Tt07Options, type Tt07Period } from "../../work/reports";
import { Reports } from "./Reports";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DATASET = { fileName: "GSCB_AnHoa_30112026.xlsx", exportDate: "2026-11-30", rowCount: 9126 };

const TIER_TINH = {
  id: "TINH",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: null, communeName: null, institute: null },
  label: "Tuyến Tỉnh / Thành phố",
  shortLabel: "Tuyến tỉnh",
  areaLabel: "Tỉnh An Hòa",
};

const TIER_XA = {
  id: "XA",
  area: { provinceCode: "90", provinceName: "Tỉnh An Hòa", communeCode: "90001", communeName: "Phường An Lạc", institute: null },
  label: "Tuyến Xã / Phường",
  shortLabel: "Tuyến xã",
  areaLabel: "Phường An Lạc, Tỉnh An Hòa",
};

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

function createReportsBridge(tier: { id: string; area: Record<string, string | null> }) {
  let storedOptions: Tt07Options = { ...DEFAULT_TT07_OPTIONS };
  const calls: { method: string; params: unknown }[] = [];
  const call = vi.fn(async (method: string, params?: unknown) => {
    calls.push({ method, params });
    const p = (params ?? {}) as Record<string, unknown>;
    if (method === "analysis.reports") return mockReports("2026-11-30", tier.id);
    if (method === "analysis.tt07") {
      return mockTt07("2026-11-30", tier, (p.tt07Period as Tt07Period | undefined) ?? null, storedOptions);
    }
    if (method === "analysis.tt07Set") {
      storedOptions = { ...storedOptions, ...(p as Partial<Tt07Options>) };
      return storedOptions;
    }
    if (method === "analysis.exportTt07") {
      const fmt = p.format === "xlsx" ? "xlsx" : "docx";
      return { saved: true, fileName: `Phu_luc_4_TT07_test.${fmt}`, folder: "D:\\Bao cao" };
    }
    if (method === "app.copyText") return null;
    throw new Error(`Unexpected method: ${method}`);
  });
  return { bridge: { call } as unknown as Bridge, call, calls };
}

async function flushUi() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
  await act(async () => {
    await Promise.resolve();
  });
}

it("C17-A5 chỉ cho chép và xuất kết quả của kỳ xem trước hiện tại", async () => {
  vi.useFakeTimers();
  const { bridge, call } = createReportsBridge(TIER_TINH);
  const original = call.getMockImplementation()!;
  let rejectPreview: ((error: Error) => void) | undefined;
  call.mockImplementation((method, params) => {
    const p = params as { tt07Period?: Tt07Period } | undefined;
    if (method === "analysis.tt07" && p?.tt07Period?.kind === "quarter" && p.tt07Period.quarter === 2) {
      return new Promise<never>((_, reject) => { rejectPreview = reject; });
    }
    return original(method, params);
  });

  const analysis = mockAnalysis({}, TIER_TINH, DATASET);
  const el = await render(<Reports bridge={bridge} result={analysis} query={emptyQuery()} mapChoice={{ epi: "cumulative", quality: "flag", layer: "province" }} />);
  await flushUi();
  const card = el.querySelector('[aria-label="Phụ lục 4 – TT07"]')!;
  const actions = () => Array.from(card.querySelectorAll("button")).filter((button) =>
    ["Chép bảng", "Xuất Word (.docx)", "Xuất Excel (.xlsx)"].includes(button.textContent!.trim()));
  expect(actions()).toHaveLength(3);
  expect(actions().every((button) => !button.disabled)).toBe(true);

  const select = card.querySelector<HTMLSelectElement>('select[aria-label="Quý báo cáo Phụ lục 4"]')!;
  await act(async () => {
    select.value = "2";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(rejectPreview).toBeDefined();
  expect(actions().every((button) => button.disabled)).toBe(true);
  expect(card.querySelector("table")).toBeNull();

  await act(async () => rejectPreview?.(new Error("Lỗi thử nghiệm.")));
  expect(card.querySelector('[role="alert"]')?.textContent).toContain("Lỗi thử nghiệm.");
  expect(actions().every((button) => button.disabled)).toBe(true);

  await act(async () => {
    select.value = "1";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(card.querySelector("table")).not.toBeNull();
  expect(actions().every((button) => !button.disabled)).toBe(true);
});

describe("C12: Thẻ Phụ lục 4 – TT07 trên màn Báo cáo", () => {
  it("hiện bảng Quý (Mục I–III), Kính gửi, thời gian chốt và bỏ Mục I khi chuyển sang Theo năm", async () => {
    vi.useFakeTimers();
    const { bridge } = createReportsBridge(TIER_TINH);
    const analysis = mockAnalysis({}, TIER_TINH, DATASET);

    const el = await render(<Reports bridge={bridge} result={analysis} query={emptyQuery()} mapChoice={{ epi: "cumulative", quality: "flag", layer: "province" }} />);
    await flushUi();

    const card = el.querySelector('[aria-label="Phụ lục 4 – TT07"]') as HTMLElement | null;
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain("Phụ lục 4 – TT07");
    expect(card!.textContent).toContain("Kính gửi:");
    expect(card!.textContent).toContain("Cục Phòng bệnh – Bộ Y tế; Viện Pasteur TP. Hồ Chí Minh");
    expect(card!.textContent).toContain("Thời gian chốt số liệu:");
    expect(card!.textContent).toContain("I. Trong quý");
    expect(card!.textContent).toContain("II. Từ 01/01 đến cuối kỳ");
    expect(card!.textContent).toContain("III. Đến cuối kỳ");
    expect(card!.querySelector('select[aria-label="Quý báo cáo Phụ lục 4"]')).not.toBeNull();

    // Chuyển sang "Theo năm" -> bỏ Mục I và ẩn ô chọn Quý.
    const yearRadio = Array.from(card!.querySelectorAll('[role="radio"]')).find((b) => b.textContent?.trim() === "Theo năm") as HTMLButtonElement;
    expect(yearRadio).toBeDefined();
    await act(async () => {
      yearRadio.click();
    });
    await flushUi();

    expect(card!.textContent).not.toContain("I. Trong quý");
    expect(card!.textContent).toContain("II. Từ 01/01 đến cuối kỳ");
    expect(card!.textContent).toContain("III. Đến cuối kỳ");
    expect(card!.querySelector('select[aria-label="Quý báo cáo Phụ lục 4"]')).toBeNull();
  });

  it("khung Công thức có đủ Đ1–Đ6, lưu qua analysis.tt07Set, cập nhật số bảng và hiện Không đủ dữ liệu khi thiếu cột", async () => {
    vi.useFakeTimers();
    const { bridge, calls } = createReportsBridge(TIER_XA);
    const analysis = mockAnalysis({}, TIER_XA, DATASET);

    const el = await render(<Reports bridge={bridge} result={analysis} query={emptyQuery()} mapChoice={{ epi: "cumulative", quality: "flag", layer: "province" }} />);
    await flushUi();

    const formulaBox = el.querySelector('section[aria-label="Công thức"]') as HTMLElement | null;
    expect(formulaBox).not.toBeNull();
    const selects = formulaBox!.querySelectorAll("select");
    expect(selects).toHaveLength(6);

    // Đổi Đ4 sang "exclude" -> gọi analysis.tt07Set và giảm ô III.3.
    const row3Before = el.querySelector('tr[data-tt07-row="III.3"]')!.textContent!;
    const d4Select = formulaBox!.querySelector('select[aria-label="Đ4. Tử vong không rõ ngày"]') as HTMLSelectElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      setter.call(d4Select, "exclude");
      d4Select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushUi();

    expect(calls.some((c) => c.method === "analysis.tt07Set" && (c.params as { d4?: string }).d4 === "exclude")).toBe(true);
    const row3After = el.querySelector('tr[data-tt07-row="III.3"]')!.textContent!;
    expect(row3After).not.toBe(row3Before);

    // Đổi Đ5 sang "dxPlace" ở tuyến XA -> toàn bảng hiện "Không đủ dữ liệu" (không hiện 0).
    const d5Select = formulaBox!.querySelector('select[aria-label="Đ5. Phạm vi địa bàn"]') as HTMLSelectElement;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      setter.call(d5Select, "dxPlace");
      d5Select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await flushUi();

    const missingRow = el.querySelector('tr[data-tt07-row="III.1"]')!.textContent!;
    expect(missingRow).toContain("Không đủ dữ liệu");
  });

  it("xuất Word và Excel qua analysis.exportTt07 kèm kỳ báo cáo và định dạng đúng, tt07TableText giữ Không đủ dữ liệu", async () => {
    vi.useFakeTimers();
    const { bridge, calls } = createReportsBridge(TIER_TINH);
    const analysis = mockAnalysis({}, TIER_TINH, DATASET);

    const el = await render(<Reports bridge={bridge} result={analysis} query={emptyQuery()} mapChoice={{ epi: "cumulative", quality: "flag", layer: "province" }} />);
    await flushUi();

    const card = el.querySelector('[aria-label="Phụ lục 4 – TT07"]') as HTMLElement;
    const docxBtn = Array.from(card.querySelectorAll("button")).find((b) => b.textContent?.includes("Xuất Word")) as HTMLButtonElement;
    const xlsxBtn = Array.from(card.querySelectorAll("button")).find((b) => b.textContent?.includes("Xuất Excel")) as HTMLButtonElement;
    expect(docxBtn).toBeDefined();
    expect(xlsxBtn).toBeDefined();

    await act(async () => {
      docxBtn.click();
    });
    await flushUi();
    await act(async () => {
      xlsxBtn.click();
    });
    await flushUi();

    const exportCalls = calls.filter((c) => c.method === "analysis.exportTt07");
    expect(exportCalls).toHaveLength(2);
    expect((exportCalls[0]!.params as { format: string }).format).toBe("docx");
    expect((exportCalls[1]!.params as { format: string }).format).toBe("xlsx");

    // Kiểm tra hàm tt07TableText khi có dòng thiếu cột
    const xaMissing = mockTt07("2026-11-30", { id: "XA", area: { provinceName: "Tỉnh An Hòa", communeName: "Phường An Lạc" } }, null, {
      ...DEFAULT_TT07_OPTIONS,
      d5: "dxPlace",
    });
    const text = tt07TableText(xaMissing);
    expect(text).toContain("Không đủ dữ liệu");
    expect(text).toContain("Kính gửi: Trung tâm Kiểm soát bệnh tật Tỉnh An Hòa");
  });
});
