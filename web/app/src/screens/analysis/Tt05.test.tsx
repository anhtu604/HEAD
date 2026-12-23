import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import guide from "../../../../../docs/ke-hoach/2.1.0/QUY_TAC_TT05_02.md?raw";
import { mockRules } from "../../dev/mockTt05";
import { dataChipText } from "../../work/work";
const rules = new Map(mockRules.map(r => [r.code,r]));
import { navFor } from "../../shell/AppShell";
import { Tt05 } from "./Tt05";
import catalog from "../../../../../src/Head.Engine/Data/tt05-rules.json?raw";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("Tra cứu đủ mã, mức của bộ quy tắc và đúng tuyến", () => {
  const engine = JSON.parse(catalog);
  expect(rules.size).toBe(70);
  expect(mockRules.every(r => r.visible)).toBe(true);
  expect(engine.rules).toHaveLength(62);
  for (const { code, level } of engine.rules) {
    const item = rules.get(code)!;
    expect(guide).toContain(["", code, level, item.condition, item.advice, ""].join(" | ").trim());
    expect(rules.get(code)).toMatchObject({ level, condition: expect.any(String), advice: expect.any(String) });
  }
  for (const tier of ["XA", "TINH", "VIEN", "TW"] as const)
    expect(navFor(tier).some(g => g.items.some(i => i.id === "tt05"))).toBe(tier !== "XA");
});

it("Nạp TT05 không cần HIV INFO, lọc, đối chiếu và xuất đúng cặp tệp", async () => {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const file = (id: number) => ({ id, active: true, kind: "tt05" as const, fileName: id + ".xlsx",
    fingerprint: "", rowCount: 12, importedAt: "", exportDate: null });
  const call = vi.fn(async (method: string) => {
    if (method === "tt05.rules") return mockRules;
    if (method === "data.import") return { accepted: [file(2)], skipped: [], rejected: [] };
    if (method === "tt05.exportCheck") return { saved: true, fileName: "ketqua.xlsx", folder: "test" };
    return { missing: ["Chưa so được với quý trước vì chưa nạp Quý 1/2026"], coverage: { "B4-03": { ran: 0, skipped: 7, reasons: { "Thiếu kỳ báo cáo Quý 1 năm 2026": 7 } } }, notices: [], comparedRows: null, sheets: [{ name: "Bảng 1", status: "missing", missingColumns: [] }], counts: { L: 0, R: 1, T: 0 },
      findings: [{ code: "B4-08", title: "Ức chế", level: "R", sheet: "Bảng 4", unit: "Đơn vị giả", period: "Quý 2", cells: ["CA10"], details: ["17/20"], sources: ["gia.xlsx"] }] };
  });
  const changed = vi.fn();
  const render = (ids: number[]) => act(async () => root.render(<Tt05 bridge={{ call } as unknown as Bridge}
    data={{ datasets: ids.map(file), storageBytes: 0 }} onDataChanged={changed} onSources={vi.fn()} />));
  const click = (label: string) => act(async () => [...el.querySelectorAll("button")].find(b => b.textContent?.includes(label))!.click());
  try {
    await render([]);
    await click("Kiểm tra số liệu");
    await click("Giải thích quy tắc");
    expect(el.querySelectorAll("article")).toHaveLength(70);
    await click("Kết quả kiểm tra");
    await click("Chọn tệp Excel");
    expect(call).toHaveBeenCalledWith("data.import", { kind: "tt05", mode: "append" }, { wait: "unbounded" });
    expect(changed).toHaveBeenCalledOnce();
    expect(dataChipText({datasets:[{ ...file(1),tt05Period:"Quý 4/2025" },{...file(2),tt05Period:"Quý 1/2026"}],storageBytes:0},"TINH")).toBe("TT05 Quý 1/2026");
    await render([1, 2]);
    expect(el.textContent).toContain("Thiếu kỳ báo cáo Quý 1 năm 2026");
    expect(el.textContent).toContain("Chưa so được với quý trước vì chưa nạp Quý 1/2026");
    expect(el.querySelector("details.finding summary")?.textContent).toContain("1 dòng · 1 tỉnh");
    const group = el.querySelector("details.finding")!;
    await act(async () => { group.setAttribute("open", ""); group.dispatchEvent(new Event("toggle")); });
    expect(el.textContent).toContain("17/20");
    expect(el.textContent).toContain("gia.xlsx");
    expect(el.textContent).toContain("Thiếu biểu");
    expect(el.querySelector("details.finding")?.textContent).toContain("CA10");
    expect(el.querySelector("details.finding")?.textContent).toContain("Trường hợp vẫn đúng");
    await click("Cần sửa");
    expect(el.querySelector("details.finding summary")).toBeNull();
    await click("Bỏ lọc");
    expect(el.querySelector("details.finding summary")).not.toBeNull();
    const other = el.querySelectorAll("select")[1]!;
    await act(async () => { other.value = "1"; other.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(call).toHaveBeenCalledWith("tt05.findings", { id: 2, compareId: 1 }, { wait: "unbounded" });
    await click("Xuất Excel");
    expect(call).toHaveBeenCalledWith("tt05.exportCheck", { id: 2, compareId: 1 }, { wait: "unbounded" });
    expect(el.textContent).toContain("Đã lưu ketqua.xlsx");
  } finally {
    await act(async () => root.unmount());
    el.remove();
  }
});

it("B6 giữ thông báo lỗi nghiệp vụ từ bridge", async () => {
  const el = document.createElement("div");
  const root = createRoot(el);
  const bridge = { call: vi.fn().mockRejectedValue(new Error("Không có tệp TT05 này.")) } as unknown as Bridge;
  try {
    await act(async () => root.render(<Tt05 bridge={bridge} data={{ datasets: [{ id: 1, kind: "tt05", fileName: "gia.xlsx",
      active: true, fingerprint: "", exportDate: null, importedAt: "", rowCount: 1 }], storageBytes: 0 }} onDataChanged={vi.fn()} onSources={vi.fn()} />));
    await act(async () => [...el.querySelectorAll("button")].find(b => b.textContent === "Kiểm tra số liệu")!.click());
    expect(el.textContent).toContain("Không có tệp TT05 này.");
  } finally { await act(async () => root.unmount()); }
});

import { SourcePanel } from "./Tt05Sources";
import { mockSourceReport } from "../../dev/mockTt05";

it("Đối chiếu nguồn báo thiếu tệp và chỉ lấy mã khi mở ô, xác nhận trước khi xuất", async () => {
  const el = document.createElement("div");
  const root = createRoot(el);
  const onSources = vi.fn();
  const call = vi.fn(async (method:string) => {
    if (method === "tt05.sources") return {...mockSourceReport(),hasHmed:false};
    if (method === "tt05.sourceCases") return ["TEST-1"];
    if (method === "tt05.sourceFacilities") return [];
    return {saved:true,fileName:"codes.xlsx",folder:"test"};
  });
  const click = (s:string) => act(async()=>[...el.querySelectorAll("button")].find(b=>b.textContent===s)!.click());
  try {
    await act(async()=>root.render(<SourcePanel id={1} bridge={{call} as unknown as Bridge} onSources={onSources}/>));
    expect(el.textContent).toContain("Chưa nạp HMED");
    expect(el.textContent?.match(/3 ca không rõ tỉnh chẩn đoán trong cả tệp/g)).toHaveLength(1);
    await click("Nguồn dữ liệu");
    expect(onSources).toHaveBeenCalledOnce();
    await click("Ghép cơ sở");
    expect(el.textContent).toContain("liệt kê");
    await click("Đóng");
    const filter = el.querySelector("select")!;
    expect(filter.textContent).toContain("Nên xem lại");
    expect(el.textContent).not.toContain("Cần rà soát");
    await act(async()=>{filter.value="Cần rà soát";filter.dispatchEvent(new Event("change",{bubbles:true}));});
    expect(el.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(el.querySelector("tbody")?.textContent).toContain("Nên xem lại");
    expect(call.mock.calls.some(c=>c[0]==="tt05.sourceCases")).toBe(false);
    await click("18");
    expect(el.textContent).toContain("TEST-1");
    await click("Xuất riêng mã ca");
    expect(call.mock.calls.some(c=>c[0]==="tt05.exportSourceCases")).toBe(false);
    await click("Xác nhận xuất");
    expect(call).toHaveBeenCalledWith("tt05.exportSourceCases",expect.objectContaining({id:1,code:"X-01",confirmed:true}),{wait:"unbounded"});
  } finally { await act(async()=>root.unmount()); }
});

it("Tắt từng mã, mở trực tiếp từ cảnh báo và khôi phục cả hai màn", async () => {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  let current = mockRules;
  const call = vi.fn(async (method:string, p:{code:string; visible:boolean; reset:boolean}) => {
    if (method === "tt05.rules") return current;
    if (method === "tt05.setVisibility") {
      current = p.reset ? mockRules : current.map(r => r.code === p.code ? {...r,visible:p.visible} : r);
      return current;
    }
    if (method === "tt05.view") return new Promise(() => {});
    if (method === "tt05.sources") return mockSourceReport();
    return { coverage:{}, notices:[], comparedRows:null, sheets:[], findings:["B2-01","B2-01","B8-03"].map((code,i) => ({
      code, unit:"Điểm thử " + i, facility:true, sheet:"Bảng 2", cells:["C10"], details:["2"], sources:[],
    })) };
  });
  const click = (text:string) => act(async () => [...el.querySelectorAll("button")].find(b => b.textContent === text)!.click());
  const check = (selector:string) => act(async () => el.querySelector<HTMLInputElement>(selector)!.click());
  try {
    await act(async () => root.render(<Tt05 bridge={{call} as unknown as Bridge} data={{datasets:[{ id:1, active:true, kind:"tt05", fileName:"gia.xlsx",
      fingerprint:"",rowCount:3,importedAt:"",exportDate:null }, {id:2,active:true,kind:"hmed",fileName:"hmed.xlsx",fingerprint:"",rowCount:1,importedAt:"",exportDate:null }],storageBytes:0}} onDataChanged={vi.fn()} onSources={vi.fn()} />));
    await click("Kiểm tra số liệu");
    const first = el.querySelector("details.finding")!;
    expect(first.textContent).toContain("2 dòng · 2 cơ sở");
    await act(async () => { first.setAttribute("open",""); first.dispatchEvent(new Event("toggle")); });
    expect(first.textContent).not.toContain("Trường hợp vẫn đúng");
    await act(async () => first.querySelector("button")!.click());
    expect(el.querySelector("#rule-B2-01")?.hasAttribute("open")).toBe(true);
    await check('[aria-label="Hiện B2-01"]');
    await check('[aria-label="Hiện X-01"]');
    await check('input[type="checkbox"]');
    expect(el.querySelectorAll("article")).toHaveLength(2);
    await click("Kết quả kiểm tra");
    expect(el.textContent).toContain("Đang tắt 1 quy tắc, 2 dòng");
    expect(el.querySelectorAll(".finding")).toHaveLength(1);
    await click("Đối chiếu nguồn");
    expect(el.textContent).toContain("Đang tắt 1 quy tắc, 1 dòng");
    expect(el.querySelectorAll("tbody tr")).toHaveLength(7);
    await click("Hiện lại");
    expect(el.querySelectorAll("tbody tr")).toHaveLength(8);
    await click("Kết quả kiểm tra");
    expect(el.textContent).toContain("Đang hiện 3 / 3 dòng");
  } finally { await act(async () => root.unmount()); el.remove(); }
});

it("Lọc cơ sở chưa ghép vẫn ghi lựa chọn vào đúng dòng nguồn", async () => {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const pairs = ["A","B","C"].map((key,i) => ({
    facility:"Điểm thử " + key, province:"Tỉnh giả", source:"HMED", confirmed:false,
    name:i ? null : "Nguồn A", options:["Nguồn " + key],
  }));
  const call = vi.fn(async (method:string) => method === "tt05.sourceFacilities" ? pairs : mockSourceReport());
  const click = (s:string) => act(async () => [...el.querySelectorAll("button")].find(b => b.textContent === s)!.click());
  try {
    await act(async () => root.render(<SourcePanel id={1} bridge={{call} as unknown as Bridge} onSources={vi.fn()} />));
    await click("Ghép cơ sở");
    expect(el.textContent).toContain("Đã ghép 1/3");
    await act(async () => el.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
    expect(el.textContent).not.toContain("Điểm thử A");
    const search = el.querySelector<HTMLInputElement>('input[type="search"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "diem thu c");
      search.dispatchEvent(new Event("input", { bubbles:true }));
    });
    expect(el.textContent).not.toContain("Điểm thử B");
    const choice = el.querySelector<HTMLSelectElement>("label select")!;
    await act(async () => { choice.value = "Nguồn C"; choice.dispatchEvent(new Event("change",{ bubbles:true })); });
    await click("Lưu bảng ghép");
    expect(call).toHaveBeenCalledWith("tt05.setSourceFacilities", {id:1, links:[
      {province:"Tỉnh giả", facility:"Điểm thử C", source:"HMED", name:"Nguồn C"},
    ]}, {wait:"unbounded"});
  } finally { await act(async () => root.unmount()); el.remove(); }
});
