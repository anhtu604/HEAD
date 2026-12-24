// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import captured from "../../dev/mockTt05Province.json";
import region from "../../dev/mockTt05Region.json";
import { chosenItems, joined, type ImportItem } from "../../work/tt05Province";
import { share, shown, type Figure } from "../../work/tt05View";
import type { Dataset } from "../../work/work";
import { ProvinceGoals } from "./ProvinceGoals";
import { ProvinceReportCard, ProvinceWordDialog } from "./ProvinceReport";

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; });

async function mount(node: (bridge: Bridge) => ReactNode, reply: (method: string, p: Record<string, unknown>) => unknown) {
  const call = vi.fn(async (method: string, p?: unknown) => reply(method, (p ?? {}) as Record<string, unknown>));
  const el = document.createElement("div");
  document.body.append(el);
  await act(async () => createRoot(el).render(node({ call } as unknown as Bridge)));
  const button = (text: string) => [...el.querySelectorAll("button")].filter(b => b.textContent === text).at(-1)!;
  const set = (input: Element, value: string) => act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input), "value")!.set!.call(input, value);
    input.dispatchEvent(new Event(input instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
    input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
  });
  return { el, button, set, click: (b: Element) => act(async () => (b as HTMLElement).click()), sent: (m: string) => call.mock.calls.filter(c => c[0] === m).map(c => c[1]) };
}

const dataset = (id: number, kind: Dataset["kind"]): Dataset => ({ id, kind, active: true, fileName: "gia.xlsx", fingerprint: "", rowCount: 1, importedAt: "", exportDate: null });
const word = (check: object, extra: { datasets?: Dataset[]; go?: (to: string) => void } = {}) => mount(bridge =>
  <ProvinceWordDialog bridge={bridge} data={{ datasets: extra.datasets ?? [dataset(1, "tt05")], storageBytes: 0 }} onDataChanged={vi.fn()} onClose={vi.fn()}
    onSources={() => extra.go?.("sources")} onGoals={() => extra.go?.("goals")} onFlags={file => extra.go?.(`flags ${file}`)} />,
method => method === "tt05.provinceCheck" ? { ...captured.check, ...check } : { saved: true, fileName: "Ha_Tinh_9_thang_2026.docx", folder: "Tệp giả" });

it("hộp thoại liệt kê nguồn thiếu, vẫn cho xuất và gửi đúng kỳ đang hiện", async () => {
  const d = await word({});
  expect(d.el.querySelectorAll("tbody tr")).toHaveLength(4);
  expect(d.el.textContent).toContain("bỏ qua bộ lọc trên màn hình");
  expect(d.el.textContent).toContain("Vẫn có thể xuất Word");
  await d.click(d.button("Xuất Word"));
  expect(d.sent("tt05.exportProvince")).toEqual([{ year: 2026, months: 9, cut: "2026-09-30", format: "word" }]);
  expect(d.el.textContent).toContain("Đã lưu Ha_Tinh_9_thang_2026.docx");
});

it("chọn Excel thì gửi đúng dạng tệp, tên tệp và chỗ xem phát hiện theo dạng đó; đổi dạng không kiểm tra lại nguồn", async () => {
  const d = await word({ flags: 2, region: true });
  const pick = [...d.el.querySelectorAll("select")].at(-1)!;
  expect([...pick.options].map(o => o.textContent)).toEqual(["Word", "Excel", "PowerPoint"]);
  expect(d.el.textContent).toContain("nêu ở mục V của báo cáo");
  await d.set(pick, "excel");
  expect(d.el.textContent).toContain(captured.check.fileName.replace(".docx", ".xlsx"));
  expect(d.el.textContent).toContain("nêu ở trang Cần rà soát của tệp");
  expect(d.button("Xuất Word")).toBeUndefined();
  await d.click(d.button("Xuất Excel"));
  expect(d.sent("tt05.exportProvince")).toEqual([{ year: 2026, months: 9, cut: "2026-09-30", format: "excel" }]);
  await d.set(pick, "pptx");
  expect(d.el.textContent).toContain(captured.check.fileName.replace(".docx", ".pptx"));
  expect(d.el.textContent).toContain("nêu ở trang cuối của tệp");
  await d.click(d.button("Xuất PowerPoint"));
  expect(d.sent("tt05.exportProvince")[1]).toMatchObject({ format: "pptx" });
  expect(d.sent("tt05.provinceCheck")).toHaveLength(1);
});

it("đổi kỳ thì bỏ ngày chốt cũ; ngày ngoài khoảng thì không xuất được", async () => {
  const d = await word({ hasHiv: true });
  await d.set(d.el.querySelector("input[type=date]")!, "2026-08-31");
  await d.set(d.el.querySelectorAll("select")[1]!, "6");
  expect(d.sent("tt05.provinceCheck")).toEqual([{}, { year: 2026, months: 9, cut: "2026-08-31" }, { year: 2026, months: 6 }]);
  await d.set(d.el.querySelector("input[type=date]")!, "2027-01-01");
  expect(d.button("Xuất Word").disabled).toBe(true);
  expect(d.el.textContent).toContain("Chọn ngày từ 01/01/2026 đến 30/09/2026.");
});

it("chưa có nguồn nào thì khóa nút xuất; đã có HIV INFO thì không thay tệp ngay tại đây", async () => {
  const none = await word({ ready: false });
  expect(none.button("Xuất Word").disabled).toBe(true);
  const go = vi.fn();
  const old = await word({ flags: 2, flagFile: 7 }, { datasets: [dataset(1, "tt05"), dataset(2, "hivinfo")], go });
  await old.click(old.button("Nạp danh sách ca"));
  await old.click(old.button("Xem chi tiết →"));
  await old.click(old.button("Nhập tay hoặc nạp Excel"));
  expect(go.mock.calls).toEqual([["sources"], ["flags 7"], ["goals"]]);
  expect(old.sent("data.import")).toEqual([]);
});

const goals = (file: object, saved = vi.fn()) => mount(bridge => <ProvinceGoals bridge={bridge} onBack={vi.fn()} onSaved={saved} />, (method, p) => {
  if (method === "tt05.goalsImport") return file;
  if (method === "tt05.saveGoals" && JSON.stringify(p).includes("777")) throw new Error("C# từ chối");
  return captured.goals;
});

it("số trùng phải chọn từng dòng, chỉ gửi dòng chọn theo tệp", async () => {
  const g = await goals(captured.import);
  await g.click(g.button("Nạp Excel"));
  expect(g.button("Xác nhận và lưu").disabled).toBe(true);
  const rows = [...g.el.querySelectorAll("[role=radiogroup]")];
  expect(rows).toHaveLength(3);
  for (const [i, row] of rows.entries()) await g.click(row.querySelectorAll("input")[i === 0 ? 1 : 0]!);
  await g.click(g.button("Xác nhận và lưu"));
  const { items } = g.sent("tt05.saveGoals")[0] as { items: { value: string }[] };
  expect(items.map(i => i.value).sort()).toEqual(["1.050", "2.900", "4.000"]);
  expect(g.el.textContent).toContain("Đã lưu 3 số");
});

it("tệp có ô sai: hiện địa chỉ ô, không có nút lưu", async () => {
  const g = await goals(captured.wrong);
  await g.click(g.button("Nạp Excel"));
  for (const e of captured.wrong.errors) expect(g.el.textContent).toContain(e.cell + e.message);
  expect(g.button("Xác nhận và lưu")).toBeUndefined();
  expect(g.sent("tt05.saveGoals")).toEqual([]);
});

it("sửa tay chỉ gửi ô đã đổi, ô sai thì không lưu, C# từ chối thì giữ số vừa gõ", async () => {
  const g = await goals({});
  await g.click(g.button("Sửa tay"));
  const input = () => g.el.querySelector<HTMLInputElement>("[role=dialog] input")!;
  await g.set(input(), "12,5");
  expect(g.button("Lưu").disabled).toBe(true);
  await g.set(input(), "777");
  await g.click(g.button("Lưu"));
  expect(g.el.textContent).toContain("C# từ chối");
  expect(input().value).toBe("777");
  await g.set(input(), "");
  await g.click(g.button("Lưu"));
  expect(g.sent("tt05.saveGoals").at(-1)).toEqual({ items: [{ kind: "target", year: 2026, key: "1", value: "", source: "" }] });
  expect(g.el.querySelector("[role=dialog]")).toBeNull();
});

it("cùng năm có hai số khác nhau: hiện tên đã lưu, giữ một số; số của một phần tỉnh chỉ là dòng chữ", async () => {
  const number = (area: string, value: string, source: string, date: string) => ({ area, year: 2026, value, source, date });
  const conflict = { text: "Có 3 số khác nhau, giữ lại một số.", numbers: [number("Hồ Chí Minh", "60.500", "", ""), number("Thành phố Hồ Chí Minh", "61.000", "Khảo sát giả 2026", "01/12/2026"), number("TP. Hồ Chí Minh", "62.000", "", "02/12/2026")] };
  const part = "Đã có số nhập cho Bình Dương: 5.000. Chưa dùng vì chưa gồm cả tỉnh hiện nay.";
  const g = await mount(bridge => <ProvinceGoals bridge={bridge} onBack={vi.fn()} onSaved={vi.fn()} />, method => method === "tt05.saveGoals" ? captured.goals
    : { ...captured.goals, plhiv: [{ year: 2026, value: "", source: "", date: "", conflict }], plhivParts: [part] });
  expect(g.el.textContent).not.toContain(part);
  await g.click([...g.el.querySelectorAll("button")].find(b => b.textContent === "Số người nhiễm ước tính")!);
  for (const text of [part, conflict.text, "Số không giữ sẽ bị thay.", "Hồ Chí Minh60.500Chưa ghiGiữ số này", "Thành phố Hồ Chí Minh61.000Khảo sát giả 2026, nhập 01/12/2026Giữ số này", "TP. Hồ Chí Minh62.000Chưa ghi, nhập 02/12/2026Giữ số này"]) expect(g.el.textContent).toContain(text);
  await g.click(g.el.querySelector('[aria-label="Giữ số 61.000, Thành phố Hồ Chí Minh"]')!);
  expect(g.sent("tt05.saveGoals")).toEqual([{ items: [{ kind: "plhiv", year: 2026, key: "", value: "61.000", source: "Khảo sát giả 2026" }] }]);
  expect(g.el.textContent).toContain("Đã giữ số 61.000.");
  expect(g.el.textContent).not.toContain(conflict.text);
});

const regional = (reply: object = {}) => mount(bridge => <ProvinceGoals bridge={bridge} onBack={vi.fn()} onSaved={vi.fn()} />,
  method => method === "tt05.goalsImport" ? reply : method === "tt05.goalsTemplate" ? { saved: true, fileName: "a.xlsx", folder: "Tệp giả" } : region.VIEN.goals);

it("Viện, Trung ương: hộp thoại ghi địa bàn, chỉ ba nguồn", async () => {
  const d = await word(region.VIEN.check);
  expect(d.el.textContent).toContain("Báo cáo công tác phòng, chống HIV/AIDS khu vực miền Nam");
  expect(d.el.textContent).toContain("Xuất đủ các tỉnh của khu vực miền Nam, bỏ qua bộ lọc");
  expect(d.el.querySelectorAll("tbody tr")).toHaveLength(3);
  const card = async (tier: "TINH" | "VIEN" | "TW") => (await mount(() => <ProvinceReportCard tier={tier} onWord={vi.fn()} onGoals={vi.fn()} />, () => ({}))).el.textContent;
  expect(await card("TW")).toContain("HIV/AIDS toàn quốc");
  expect(await card("VIEN")).toContain("Số ước tính theo tỉnh");
  expect(await card("TINH")).toContain("Chỉ tiêu và số ước tính");
});

it("số ước tính theo tỉnh: mỗi tỉnh một dòng, sửa tay gửi tên tỉnh, giữ một trong hai số", async () => {
  const g = await regional();
  expect(g.el.querySelector("[role=tablist]")).toBeNull();
  for (const p of region.VIEN.goals.provinces) expect(g.el.textContent).toContain(p.name);
  expect(g.el.textContent).toContain("Đã có 6/8 tỉnh");
  expect(g.el.textContent).toContain("Báo cáo dùng 1.850 (năm 2025)");
  await g.click(g.button("Tải tệp mẫu"));
  expect(g.sent("tt05.goalsTemplate")).toEqual([{ year: 2026 }]);
  await g.click(g.button("Sửa tay"));
  await g.set(g.el.querySelector('[role=dialog] [aria-label="Số, Cà Mau"]')!, "2000");
  await g.click(g.button("Lưu"));
  expect(g.sent("tt05.saveGoals")[0]).toEqual({ items: [{ kind: "plhiv", year: 2026, key: "Cà Mau", value: "2000", source: "" }] });
  await g.click([...g.el.querySelectorAll("button")].find(b => b.getAttribute("aria-label")?.startsWith("Giữ số 1.777"))!);
  expect(g.sent("tt05.saveGoals")[1]).toEqual({ items: [{ kind: "plhiv", year: 2026, key: "Đồng Nai", value: "1.777", source: "" }] });
});

it("nạp Excel theo tỉnh: số trùng phải chọn, tệp sai hiện từng ô", async () => {
  const g = await regional(region.VIEN.import);
  await g.click(g.button("Nạp Excel"));
  expect(g.button("Xác nhận và lưu").disabled).toBe(true);
  for (const [i, row] of [...g.el.querySelectorAll("[role=radiogroup]")].entries()) await g.click(row.querySelectorAll("input")[i]!);
  await g.click(g.button("Xác nhận và lưu"));
  const { items } = g.sent("tt05.saveGoals")[0] as { items: { key: string; value: string }[] };
  expect(items.map(i => `${i.key} ${i.value}`).sort()).toEqual(["Cà Mau 3.000", "Tây Ninh 2.500"]);
  const wrong = await regional(region.VIEN.wrong);
  await wrong.click(wrong.button("Nạp Excel"));
  for (const e of region.VIEN.wrong.errors) expect(wrong.el.textContent).toContain(e.cell + e.message);
  expect(wrong.button("Xác nhận và lưu")).toBeUndefined();
});

it("chọn số để lưu và ghép tên năm", () => {
  const items = captured.import.items as ImportItem[];
  expect(chosenItems(items, {}).every((c, i) => c.value === items.filter(x => !x.conflict)[i]!.value)).toBe(true);
  expect([joined([2026]), joined([2025, 2026]), joined([2024, 2025, 2026])]).toEqual(["2026", "2025 và 2026", "2024, 2025 và 2026"]);
});

it("làm tròn một lần từ tử số và mẫu số (QĐ-T68)", () => {
  const f = (num: number, den: number): Figure => ({ unit: "Percent", small: false, wrong: false, used: 1, total: 1, notes: [], num, den, value: num / den });
  expect([shown(f(23, 80)), shown(f(28749, 100000)), shown(f(1, 2000)), shown(f(0, 5))]).toEqual(["28,8%", "28,7%", "0,1%", "0,0%"]);
  expect([share(-23, 80, 100), share(-1, 100000, 100), share(1234, 1, 100)]).toEqual(["-28,8", "0,0", "123.400,0"]);
});
