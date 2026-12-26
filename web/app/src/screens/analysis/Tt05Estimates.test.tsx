// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import captured from "../../dev/mockTt05View.json";
import type { Dataset } from "../../work/work";
import { chartSvg, type Figure } from "../../work/tt05View";
import { Tt05 } from "./Tt05";
import { entryError, NOT_A_NUMBER, SOURCE_ONLY, type EstimateSheet } from "./Tt05Estimates";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const NOTE = "Số ước tính nhập tay ngày 23/12/2026. Nguồn: Khảo sát giả";
const GROUPS = [["NCMT", "Nghiện chích ma túy"], ["PNBD", "Phụ nữ bán dâm"], ["MSM", "Nam quan hệ tình dục đồng giới"], ["TG", "Người chuyển đổi giới tính"]] as const;
const sheet = (change: Partial<EstimateSheet> = {}): EstimateSheet => ({
  province: "Hà Tĩnh", provinces: ["Hà Tĩnh"], year: 2025, years: [2026, 2025], scope: null, note: null,
  rows: GROUPS.map(([group, name]) => ({ group, name, file: "Chưa có số", hasFile: false, value: "", source: "", status: "" })), ...change,
});
const figure = (f: Partial<Figure>): Figure => ({ unit: "Percent", small: false, wrong: false, used: 1, total: 1, notes: [], ...f });

/** Màn Giảm hại của cả năm: khối độ bao phủ thiếu hoặc đủ số ước tính. */
function harm(lacking: string, first: Partial<Figure>) {
  const view = structuredClone(captured.view) as unknown as { query: object; topics: { id: string; charts: object[]; tables: object[] }[] };
  view.query = { year: 2025, period: "12", province: "", facility: "", institute: "" };
  const topic = view.topics.find(t => t.id === "harm")!;
  const points = GROUPS.map((_, i) => figure(i ? { value: 0.5, num: 50, den: 100 } : first));
  topic.charts.push({ id: "harm.coverage", title: "Độ bao phủ giảm hại", sub: "", kind: "bars", unit: "Percent", x: GROUPS.map(g => g[1]), lines: [{ label: "Độ bao phủ", color: "a", points, rate: false }], metrics: [], estimates: lacking });
  topic.tables.push({ id: "harm.coverageTable", title: "Độ bao phủ theo nhóm và dịch vụ", head: ["Nhóm", "Độ bao phủ"], rows: GROUPS.map((g, i) => ({ label: g[1], cells: [points[i]], flags: [null], total: false, sub: false })) });
  return view;
}

async function screen(reply: (method: string, p: never) => unknown, view = harm("Thiếu số ước tính của 4 nhóm.", { reason: "Chưa có số ước tính năm 2025" })) {
  const call = vi.fn(async (method: string, p?: unknown) => method === "tt05.view" ? view : reply(method, p as never));
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const files: Dataset[] = [{ id: 1, kind: "tt05", active: true, fileName: "gia.xlsx", fingerprint: "", rowCount: 1, importedAt: "", exportDate: null }];
  await act(async () => root.render(<Tt05 bridge={{ call } as unknown as Bridge} data={{ datasets: files, storageBytes: 0 }} canCopyImage onDataChanged={vi.fn()} onSources={vi.fn()} />));
  const buttons = (text: string, at: ParentNode = el) => [...at.querySelectorAll("button")].filter(b => b.textContent === text);
  const click = (b: Element) => act(async () => (b as HTMLElement).click());
  await click(buttons("Theo chủ đề")[0]!);
  const field = (name: string) => el.querySelector<HTMLInputElement>(`input[aria-label="${name}"]`)!;
  return {
    el, call, buttons, click, field,
    open: () => click(buttons("Nhập số ước tính")[0]!),
    // React nghe focusout cho onBlur và cần giá trị đặt qua setter gốc.
    type: (name: string, value: string) => act(async () => {
      const input = field(name);
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    }),
    pick: (index: number, value: string) => act(async () => {
      const s = el.querySelectorAll<HTMLSelectElement>("[role=dialog] select")[index]!;
      s.value = value;
      s.dispatchEvent(new Event("change", { bubbles: true }));
    }),
    escape: () => act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); }),
    dialogs: () => el.querySelectorAll("[role=dialog]").length,
    calls: (method: string) => call.mock.calls.filter(c => c[0] === method),
    done: async () => { await act(async () => root.unmount()); el.remove(); },
  };
}
const asked = (p: { province: string; year: number }) => sheet({ year: p.year, province: p.province || "Hà Tĩnh" });
const reply = (method: string, p: never) => method === "tt05.estimates" ? asked(p) : { saved: true };

it("Chỉ nhận số nguyên lớn hơn 0; dấu chấm, khoảng trắng chỉ ngăn hàng nghìn; nguồn không có số là lỗi", () => {
  for (const value of ["", "  ", "1", "1200", "1.200", "1 200", "1\u00a0200", "1.200.000"]) expect(entryError({ value, source: "" }), value).toBeUndefined();
  for (const value of ["0", "000", "-5", "12.5", "12,5", "1.20", "1.200 000", "khoảng 300", "1e3", "1234567890123"]) expect(entryError({ value, source: "" }), value).toBe(NOT_A_NUMBER);
  expect(entryError({ value: " ", source: "Quyết định giả" })).toBe(SOURCE_ONLY);
  expect(entryError({ value: "5", source: "Quyết định giả" })).toBeUndefined();
});

it("Mỗi khối một nút: thiếu số có nút lớn ở dưới, đủ số chỉ còn nút nhỏ ở hàng trên", async () => {
  const card = (el: Element) => [...el.querySelectorAll("section")].find(s => s.querySelector("h2")?.textContent === "Độ bao phủ giảm hại")!;
  const lack = await screen(reply);
  const [big, ...more] = lack.buttons("Nhập số ước tính", card(lack.el));
  expect(more).toHaveLength(0);
  expect(big!.className).toContain("bg-brand");
  expect(big!.parentElement!.textContent).toContain("Thiếu số ước tính của 4 nhóm.");
  await lack.done();

  const full = await screen(reply, harm("", { value: 0.4, num: 40, den: 100, typed: NOTE }));
  const [small, ...rest] = full.buttons("Nhập số ước tính");
  expect(rest).toHaveLength(0);
  expect(small!.className).not.toContain("bg-brand");
  // Ghi chú nhập tay nằm trong hình (nên theo cả ảnh chép ra) và trong bảng.
  const svg = card(full.el).querySelector("svg[role=img]")!;
  expect(svg.textContent!.replace(/\s/g, "")).toContain(NOTE.replace(/\s/g, ""));
  expect(chartSvg(svg.innerHTML, 500, 200, { title: "", sub: "", legend: [], foot: [] }).svg).toContain("nhập tay");
  expect(full.el.querySelector(`small[title="${NOTE}"]`)?.textContent).toBe("số nhập tay");
  await full.done();
});

it("Ô sai báo lỗi ngay cạnh ô và không lưu; Xóa làm trống cả số và nguồn; lưu xong đọc lại số trên màn hình", async () => {
  const s = await screen(reply);
  await s.open();
  await s.type("Số nhập tay, Nghiện chích ma túy", "12,5");
  await s.type("Nguồn, Phụ nữ bán dâm", "Khảo sát giả");
  expect([...s.el.querySelectorAll("[role=group] [role=alert]")].map(a => a.textContent)).toEqual([NOT_A_NUMBER, SOURCE_ONLY]);
  expect(s.el.textContent).toContain("Sửa 2 ô báo lỗi rồi mới lưu được.");
  await act(async () => s.el.querySelector("form")!.requestSubmit());
  expect(s.calls("tt05.setEstimates")).toHaveLength(0);

  await s.type("Số nhập tay, Nghiện chích ma túy", "1 200");
  await s.type("Số nhập tay, Phụ nữ bán dâm", "300");
  await s.click(s.el.querySelector('[aria-label="Xóa số nhập tay, Phụ nữ bán dâm"]')!);
  expect([s.field("Số nhập tay, Phụ nữ bán dâm").value, s.field("Nguồn, Phụ nữ bán dâm").value]).toEqual(["", ""]);
  const before = s.calls("tt05.view").length;
  await s.click(s.buttons("Lưu")[0]!);
  expect(s.calls("tt05.setEstimates").map(c => c[1])).toEqual([{ province: "", year: 2025, rows: GROUPS.map(([group]) => ({ group, value: group === "NCMT" ? "1 200" : "", source: "" })) }]);
  expect(s.dialogs()).toBe(0);
  expect(s.calls("tt05.view")).toHaveLength(before + 1);
  await s.done();
});

it("Đổi năm khi còn số chưa lưu phải hỏi: Ở lại giữ số, Bỏ thay đổi thì sang năm mới, Lưu thì lưu đúng năm cũ rồi mới sang", async () => {
  const s = await screen(reply);
  const name = "Số nhập tay, Nghiện chích ma túy";
  await s.open();
  await s.pick(0, "2026"); // chưa sửa gì: chuyển ngay
  expect(s.dialogs()).toBe(1);
  expect(s.calls("tt05.estimates").at(-1)![1]).toEqual({ province: "", year: 2026 });

  await s.type(name, "700");
  await s.pick(0, "2025");
  expect(s.dialogs()).toBe(2);
  expect(s.calls("tt05.estimates")).toHaveLength(2);
  await s.click(s.buttons("Ở lại")[0]!);
  expect([s.dialogs(), s.field(name).value]).toEqual([1, "700"]);
  expect(s.el.querySelector<HTMLSelectElement>("[role=dialog] select")!.value).toBe("2026");

  await s.pick(0, "2025");
  await s.click(s.buttons("Lưu").at(-1)!);
  expect(s.calls("tt05.setEstimates").at(-1)![1]).toMatchObject({ year: 2026, rows: [{ group: "NCMT", value: "700" }, {}, {}, {}] });
  expect(s.calls("tt05.estimates").at(-1)![1]).toEqual({ province: "", year: 2025 });

  await s.type(name, "800");
  await s.pick(0, "2026");
  await s.click(s.buttons("Bỏ thay đổi")[0]!);
  expect(s.calls("tt05.setEstimates")).toHaveLength(1);
  expect([s.dialogs(), s.field(name).value]).toEqual([1, ""]);

  // Lưu từ hộp hỏi khi có ô sai: ở lại, báo lỗi, không mất số.
  await s.type(name, "0");
  await s.pick(0, "2025");
  await s.click(s.buttons("Lưu").at(-1)!);
  expect([s.dialogs(), s.field(name).value, s.calls("tt05.setEstimates").length]).toEqual([1, "0", 1]);
  await s.done();
});

it("Hủy, Esc và đổi tỉnh cũng hỏi khi còn số chưa lưu; chưa sửa thì đóng ngay", async () => {
  const s = await screen((m, p) => m === "tt05.estimates" ? { ...asked(p), provinces: ["Hà Tĩnh", "Nghệ An"] } : { saved: true });
  const name = "Số nhập tay, Người chuyển đổi giới tính";
  await s.open();
  await s.escape();
  expect(s.dialogs()).toBe(0);
  await s.open();
  await s.type(name, "90");
  for (const leave of [s.escape, () => s.click(s.buttons("Hủy")[0]!), () => s.pick(0, "Nghệ An")]) {
    await leave();
    expect(s.dialogs()).toBe(2);
    await s.escape(); // Esc ở hộp hỏi là Ở lại
    expect([s.dialogs(), s.field(name).value]).toEqual([1, "90"]);
  }
  await s.click(s.buttons("Hủy")[0]!);
  await s.click(s.buttons("Bỏ thay đổi")[0]!);
  expect(s.dialogs()).toBe(0);
  expect(s.calls("tt05.setEstimates")).toHaveLength(0);
  await s.done();
});

it("Tỉnh sáp nhập nêu các tỉnh cũ; chưa chọn tỉnh thì chưa nhập được; lưu lỗi thì giữ số trong bảng", async () => {
  const scope = "Nhập số của toàn tỉnh hiện nay, gồm Đồng Nai và Bình Phước trước sáp nhập";
  const s = await screen((m, p: { province: string; year: number }) => {
    if (m === "tt05.setEstimates") throw new Error("Phiên đã khóa.");
    return { ...sheet({ province: p.province, provinces: ["Hà Tĩnh", "Đồng Nai"], scope: p.province === "Đồng Nai" ? scope : null }), ...(p.province ? {} : { rows: [] }) };
  });
  await s.open();
  expect(s.el.textContent).toContain("Chọn tỉnh để nhập số ước tính.");
  expect(s.buttons("Lưu")[0]!.disabled).toBe(true);
  await s.pick(0, "Hà Tĩnh");
  expect(s.el.textContent).not.toContain("trước sáp nhập");
  await s.pick(0, "Đồng Nai");
  expect(s.el.textContent).toContain(scope);
  await s.type("Số nhập tay, Phụ nữ bán dâm", "55");
  await s.click(s.buttons("Lưu")[0]!);
  expect(s.el.querySelector("[role=dialog]")!.textContent).toContain("Phiên đã khóa.");
  expect(s.field("Số nhập tay, Phụ nữ bán dâm").value).toBe("55");
  await s.done();
});
