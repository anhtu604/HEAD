import { describe, expect, it } from "vitest";
import { createBridge } from "../bridge";
import { mockTransport } from "../dev/mockHost";
import { mapPaint, metricFill, metricLegend, qualityFill, qualityLegend, type MapMetric, type MapQualityField } from "./communeMap";
import {
  defaultStyle,
  MAP_STYLE_KEYS,
  mapStylePref,
  PALETTE_CHOICES,
  PALETTES,
  paletteColors,
  parseStyle,
  scaleClasses,
  scaleThresholds,
  styleError,
  type MapStyle,
} from "./mapStyle";

/** Độ sáng tương đối WCAG 2.1 của một màu #rrggbb. */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

const custom = (thresholds: number[], levels = thresholds.length + 1): MapStyle => ({ palette: "blue", method: "custom", levels, thresholds });

describe("D11: màu và thang đo bản đồ", () => {
  it("ngưỡng tự nhập không tăng dần thì bị từ chối", () => {
    expect(styleError("epiCount", custom([5, 5, 10]))).toBe("Các ngưỡng phải tăng dần.");
    expect(styleError("epiCount", custom([20, 10, 30]))).toBe("Các ngưỡng phải tăng dần.");
    expect(styleError("epiCount", custom([5, 20, 100]))).toBeNull();
    expect(styleError("epiPercent", custom([10, 50, 120]))).toBe("Ngưỡng tỷ lệ không quá 100%.");
    expect(styleError("quality", { ...custom([1, 2, 3]), palette: "traffic", levels: 5 })).toBe("Cần đủ 4 ngưỡng cho 5 mức.");
    expect(styleError("epiCount", custom([Number.NaN, 2, 3]))).toBe("Ngưỡng phải là số không âm.");
    expect(styleError("epiCount", { ...defaultStyle("epiCount"), levels: 8 })).toBe("Số mức phải từ 4 đến 7.");
    expect(styleError("epiCount", { ...defaultStyle("epiCount"), palette: "traffic" })).toBe("Bảng màu không hợp lệ.");
    // Kiểu lưu sai (bản sửa tay) thì về mặc định.
    expect(parseStyle("epiCount", { palette: "blue", method: "custom", levels: 4, thresholds: [3, 2, 1] })).toEqual(defaultStyle("epiCount"));
  });

  it("máy chủ giả từ chối như C# và lưu theo tài khoản", async () => {
    window.history.replaceState({}, "", "/?state=unlocked&data=1");
    const bridge = createBridge(mockTransport());
    await expect(bridge.call("prefs.set", { key: mapStylePref("epiCount"), value: JSON.stringify(custom([20, 10, 30])) })).rejects.toThrow("Các ngưỡng phải tăng dần.");
    await bridge.call("prefs.set", { key: mapStylePref("epiCount"), value: JSON.stringify(custom([5, 20, 100])) });
    expect(await bridge.call("prefs.get", { key: mapStylePref("epiCount") })).toEqual(custom([5, 20, 100]));
  });

  it("mỗi bản đồ có 4 bảng màu; màu nhạt dần sang đậm, hai mức kề nhau phân biệt được, mức đậm nhất đọc được trên nền trắng", () => {
    for (const key of MAP_STYLE_KEYS) expect(PALETTE_CHOICES[key]).toHaveLength(4);
    for (const id of Object.keys(PALETTES) as (keyof typeof PALETTES)[]) {
      for (let n = 4; n <= 7; n++) {
        const colors = paletteColors(id, n);
        expect(new Set(colors).size).toBe(n);
        for (let i = 1; i < n; i++) {
          expect(luminance(colors[i]!)).toBeLessThan(luminance(colors[i - 1]!));
          expect(contrast(colors[i]!, colors[i - 1]!), `${id} ${n} mức, mức ${i}`).toBeGreaterThanOrEqual(1.15);
        }
        expect(contrast(colors[n - 1]!, "#ffffff"), `${id} đậm nhất`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("chia đều, phân vị, tự nhập", () => {
    const values = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(scaleThresholds(values, false, { palette: "blue", method: "equal", levels: 5, thresholds: [] })).toEqual([2, 4, 6, 8]);
    expect(scaleThresholds([12.5], true, { palette: "blue", method: "equal", levels: 4, thresholds: [] })).toEqual([25, 50, 75]);
    expect(scaleThresholds(values, false, { palette: "blue", method: "quantile", levels: 5, thresholds: [] })).toEqual([3, 5, 7, 9]);
    // Ít giá trị khác nhau: ngưỡng trùng được gộp, ít mức hơn.
    expect(scaleThresholds([1, 1, 1, 1, 2], false, { palette: "blue", method: "quantile", levels: 5, thresholds: [] })).toEqual([1, 2]);
    const c = scaleClasses(values, false, custom([5, 20, 100]));
    expect(c.labels).toEqual(["<5", "5–<20", "20–<100", "≥100"]);
    expect(c.colors).toEqual(paletteColors("blue", 4));
    expect(scaleClasses([], true, custom([12.5, 50, 75])).labels).toEqual(["<12,5%", "12,5%–<50%", "50%–<75%", "≥75%"]);
  });

  it("mặc định giữ màu, chú giải của HEAD 1.0; kiểu khác thì màu và chú giải theo lựa chọn", () => {
    const metric: MapMetric = { id: "alive", label: "Còn sống", kind: "count", values: [0, 3, 40, null], scale: { step: 10, labels: ["1–10", "11–20", "21–30", "31–40", ">40"], palette: [0, 1, 2, 3, 4] } };
    const inFilter = [true, true, true, true];
    expect(mapPaint("epiCount", defaultStyle("epiCount"), metric.values, inFilter, false)).toBeUndefined();
    expect(metricFill(metric, 1, true, undefined)).toBe("var(--color-q1)");
    // Chỉ đổi bảng màu: giữ thang 5 mức của HEAD 1.0.
    const green = mapPaint("epiCount", { ...defaultStyle("epiCount"), palette: "green" }, metric.values, inFilter, false);
    expect(metricFill(metric, 1, true, green)).toBe(paletteColors("green", 5)[0]);
    expect(metricLegend(metric, false, green).map((x) => x.label)).toEqual(["0 ca", "1–10", "11–20", "21–30", "31–40", ">40"]);
    // Tự nhập: 0 ca vẫn có màu riêng, chú giải theo ngưỡng.
    const own = mapPaint("epiCount", custom([5, 20, 100]), metric.values, inFilter, false);
    expect(metricFill(metric, 0, true, own)).toBe("var(--color-map-empty)");
    expect(metricFill(metric, 1, true, own)).toBe(paletteColors("blue", 4)[0]);
    expect(metricFill(metric, 2, true, own)).toBe(paletteColors("blue", 4)[2]);
    expect(metricFill(metric, 3, true, own)).toBe("var(--color-map-nodata)");
    expect(metricLegend(metric, true, own).map((x) => x.label)).toEqual(["0 ca", "<5", "5–<20", "20–<100", "≥100", "Ngoài bộ lọc địa bàn"]);

    const field: MapQualityField = { id: "flag", label: "Cờ", available: true, values: [0, 7, 30], denominators: [1, 1, 1], bad: [0, 0, 0] };
    expect(qualityFill(field, 1, true)).toBe("var(--color-r3)");
    const q = mapPaint("quality", { palette: "purple", method: "equal", levels: 4, thresholds: [] }, field.values, [true, true, true], true);
    expect(qualityFill(field, 2, true, q)).toBe(paletteColors("purple", 4)[1]);
    expect(qualityLegend(false, q).map((x) => x.label)).toEqual(["<25%", "25%–<50%", "50%–<75%", "≥75%", "Không có số liệu"]);
  });
});
