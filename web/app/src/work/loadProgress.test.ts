import { describe, expect, it } from "vitest";
import { advance, formatStageTime, loadFraction, loadStages, rememberSeconds, startLoad } from "./loadProgress";

describe("loadProgress", () => {
  const stages = loadStages("hivinfo", { areaLabel: "Toàn quốc" });

  it("has weights that add up to one for every job", () => {
    for (const s of [stages, loadStages("hmed"), loadStages("link", { xa: true })]) {
      expect(s.reduce((a, b) => a + b.weight, 0)).toBeCloseTo(1, 9);
    }
    expect(stages[3]!.label).toBe("Tính số liệu Toàn quốc");
    expect(loadStages("link", { xa: true })[2]!.label).toBe("Gộp các tệp HMED, Sổ A6");
  });

  it("marks earlier stages done with their time, skipped ones without", () => {
    let s = startLoad(1000);
    s = advance(s, stages, "dedup", 2400);
    expect(s.current).toBe(1);
    expect(s.done).toEqual([1400]);
    // Dùng lại kết quả nạp: chỉ có bước compute.
    s = advance(s, stages, "compute", 3000);
    expect(s.done).toEqual([1400, 600, null]);
    expect(s.current).toBe(3);
    // Bước lạ hoặc đi lùi: giữ nguyên.
    expect(advance(s, stages, "dedup", 4000)).toBe(s);
    expect(advance(s, stages, "other", 4000)).toBe(s);
  });

  it("fills the bar by stage and never finishes a stage without an event", () => {
    const s = startLoad(0);
    expect(loadFraction(s, stages, 0, null)).toBe(0);
    // Lần trước 10 giây: bước giải mã dự kiến 2 giây.
    expect(loadFraction(s, stages, 1000, 10)).toBeCloseTo(0.1, 9);
    expect(loadFraction(s, stages, 60_000, 10)).toBeCloseTo(0.2 * 0.95, 9);
    expect(loadFraction(s, stages, 60_000, null)).toBeLessThan(0.2);
    const later = advance(s, stages, "check", 3000);
    expect(loadFraction(later, stages, 3000, null)).toBeCloseTo(0.45, 9);
  });

  it("formats times and remembers seconds in range", () => {
    expect(formatStageTime(1400)).toBe("1,4 giây");
    expect(formatStageTime(20)).toBe("0,1 giây");
    expect(formatStageTime(4000)).toBe("4,0 giây");
    expect(rememberSeconds(200)).toBe(1);
    expect(rememberSeconds(7600)).toBe(8);
    expect(rememberSeconds(5_000_000)).toBe(900);
  });
});
