// Ngưỡng của các quy tắc "Nên xem lại" (tt05.thresholds, tt05.setThresholds).
export type Threshold = { code: string; name: string; compare: "below" | "above" | "change"; percent: number; defaultPercent: number; minimum: number; changed: boolean };
export type Thresholds = { rows: Threshold[]; problems: string[] };

export const formatThreshold = (n: number) => String(n).replace(".", ",");

/** Nhận dấu phẩy hoặc dấu chấm, tối đa hai chữ số lẻ. Ngoài 0,1 đến 100 thì không nhận. */
export function parseThreshold(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d{1,3}([.,]\d{1,2})?$/.test(t)) return undefined;
  const n = Number(t.replace(",", "."));
  return n >= 0.1 && n <= 100 ? n : undefined;
}

export const thresholdError = (text: string, row: Threshold) => parseThreshold(text) !== undefined ? undefined
  : text.trim() ? "Nhập từ 0,1 đến 100, tối đa hai chữ số lẻ." : `Chưa nhập ngưỡng. Bấm “Về mặc định” để lấy lại ${formatThreshold(row.defaultPercent)}%.`;
