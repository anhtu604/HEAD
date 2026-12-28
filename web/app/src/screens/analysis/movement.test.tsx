// UX06: câu kết luận dưới tên thẻ, thẻ "Ca mới tăng, giảm ở nhóm nào" và cột "Cần thêm" của chuỗi 95-95-95.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, it } from "vitest";
import type { Bridge } from "../../bridge";
import { mockAnalysis } from "../../dev/mockAnalysis";
import { emptyQuery, type AnalysisResult } from "../../work/analysis";
import type { TierSelection } from "../../work/work";
import { Epidemic } from "./Epidemic";

(globalThis as Record<string, unknown>)["IS_REACT_ACT_ENVIRONMENT"] = true;
let root: Root | undefined;
afterEach(async () => { await act(async () => root?.unmount()); document.body.innerHTML = ""; });

const TINH = { id: "TINH", label: "Tuyến tỉnh", areaLabel: "Tỉnh An Hòa", area: { provinceName: "Tỉnh An Hòa" } } as unknown as TierSelection;
const DATASET = { fileName: "a.xlsx", exportDate: "2026-11-30", rowCount: 9126 } as Parameters<typeof mockAnalysis>[2];
const bridge: Bridge = { call: (async () => null) as Bridge["call"], on: () => () => {} };

async function show(edit: (r: AnalysisResult) => void = () => {}, query = {}) {
  const result = mockAnalysis(query, TINH, DATASET);
  edit(result);
  const el = document.body.appendChild(document.createElement("div"));
  root = createRoot(el);
  await act(async () => root!.render(<Epidemic bridge={bridge} result={result} tier={TINH} query={{ ...emptyQuery(), ...query }}
    update={() => {}} refresh={() => {}} metric="cumulative" onMetric={() => {}} showLabels />));
  const card = (title: string) => [...el.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === title);
  return { el, card, result };
}
const MOVE = "Ca mới tăng, giảm ở nhóm nào";

it("câu kết luận khớp số trong thẻ và chỉ cột được nêu là đậm", async () => {
  const { el } = await show();
  const texts = [...el.querySelectorAll("[data-conclusion]")].map((p) => p.textContent);
  expect(texts).toContain("Nhóm 25–49 chiếm 64,1% ca mới");
  expect(texts).toContain("MSM cao nhất, 31,1% ca mới");
  const ages = el.querySelector('[aria-label="Ca mới theo nhóm tuổi"]')!;
  expect([...ages.children].map((c) => !!c.querySelector(".bg-s-a"))).toEqual([false, false, false, true, false]);
});

it("ít ca: không có câu kết luận, không có thẻ so theo nhóm, cột giữ một màu", async () => {
  const { el, card } = await show((r) => {
    r.epi.newAge = [{ label: "15–19", value: 4 }, { label: "25–49", value: 9 }];
    r.epi.movement!.after = 12;
  });
  expect(card(MOVE)).toBeUndefined();
  const ages = el.querySelector('[aria-label="Ca mới theo nhóm tuổi"]')!;
  expect(ages.closest("section")!.querySelector("[data-conclusion]")).toBeNull();
  expect(ages.querySelectorAll(".bg-s-c")).toHaveLength(0);
});

it("thẻ so theo nhóm: thanh cùng thang, đổi cách chia, tổng không đổi", async () => {
  const { card, result } = await show();
  const c = card(MOVE)!;
  const m = result.epi.movement!;
  expect(c.querySelector('button[data-export-chart="newMovement"]')).toBeTruthy();
  const bars = () => [...c.querySelectorAll<HTMLElement>("[data-diff]")].map((b) => Math.abs(Number(b.dataset["diff"])) / parseFloat(b.style.width));
  const total = `Tổng ${m.before} → ${m.after}`;
  for (const name of ["Đối tượng", "Tuổi", "Đường lây", "Địa bàn"]) {
    await act(async () => [...c.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
    expect(c.textContent).toContain(total);
    const ratios = bars();
    expect(ratios.length).toBeGreaterThan(1);
    for (const r of ratios) expect(r).toBeCloseTo(ratios[0]!, 6);
  }
  expect(c.querySelectorAll("tbody tr")).toHaveLength(8);
  expect(c.querySelector("tbody tr:last-child")!.textContent).toContain("Chưa xác định địa bàn");
});

it("so cả năm khi năm cuối chưa đủ tháng thì nói lý do; kỳ một năm thì không có thẻ", async () => {
  const { card } = await show((r) => { r.epi.movement = { ...r.epi.movement!, comparable: false, groups: [] }; });
  expect(card(MOVE)!.textContent).toContain("chưa đủ 12 tháng");
  expect(card(MOVE)!.querySelector("button")).toBeNull();
  await act(async () => root!.unmount());
  document.body.innerHTML = "";
  const one = await show((r) => { r.epi.movement = null; });
  expect(one.card(MOVE)).toBeUndefined();
});

it("chuỗi 95-95-95: số cần thêm từng bước và phần chưa ức chế cộng đúng", async () => {
  const { card } = await show();
  const t = card("Chuỗi 95-95-95")!.textContent!;
  expect(t).toContain("Trong 2 bước tính được, thiếu nhiều nhất ở bước điều trị ARV: cần thêm 459 người");
  expect(t).toContain("cần số ước tính");
  expect(t).toContain("182 người");
  expect(t).toContain("còn 445 người chưa ghi nhận ức chế, gồm 265 chưa có tải lượng trong 12 tháng, 170 có kết quả nhưng chưa ức chế, 10 có kết quả không đọc được");
  await act(async () => root!.unmount());
  document.body.innerHTML = "";
  const none = await show((r) => { Object.assign(r.epi.cascade!, { suppressed: 0, tested: 0, interpretable: 0, lacking: [null, 459, 5012] }); });
  const u = none.card("Chuỗi 95-95-95")!.textContent!;
  expect(u).toContain("chưa có tải lượng");
  expect(u).not.toContain("5.012");
});
