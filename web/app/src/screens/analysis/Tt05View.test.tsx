// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import captured from "../../dev/mockTt05View.json";
import { mockRules } from "../../dev/mockTt05";
import type { Dataset } from "../../work/work";
import { Tt05 } from "./Tt05";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const file = (id: number, kind: Dataset["kind"]): Dataset => ({ id, kind, active: true, fileName: `gia-${id}.xlsx`, fingerprint: "", rowCount: 1, importedAt: "", exportDate: null });

async function screen(replies: Record<string, unknown>, datasets = [file(1, "tt05")]) {
  const call = vi.fn(async (method: string, _p?: unknown) => {
    if (method in replies) { const r = replies[method]; if (r instanceof Error) throw r; return r; }
    if (method === "tt05.rules") return mockRules;
    if (method === "tt05.findings") return { coverage: {}, notices: [], comparedRows: null, sheets: [], findings: [] };
    return null;
  });
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  await act(async () => root.render(<Tt05 bridge={{ call } as unknown as Bridge} data={{ datasets, storageBytes: 0 }} canCopyImage onDataChanged={vi.fn()} onSources={vi.fn()} />));
  const button = (text: string, at: ParentNode = el) => [...at.querySelectorAll("button")].find(b => b.textContent === text)!;
  return {
    el, call, button, click: (b: Element) => act(async () => (b as HTMLElement).click()),
    pick: (s: HTMLSelectElement, value: string) => act(async () => { s.value = value; s.dispatchEvent(new Event("change", { bubbles: true })); }),
    done: async () => { await act(async () => root.unmount()); el.remove(); },
  };
}

it("Tổng quan đủ 8 số, 95-95-95 có lý do khi thiếu nguồn; chỉ gọi C#, không tự tính", async () => {
  const s = await screen({ "tt05.view": captured.view });
  expect(s.el.querySelectorAll("section[aria-label]")).toHaveLength(8);
  expect(s.el.textContent).toContain("2.281");
  expect(s.el.textContent).toContain("Cần HIV INFO");
  expect(s.el.textContent).toContain("Cần số ước tính người nhiễm HIV");
  await s.click(s.button("Cách tính"));
  expect(s.el.textContent).toContain("Cho biết");
  await s.done();
});

it("Đổi bộ lọc gửi đủ lựa chọn; giữ số cũ khi đang tính; lỗi thì có Thử lại", async () => {
  const s = await screen({ "tt05.view": captured.view });
  const [year, area] = s.el.querySelectorAll("select");
  await s.pick(year!, "2025");
  expect(s.call).toHaveBeenLastCalledWith("tt05.view", expect.objectContaining({ year: 2025, period: "3" }), expect.anything());
  await s.pick(area!, captured.view.options.facilities[0]!);
  expect(s.call).toHaveBeenLastCalledWith("tt05.view", expect.objectContaining({ year: 2025, facility: captured.view.options.facilities[0] }), expect.anything());
  await s.done();
  const bad = await screen({ "tt05.view": new Error("Không đọc được tệp.") });
  expect(bad.el.querySelector("[role=alert]")?.textContent).toBe("Không đọc được tệp.");
  const before = bad.call.mock.calls.filter(c => c[0] === "tt05.view").length;
  await bad.click(bad.button("Thử lại"));
  expect(bad.call.mock.calls.filter(c => c[0] === "tt05.view")).toHaveLength(before + 1);
  await bad.done();
});

it("Trên 100%: hiện đúng số kèm lý do, không tô đỏ khi giải thích được, thanh dừng ở mép", async () => {
  const s = await screen({ "tt05.view": captured.over });
  const card = s.el.querySelector('section[aria-label="Điều trị lao tiềm ẩn ca ARV mới"]')!;
  expect(card.textContent).toContain("150,0%");
  expect(card.textContent).toContain("Có thể do người điều trị lao tiềm ẩn");
  expect(card.querySelector("p.text-alarm")).toBeNull();
  await s.done();

  const row = { ...captured.compare.rows[0]!, name: "Cơ sở giả", figure: { ...captured.compare.rows[0]!.figure, value: 1.8, num: 36, den: 20, over: "Lý do thử" } };
  const r = await screen({ "tt05.view": captured.view, "tt05.compare": { ...captured.compare, rows: [row, ...captured.compare.rows] } });
  await r.click(r.button("So sánh địa bàn"));
  const [track, bar] = r.el.querySelectorAll("svg[aria-label] rect");
  expect(Number(bar!.getAttribute("width"))).toBe(Number(track!.getAttribute("width")));
  expect(r.el.querySelector("svg[aria-label]")!.textContent).toContain("180,0%");
  expect(r.el.textContent).toContain("Lý do thử");
  await r.done();
});

it("So sánh: mẫu số nhỏ đứng nhóm riêng dưới bảng xếp hạng, đơn vị thiếu số đứng cuối và không vẽ thanh", async () => {
  const [a] = captured.compare.rows;
  const small = { ...a!, name: "Nhỏ", figure: { ...a!.figure, value: 1, num: 5, den: 5, small: true } };
  const missing = { name: "Thiếu", figure: { unit: "Percent", small: false, wrong: false, used: 0, total: 1, notes: [], reason: "Cần dân số" }, delta: { text: "Chưa so được" } };
  const s = await screen({ "tt05.view": captured.view, "tt05.compare": { ...captured.compare, rows: [a], small: [small], missing: [missing] } });
  await s.click(s.button("So sánh địa bàn"));
  const svg = s.el.querySelector("svg[aria-label]")!;
  const texts = [...svg.querySelectorAll("text")].map(t => t.textContent);
  const order = [a!.name.slice(0, 6), "Mẫu số dưới 20", "Nhỏ", "Chưa có số", "Thiếu"].map(k => texts.findIndex(t => t!.startsWith(k)));
  expect(order.every(i => i >= 0)).toBe(true);
  expect([...order].sort((x, y) => x - y)).toEqual(order);
  expect(svg.querySelectorAll("rect")).toHaveLength(5); // 3 nền, 2 thanh
  expect(texts).toContain("Cần dân số");
  await s.done();
});

it("Dấu Cần sửa mở tab Kiểm tra đúng tệp, biểu, quý và đơn vị", async () => {
  const flag = captured.flagged.cards[0]!.flag!;
  const finding = (unit: string) => ({ code: flag.code, unit, facility: false, sheet: flag.sheet, period: flag.period, cells: ["C10"], details: ["1"], sources: [] });
  const s = await screen({ "tt05.view": captured.flagged, "tt05.findings": { coverage: {}, notices: [], comparedRows: null, sheets: [], findings: [finding(flag.unit), finding("Tỉnh khác")] } },
    [file(9, "tt05"), file(flag.file, "tt05")]);
  await s.click(s.button("Cần sửa"));
  expect(s.button("Kiểm tra số liệu").getAttribute("aria-selected")).toBe("true");
  expect(s.call.mock.calls.filter(c => c[0] === "tt05.findings").every(c => (c[1] as { id: number }).id === flag.file)).toBe(true);
  const panel = s.el.querySelector("[role=dialog]")!;
  expect(panel.textContent).toContain(flag.unit);
  expect(panel.textContent).toContain("1 trong 1");
  await s.done();
});

it("Báo cáo năm: nêu biểu không đọc được và ô Tổng khác tổng tự cộng", async () => {
  const annual = [{ id: 2, fileName: "nam.xlsx", years: [2025], sheets: [{ number: 1, name: "Bảng 1", problems: [], status: "ok" }, { number: 4, name: "Bảng 4", problems: ["Thiếu cột 3"], status: "mismatch" }],
    differences: [{ table: 1, year: 2025, province: "Hà Tĩnh", cell: "C10", label: "Tổng", written: 9, computed: 7 }] }];
  const s = await screen({ "tt05.view": captured.view, "tt05.annual": annual }, [file(1, "tt05"), file(2, "tt05year")]);
  await s.click(s.button("Kiểm tra số liệu"));
  expect(s.el.textContent).toContain("Báo cáo năm có 2 chỗ cần xem.");
  await s.click(s.button("Xem báo cáo năm"));
  expect(s.el.textContent).toContain("Đọc được 1/2 biểu");
  expect(s.el.textContent).toContain("Bảng 4 chưa đọc được");
  expect(s.el.textContent).toContain("1 ô Tổng khác với cộng các cột thành phần");
  await s.done();
});

it("Chưa có tệp quý: mời chọn tệp và không gọi tính", async () => {
  const s = await screen({}, [file(2, "tt05year")]);
  expect(s.el.textContent).toContain("Chưa có tệp Thông tư 05");
  expect(s.call.mock.calls.some(c => c[0] === "tt05.view")).toBe(false);
  await s.done();
});
