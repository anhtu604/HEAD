// Chỉ báo khi mở dữ liệu (duyệt 15/12/2026, docs/concept/DangTai.html): các bước của từng việc, trạng thái theo sự kiện
// load.progress { job, stage } của C#, và phần thanh tiến độ. Bước đầu (giải mã dữ liệu đã lưu) chạy trên luồng giao diện của C#
// nên không có sự kiện: tính từ lúc gửi yêu cầu. Thanh tiến độ đi theo bước; trong mỗi bước nhích dần theo thời gian của lần mở
// trước (chỉ nhớ số giây), chưa có lần trước thì nhích chậm dần, không bao giờ tới hết bước khi chưa có sự kiện.

export type LoadJob = "hivinfo" | "hmed" | "link";

export type LoadStage = { id: string; label: string; weight: number };

/** Các bước của một việc; trọng số theo số đo ở 200.000 dòng (thiết kế Phụ lục D.6), tổng bằng 1. */
export function loadStages(job: LoadJob, opts: { areaLabel?: string; xa?: boolean } = {}): LoadStage[] {
  switch (job) {
    case "hivinfo":
      return [
        { id: "decrypt", label: "Giải mã dữ liệu đã lưu", weight: 0.2 },
        { id: "dedup", label: "Gộp trùng hồ sơ", weight: 0.25 },
        { id: "check", label: "Chuẩn hóa, kiểm tra 15 lỗi logic", weight: 0.35 },
        { id: "compute", label: opts.areaLabel ? `Tính số liệu ${opts.areaLabel}` : "Tính số liệu", weight: 0.2 },
      ];
    case "hmed":
      return [
        { id: "decrypt", label: "Giải mã các tệp HMED", weight: 0.25 },
        { id: "merge", label: "Gộp tệp, nối ca chuyển cơ sở", weight: 0.5 },
        { id: "compute", label: "Tính số liệu", weight: 0.25 },
      ];
    case "link":
      return [
        { id: "decrypt", label: "Giải mã dữ liệu đã lưu", weight: 0.15 },
        { id: "hiv", label: "Chuẩn bị hồ sơ HIV INFO", weight: 0.3 },
        { id: "hmed", label: opts.xa ? "Gộp các tệp HMED, Sổ A6" : "Gộp các tệp HMED", weight: 0.2 },
        { id: "link", label: "Ghép và đối soát", weight: 0.35 },
      ];
  }
}

/** Trạng thái một lần mở: bước đang chạy, lúc bắt đầu bước, thời gian các bước đã xong (null: xong mà không thấy chạy). */
export type LoadState = { startedAt: number; current: number; stageStart: number; done: (number | null)[] };

export function startLoad(now: number): LoadState {
  return { startedAt: now, current: 0, stageStart: now, done: [] };
}

/** Sự kiện "bước <stageId> bắt đầu": các bước trước đó xong. Bước lạ hoặc đi lùi thì giữ nguyên. */
export function advance(state: LoadState, stages: LoadStage[], stageId: string, now: number): LoadState {
  const next = stages.findIndex((s) => s.id === stageId);
  if (next <= state.current) return state;
  const done = state.done.slice();
  for (let i = state.current; i < next; i++) done[i] = i === state.current ? now - state.stageStart : null;
  return { startedAt: state.startedAt, current: next, stageStart: now, done };
}

/** Phần đã xong của thanh tiến độ (0–1): các bước đã xong, cộng phần của bước đang chạy (tối đa 95% của bước). */
export function loadFraction(state: LoadState, stages: LoadStage[], now: number, lastSeconds: number | null): number {
  let before = 0;
  for (let i = 0; i < state.current && i < stages.length; i++) before += stages[i]!.weight;
  const stage = stages[state.current];
  if (!stage) return Math.min(1, before);
  const elapsed = Math.max(0, now - state.stageStart);
  const part =
    lastSeconds !== null && lastSeconds > 0
      ? Math.min(0.95, elapsed / (stage.weight * lastSeconds * 1000))
      : 0.95 * (1 - Math.exp(-elapsed / 2500));
  return Math.min(1, before + stage.weight * part);
}

/** "1,4 giây", "4,0 giây" (luôn một chữ số thập phân, dấu phẩy); dưới 0,1 giây ghi "0,1 giây". */
export function formatStageTime(ms: number): string {
  return `${Math.max(0.1, Math.round(ms / 100) / 10).toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} giây`;
}

/** Số giây ghi nhớ cho lần sau: làm tròn, 1–900 (C# chỉ nhận khoảng này). */
export function rememberSeconds(ms: number): number {
  return Math.min(900, Math.max(1, Math.round(ms / 1000)));
}
