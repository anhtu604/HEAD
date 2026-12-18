// Nút "Góp ý" ở chân thanh điều hướng (thêm 15/12/2026). Hộp thoại mở Hướng dẫn sử dụng (D14, 2.0.3) hoặc biểu mẫu góp ý.
// Với góp ý: nhắc không ghi thông tin định danh, rồi nhờ
// C# mở biểu mẫu góp ý trong trình duyệt của máy (app.openFeedback). Địa chỉ biểu mẫu nằm trong C# (src/Head.App/Feedback.cs),
// không nằm trong gói giao diện; webview vẫn chặn mọi điều hướng ra ngoài.
import { useState } from "react";
import { createPortal } from "react-dom";
import type { Bridge } from "../bridge";
import { Button, Dialog } from "../ui/controls";
import { NavIcon } from "../ui/icons";
import { Tooltip } from "../ui/Tooltip";

export function FeedbackButton({ bridge, wide, onHelp }: { bridge: Bridge; wide: boolean; onHelp?: () => void }) {
  const [open, setOpen] = useState(false);
  const button = (
    <button
      type="button"
      aria-label={wide ? undefined : "Góp ý"}
      onClick={() => setOpen(true)}
      className={`press flex min-h-10 cursor-pointer items-center rounded-[10px] text-callout text-on-rail-dim hover:bg-on-rail-wash hover:text-on-rail ${wide ? "gap-3 px-3" : "w-11 justify-center"}`}
    >
      <NavIcon name="chat" />
      {wide ? <span className="flex-1 text-left whitespace-nowrap">Góp ý</span> : null}
    </button>
  );
  return (
    <>
      {wide ? (
        button
      ) : (
        <Tooltip label="Góp ý" side="right">
          {button}
        </Tooltip>
      )}
      {/* Đưa ra body: hộp thoại nằm trong thanh điều hướng thì thừa hưởng chữ trắng của thanh. */}
      {open ? createPortal(
            <FeedbackDialog
              bridge={bridge}
              onClose={() => setOpen(false)}
              onHelp={
                onHelp
                  ? () => {
                      setOpen(false);
                      onHelp();
                    }
                  : undefined
              }
            />,
            document.body,
          ) : null}
    </>
  );
}

function FeedbackDialog({ bridge, onClose, onHelp }: { bridge: Bridge; onClose: () => void; onHelp?: (() => void) | undefined }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function go() {
    setBusy(true);
    setError(null);
    try {
      await bridge.call("app.openFeedback");
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không mở được trình duyệt.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="Góp ý cho HEAD" onClose={onClose} width={460}>
      {onHelp ? (
        <div className="flex items-center gap-3 rounded-ctl bg-surface-2 px-3.5 py-3">
          <span className="flex-1 text-body text-ink">Cần cách dùng một màn hay xử lý lỗi? Xem hướng dẫn trước khi góp ý.</span>
          <Button onClick={onHelp}>Hướng dẫn sử dụng</Button>
        </div>
      ) : null}
      <p className="text-body text-muted">
        Biểu mẫu góp ý (Google Form) sẽ mở trong trình duyệt của máy và cần có mạng. HEAD không gửi kèm dữ liệu nào.
      </p>
      <p className="flex gap-2.5 rounded-ctl bg-warn-wash px-3.5 py-3 text-body text-ink">
        <span className="mt-0.5 flex-none text-warn">
          <NavIcon name="shield" size={16} />
        </span>
        <span>Không ghi họ tên, mã bệnh nhân, số giấy tờ hay thông tin nào nhận ra được người bệnh vào góp ý.</span>
      </p>
      {error ? (
        <p role="alert" className="text-body text-alarm select-text">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end gap-2">
        <Button onClick={onClose}>Hủy</Button>
        <Button kind="compact" onClick={() => void go()} busy={busy} autoFocus>
          Mở biểu mẫu
        </Button>
      </div>
    </Dialog>
  );
}
