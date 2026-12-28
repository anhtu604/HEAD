import { describe, expect, it } from "vitest";
import type { Cascade, Movement, MovementRow } from "./analysis";
import { cascadeNeeds, cascadeText, enoughToCompare, foldRows, leading, leadingText, mainMover } from "./conclusion";

const rows = (o: Record<string, number>) => Object.entries(o).map(([label, value]) => ({ label, value }));
const move = (label: string, before: number, after: number, unknown = false): MovementRow => ({ label, before, after, unknown });

describe("câu nêu nhóm nổi bật", () => {
  it("quá nửa thì 'chiếm', không thì 'cao nhất'", () => {
    const a = leading(rows({ "25–49": 60, "50+": 40 }))!;
    expect(a).toEqual({ label: "25–49", share: 0.6 });
    expect(leadingText(a, "60,0%")).toBe("chiếm 60,0% ca mới");
    expect(leadingText(leading(rows({ MSM: 40, NCMT: 35, Khác: 25 }))!, "40,0%")).toBe("cao nhất, 40,0% ca mới");
  });
  it("không nêu gì khi chưa đủ cơ sở", () => {
    expect(leading(rows({ MSM: 15, NCMT: 4 }))).toBeNull(); // 19 ca
    expect(leading(rows({ MSM: 16, NCMT: 4 }))).not.toBeNull(); // 20 ca
    expect(leading(rows({ MSM: 80, "Không rõ": 20 }))).toBeNull(); // không rõ 20%
    expect(leading(rows({ MSM: 81, "Không rõ": 19 }))).not.toBeNull();
    expect(leading(rows({ MSM: 40, Khác: 60 }))).toBeNull(); // nhóm lớn nhất là "Khác"
    expect(leading(rows({ Nam: 50, Nữ: 50 }))).toBeNull(); // đồng hạng
    expect(leading([])).toBeNull();
  });
});

describe("nhóm tăng, giảm nhiều nhất", () => {
  it("theo chiều của tổng, không nêu nhóm gộp hay đồng hạng", () => {
    const r = [move("MSM", 10, 27), move("NCMT", 54, 26), move("Khác", 5, 9)];
    expect(mainMover(r, 5)?.label).toBe("MSM");
    expect(mainMover(r, -7)?.label).toBe("NCMT");
    expect(mainMover(r, 0)).toBeNull();
    expect(mainMover([move("A", 10, 14)], 4)).toBeNull(); // chênh 4 ca
    expect(mainMover([move("A", 10, 15)], 5)?.label).toBe("A");
    expect(mainMover([...r, move("Không rõ", 0, 30, true)], 5)).toBeNull();
    expect(mainMover([move("A", 1, 7), move("B", 2, 8)], 12)).toBeNull();
  });
  it("gộp phần giữa mà không mất ca nào, 'Không rõ' đứng cuối", () => {
    const many = Array.from({ length: 12 }, (_, i) => move("X" + i, 20, 14 + i));
    const all = [...many, move("Chưa xác định địa bàn", 3, 4, true)];
    const out = foldRows(all);
    expect(out.map((r) => r.label)).toEqual(["X11", "X10", "X9", "X2", "X1", "X0", "6 nhóm còn lại", "Chưa xác định địa bàn"]);
    const sum = (x: MovementRow[]) => x.reduce((n, r) => [n[0]! + r.before, n[1]! + r.after], [0, 0]);
    expect(sum(out)).toEqual(sum(all));
    expect(foldRows(many.slice(0, 7))).toHaveLength(7);
  });
  it("cần từ 20 ca ở cả hai năm", () => {
    const m = (before: number, after: number) => ({ before, after }) as Movement;
    expect([enoughToCompare(m(20, 20)), enoughToCompare(m(19, 90)), enoughToCompare(m(90, 19))]).toEqual([true, false, false]);
  });
});

describe("chuỗi 95-95-95", () => {
  const c = (o: Partial<Cascade>): Cascade => ({
    key: "k", estimate: 6900, alive: 6035, treated: 5275, suppressed: 4830, rates: [], lacking: [520, 459, 182], tested: 5010, interpretable: 5000, ...o,
  });
  const text = (x: Cascade) => { const t = cascadeText(x); return t && t.before + t.step + t.after; };
  it("nêu bước thiếu nhiều nhất, nói rõ khi có bước chưa tính được", () => {
    expect(text(c({}))).toBe("Thiếu nhiều nhất ở bước biết tình trạng: cần thêm 520 người");
    expect(text(c({ estimate: null, lacking: [null, 459, 182] }))).toBe("Trong 2 bước tính được, thiếu nhiều nhất ở bước điều trị ARV: cần thêm 459 người");
    expect(text(c({ lacking: [0, 0, 0] }))).toBe("Đã đạt cả ba mục tiêu 95%");
    expect(text(c({ estimate: null, lacking: [null, 0, 0] }))).toBe("Đã đạt 95% ở 2 bước tính được");
  });
  it("tệp không có số điều trị, tải lượng thì để trống, không báo thiếu 95% số người", () => {
    expect(cascadeNeeds(c({ suppressed: 0, tested: 0, lacking: [520, 459, 5012] }))).toEqual([520, 459, null]);
    expect(cascadeNeeds(c({ treated: 0, suppressed: 0, tested: 0, lacking: [520, 5734, null] }))).toEqual([520, null, null]);
    expect(text(c({ treated: 0, tested: 0, lacking: [520, 5734, null] }))).toBeNull();
    expect(text(c({ alive: 19 }))).toBeNull();
  });
});
