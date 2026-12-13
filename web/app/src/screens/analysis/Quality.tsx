// Màn Chất lượng dữ liệu (concept đã duyệt 12/12/2026): hồ sơ không có vấn đề, gộp trùng, CCCD, thiếu thông tin, cờ lỗi
// logic, xét nghiệm nhiễm mới, bản đồ chất lượng theo xã. Ở tuyến xã và tỉnh, bấm một mục có hồ sơ để mở danh sách hồ sơ;
// cuối màn có thẻ xuất danh sách chất lượng dữ liệu và danh sách gộp trùng (có định danh).
import { useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { Meter, Ring } from "../../ui/charts";
import { Card } from "../../ui/controls";
import { percent, type AnalysisQuery, type AnalysisResult } from "../../work/analysis";
import { canListRecords } from "../../work/records";
import { datedFileName } from "../../work/reports";
import { formatNumber, type TierSelection } from "../../work/work";
import { ExportCard, ExportStatus, useExport } from "./ExportCard";
import { QualityMapCards } from "./MapCards";
import { RecordsPanel } from "./RecordsPanel";

/** Mở danh sách hồ sơ của một mục; null khi tuyến không được xem danh sách. */
type Open = ((id: string) => void) | null;

/** Nhãn bấm được để mở danh sách (khi được phép và mục có hồ sơ), ngược lại là chữ thường. */
function ListLink({ open, id, count, children, className = "" }: { open: Open; id: string | null; count: number | null; children: ReactNode; className?: string }) {
  if (!open || !id || !count) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => open(id)}
      className={`press cursor-pointer text-left decoration-brand/40 underline-offset-[3px] hover:text-brand hover:underline ${className}`}
    >
      {children}
    </button>
  );
}

const cell = "border-b border-divider px-2 py-2.5";

type Props = {
  bridge: Bridge;
  result: AnalysisResult;
  tier: TierSelection;
  query: AnalysisQuery;
  update: (change: Partial<AnalysisQuery>) => void;
  /** Chỉ số đang vẽ trên bản đồ chất lượng (giữ ở AppShell). */
  mapField: string;
  onMapField: (id: string) => void;
};

export function Quality({ bridge, result, tier, query, update, mapField, onMapField }: Props) {
  const q = result.quality;
  const [listed, setListed] = useState<string | null>(null);
  const open: Open = canListRecords(tier.id) ? setListed : null;
  const clean = q.alive - q.aliveIssue;
  const stats = [
    {
      id: "dup",
      k: "Bản ghi trùng đã gộp",
      v: q.dedup.total,
      sub: `CCCD ${formatNumber(q.dedup.cccd)} · CMND ${formatNumber(q.dedup.cmnd)} · XNKĐ ${formatNumber(q.dedup.xnkd)}`,
    },
    ...(q.cccdChecked
      ? [
          { id: "cccdInvalid", k: "CCCD sai định dạng", v: q.cccdInvalid, sub: `${percent(q.cccdInvalid, q.cccdPresent)} hồ sơ còn sống có CCCD` },
          { id: "cccdConflict", k: "CCCD trùng khác người", v: q.cccdConflict, sub: "hồ sơ khác Họ tên, Giới tính hoặc Năm sinh" },
        ]
      : []),
  ];

  return (
    <>
      <section className="flex flex-wrap items-center rounded-card bg-surface px-2 py-[22px] shadow-[inset_0_0_0_1px_var(--color-divider)]">
        <div className="flex flex-[1_1_300px] items-center gap-5 px-6">
          <Ring
            part={clean}
            whole={q.alive}
            size={112}
            stroke={10}
            center={percent(clean, q.alive)}
            label={`${percent(clean, q.alive)} hồ sơ còn sống không có vấn đề`}
          />
          <span className="flex flex-col gap-1">
            <span className="text-title3 font-semibold">Hồ sơ còn sống không có vấn đề</span>
            <span className="text-footnote text-muted">
              {formatNumber(clean)} / {formatNumber(q.alive)} hồ sơ · dữ liệu thô sau khi loại ca phụ
            </span>
            {open && q.aliveIssue > 0 ? (
              <button
                type="button"
                onClick={() => open("aliveAnyIssue")}
                className="press cursor-pointer self-start text-footnote font-semibold text-brand hover:text-accent"
              >
                Xem {formatNumber(q.aliveIssue)} hồ sơ có vấn đề
              </button>
            ) : null}
          </span>
        </div>
        {stats.map((s) => (
          <div key={s.k} className="flex flex-[1_1_140px] flex-col gap-1.5 border-l border-divider px-[22px] py-0.5">
            <span className="text-footnote text-muted">{s.k}</span>
            <ListLink open={open} id={s.id} count={s.v} className="self-start">
              <span className="text-[34px] leading-[1.1] font-light tracking-[-0.01em]">{formatNumber(s.v)}</span>
            </ListLink>
            <span className="text-footnote text-muted">{s.sub}</span>
          </div>
        ))}
      </section>

      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <MissingCard result={result} open={open} />
        <DedupCard result={result} open={open} />
      </div>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <LogicCard result={result} open={open} />
        <XnnmCard result={result} />
      </div>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <QualityMapCards
          bridge={bridge}
          result={result}
          query={query}
          update={update}
          canFilter={tier.id !== "XA"}
          fieldId={mapField}
          onField={onMapField}
        />
      </div>
      {open ? <ListExports bridge={bridge} query={query} /> : null}
      {listed && open ? (
        <RecordsPanel bridge={bridge} query={query} cutoff={result.cutoff} item={listed} onItem={setListed} onClose={() => setListed(null)} />
      ) : null}
    </>
  );
}

/** Xuất danh sách có định danh (zzQExport, exportDedupExcel của HEAD 1.0): chỉ hiện ở tuyến được xem danh sách hồ sơ. */
function ListExports({ bridge, query }: { bridge: Bridge; query: AnalysisQuery }) {
  const { state, run } = useExport(bridge);
  const cards = [
    { method: "analysis.exportQuality", label: "Danh sách chất lượng dữ liệu", prefix: "Danh_sach_chat_luong_du_lieu_" },
    { method: "analysis.exportDedup", label: "Danh sách gộp trùng", prefix: "HEAD_DS_gop_trung_" },
  ];
  return (
    <section aria-label="Xuất danh sách" className="flex flex-col gap-2.5">
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
        {cards.map((c) => (
          <ExportCard
            key={c.method}
            label={c.label}
            fileName={datedFileName(c.prefix)}
            busy={state.busy === c.method}
            disabled={state.busy !== null}
            describedBy="list-export-status"
            onClick={() => run(c.method, query)}
          />
        ))}
      </div>
      <ExportStatus
        id="list-export-status"
        state={state}
        idle="Tệp có họ tên, mã bệnh nhân và số giấy tờ: chỉ lưu trên máy được phép. Danh sách theo bộ lọc, kỳ và ngày chốt đang dùng."
      />
    </section>
  );
}

function MissingCard({ result, open }: { result: AnalysisResult; open: Open }) {
  const rows = [...result.quality.missing].sort((a, b) => (b.count ?? -1) - (a.count ?? -1));
  const max = Math.max(1, ...rows.map((r) => r.count ?? 0));
  return (
    <Card title="Thiếu thông tin trong số còn sống" className="min-[1180px]:col-span-7">
      <table className="w-full table-fixed border-separate border-spacing-0 text-body">
        <thead>
          <tr className="text-footnote text-muted">
            <th scope="col" className={`${cell} w-[56%] text-left font-medium`}>Mục</th>
            <th scope="col" className={`${cell} w-[14%] text-right font-medium`}>Hồ sơ</th>
            <th scope="col" className={`${cell} w-[30%] text-right font-medium`}>Tỷ lệ</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const none = r.count === null;
            const zero = r.count === 0;
            return (
              <tr key={r.label} className={none || zero ? "text-muted" : ""}>
                <th scope="row" className={`${cell} text-left font-normal`}>
                  <ListLink open={open} id={r.id} count={r.count}>{r.label}</ListLink>
                </th>
                <td className={`${cell} text-right ${none || zero ? "" : "font-semibold"}`}>{none ? "—" : formatNumber(r.count!)}</td>
                <td className={`${cell} text-right`}>
                  {none ? (
                    <span className="text-footnote">Tệp không có cột này</span>
                  ) : (
                    <span className="flex items-center gap-2.5">
                      <Meter share={r.count! / max} className="flex-1" />
                      <span className="w-12 text-right">{percent(r.count!, r.base)}</span>
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

function DedupCard({ result, open }: { result: AnalysisResult; open: Open }) {
  const q = result.quality;
  const rows: { id?: string; l: string; sub: string; v: number }[] = [
    { id: "dup", l: "Hồ sơ đã gộp", sub: "Bản ghi trùng theo CCCD, CMND, rồi Ngày XNKĐ, đã gộp vào hồ sơ chính", v: q.dedup.total },
    ...(q.suspectAvailable
      ? [{ id: "suspect", l: "Nhóm nghi trùng", sub: `Cùng họ tên, năm sinh, giới tính; ${formatNumber(q.suspect)} bản ghi, không gộp`, v: q.suspectGroups }]
      : []),
    ...(q.secondary > 0 ? [{ l: "Ca phụ đã loại", sub: "Loại trước khi gộp trùng, như HEAD 1.0", v: q.secondary }] : []),
  ];
  return (
    <Card title="Gộp trùng" className="min-[1180px]:col-span-5">
      <div className="flex flex-col">
        {rows.map((r) => (
          <div key={r.l} className="flex items-center gap-3 border-b border-divider py-[11px] last:border-b-0">
            <span className="flex flex-1 flex-col gap-0.5">
              <span className="text-callout">
                <ListLink open={open} id={r.id ?? null} count={r.v}>{r.l}</ListLink>
              </span>
              <span className="text-footnote text-muted">{r.sub}</span>
            </span>
            <b className="text-headline font-semibold">{formatNumber(r.v)}</b>
          </div>
        ))}
      </div>
    </Card>
  );
}

function LogicCard({ result, open }: { result: AnalysisResult; open: Open }) {
  const q = result.quality;
  const [showEmpty, setShowEmpty] = useState(false);
  const flagged = q.logic.filter((f) => f.count > 0).sort((a, b) => b.count - a.count);
  const empty = q.logic.filter((f) => f.count === 0);
  const rows = showEmpty ? [...flagged, ...empty] : flagged;
  return (
    <Card
      title="Cờ lỗi logic"
      className="min-[1180px]:col-span-7"
      aside={<span className="text-footnote text-muted">{flagged.length} / {q.logic.length} cờ có hồ sơ</span>}
    >
      {flagged.length === 0 && !showEmpty ? <span className="text-body text-muted">Không có hồ sơ nào bị gắn cờ lỗi logic.</span> : null}
      {rows.length > 0 ? (
        <table className="w-full table-fixed border-separate border-spacing-0 text-body">
          <thead>
            <tr className="text-footnote text-muted">
              <th scope="col" className={`${cell} w-[66%] text-left font-medium`}>Cờ</th>
              <th scope="col" className={`${cell} w-[14%] text-right font-medium`}>Hồ sơ</th>
              <th scope="col" className={`${cell} w-[20%] text-right font-medium`}>Tỷ lệ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f.label} className={f.count === 0 ? "text-muted" : ""}>
                <th scope="row" className={`${cell} text-left font-normal`}>
                  <ListLink open={open} id={f.id} count={f.count}>{f.label}</ListLink>
                  {f.allRecords ? <span className="block text-footnote text-muted">Tính trên toàn bộ hồ sơ thô</span> : null}
                </th>
                <td className={`${cell} text-right ${f.count > 0 ? "font-semibold" : ""}`}>{formatNumber(f.count)}</td>
                <td className={`${cell} text-right`}>{percent(f.count, f.allRecords ? q.records : q.alive, 2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {empty.length > 0 ? (
        <button
          type="button"
          onClick={() => setShowEmpty((v) => !v)}
          className="press cursor-pointer self-start text-body font-semibold text-brand hover:text-accent"
        >
          {showEmpty ? "Ẩn cờ không có hồ sơ" : `Hiện ${empty.length} cờ không có hồ sơ`}
        </button>
      ) : null}
    </Card>
  );
}

function XnnmCard({ result }: { result: AnalysisResult }) {
  const x = result.quality.xnnm;
  return (
    <Card title="Xét nghiệm nhiễm mới" className="min-[1180px]:col-span-5">
      {x === null ? (
        <span className="text-body text-muted">Tệp không có các cột xét nghiệm nhiễm mới.</span>
      ) : (
        <>
          <span className="-mt-2 text-footnote text-muted">Theo năm phát hiện {x.years}</span>
          <div className="flex flex-col gap-3">
            {x.steps.map((s, i) => {
              const first = x.steps[0]!.value;
              const prev = i > 0 ? x.steps[i - 1]!.value : 0;
              return (
                <div key={s.label} className="flex flex-col gap-1.5">
                  <span className="flex items-baseline gap-2 text-body">
                    <span className="flex-1">{s.label}</span>
                    <b className="font-semibold">{formatNumber(s.value)}</b>
                    <span className="w-14 text-right text-footnote text-muted">{i === 0 ? "" : percent(s.value, prev, 0)}</span>
                  </span>
                  <span aria-hidden className="block h-2.5 overflow-hidden rounded-[5px] bg-divider">
                    <span className="block h-full rounded-[5px] bg-brand" style={{ width: `${first ? (s.value / first) * 100 : 0}%` }} />
                  </span>
                </div>
              );
            })}
          </div>
          <span className="text-footnote text-muted">Cột phải: tỷ lệ so với bước trước.</span>
        </>
      )}
    </Card>
  );
}
