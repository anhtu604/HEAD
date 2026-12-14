// Bảng danh sách của màn Ghép nối và Tử vong A6: cột cố định, cuộn theo trang, mỗi lần hiện 50 dòng (bấm để hiện thêm), dòng
// đôi HIV INFO / OPC trong một ô như HEAD 1.0 (pairedValue). Các dòng lấy theo trang từ C# (link.rows), lọc ở C#.
import type { ReactNode } from "react";
import { Button } from "../../ui/controls";
import type { LinkRowTypes, LinkRowsList } from "../../work/link";
import { ROWS_PAGE, useLinkRows, type LinkRowsSource } from "../../work/useLink";
import { formatNumber } from "../../work/work";

export type Column<T> = { head: string; width: string; align?: "right"; cell: (row: T) => ReactNode };

const cell = "border-b border-divider px-3 py-2.5 align-top";

type Props<L extends LinkRowsList> = {
  source: LinkRowsSource;
  list: L;
  filter?: string;
  columns: Column<LinkRowTypes[L]>[];
  rowKey: (row: LinkRowTypes[L], i: number) => string | number;
  empty?: string;
};

export function RowsTable<L extends LinkRowsList>({ source, list, filter = "", columns, rowKey, empty = "Không có dòng nào." }: Props<L>) {
  const { rows, total, busy, error, more } = useLinkRows(source, list, filter);
  if (total === null) {
    return error ? <LoadError error={error} onRetry={more} /> : <span className="text-body text-muted">Đang tải danh sách…</span>;
  }
  if (total === 0) return <span className="text-body text-muted">{empty}</span>;
  return (
    <div className="flex flex-col gap-3">
      <Table rows={rows} columns={columns} rowKey={rowKey} />
      {error ? <LoadError error={error} onRetry={more} /> : null}
      {total > rows.length && !error ? (
        <span className="flex items-center gap-3">
          <span className="text-footnote text-muted">
            Đang hiện {formatNumber(rows.length)} / {formatNumber(total)} dòng
          </span>
          <Button kind="link" disabled={busy} onClick={more}>
            {busy ? "Đang tải…" : `Hiện thêm ${formatNumber(Math.min(ROWS_PAGE, total - rows.length))}`}
          </Button>
        </span>
      ) : null}
    </div>
  );
}

/** Bảng có sẵn mọi dòng (bảng nhỏ, như các nhóm của bộ dữ liệu chung). */
export function Table<T>({ rows, columns, rowKey }: { rows: T[]; columns: Column<T>[]; rowKey: (row: T, i: number) => string | number }) {
  return (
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
        {rows.map((r, i) => (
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
  );
}

function LoadError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <span role="alert" className="flex items-center gap-3 text-body text-alarm">
      {error}
      <Button kind="link" onClick={onRetry}>
        Thử lại
      </Button>
    </span>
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
