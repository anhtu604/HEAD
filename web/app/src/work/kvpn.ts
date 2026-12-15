// Số khu vực, cả nước người dùng nhập (analysis.kvpnSet trong AnalysisBridge.Kvpn.cs): kiểm tra ô nhập, chuẩn hóa trước khi gửi.
import type { CompareBlock, KvpnInputs } from "./analysis";

export type KvpnField = keyof KvpnInputs;

/** "98.410", "98 410" hay "98410" đều là 98410; trả về null khi không phải số nguyên không âm tới 8 chữ số. */
export function cleanCount(raw: string): string | null {
  const s = raw.replace(/[.\s]/g, "");
  if (s === "") return "";
  if (!/^\d{1,8}$/.test(s)) return null;
  return String(Number(s));
}

/** Các mức nhập được theo cách so sánh: tuyến tỉnh có khu vực và cả nước; Viện, trung ương chỉ có cả nước; tuyến xã không nhập. */
export function kvpnLevels(mode: CompareBlock["mode"]): ("reg" | "nat")[] {
  return mode === "TINH" ? ["reg", "nat"] : mode === "XA" ? [] : ["nat"];
}

/** Lỗi theo ô: số không hợp lệ; chỉ nhập một trong hai số của một mức (cần cả hai mới so sánh được, như HEAD 1.0). */
export function kvpnErrors(d: KvpnInputs, mode: CompareBlock["mode"]): Partial<Record<KvpnField, string>> {
  const errors: Partial<Record<KvpnField, string>> = {};
  for (const level of kvpnLevels(mode)) {
    const alive = `${level}Alive` as const;
    const dead = `${level}Dead` as const;
    for (const f of [alive, dead]) {
      if (cleanCount(d[f]) === null) errors[f] = "Số nguyên không âm";
    }
    if (!errors[alive] && !errors[dead]) {
      const a = cleanCount(d[alive]);
      const b = cleanCount(d[dead]);
      if (a === "" && b !== "") errors[alive] = "Nhập cả số còn sống";
      if (b === "" && a !== "") errors[dead] = "Nhập cả số tử vong";
    }
  }
  return errors;
}

/** Tham số gửi analysis.kvpnSet; mức không dùng ở tuyến hiện tại gửi trống. */
export function kvpnParams(d: KvpnInputs, mode: CompareBlock["mode"]): KvpnInputs {
  const levels = kvpnLevels(mode);
  const pick = (level: "reg" | "nat", f: KvpnField, date: boolean) =>
    levels.includes(level) ? (date ? d[f].trim() : (cleanCount(d[f]) ?? "")) : "";
  return {
    natAlive: pick("nat", "natAlive", false),
    natDead: pick("nat", "natDead", false),
    natDate: pick("nat", "natDate", true),
    regAlive: pick("reg", "regAlive", false),
    regDead: pick("reg", "regDead", false),
    regDate: pick("reg", "regDate", true),
  };
}

export const EMPTY_KVPN: KvpnInputs = { natAlive: "", natDead: "", natDate: "", regAlive: "", regDead: "", regDate: "" };
