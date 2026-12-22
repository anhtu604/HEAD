import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { Bridge } from "../../bridge";
import { rules } from "../../work/tt05";
import { navFor } from "../../shell/AppShell";
import { Tt05 } from "./Tt05";
import catalog from "../../../../../src/Head.Engine/Data/tt05-rules.json?raw";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("Tra cứu đủ mã, mức của bộ quy tắc và đúng tuyến", () => {
  const engine = JSON.parse(catalog);
  expect(rules.size).toBe(60);
  expect(engine.rules).toHaveLength(rules.size);
  for (const { code, level } of engine.rules) {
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
    if (method === "data.import") return { accepted: [file(2)], skipped: [], rejected: [] };
    if (method === "tt05.exportCheck") return { saved: true, fileName: "ketqua.xlsx", folder: "test" };
    return { sheets: [{ name: "Bảng 1", status: "missing", missingColumns: [] }], counts: { L: 0, R: 1, T: 0 },
      findings: [{ code: "B4-08", title: "Ức chế", level: "R", sheet: "Bảng 4", unit: "Đơn vị giả", period: "Quý 2", cells: ["CA10"] }] };
  });
  const changed = vi.fn();
  const render = (ids: number[]) => act(async () => root.render(<Tt05 bridge={{ call } as unknown as Bridge}
    data={{ datasets: ids.map(file), storageBytes: 0 }} onDataChanged={changed} onSources={vi.fn()} />));
  const click = (label: string) => act(async () => [...el.querySelectorAll("button")].find(b => b.textContent?.includes(label))!.click());
  try {
    await render([]);
    await click("Tra cứu 60");
    expect(el.querySelectorAll("article")).toHaveLength(60);
    await click("Kiểm tra số liệu");
    await click("Chọn tệp Excel");
    expect(call).toHaveBeenCalledWith("data.import", { kind: "tt05", mode: "append" }, { wait: "unbounded" });
    expect(changed).toHaveBeenCalledOnce();
    await render([1, 2]);
    expect(el.textContent).toContain("Thiếu biểu");
    expect(el.querySelector("summary")?.textContent).toContain("CA10");
    expect(el.querySelector("details")?.textContent).toContain("Ít nhất 20 kết quả");
    await click("Lỗi logic");
    expect(el.querySelector("summary")).toBeNull();
    await click("Bỏ lọc");
    expect(el.querySelector("summary")).not.toBeNull();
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
    expect(el.textContent).toContain("Không có tệp TT05 này.");
  } finally { await act(async () => root.unmount()); }
});
