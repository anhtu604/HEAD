import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Workspace } from "../App";
import type { Bridge } from "../bridge";
import { available, missingLabel } from "../work/sourceAccess";
import type { DataList, DatasetKind, TierId, TierSelection } from "../work/work";
import { mockRules } from "../dev/mockTt05";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const H = "hivinfo", M = "hmed", T = "tt05", A = "a6";
const sets: DatasetKind[][] = [[],[H],[M],[T],[M,T],[T,M],[H,T],[H,M],[H,M,T]];
const routes = ["XA","TINH","VIEN","TW"] as const;
const dataOf = (files: DatasetKind[]): DataList => ({storageBytes:0,datasets:files.map((kind,id) => ({
  kind, id:id+1, active:true, rowCount:1, fileName:kind+".xlsx", importedAt:"2026-01-01", exportDate:null, fingerprint:"",
}))});
// C# lưu tệp Thông tư 05 của xã bằng loại riêng, kèm mã địa bàn.
const own = (tier: TierId, data: DataList): DataList => tier !== "XA" ? data : { ...data, datasets: data.datasets.map(d => d.kind === T ? { ...d, kind: "tt05xa" as DatasetKind, tt05Area: "90/90001" } : d) };
function selection(id: TierId): TierSelection {
  return {id, areaLabel:"Địa bàn thử", label:id, shortLabel:id, area:{
    provinceCode:"90", communeCode:"90001", provinceName:"Tỉnh thử", communeName:"Xã thử", institute:"NIHE",
  }};
}
let root: Root;
let el: HTMLDivElement;
beforeEach(() => {
  vi.useFakeTimers();
  el = document.createElement("div");
  document.body.append(el);
  root = createRoot(el);
});
afterEach(async () => {
  await act(async () => root.unmount());
  el.remove();
  vi.useRealTimers();
});
function host(tier: TierSelection | null, data: DataList, load?: DatasetKind) {
  const call = vi.fn(async (method:string) => {
    if (method === "tier.get") return tier;
    if (method === "tier.set") return selection("TW");
    if (method === "tier.catalog") return {provinces:[],institutes:[]};
    if (method === "tier.communes") return [];
    if (method === "data.import" && load) {
      if (load === "tt05year") {
        const file = { ...dataOf([load]).datasets[0]!, id: 2, tt05Years: [2025] };
        data.datasets.push(file);
        return { accepted: [file], skipped: [{ name: "nam-trung.xlsx", reason: "Đã nạp" }],
          rejected: [{ name: "nam-loi.xlsx", reason: "Thiếu biểu" }] };
      }
      data.datasets = dataOf([load]).datasets;
      return load === H
        ? { cases: 10, secondary: 0, warnings: ["Ngày ARV không hợp lệ"], reusedMapping: true, appliedManual: 2 }
        : { accepted: data.datasets, skipped: [], rejected: [{ name: load + "-loi.xlsx", reason: "Thiếu cột" }] };
    }
    if (method === "data.list") return structuredClone(data);
    if (method === "data.remove") { data.datasets[0]!.active = false; return {}; }
    if (method === "tt05.rules") return mockRules;
    if (method === "tt05.findings") return {sheets:[],findings:[],notices:[],coverage:{},comparedRows:null};
    if (method.endsWith(".run")) return new Promise(() => {});
    return null;
  });
  return {bridge:{call:call as Bridge["call"],on:()=>()=>{}},call};
}
async function mount(bridge:Bridge, key=0) {
  await act(async () => root.render(<Workspace key={key} bridge={bridge} theme="auto" host={null}
    frame={{custom:false,maximized:false,active:true,send:vi.fn()}} onTheme={vi.fn()} onStatusChanged={vi.fn()}
    status={{state:"Unlocked",userName:"Thử",hasRecovery:false,passwordChangeRequired:false,idleMinutes:15,resetPhrase:"",lastLockReason:null,lastLockedAt:null}} />));
  await act(async () => vi.advanceTimersByTimeAsync(300));
}
const page = () => el.querySelector("nav [aria-current=page]")?.getAttribute("aria-label");
async function click(button:Element | null | undefined) {
  await act(async () => (button as HTMLButtonElement).click());
  await act(async () => vi.advanceTimersByTimeAsync(300));
}
for (const tier of routes) {
  const variants: DatasetKind[][] = tier === "XA" ? [...sets,[A],[H,A],[M,A],[A,M],[H,M,A]] : sets;
  for (const files of variants) it(tier + " mở và mở lại · " + (files.join("+") || "không có tệp"), async () => {
    const {bridge,call} = host(selection(tier),own(tier,dataOf(files)));
    const hiv = files.includes(H), hmed = files.includes(M), tt = files.includes(T);
    const last = files.at(-1);
    const expected = hiv ? "Tình hình dịch" : last === M ? "Phân tích HMED" : last === T ? "Thông tư 05" : "Nguồn dữ liệu";
    for (const key of [1,2]) {
      await mount(bridge,key);
      expect(page()).toBe(expected);
    }
    if (files.length === 1 && last === A) expect(el.textContent).toContain("Nạp thêm HIV INFO");
    const nav = [...el.querySelectorAll<HTMLButtonElement>("nav[aria-label='Màn hình'] button")];
    const find = (name:string) => nav.find(b => b.getAttribute("aria-label")?.startsWith(name));
    expect(find("Tình hình dịch")?.getAttribute("aria-label")).toBe("Tình hình dịch" + (hiv ? "" : " · Cần HIV INFO"));
    expect(find("Phân tích HMED")?.getAttribute("aria-label")).toBe("Phân tích HMED" + (hmed ? "" : " · Cần HMED"));
    expect(find("Thông tư 05")?.getAttribute("aria-label")).toBe("Thông tư 05" + (tt ? "" : " · Cần TT05"));
    expect(!!find("Ghép nối HMED")).toBe(tier !== "VIEN");
    if (!hiv) {
      await click(find("Báo cáo"));
      expect(el.textContent).toContain("Cần HIV INFO");
      expect(el.textContent?.includes("Excel góp ý ở")).toBe(tt);
      expect(el.textContent?.includes("Xuất tệp ở")).toBe(hmed);
    }
    if (tt && tier === "XA") {
      await click(find("Thông tư 05"));
      await click([...el.querySelectorAll("main button")].find(b => b.textContent?.startsWith("Kiểm tra số liệu")));
      const item = (text: string) => [...el.querySelectorAll("main button")].find(b => b.textContent === text);
      await click(item("Thêm"));
      expect(el.textContent).not.toContain("Đối chiếu nguồn");
      await click(item("Giải thích và tắt quy tắc"));
      expect(el.textContent).toContain("Bản cho tuyến xã");
    } else if (tt && !hiv && (!hmed || tier === "TW")) {
      await click(find("Thông tư 05"));
      await click([...el.querySelectorAll("main button")].find(b => b.textContent === "Kiểm tra số liệu"));
      await click([...el.querySelectorAll("main button")].find(b => b.textContent === "Thêm"));
      expect(el.textContent).toContain(tier === "TW" ? "Cần HIV INFO" : "Cần HMED hoặc HIV INFO");
      await click([...el.querySelectorAll("main button")].find(b => b.textContent?.startsWith("Đối chiếu nguồn")));
      expect(el.querySelector("main")!.textContent).toContain(tier === "TW" ? "Nạp HIV INFO" : "HMED hoặc HIV INFO");
    }
    for (const button of nav.filter(b => b.getAttribute("aria-label")?.includes(" · Cần "))) {
      await click(button);
      expect(el.querySelector("main")!.textContent).toContain("Nạp");
    }
    const methods = call.mock.calls.map(c => c[0]);
    expect(methods.includes("analysis.run")).toBe(hiv);
    if (!hmed) expect(methods).not.toContain("hmed.run");
    if (!tt) expect(methods.some(m => m.startsWith("tt05."))).toBe(false);
    expect(methods).not.toContain("link.run");
    expect(methods).not.toContain("tt05.sources");
  });
}

it("5 · Chỉ ghi nguồn còn thiếu ở cả thanh thu gọn và trình đọc màn hình", async () => {
  const {bridge} = host(selection("TINH"), dataOf([M]));
  await mount(bridge);
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown",{ctrlKey:true,key:"b"})); });
  await act(async () => vi.advanceTimersByTimeAsync(300));
  expect(el.querySelector('[aria-label="Ghép nối HMED · Cần HIV INFO"]')).toBeTruthy();
  expect(missingLabel("link","TINH",available(dataOf([H]),"TINH"))).toBe("Cần HMED");
  expect(missingLabel("link","XA",available(dataOf([A]),"XA"))).toBe("Cần HIV INFO");
  expect(missingLabel("link","XA",available(dataOf([A,H]),"XA"))).toBe("");
  expect(missingLabel("a6","XA",available(dataOf([M,H]),"XA"))).toBe("Cần Sổ A6");
});

it("8 · Không cho vào khi thiếu địa bàn dù đã có tệp", async () => {
  const {bridge} = host(null,dataOf([M]));
  await mount(bridge);
  expect(el.textContent).toContain("Chọn đủ địa bàn");
  expect([...el.querySelectorAll("button")].find(b => b.textContent?.includes("Vào HEAD"))?.disabled).toBe(true);
});

it("Gỡ HIV INFO giữ tuyến, mở HMED", async () => {
  const {bridge} = host(selection("TINH"),dataOf([H,M]));
  await mount(bridge);
  await click(el.querySelector('nav [aria-label="Nguồn dữ liệu"]'));
  await click([...el.querySelectorAll("main button")].find(b => b.textContent === "Gỡ"));
  await click([...document.querySelectorAll("button")].find(b => b.textContent === "Gỡ tệp"));
  expect(page()).toBe("Phân tích HMED");
});

it("Vào ngay khi chọn Trung ương, không cần tệp", async () => {
  const {bridge} = host(null,dataOf([]));
  await mount(bridge);
  await click(el.querySelector('[role="radio"][aria-label^="Trung ương"]'));
  await click([...el.querySelectorAll("button")].find(b => b.textContent?.includes("Vào, nạp dữ liệu sau")));
  expect(page()).toBe("Nguồn dữ liệu");
});

it("Chọn xã cần đủ xã; tệp TT05 của tỉnh không tính là của xã", async () => {
  const t = selection("XA");
  t.area.communeCode = null;
  const {bridge} = host(t,dataOf([T]));
  await mount(bridge);
  expect(el.textContent).toContain("Sổ A6");
  expect(el.textContent).toContain("Thông tư 05");
  expect(el.textContent).not.toContain("tt05.xlsx");
  expect([...el.querySelectorAll("button")].find(b => b.textContent?.includes("Vào, nạp dữ liệu sau"))?.disabled).toBe(true);
});

for (const [kind, screen, label] of [[M,"Phân tích HMED","HMED"], [T,"Thông tư 05","TT05"], [H,"Tình hình dịch","HIV INFO"]] as const) {
  it("Cần nguồn · giữ thông báo " + label + " trên màn vừa mở đến khi đóng", async () => {
    const {bridge} = host(selection("TINH"), dataOf([]), kind);
    await mount(bridge);
    await click(el.querySelector('nav [aria-label^="' + screen + ' · Cần"]'));
    const button = (text: string) => [...el.querySelectorAll("main button")].find(b => b.textContent === text);
    await click(button("Nạp " + label));
    expect(page()).toBe(screen);
    const message = kind === H ? "Ngày ARV không hợp lệ" : kind + "-loi.xlsx";
    expect(el.textContent).toContain(message);
    if (kind === H) expect(el.textContent).toContain("Đã áp dụng cách ghép cột đã lưu (2 cột)");
    else expect(el.textContent).toContain("Từ chối 1 tệp");
    await click(button("Đóng"));
    expect(el.textContent).not.toContain(message);
  });
}

it("Giữ cả tệp báo cáo năm bị từ chối và bị bỏ qua khi chuyển màn", async () => {
  const {bridge, call} = host(selection("TINH"), dataOf([T]), "tt05year");
  await mount(bridge);
  await click(el.querySelector('nav [aria-label="Nguồn dữ liệu"]'));
  const card = [...el.querySelectorAll("main h2")].find(h => h.textContent === "Báo cáo năm Thông tư 05")?.closest("section");
  await click(card?.querySelector("button"));
  expect(call).toHaveBeenCalledWith("data.import", { kind: "tt05year", mode: "replace" }, { wait: "unbounded" });
  await click(el.querySelector('nav [aria-label="Thông tư 05"]'));
  expect(page()).toBe("Thông tư 05");
  expect(el.textContent).toContain("nam-trung.xlsx");
  expect(el.textContent).toContain("nam-loi.xlsx");
  await click([...el.querySelectorAll("main button")].find(b => b.textContent === "Đóng"));
  expect(el.textContent).not.toContain("nam-trung.xlsx");
  expect(el.textContent).not.toContain("nam-loi.xlsx");
});
