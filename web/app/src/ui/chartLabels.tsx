// Thuật toán đặt nhãn số liệu và chống chồng chữ cho biểu đồ SVG (charts.tsx, trendCharts.tsx) + công tắc bật/tắt nhãn.
import { useCallback, useEffect, useState } from "react";
import type { Bridge } from "../bridge";

export const CHART_LABELS_PREF_KEY = "ui.chartLabels";

/** Viền halo theo màu nền thẻ (--color-surface) giúp chữ trên biểu đồ đọc rõ ở cả giao diện sáng và tối. */
export const CHART_LABEL_HALO = {
  stroke: "var(--color-surface)",
  strokeWidth: 3,
  paintOrder: "stroke" as const,
  strokeLinejoin: "round" as const,
};

export type LabelBox = { x1: number; y1: number; x2: number; y2: number };
export type Point = readonly [number, number];
export type PlacedLabel = { x: number; y: number; text: string };

/** Khi chuỗi quá dày (nhiều điểm hoặc khoảng cột hẹp), chỉ xét các điểm khóa (đầu, cuối, cao nhất). */
export function shouldDenseSample(count: number, slot: number, minSlot = 34, maxFullCount = 12): boolean {
  return count > maxFullCount || slot < minSlot;
}

/** Tập chỉ số khóa của chuỗi số: điểm đầu, điểm cuối và điểm đạt giá trị cao nhất. */
export function denseKeyIndices(values: readonly (number | null | undefined)[]): Set<number> {
  const out = new Set<number>();
  let first = -1;
  let last = -1;
  let maxIdx = -1;
  let maxVal = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || v === undefined || !Number.isFinite(v)) continue;
    if (first === -1) first = i;
    last = i;
    if (v > maxVal) {
      maxVal = v;
      maxIdx = i;
    }
  }
  if (first >= 0) out.add(first);
  if (last >= 0) out.add(last);
  if (maxIdx >= 0) out.add(maxIdx);
  return out;
}

/** Ước lượng bề rộng chữ SVG theo cỡ chữ (px). */
export function estimateTextWidth(text: string, fontSize: number): number {
  return Math.max(14, text.length * fontSize * 0.62 + 4);
}

/** Đoạn thẳng a–b có đi qua hộp hay không (cắt đoạn theo từng cạnh hộp, Liang–Barsky). */
export function segmentHitsBox([ax, ay]: Point, [bx, by]: Point, box: LabelBox): boolean {
  let from = 0;
  let to = 1;
  for (const [start, delta, lo, hi] of [[ax, bx - ax, box.x1, box.x2], [ay, by - ay, box.y1, box.y2]] as const) {
    if (delta === 0) {
      if (start <= lo || start >= hi) return false;
      continue;
    }
    const a = (lo - start) / delta;
    const b = (hi - start) / delta;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to;
}

/**
 * Bộ xếp nhãn 2D theo hộp bao (bounding-box): thử từng vị trí ứng viên theo thứ tự ưu tiên, kẹp ngang trong khung vẽ,
 * từ chối nếu chồng lấn bất kỳ nhãn nào đã đặt hoặc tràn mép trên/dưới.
 */
export class LabelPlacer {
  private readonly boxes: LabelBox[] = [];
  private readonly lines: (readonly Point[])[] = [];

  constructor(
    private readonly minX: number,
    private readonly maxX: number,
    private readonly minY: number,
    private readonly maxY: number,
  ) {}

  private collides(box: LabelBox, padX: number, padY: number): boolean {
    for (const b of this.boxes) {
      if (box.x2 + padX > b.x1 && box.x1 - padX < b.x2 && box.y2 + padY > b.y1 && box.y1 - padY < b.y2) {
        return true;
      }
    }
    return false;
  }

  /** Giữ sẵn vùng tránh (ví dụ điểm tròn trên đường) để nhãn không đè lên dấu chấm của chuỗi khác. */
  reserve(box: LabelBox): void {
    this.boxes.push(box);
  }

  /** Đường của biểu đồ mà nhãn nên tránh, để đường không gạch qua số. */
  avoidLine(points: readonly Point[]): void {
    this.lines.push(points);
  }

  private crossed(box: LabelBox): boolean {
    return this.lines.some((p) => p.some((b, i) => i > 0 && segmentHitsBox(p[i - 1]!, b, box)));
  }

  /** Thử đặt nhãn ngang (textAnchor="middle") tại cx và danh sách tọa độ baseline y ứng viên. */
  tryPlace(cx: number, candidateYs: readonly number[], text: string, fontSize = 10.5, padX = 2, padY = 1.5): PlacedLabel | null {
    const w = estimateTextWidth(text, fontSize);
    const half = w / 2;
    const x = Math.min(Math.max(cx, this.minX + half), Math.max(this.minX + half, this.maxX - half));
    const hTop = fontSize * 0.85 + 1;
    const hBot = fontSize * 0.25 + 1;
    const free = candidateYs
      .map((cy) => ({ cy, box: { x1: x - half, y1: cy - hTop, x2: x + half, y2: cy + hBot } }))
      .filter(({ box }) => box.y1 >= this.minY && box.y2 <= this.maxY && !this.collides(box, padX, padY));
    // Không còn chỗ nào tránh được đường thì vẫn hiện số (đã có viền halo), không bỏ nhãn.
    const at = free.find(({ box }) => !this.crossed(box)) ?? free[0];
    if (!at) return null;
    this.boxes.push(at.box);
    return { x, y: at.cy, text };
  }

  /** Thử đặt nhãn xoay -90° dựng đứng lên trên từ điểm (cx, bottomY) với textAnchor="start". */
  tryPlaceVertical(cx: number, bottomY: number, text: string, fontSize = 9.5, padX = 1.5, padY = 1.5): PlacedLabel | null {
    const len = estimateTextWidth(text, fontSize);
    const halfW = fontSize * 0.55;
    const box: LabelBox = { x1: cx - halfW, y1: bottomY - len, x2: cx + halfW, y2: bottomY };
    if (box.x1 < this.minX || box.x2 > this.maxX || box.y1 < this.minY || box.y2 > this.maxY) return null;
    if (this.collides(box, padX, padY)) return null;
    this.boxes.push(box);
    return { x: cx, y: bottomY, text };
  }

  /** Danh sách hộp đã đặt (dùng cho kiểm thử bảo đảm không có hai nhãn giao nhau). */
  placedBoxes(): readonly LabelBox[] {
    return this.boxes;
  }
}

/** Đọc/lưu tùy chọn hiện nhãn số liệu trên biểu đồ (mặc định bật; lưu qua prefs ui.chartLabels). */
export function useChartLabels(bridge: Bridge, enabled = true): { show: boolean; set: (next: boolean) => void } {
  const [show, setShow] = useState(true);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    bridge
      .call<string | null>("prefs.get", { key: CHART_LABELS_PREF_KEY })
      .then((v) => {
        if (!alive) return;
        if (v === "off") setShow(false);
        else if (v === "on") setShow(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [bridge, enabled]);

  const set = useCallback(
    (next: boolean) => {
      setShow(next);
      bridge.call("prefs.set", { key: CHART_LABELS_PREF_KEY, value: next ? "on" : "off" }).catch(() => {});
    },
    [bridge],
  );

  return { show, set };
}

/** Công tắc gọn bật/tắt nhãn số liệu trên biểu đồ (mặc định bật). */
export function ChartLabelsToggle({ checked, onChange }: { checked: boolean; onChange: (next: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      title={checked ? "Tắt nhãn số liệu trên biểu đồ" : "Hiện nhãn số liệu trên biểu đồ"}
      className={`press inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-2 rounded-pill px-3 text-footnote font-semibold whitespace-nowrap transition-colors ${
        checked
          ? "bg-surface text-ink shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2"
          : "bg-surface-2 text-muted shadow-[inset_0_0_0_1px_var(--color-divider)] hover:text-ink"
      }`}
    >
      <span>Nhãn số liệu</span>
      <span aria-hidden className={`relative h-4 w-7 rounded-pill transition-colors ${checked ? "bg-brand" : "bg-surface-3"}`}>
        <span
          className={`absolute top-[2px] size-3 rounded-pill bg-white shadow-[0_1px_2px_rgba(0,0,0,.25)] transition-[left] ${
            checked ? "left-[14px]" : "left-[2px]"
          }`}
        />
      </span>
    </button>
  );
}
