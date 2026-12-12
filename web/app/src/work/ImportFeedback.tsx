// Kết quả một lần nạp tệp: lỗi (đỏ), hoặc nạp xong kèm cảnh báo định dạng ngày (cam). Nạp xong không cảnh báo thì không hiện gì.
import { Button } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import type { ImportOutcome } from "./useWork";
import { formatNumber } from "./work";

const SHOW_WARNINGS = 3;

export function ImportFeedback({ error, outcome, onDismiss }: { error: string | null; outcome: ImportOutcome | null; onDismiss: () => void }) {
  if (error) {
    return (
      <div role="alert" className="fade-in flex items-start gap-3 rounded-[12px] bg-alarm-wash px-4 py-3 text-body">
        <span className="mt-0.5 flex-none text-alarm">
          <NavIcon name="warn" size={16} />
        </span>
        <span className="flex-1">{error}</span>
        <Button kind="link" onClick={onDismiss}>
          Đóng
        </Button>
      </div>
    );
  }
  if (!outcome || outcome.warnings.length === 0) return null;
  const more = outcome.warnings.length - SHOW_WARNINGS;
  return (
    <div role="status" className="fade-in flex items-start gap-3 rounded-[12px] bg-warn-wash px-4 py-3 text-body">
      <span className="mt-0.5 flex-none text-warn">
        <NavIcon name="warn" size={16} />
      </span>
      <span className="flex flex-1 flex-col gap-1">
        <span className="font-semibold">Đã nạp {formatNumber(outcome.cases)} ca sau gộp trùng. Một số ô ngày cần xem lại trên HIV INFO:</span>
        {outcome.warnings.slice(0, SHOW_WARNINGS).map((w) => (
          <span key={w}>{w}</span>
        ))}
        {more > 0 ? <span className="text-muted">Và {more} cảnh báo khác.</span> : null}
      </span>
      <Button kind="link" onClick={onDismiss}>
        Đóng
      </Button>
    </div>
  );
}
