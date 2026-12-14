// Bảng danh sách của màn Ghép nối và Tử vong A6: cột cố định, cuộn theo trang, mỗi lần hiện 50 dòng (bấm để hiện thêm), dòng
// đôi HIV INFO / OPC trong một ô như HEAD 1.0 (pairedValue).
import { useState, type ReactNode } from "react";
import { Button } from "../../ui/controls";
import { formatNumber } from "../../work/work";

export type Column<T> = { head: string; width: string; align?: "right"; cell: (row: T) => ReactNode };

const PAGE = 50;
const cell = "border-b border-divider px-3 py-2.5 align-top";

export function RowsTable<T>({ rows, columns, rowKey, empty = "Không có dòng nào." }: { rows: T[]; columns: Column<T>[]; rowKey: (row: T, i: number) => string | number; empty?: string }) {
  const [shown, setShown] = useState(PAGE);
  if (rows.length === 0) return <span className="text-body text-muted">{empty}</span>;
  const visible = rows.slice(0, shown);
  return (
    <div className="flex flex-col gap-3">
      <table className="w-full table-fixed border-separate border-spacing-0 text-body tabular-nums">
        <thead>
          <tr className="text-footnote text-muted">
            {columns.map((c) => (
              <th key={c.head} scope="col" style={{ width: c.width }} className={`${cell} font-medium ${c.align === "right" ? "text-right" : "text-left"}`}>
                {c.head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {visible.map((r, i) => (
            <tr key={rowKey(r, i)}>
              {columns.map((c) => (
                <td key={c.head} className={`${cell} break-words ${c.align === "right" ? "text-right" : ""}`}>
                  {c.cell(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > shown ? (
        <span className="flex items-center gap-3">
          <span className="text-footnote text-muted">
            Đang hiện {formatNumber(shown)} / {formatNumber(rows.length)} dòng
          </span>
          <Button kind="link" onClick={() => setShown((n) => n + PAGE)}>
            Hiện thêm {formatNumber(Math.min(PAGE, rows.length - shown))}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** Hai dòng trong một ô: HIV INFO trên, OPC dưới. */
export function Pair({ hiv, opc, nowrap }: { hiv: ReactNode; opc: ReactNode; nowrap?: boolean }) {
  return (
    <span className={`flex flex-col gap-0.5 ${nowrap ? "whitespace-nowrap" : ""}`}>
      <span>
        <small className="mr-1.5 text-caption text-muted">HIV</small>
        {hiv || "–"}
      </span>
      <span>
        <small className="mr-1.5 text-caption text-muted">OPC</small>
        {opc || "–"}
      </span>
    </span>
  );
}

/** Ô họ tên kèm mã hồ sơ hai nguồn. */
export function Person({ name, hivCode, hmedCode }: { name: string; hivCode: string; hmedCode: string }) {
  return (
    <span className="flex flex-col gap-0.5">
      <span className="font-semibold">{name || "–"}</span>
      {hivCode ? <span className="text-footnote text-muted">HIV INFO {hivCode}</span> : null}
      {hmedCode ? <span className="text-footnote text-muted">OPC {hmedCode}</span> : null}
    </span>
  );
}

/** Nhãn nhỏ (TH1, T2, Cần xem lại). */
export function Tag({ tone = "off", children }: { tone?: "warn" | "alarm" | "off" | "ok"; children: ReactNode }) {
  const tones = {
    warn: "bg-warn-wash text-warn",
    alarm: "bg-alarm-wash text-alarm",
    off: "bg-surface-2 text-muted",
    ok: "bg-ok-wash text-ok",
  };
  return <span className={`inline-flex items-center rounded-pill px-2.5 py-0.5 text-caption font-semibold whitespace-nowrap ${tones[tone]}`}>{children}</span>;
}

/** Ô số liệu nhỏ (KPI của một mục). */
export function Kpis({ items }: { items: { label: string; value: number | null | undefined; tone?: "alarm" | "warn" }[] }) {
  return (
    <dl className="grid grid-cols-[repeat(auto-fit,minmax(140px,1fr))] gap-3">
      {items.map((k) => (
        <div key={k.label} className="flex flex-col gap-1 rounded-[12px] bg-surface-2 px-4 py-3">
          <dt className="text-footnote text-muted">{k.label}</dt>
          <dd className={`text-title2 font-semibold ${k.tone === "alarm" && k.value ? "text-alarm" : k.tone === "warn" && k.value ? "text-warn" : ""}`}>
            {k.value == null ? "–" : formatNumber(k.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}
