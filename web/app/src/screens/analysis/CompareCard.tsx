// Thẻ "So với khu vực và cả nước" của màn Tình hình dịch (concept TinhHinhDichDayDu.html) và hộp thoại nhập số khu vực, cả nước.
import { useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { Meter } from "../../ui/charts";
import { Button, Card, Dialog } from "../../ui/controls";
import { percent, type CompareBlock, type KvpnInputs, type KvpnLevel } from "../../work/analysis";
import { EMPTY_KVPN, kvpnErrors, kvpnLevels, kvpnParams, type KvpnField } from "../../work/kvpn";
import { formatDate, formatNumber } from "../../work/work";

const cell = "border-b border-divider px-2 py-2.5 whitespace-nowrap";

/** Tiêu đề thẻ theo cách so sánh (tuyến tỉnh: khu vực và cả nước; Viện, trung ương: cả nước). */
function titleOf(mode: CompareBlock["mode"]): string {
  return mode === "TINH" ? "So với khu vực và cả nước" : "So với cả nước";
}

export function CompareCard({ bridge, compare, lifeCutoff, className = "", onSaved, excel }: {
  bridge: Bridge;
  compare: CompareBlock;
  lifeCutoff: string;
  className?: string;
  onSaved: () => void;
  excel?: ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  const levels = [compare.region, compare.national].filter((l): l is KvpnLevel => !!l && l.hasData);
  return (
    <Card
      title={titleOf(compare.mode)}
      className={className}
      aside={
        <div className="flex items-center gap-2">
          <Button kind="link" onClick={() => setEditing(true)}>
            {compare.missing ? "Nhập số" : "Sửa số"}
          </Button>
          {excel}
        </div>
      }
    >
      <table className="w-full border-separate border-spacing-0 text-body">
        <thead>
          <tr className="text-footnote text-muted">
            <th scope="col" className={`${cell} text-left font-medium`}>Địa bàn</th>
            <th scope="col" className={`${cell} text-right font-medium`}>Còn sống</th>
            <th scope="col" className={`${cell} text-right font-medium`}>Tử vong</th>
            <th scope="col" className={`${cell} text-right font-medium`}>Tính tại</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row" className={`${cell} text-left font-semibold`}>{compare.localName}</th>
            <td className={`${cell} text-right font-semibold tabular-nums`}>{formatNumber(compare.alive)}</td>
            <td className={`${cell} text-right font-semibold tabular-nums`}>{formatNumber(compare.dead)}</td>
            <td className={`${cell} text-right tabular-nums`}>{formatDate(lifeCutoff)}</td>
          </tr>
          {levels.map((l) => (
            <tr key={l.label}>
              <th scope="row" className={`${cell} text-left font-medium`}>{l.label}</th>
              <td className={`${cell} text-right tabular-nums`}>{formatNumber(l.alive ?? 0)}</td>
              <td className={`${cell} text-right tabular-nums`}>{formatNumber(l.dead ?? 0)}</td>
              <td className={`${cell} text-right tabular-nums ${l.stale ? "text-warn" : ""}`}>{l.date}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {levels.length === 0 ? (
        <span className="text-body text-muted">
          {compare.mode === "TINH" ? "Chưa nhập số khu vực, cả nước." : "Chưa nhập số cả nước."} Số lấy từ báo cáo của Viện, Cục; lưu trên máy này.
        </span>
      ) : (
        <div className="flex flex-col gap-2.5">
          {levels.map((l) => (
            <div key={l.label} className="flex flex-col gap-1.5">
              <span className="text-callout">
                Chiếm <b className="font-semibold">{percent(compare.alive, l.alive ?? 0)}</b> số còn sống, {percent(compare.dead, l.dead ?? 0)} số tử vong của{" "}
                {l === compare.national ? "cả nước" : "khu vực"}
              </span>
              <Meter share={l.alive ? compare.alive / l.alive : 0} />
            </div>
          ))}
        </div>
      )}
      {compare.warnNote ? <span className="text-footnote text-warn">{compare.warnNote}</span> : null}
      {compare.periodNote ? <span className="text-footnote text-muted">{compare.periodNote}</span> : null}
      {editing ? (
        <KvpnDialog
          bridge={bridge}
          compare={compare}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            onSaved();
          }}
        />
      ) : null}
    </Card>
  );
}

function NumberInput({ label, value, error, onChange, type = "text" }: { label: string; value: string; error: string | undefined; onChange: (v: string) => void; type?: "text" | "date" }) {
  return (
    <span className="flex flex-col gap-1">
      <input
        type={type}
        inputMode={type === "text" ? "numeric" : undefined}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`min-h-10 w-full rounded-[10px] bg-surface px-3 text-body tabular-nums outline-none focus:shadow-[inset_0_0_0_2px_var(--color-brand)] ${
          type === "text" ? "text-right" : ""
        } ${error ? "shadow-[inset_0_0_0_2px_var(--color-alarm)]" : "shadow-[inset_0_0_0_1px_var(--color-edge)]"}`}
      />
      {error ? (
        <span role="alert" className="text-caption text-alarm">
          {error}
        </span>
      ) : null}
    </span>
  );
}

function KvpnDialog({ bridge, compare, onClose, onSaved }: { bridge: Bridge; compare: CompareBlock; onClose: () => void; onSaved: () => void }) {
  const [draft, setDraft] = useState<KvpnInputs>(compare.inputs);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const errors = kvpnErrors(draft, compare.mode);
  const ok = Object.keys(errors).length === 0;
  const set = (f: KvpnField, v: string) => setDraft((d) => ({ ...d, [f]: v }));
  const rows = kvpnLevels(compare.mode).map((level) => ({
    level,
    label: level === "nat" ? "Cả nước" : (compare.region?.label ?? "Khu vực"),
  }));

  function save(values: KvpnInputs) {
    setBusy(true);
    setFailed(null);
    bridge
      .call("analysis.kvpnSet", kvpnParams(values, compare.mode))
      .then(onSaved)
      .catch((e: unknown) => {
        setFailed(e instanceof Error ? e.message : String(e));
        setBusy(false);
      });
  }

  return (
    <Dialog title={compare.mode === "TINH" ? "Số khu vực và cả nước" : "Số cả nước"} onClose={busy ? undefined : onClose} width={560}>
      <p className="text-footnote text-muted">
        Lấy từ báo cáo của Viện, Cục. Lưu trên máy này cho tuyến đang chọn, dùng cho màn này và các tệp xuất. Ngày để trống: lấy ngày chốt.
      </p>
      <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.25fr)] items-start gap-x-2.5 gap-y-3">
        <span />
        <span className="text-right text-footnote text-muted">Còn sống</span>
        <span className="text-right text-footnote text-muted">Tử vong</span>
        <span className="text-footnote text-muted">Tính tại</span>
        {rows.map(({ level, label }) => (
          <div key={level} className="contents">
            <span className="pt-2.5 text-body">{label}</span>
            <NumberInput label={`${label}: còn sống`} value={draft[`${level}Alive`]} error={errors[`${level}Alive`]} onChange={(v) => set(`${level}Alive`, v)} />
            <NumberInput label={`${label}: tử vong`} value={draft[`${level}Dead`]} error={errors[`${level}Dead`]} onChange={(v) => set(`${level}Dead`, v)} />
            <NumberInput label={`${label}: ngày tính`} type="date" value={draft[`${level}Date`]} error={undefined} onChange={(v) => set(`${level}Date`, v)} />
          </div>
        ))}
      </div>
      {failed ? (
        <span role="alert" className="text-footnote text-alarm">
          Không lưu được: {failed}
        </span>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button kind="link" disabled={busy} onClick={() => save(EMPTY_KVPN)}>
          Xóa số
        </Button>
        <span className="flex-1" />
        <Button kind="secondary" disabled={busy} onClick={onClose}>
          Hủy
        </Button>
        <Button kind="compact" busy={busy} disabled={!ok} onClick={() => save(draft)}>
          Lưu
        </Button>
      </div>
    </Dialog>
  );
}
