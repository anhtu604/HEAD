// Kết quả một lần nạp tệp: lỗi (đỏ), hoặc nạp xong kèm cảnh báo định dạng ngày (cam). Nạp xong không cảnh báo thì không hiện gì.
// HMED (nhiều tệp): tệp trùng bị bỏ qua, tệp lỗi bị từ chối kèm lý do; không tệp nào nạp được thì báo đỏ.
import type { ReactNode } from "react";
import { Button } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import type { ImportOutcome } from "./useWork";
import { formatNumber, type FileNote } from "./work";

const SHOW_WARNINGS = 3;

export function ImportFeedback({ error, outcome, onDismiss, showMapping }: { showMapping?: boolean; error: string | null; outcome: ImportOutcome | null; onDismiss: () => void }) {
  if (error) {
    return (
      <Notice tone="alarm" onDismiss={onDismiss}>
        <span>{error}</span>
      </Notice>
    );
  }
  if (outcome?.kind === "files") return <FilesFeedback outcome={outcome} onDismiss={onDismiss} />;
  if (!outcome) return null;
  const mapping = showMapping && outcome.reusedMapping &&
    <span>Đã áp dụng cách ghép cột đã lưu ({outcome.appliedManual} cột).</span>;
  if (!outcome.warnings.length) return mapping ? <Notice tone="warn" onDismiss={onDismiss}>{mapping}</Notice> : null;
  const more = outcome.warnings.length - SHOW_WARNINGS;
  return (
    <Notice tone="warn" onDismiss={onDismiss}>
      <span className="font-semibold">Đã nạp {formatNumber(outcome.cases)} ca sau gộp trùng. Một số ô ngày cần xem lại trên HIV INFO:</span>
      {outcome.warnings.slice(0, SHOW_WARNINGS).map((w) => (
        <span key={w}>{w}</span>
      ))}
      {mapping}
      {more > 0 ? <span className="text-muted">Và {more} cảnh báo khác.</span> : null}
    </Notice>
  );
}

function FilesFeedback({ outcome, onDismiss }: { outcome: Extract<ImportOutcome, { kind: "files" }>; onDismiss: () => void }) {
  const { accepted, skipped, rejected } = outcome;
  if (skipped.length === 0 && rejected.length === 0) return null;
  const failed = accepted === 0 && skipped.length === 0;
  const title = failed ? "Không nạp được tệp nào." : accepted > 0 ? `Đã nạp ${formatNumber(accepted)} tệp.` : "Không có tệp mới.";
  return (
    <Notice tone={failed ? "alarm" : "warn"} onDismiss={onDismiss}>
      <span className="font-semibold">{title}</span>
      {skipped.length > 0 ? <NoteList label={`Bỏ qua ${formatNumber(skipped.length)} tệp trùng`} notes={skipped} /> : null}
      {rejected.length > 0 ? <NoteList label={`Từ chối ${formatNumber(rejected.length)} tệp sai cấu trúc`} notes={rejected} /> : null}
    </Notice>
  );
}

function NoteList({ label, notes }: { label: string; notes: FileNote[] }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span>{label}:</span>
      <ul className="flex flex-col gap-0.5 pl-3">
        {notes.map((n, i) => (
          <li key={`${n.name}-${i}`} className="break-words">
            <b className="font-semibold">{n.name}</b>
            <span className="text-muted"> · {n.reason}</span>
          </li>
        ))}
      </ul>
    </span>
  );
}

function Notice({ tone, onDismiss, children }: { tone: "alarm" | "warn"; onDismiss: () => void; children: ReactNode }) {
  const wash = tone === "alarm" ? "bg-alarm-wash" : "bg-warn-wash";
  const ink = tone === "alarm" ? "text-alarm" : "text-warn";
  return (
    <div role={tone === "alarm" ? "alert" : "status"} className={`fade-in flex items-start gap-3 rounded-[12px] ${wash} px-4 py-3 text-body`}>
      <span className={`mt-0.5 flex-none ${ink}`}>
        <NavIcon name="warn" size={16} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">{children}</span>
      <Button kind="link" onClick={onDismiss}>
        Đóng
      </Button>
    </div>
  );
}
