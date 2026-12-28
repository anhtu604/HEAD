import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import raw from "../../dev/mockTt05Commune.json";
import { Sources } from "../../shell/Sources";
import { detailRow, periodsText, type CommuneQuestion, type CommuneView } from "../../work/tt05Commune";
import type { DataList, Dataset } from "../../work/work";
import { Tt05Commune } from "./Tt05Commune";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
type Case = { overview: unknown; views: Record<string, CommuneView>; findings: Record<string, unknown>; datasets: unknown[] };
const cases = raw as unknown as Record<string, Case>;
const label = (q: number) => `Quý ${q} - Năm 2026`;
const dataOf = (c: Case | undefined): DataList => ({ storageBytes: 0, datasets: (c?.datasets ?? []).map(d => ({ ...(d as Dataset), kind: "tt05" })) });

let el: HTMLDivElement, root: Root;
beforeEach(() => { el = document.createElement("div"); document.body.append(el); root = createRoot(el); });
afterEach(async () => { await act(async () => root.unmount()); el.remove(); });
const button = (text: string) => [...document.querySelectorAll<HTMLElement>("button, summary")].find(b => b.textContent?.includes(text))!;
const click = (text: string) => act(async () => button(text).click());
const show = (node: ReactElement) => act(async () => root.render(node));

function bridgeOf(c: Case, change?: (v: CommuneView) => CommuneView) {
  const call = vi.fn(async (method: string, p?: Record<string, unknown>) => {
    if (method === "tt05.commune") { const v = structuredClone(c.views[String(p?.period ?? label(3))]!); return change ? change(v) : v; }
    if (method === "tt05.overview") return c.overview;
    if (method === "tt05.rules") return raw.rules;
    if (method === "tt05.findings") return c.findings[String(p?.id)];
    return { saved: true };
  });
  return { bridge: { call } as unknown as Bridge, call };
}
async function screen(name: string, quarter?: number, change?: (v: CommuneView) => CommuneView) {
  const made = bridgeOf(cases[name]!, change);
  await show(<Tt05Commune bridge={made.bridge} data={dataOf(cases[name])} onDataChanged={vi.fn()} onSources={vi.fn()} />);
  if (quarter) await act(async () => [...el.querySelectorAll<HTMLElement>("[role=radio]")].find(b => b.textContent === `Quý ${quarter}`)!.click());
  return made;
}

it("Quý có 6 bảng ghi 0: tách khỏi bảng có số khác 0 và bảng để trống", async () => {
  await screen("khong", 2);
  expect(el.textContent).toContain("2 bảng có số khác 0, 6 bảng ghi 0");
  expect(el.textContent).toContain("6 bảng ghi 0 trong Quý 2/2026");
  expect(el.textContent).not.toContain("bảng chưa có số");
  expect(el.textContent).not.toContain("trong 8 bảng có số");
  expect(el.textContent).toContain("Xã ghi 0 lượt ở mọi nhóm");
});

it("Quý để trống 5 bảng: hai dòng thu gọn riêng, không gộp số 0 với chỗ trống", async () => {
  await screen("khong", 1);
  const folded = [...el.querySelectorAll("details")];
  expect(folded.map(d => d.querySelector("summary")!.textContent)).toEqual(["1 bảng ghi 0 trong Quý 1/2026", "5 bảng chưa có số trong Quý 1/2026"]);
  expect(folded[0]!.querySelectorAll("li")).toHaveLength(1);
  expect(folded[1]!.querySelectorAll("li")).toHaveLength(5);
});

it("Giảm hại: người mới trong quý, không hiện số âm, nêu lý do khi thiếu quý trước", async () => {
  await screen("khong", 3);
  expect(el.textContent).toContain("Người mới trong Quý 3");
  expect(el.textContent).toContain("Người lần đầu nhận trong năm. Người đã nhận ở quý trước không tính lại.");
  expect(el.textContent).toContain("Bơm kim tiêm: Số cộng dồn thấp hơn quý trước, cần xem lại");
  expect(el.textContent).not.toMatch(/[-−]\d/);
  expect(el.textContent).not.toContain("Thêm trong");
  await act(async () => root.render(<div />));
  const reason = "Chưa tính được vì chưa có số Quý 2";
  await screen("co", 3, v => ({ ...v, harm: { ...v.harm!, items: v.harm!.items.map(i => ({ ...i, added: { reason, wrong: false } })), groups: v.harm!.groups.map(g => ({ ...g, items: g.items.map(i => ({ ...i, added: { reason, wrong: false } })) })) } }));
  expect(el.textContent!.split(/chưa tính được vì chưa có số Quý 2/i)).toHaveLength(3);
});

it("Cả ba số giảm hại bằng 0 thì ghi gọn, không vẽ bảng toàn số 0", async () => {
  await screen("co", 2, v => ({ ...v, harm: { ...v.harm!, zero: true, groups: [], items: v.harm!.items.map(i => ({ ...i, value: 0 })) } }));
  expect(el.textContent).toContain("Xã ghi 0 người");
  expect(el.textContent).not.toContain("Can thiệp giảm hại theo nhóm");
});

it("Theo đơn vị: phân biệt không có dòng, chưa có số và số 0; lọc được chỗ khác nhau", async () => {
  await screen("co", 3);
  await click("Theo đơn vị");
  expect(el.textContent).toContain("Không có dòng");
  expect(el.textContent).toContain("Đơn vị chưa có số");
  await act(async () => [...el.querySelectorAll<HTMLElement>("[role=radio]")].find(b => b.textContent === "Quý 2")!.click());
  expect(el.textContent).toContain("Khớp");
  const rows = () => el.querySelectorAll("tbody tr").length;
  const all = rows();
  await act(async () => el.querySelector<HTMLInputElement>("input[type=checkbox]")!.click());
  expect(rows()).toBeLessThan(all);
  expect(el.textContent).not.toContain("Khớp");
});

it("Quý dùng tệp chỉ có số của xã: nói rõ không xem được theo đơn vị", async () => {
  await screen("chon", 2);
  await click("Theo đơn vị");
  expect(el.textContent).toContain("Tệp đang dùng cho Quý 2/2026 chỉ có số của xã");
});

it("Quý chưa chọn tệp không hiện số nào", async () => {
  await screen("hai", 2);
  expect(el.textContent).toContain("Quý 2/2026: chưa chọn tệp để dùng");
  expect(el.textContent).not.toContain("Xét nghiệm HIV");
});

it("Kiểm tra số liệu: không có đối chiếu nguồn, chỗ khác nhau xếp thành bảng, nam nữ thu gọn", async () => {
  await screen("co");
  await click("Kiểm tra số liệu");
  expect(el.textContent).not.toContain("Đối chiếu nguồn");
  expect(el.textContent).not.toContain("Đối chiếu C-01");
  await click("Số của xã khác cộng các đơn vịQuý 3/2026 · Bảng 2");
  await act(async () => { await new Promise(r => setTimeout(r, 30)); });
  expect(el.textContent).toContain("HEAD dùng số của dòng xã.");
  expect(el.textContent).toMatch(/Xem thêm \d+ ô ghi riêng nam, nữ/);
  const panel = el.querySelector("[role=dialog]")!;
  expect(panel.textContent).toContain("Không cần sửa nếu");
  expect(panel.querySelectorAll("ol li")).toHaveLength(3);
  expect(panel.textContent).not.toMatch(/XA-0/);
  // Mọi dòng chi tiết C# sinh ra đều tách được thành cột.
  const details = Object.values(cases).filter(c => c.findings).flatMap(c => Object.values(c.findings)).flatMap(f => (f as { findings: { code: string; details: string[] }[] }).findings)
    .filter(f => f.code.startsWith("XA-0")).flatMap(f => f.details);
  expect(details.length).toBeGreaterThan(50);
  for (const d of details) expect(detailRow(d).own, d).toBeDefined();
});

it("Hai tệp khác số: giờ nạp từng tệp, tệp nạp sau, tên đơn vị, cảnh báo tệp chỉ có xã; không tự chọn", async () => {
  const sources = (name: string) => {
    const made = bridgeOf(cases[name]!);
    return { ...made, node: <Sources key={name} bridge={made.bridge} tier="XA" data={dataOf(cases[name])} onDataChanged={vi.fn()} /> };
  };
  const two = sources("hai");
  await show(two.node);
  const panel = el.querySelector("[role=group]")!;
  expect(panel.textContent!.split("Nạp lúc")).toHaveLength(3);
  const heads = [...panel.querySelectorAll("thead th")].map(h => h.textContent);
  expect(heads[1]).not.toContain("Tệp nạp sau cùng");
  expect(heads[2]).toContain("Tệp nạp sau cùng");
  expect(panel.textContent!.split("không xem được theo đơn vị")).toHaveLength(2);
  expect(panel.textContent).not.toContain("Đang dùng");
  expect(two.call).not.toHaveBeenCalledWith("tt05.chooseFile", expect.anything());
  await act(async () => panel.querySelectorAll("button")[1]!.click());
  expect(two.call).toHaveBeenCalledWith("tt05.chooseFile", { period: label(2), id: 2 });
  await show(sources("donvi").node);
  expect(el.querySelector("[role=group]")!.textContent).toContain("Trạm Y tế Giả Định · Số lượt truyền thông");
});

it("Tệp trùng tên xã phải hỏi; chỉ nạp tệp người dùng xác nhận", async () => {
  const q = (index: number, kind: CommuneQuestion["kind"]): CommuneQuestion => ({ index, kind, name: `tep-${index}.xlsx`, commune: "Xã Giả Định", selected: "Xã Giả Định", province: "Tỉnh An Hòa", provinces: ["Tỉnh An Hòa", "Tỉnh Bình Lâm"], reason: "" });
  const changed = vi.fn();
  const call = vi.fn(async (method: string) => method === "data.import"
    ? { accepted: [], skipped: [], rejected: [], pending: "p1", questions: [q(0, "ambiguous"), q(1, "different")] } : { accepted: [{}], skipped: [], rejected: [] });
  await show(<Sources bridge={{ call } as unknown as Bridge} tier="XA" data={dataOf(undefined)} onDataChanged={changed} />);
  const card = [...el.querySelectorAll("section")].find(s => s.querySelector("h2")?.textContent === "Thông tư 05")!;
  await act(async () => card.querySelector("button")!.click());
  expect(document.querySelector("[role=dialog]")!.textContent).toContain("Có 2 nơi cùng tên Xã Giả Định");
  expect(changed).not.toHaveBeenCalled();
  await click("Đúng là Xã Giả Định, Tỉnh An Hòa");
  expect(call).not.toHaveBeenCalledWith("data.importConfirm", expect.anything(), expect.anything());
  await click("Không nạp");
  expect(call).toHaveBeenCalledWith("data.importConfirm", { pending: "p1", files: [0] }, { wait: "unbounded" });
  expect(changed).toHaveBeenCalledOnce();
  expect(document.querySelector("[role=dialog]")).toBeNull();
  await act(async () => card.querySelector("button")!.click());
  await click("Không nạp");
  await click("Không nạp");
  expect(call).toHaveBeenCalledWith("data.importCancel", { pending: "p1" });
  expect(changed).toHaveBeenCalledOnce();
});

it("Gộp các quý theo năm", () => {
  expect(periodsText(["Quý 2 - Năm 2026", "Quý 4 - Năm 2025", "Quý 1 - Năm 2026"])).toBe("Quý 4/2025 · Quý 1, 2/2026");
});

it("Xuất Word đúng quý đang xem, quý chưa chọn tệp thì không có nút", async () => {
  const { call } = await screen("khong", 2);
  await click("Xuất Word Quý 2/2026");
  expect(call.mock.calls.filter(c => c[0] === "tt05.exportCommune").map(c => c[1])).toEqual([{ period: label(2) }]);
  await screen("khong", 2, v => ({ ...v, open: true }));
  expect(button("Xuất Word")).toBeUndefined();
});

it("Không xuất được Word thì ghi lý do cạnh nút", async () => {
  const { bridge, call } = bridgeOf(cases.khong!);
  const answer = call.getMockImplementation()!;
  call.mockImplementation(async (m, p) => { if (m === "tt05.exportCommune") throw new Error("Tệp để trống mọi bảng."); return answer(m, p); });
  await show(<Tt05Commune bridge={bridge} data={dataOf(cases.khong)} onDataChanged={vi.fn()} onSources={vi.fn()} />);
  await click("Xuất Word");
  expect(el.querySelector("[role=alert]")?.textContent).toBe("Tệp để trống mọi bảng.");
});
