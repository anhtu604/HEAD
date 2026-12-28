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
import checked from "../../dev/mockTt05Check.json";
import type { Check, Detail } from "../../work/tt05";
import catalog from "../../../../../src/Head.Engine/Data/tt05-rules.json?raw";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("Tra cứu đủ mã, mức của bộ quy tắc và đúng tuyến", () => {
  const engine = JSON.parse(catalog);
  expect(rules.size).toBe(73);
  expect(mockRules.every(r => r.visible)).toBe(true);
  expect(engine.rules).toHaveLength(65);
  for (const { code, level } of engine.rules) {
    const item = rules.get(code)!;
    expect(guide).toContain(["", code, level, item.condition, item.advice, ""].join(" | ").trim());
    expect(rules.get(code)).toMatchObject({ level, condition: expect.any(String), advice: expect.any(String) });
  }
  for (const tier of ["XA", "TINH", "VIEN", "TW"] as const)
    expect(navFor(tier).some(g => g.items.some(i => i.id === "tt05"))).toBe(true);
});

const pressed = (el: Element) => el.querySelector("[aria-pressed=true]")?.textContent;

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
      findings: [{ code: "B4-08", title: "", short: "Ức chế", level: "R", sheet: "Bảng 4", unit: "Đơn vị giả", period: "Quý 2", cells: ["CA10"], details: ["17/20"], sources: ["gia.xlsx"] }] };
  });
  const changed = vi.fn();
  const render = (ids: number[]) => act(async () => root.render(<Tt05 bridge={{ call } as unknown as Bridge}
    data={{ datasets: ids.map(file), storageBytes: 0 }} onDataChanged={changed} onSources={vi.fn()} />));
  const click = (label: string) => act(async () => [...el.querySelectorAll("button")].find(b => !b.closest("[hidden]") && b.textContent?.includes(label))!.click());
  try {
    await render([]);
    await click("Kiểm tra số liệu");
    await click("Giải thích và tắt quy tắc");
    expect(el.querySelectorAll("article")).toHaveLength(73);
    await click("Quay lại");
    await click("Chọn tệp Excel");
    expect(call).toHaveBeenCalledWith("data.import", { kind: "tt05", mode: "append" }, { wait: "unbounded" });
    expect(changed).toHaveBeenCalledOnce();
    expect(dataChipText({datasets:[{ ...file(1),tt05Period:"Quý 4/2025" },{...file(2),tt05Period:"Quý 1/2026"}],storageBytes:0},"TINH")).toBe("TT05 Quý 1/2026");
    await render([1, 2]);
    expect(el.textContent).toContain("Bảng 1 chưa được kiểm tra · Thiếu bảng này trong tệp");
    // Phép chưa chạy được không nằm ở màn chính, chỉ mở từ Thêm.
    expect(el.textContent).not.toContain("Chưa so được với quý trước");
    await click("Thêm");
    await click("Phép kiểm chưa chạy được");
    expect(el.textContent).toContain("Thiếu kỳ báo cáo Quý 1 năm 2026 (7)");
    expect(el.textContent).toContain("Chưa so được với quý trước vì chưa nạp Quý 1/2026");
    await click("Quay lại");
    // Không có chỗ cần sửa thì mở sẵn Nên xem lại.
    expect(pressed(el)).toBe("Nên xem lại 1");
    await click("Ức chế");
    const panel = el.querySelector("[role=dialog]")!;
    expect(panel.textContent).toContain("Không cần sửa nếu đây là tình hình thật");
    expect(panel.textContent).toContain("Nếu sai, sửa trên hệ thống báo cáo");
    await click("Đóng");
    await click("Cần sửa 0");
    expect(el.textContent).toContain("Không có dòng phù hợp.");
    await click("Thêm");
    await click("So với tệp khác");
    await act(async () => [...el.querySelectorAll<HTMLButtonElement>("[role=radio]")].find(b => b.textContent === "1.xlsx" && b.closest("[aria-label='Tệp để so']"))!.click());
    expect(call).toHaveBeenCalledWith("tt05.findings", { id: 2, compareId: 1 }, { wait: "unbounded" });
    expect(el.textContent).toContain("Đang so với 1.xlsx, không có dòng nào chung.");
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
  const click = (text:string) => act(async () => [...el.querySelectorAll("button")].find(b => !b.closest("[hidden]") && b.textContent === text)!.click());
  const check = (selector:string) => act(async () => el.querySelector<HTMLInputElement>(selector)!.click());
  try {
    await act(async () => root.render(<Tt05 bridge={{call} as unknown as Bridge} data={{datasets:[{ id:1, active:true, kind:"tt05", fileName:"gia.xlsx",
      fingerprint:"",rowCount:3,importedAt:"",exportDate:null }, {id:2,active:true,kind:"hmed",fileName:"hmed.xlsx",fingerprint:"",rowCount:1,importedAt:"",exportDate:null }],storageBytes:0}} onDataChanged={vi.fn()} onSources={vi.fn()} />));
    await click("Kiểm tra số liệu");
    expect(pressed(el)).toBe("Cần sửa 2");
    expect(el.querySelectorAll("section section button")).toHaveLength(2);
    expect(el.textContent).not.toMatch(/B2-01|B8-03/);
    await click("Thêm");
    await click("Đối chiếu nguồn");
    await click("Giải thích quy tắc");
    expect(el.querySelector("#rule-X-01")?.hasAttribute("open")).toBe(true);
    await check('[aria-label="Hiện B2-01"]');
    await check('[aria-label="Hiện X-01"]');
    await check('input[type="checkbox"]');
    expect(el.querySelectorAll("article")).toHaveLength(2);
    await click("‹ Quay lại kết quả kiểm tra");
    expect(el.textContent).toContain("Đang tắt 1 quy tắc, 2 dòng");
    expect(pressed(el)).toBe("Chỉ để biết 1");
    await click("Thêm");
    await click("Đối chiếu nguồn");
    expect(el.textContent).toContain("Đang tắt 1 quy tắc, 1 dòng");
    expect(el.querySelectorAll("tbody tr")).toHaveLength(7);
    await click("Hiện lại");
    expect(el.querySelectorAll("tbody tr")).toHaveLength(8);
    await click("‹ Quay lại kết quả kiểm tra");
    expect(pressed(el)).toBe("Cần sửa 2");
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

/** Màn với kết quả do bộ kiểm của HEAD sinh ra trên tệp giả. */
async function screen(result: unknown, pairs: Detail[]) {
  const el = document.createElement("div");
  document.body.append(el);
  const root = createRoot(el);
  const call = vi.fn(async (method: string, p: { index: number; from: number }) => {
    if (method === "tt05.rules") return mockRules;
    if (method === "tt05.findings") return result;
    if (method === "tt05.finding") return { total: pairs[p.index]!.pairs.length, pairs: pairs[p.index]!.pairs.slice(p.from, p.from + 10) };
    return new Promise(() => {});
  });
  const button = (text: string | RegExp) => [...el.querySelectorAll("button")].find(b => !b.closest("[hidden]") && (typeof text === "string" ? b.textContent === text : text.test(b.textContent!)))!;
  const click = (text: string | RegExp) => act(async () => { button(text).focus(); button(text).click(); });
  const search = (text: string) => act(async () => {
    const box = el.querySelector<HTMLInputElement>("input[type=search]")!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(box, text);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => root.render(<Tt05 bridge={{ call } as unknown as Bridge} data={{ datasets: [{ id: 1, active: true, kind: "tt05", fileName: "gia.xlsx",
    fingerprint: "", rowCount: 3, importedAt: "", exportDate: null }], storageBytes: 0 }} onDataChanged={vi.fn()} onSources={vi.fn()} />));
  await click("Kiểm tra số liệu");
  return { el, call, button, click, search, lines: () => el.querySelectorAll("section section button:not([aria-label])").length, done: async () => { await act(async () => root.unmount()); el.remove(); } };
}
const sample = checked as unknown as Check & { pairs: Detail[] };

it("Danh sách và khung chi tiết không hiện mã, mức hay công thức; mọi chỗ đều có ba bước", async () => {
  const s = await screen(sample, sample.pairs);
  try {
    for (const group of ["Cần sửa", "Nên xem lại", "Chỉ để biết"]) {
      await click(group);
      const panel = () => s.el.querySelector("[role=dialog]")!;
      await act(async () => s.el.querySelector<HTMLButtonElement>("section section button")!.click());
      const total = Number(/trong (\d+)/.exec(panel().textContent!)![1]);
      for (let i = 1; i <= total; i++) {
        expect(panel().querySelectorAll("ol li"), panel().textContent!).toHaveLength(3);
        expect(panel().textContent!.includes("Không cần sửa nếu")).toBe(group !== "Cần sửa");
        expect(s.el.textContent).not.toMatch(/\b(?:[BSKCX]\d?|XA)-\d\d|Mức [LRT]\b|undefined|\{|NaN/);
        if (i < total) await s.click("Tiếp theo");
      }
      expect(s.button("Tiếp theo").disabled).toBe(true);
      await s.click("Đóng");
    }
  } finally { await s.done(); }
  function click(group: string) { return s.click(new RegExp("^" + group + " \\d")); }
});

it("Hai số, địa chỉ ô, quý và tệp của số bên kia; Esc trả tiêu điểm về dòng vừa bấm", async () => {
  const s = await screen(sample, sample.pairs);
  try {
    await s.click(/^Số ARV đầu quý khác/);
    const panel = s.el.querySelector("[role=dialog]")!;
    expect([...panel.querySelectorAll("strong")].map(x => x.textContent)).toEqual(["351", "344"]);
    expect(panel.textContent).toContain("Ô I11");
    expect(panel.textContent).toContain("Ô BM25, tệp Bao_cao_gia_quy_3.xlsx");
    expect(panel.textContent!.match(/quý 3\/2026/g)).toHaveLength(1);
    expect(panel.textContent).toContain("Lệch 7. Hai số này phải bằng nhau.");
    expect(panel.querySelector("ol")!.textContent).toContain("sang Bảng 4, tìm ô I11.");
    expect(panel.contains(document.activeElement)).toBe(true);
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
    await act(async () => { await Promise.resolve(); });
    expect(s.el.querySelector("[role=dialog]")).toBeNull();
    expect(document.activeElement).toBe(s.button(/^Số ARV đầu quý khác/));
    // Phép cộng: bảng các ô thành phần, ô bị trừ ghi "Trừ".
    await s.click(/^Số đang điều trị ARV không cân đối/);
    const rows = [...s.el.querySelectorAll("[role=dialog] tbody tr")].map(r => r.textContent!);
    expect(rows).toHaveLength(7);
    expect(rows.filter(r => r.startsWith("Trừ "))).toHaveLength(3);
  } finally { await s.done(); }
});

it("Tìm không cần dấu theo đơn vị, bảng, quý; số trên ba nút không đổi theo ô tìm", async () => {
  const s = await screen(sample, sample.pairs);
  try {
    const all = s.lines();
    await s.search("benh vien gia dinh a");
    expect(s.lines()).toBe(6);
    await s.search("quy 4/2026 · bang 8");
    expect(s.lines()).toBe(1);
    expect(pressed(s.el)).toBe("Cần sửa " + all);
    await s.search("khong co");
    expect(s.el.textContent).toContain("Không có dòng phù hợp.");
  } finally { await s.done(); }
});

it("Nhiều dòng: mỗi đơn vị hiện 10 dòng đầu, 40 đơn vị đầu, khung chi tiết vẫn đi hết", async () => {
  const base = sample.findings.find(f => f.code === "B8-01")!;
  const findings = Array.from({ length: 50 }, (_, u) => Array.from({ length: 12 }, () => ({ ...base, unit: "Đơn vị giả " + u }))).flat();
  const s = await screen({ ...sample, findings }, findings.map(() => sample.pairs[sample.findings.indexOf(base)]!));
  try {
    expect(pressed(s.el)).toBe("Cần sửa 600");
    expect(s.lines()).toBe(400);
    await s.click("Xem thêm 2 chỗ");
    expect(s.lines()).toBe(402);
    await s.click("Xem thêm đơn vị (10)");
    expect(s.lines()).toBe(502);
    await s.click(/^Tổng PrEP/);
    expect(s.el.querySelector("[role=dialog]")!.textContent).toContain("1 trong 600");
  } finally { await s.done(); }
});

it("Phát hiện nhiều phép so: đọc từng 10 phép, không đọc lại phần đã có", async () => {
  const one = sample.findings.findIndex(f => f.code === "B8-01"), pair = sample.pairs[one]!.pairs[0]!;
  const s = await screen({ ...sample, findings: [{ ...sample.findings[one]!, vs: { ...sample.findings[one]!.vs!, count: 23 } }] }, [{ total: 23, pairs: Array(23).fill(pair) }]);
  try {
    expect(s.el.querySelector("section section button")!.textContent).toContain("23 ô");
    await s.click(/^Tổng PrEP/);
    const shown = () => s.el.querySelectorAll("[role=dialog] strong").length / 2;
    expect(shown()).toBe(10);
    await s.click(/^Xem thêm 10 ô/);
    await s.click(/^Xem thêm 3 ô/);
    expect(shown()).toBe(23);
    expect(s.call.mock.calls.filter(c => c[0] === "tt05.finding").map(c => c[1].from)).toEqual([0, 10, 20]);
  } finally { await s.done(); }
});

it("Ghi chú phải thấy ngay hiện ở đầu màn, ghi chú khác nằm trong Thêm", async () => {
  const s = await screen({ ...sample, alerts: ["Ngưỡng đã lưu không hợp lệ."], notices: ["Bảng 3 · Không có số liệu"] }, sample.pairs);
  try {
    expect(s.el.textContent).toContain("Ngưỡng đã lưu không hợp lệ.");
    expect(s.el.textContent).not.toContain("Bảng 3 · Không có số liệu");
    await s.click("Thêm");
    await s.click("Phép kiểm chưa chạy được");
    expect(s.el.textContent).toContain("Bảng 3 · Không có số liệu");
  } finally { await s.done(); }
});
