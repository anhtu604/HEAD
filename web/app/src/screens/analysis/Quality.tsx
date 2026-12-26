import { ReviewCard } from "./ReviewCard";
// Màn Chất lượng dữ liệu (concept đã duyệt 12/12/2026): hồ sơ không có vấn đề, gộp trùng, CCCD, thiếu thông tin, cờ lỗi
// logic, xét nghiệm nhiễm mới, bản đồ chất lượng theo xã. Ở tuyến xã, tỉnh và Trung ương, bấm một mục có hồ sơ để mở danh sách hồ sơ;
// cuối màn có thẻ xuất danh sách chất lượng dữ liệu và danh sách gộp trùng (có định danh). Từ 15/12/2026 (concept
// docs/concept/ChatLuongDot1.html) có thêm các mục còn lại của tab Chất lượng HEAD 1.0: cảnh báo cột ngày, nghi trùng theo cờ
// HIV INFO, số hồ sơ có cờ, thời gian chuyển GSCB (D), B1–B4 của xét nghiệm nhiễm mới, 10 xã nhiều vấn đề nhất (C1).
import { useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { DEDUP_STEPS, stepCriteria, stepLabel, unmergedLabel } from "../../work/dedup";
import { Meter, Ring } from "../../ui/charts";
import { Card, Segmented, StatStrip } from "../../ui/controls";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import { percent, setFilter, type AnalysisQuery, type AnalysisResult } from "../../work/analysis";
import type { MapStyle, MapStyleKey, MapStyles } from "../../work/mapStyle";
import { DEFAULT_MAP_LAYER, toggleCommune, type MapLayer } from "../../work/communeMap";
import { qualityTint, sitePivot, xnnmSteps } from "../../work/quality";
import { canListRecords } from "../../work/records";
import { datedFileName, type ChartExportId } from "../../work/reports";
import { formatNumber, type TierSelection } from "../../work/work";
import { ChartExcelButton, ChartExportToast, useChartExport } from "./ChartExcelButton";
import { CompareCard } from "./CompareCard";
import { ConfirmDialog, DedupPanel } from "./DedupPanel";
import { ExportCard, ExportStatus, useExport } from "./ExportCard";
import { QualityMapCards, type MapDrill } from "./MapCards";
import { RecordsPanel } from "./RecordsPanel";
import { SectionNav, type NavSection } from "./SectionNav";

/** Mục lục ghim: các phần theo đúng thứ tự trên trang. */
const SECTIONS: readonly NavSection[] = [
  { id: "ql-tong-quan", label: "Tổng quan" },
  { id: "ql-ra-soat", label: "Rà soát" },
  { id: "ql-thieu-trung", label: "Thiếu, trùng" },
  { id: "ql-loi-logic", label: "Lỗi logic" },
  { id: "ql-nhiem-moi", label: "Nhiễm mới" },
  { id: "ql-ban-do", label: "Bản đồ" },
];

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
  /** Chạy lại phân tích (sau khi đổi quyết định gỡ trùng). */
  refresh: () => void;
  /** Chỉ số đang vẽ trên bản đồ chất lượng (giữ ở AppShell). */
  mapField: string;
  onMapField: (id: string) => void;
  /** Lớp của bản đồ nhiều tỉnh (giữ ở AppShell, nhớ ở prefs ui.mapLayer). */
  layer?: MapLayer;
  onLayer?: (layer: MapLayer) => void;
  /** Tầng của bản đồ ở tuyến Trung ương, Viện (giữ ở AppShell, D10). */
  drill?: MapDrill | undefined;
  /** Màu, thang của bản đồ theo tài khoản (giữ ở AppShell, D11). */
  styles?: MapStyles | undefined;
  onStyle?: ((key: MapStyleKey, style: MapStyle) => void) | undefined;
  /** D12: hiện nút "Chép ảnh" của bản đồ. */
  canCopyImage?: boolean | undefined;
};

export function Quality({ bridge, result, tier, query, update, refresh, mapField, onMapField, layer = DEFAULT_MAP_LAYER, onLayer = () => {}, drill, styles, onStyle, canCopyImage }: Props) {
  const q = result.quality;
  const chartExport = useChartExport(bridge);
  const excel = (id: ChartExportId) => (
    <ChartExcelButton
      chartId={id}
      busy={chartExport.state.busy === id}
      disabled={chartExport.state.busy !== null}
      onClick={() => chartExport.exportChart(id, query)}
    />
  );
  const [listed, setListed] = useState<string | null>(null);
  const [review, setReview] = useState(false);
  const [undo, setUndo] = useState<"ask" | "busy" | null>(null);
  const [undoError, setUndoError] = useState<string | null>(null);
  const undoAll = () => {
    setUndo("busy");
    setUndoError(null);
    bridge
      .call("analysis.dedupUndo", {}, { wait: "unbounded" })
      .then(() => refresh())
      .catch((e: unknown) => setUndoError(e instanceof Error ? e.message : String(e)))
      .finally(() => setUndo(null));
  };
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
      <SectionNav sections={SECTIONS} />
      <section id="ql-tong-quan" aria-label="Tổng quan">
        <StatStrip className="py-[22px]">
          <div className="flex flex-[1_1_340px] items-center gap-5 px-6">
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
                {formatNumber(clean)} / {formatNumber(q.alive)} hồ sơ · {q.keepSecondary ? "dữ liệu thô, giữ ca phụ" : "dữ liệu thô sau khi loại ca phụ"}
              </span>
              {open && q.aliveIssue > 0 ? (
                <button
                  type="button"
                  onClick={() => open("aliveAnyIssue")}
                  className="press min-h-6 cursor-pointer self-start text-left text-footnote font-semibold text-brand hover:text-accent"
                >
                  Xem {formatNumber(q.aliveIssue)} hồ sơ có vấn đề
                </button>
              ) : null}
              <span className="self-start rounded-[8px] bg-surface-2 px-2 py-0.5 text-footnote text-muted">
                Toàn bộ hồ sơ thô:{" "}
                <ListLink open={open} id="anyIssue" count={q.anyIssue} className="font-semibold text-ink">
                  {formatNumber(q.anyIssue)}
                </ListLink>{" "}
                hồ sơ có ít nhất 1 cờ (lỗi logic hoặc trùng)
              </span>
            </span>
          </div>
          {stats.map((s) => (
            <div key={s.k} className="flex flex-[1_1_140px] flex-col gap-1.5 px-[22px] py-0.5">
              <span className="text-footnote text-muted">{s.k}</span>
              <ListLink open={open} id={s.id} count={s.v} className="self-start">
                <span className="text-[34px] leading-[1.1] font-light tracking-[-0.01em]">{formatNumber(s.v)}</span>
              </ListLink>
              <span className="text-footnote text-muted">{s.sub}</span>
            </div>
          ))}
        </StatStrip>
      </section>
      {q.dateWarnings.length > 0 ? (
        <div role="status" className="flex flex-col gap-1 rounded-card bg-warn-wash px-5 py-3.5 text-body">
          <b className="font-semibold text-warn">Cột ngày sai định dạng</b>
          {q.dateWarnings.map((w) => (
            <span key={w}>{w}</span>
          ))}
          <span className="text-footnote text-muted">
            Các ô này không được tự đổi ngày, tháng và được tính là thiếu ngày; cần sửa về dd/mm/yyyy trong tệp nguồn.
          </span>
        </div>
      ) : null}
      {q.unmerged > 0 || undoError ? (
        <div role="status" className="fade-in flex flex-wrap items-center gap-x-4 gap-y-1 rounded-card bg-ok-wash px-5 py-3 text-body">
          <span className={`flex-1 ${undoError ? "text-alarm" : ""}`}>
            {undoError ? `Không hoàn tác được: ${undoError}` : `${unmergedLabel(q.unmerged)}.`}
          </span>
          <button type="button" onClick={() => setReview(true)} className="press cursor-pointer font-semibold text-brand hover:text-accent">
            Rà soát
          </button>
          {q.exclusions > 0 ? (
            <button
              type="button"
              disabled={undo !== null}
              onClick={() => setUndo("ask")}
              className="press cursor-pointer font-semibold text-brand hover:text-accent disabled:cursor-wait disabled:opacity-60"
            >
              {undo === "busy" ? "Đang hoàn tác…" : "Hoàn tác tất cả"}
            </button>
          ) : null}
        </div>
      ) : null}
      <div id="ql-ra-soat">
        <ReviewCard key={JSON.stringify([tier.id, query, result.dedupEnabled])} bridge={bridge} query={query} tier={tier.id} />
      </div>

      <div id="ql-thieu-trung" className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <MissingCard result={result} open={open} />
        <DedupCard result={result} open={open} onReview={() => setReview(true)} />
        {!canListRecords(tier.id) ? <DedupStepsCard result={result} /> : null}
      </div>
      <div id="ql-loi-logic" className="grid items-start gap-[18px] min-[1180px]:grid-cols-12">
        <LogicCard result={result} open={open} />
        <div className="flex flex-col gap-[18px] min-[1180px]:col-span-5">
          <TransferCard result={result} open={open} />
          {tier.id !== "XA" ? (
            <CompareCard bridge={bridge} compare={result.epi.compare} lifeCutoff={result.lifeCutoff} onSaved={refresh} excel={excel("kvpnChart")} />
          ) : null}
        </div>
      </div>

      <h2 id="ql-nhiem-moi" className="mt-2.5 flex flex-wrap items-baseline gap-x-2.5 text-title2 font-semibold">
        Xét nghiệm nhiễm mới
        <span className="text-callout font-normal text-muted">ca mới sau gộp trùng, theo Bộ lọc chung</span>
      </h2>
      <div className="grid items-start gap-[18px] min-[1180px]:grid-cols-12">
        <XnnmCard result={result} excel={excel("qualityRecentChart")} />
        <RecentCard result={result} open={open} />
        <SitesCard result={result} />
      </div>

      <ScreeningVsDxCard result={result} />

      <h2 id="ql-ban-do" className="mt-2.5 text-title2 font-semibold">{result.map.quality?.byProvince && layer === "province" ? "Theo địa bàn" : "Theo xã, phường"}</h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <QualityMapCards
          bridge={bridge}
          result={result}
          query={query}
          update={update}
          canFilter={tier.id !== "XA"}
          fieldId={mapField}
          onField={onMapField}
          exporter={chartExport}
          layer={layer}
          onLayer={onLayer}
          drill={drill}
          styles={styles}
          onStyle={onStyle}
          canCopyImage={canCopyImage}
        />
        <CommunesCard
          result={result}
          showProvince={tier.id === "TW" || tier.id === "VIEN"}
          onPick={
            tier.id !== "XA"
              ? (key) => update({ filter: setFilter(query.filter, "communeKey", toggleCommune(query.filter.communeKey, [key])) })
              : null
          }
        />
      </div>
      {open ? <ListExports bridge={bridge} query={query} /> : null}
      {review ? <DedupPanel bridge={bridge} query={query} onChanged={refresh} onClose={() => setReview(false)} /> : null}
      {undo === "ask" ? (
        <ConfirmDialog kind="undo" exclusions={q.exclusions} onCancel={() => setUndo(null)} onConfirm={undoAll} />
      ) : null}
      {listed && open ? (
        <RecordsPanel bridge={bridge} query={query} cutoff={result.cutoff} item={listed} onItem={setListed} onClose={() => setListed(null)} />
      ) : null}
      <ChartExportToast state={chartExport.state} onDismiss={chartExport.dismiss} />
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

function DedupCard({ result, open, onReview }: { result: AnalysisResult; open: Open; onReview: () => void }) {
  const q = result.quality;
  const groups = q.dedup.groups.cccd + q.dedup.groups.cmnd + q.dedup.groups.xnkd;
  const rows: { id?: string; l: string; sub: string; v: number }[] = [
    {
      id: "dup",
      l: "Hồ sơ đã gộp",
      sub: `Bản ghi trùng theo CCCD, CMND, rồi Ngày XNKĐ · ${formatNumber(groups)} nhóm`,
      v: q.dedup.total,
    },
    ...(q.unmerged > 0 ? [{ l: "Đã gỡ khỏi gộp trùng", sub: "Theo quyết định người dùng", v: q.unmerged }] : []),
    ...(q.suspectAvailable
      ? [{ id: "suspect", l: "Nhóm nghi trùng", sub: `Cùng họ tên, năm sinh, giới tính; ${formatNumber(q.suspect)} bản ghi, không gộp`, v: q.suspectGroups }]
      : []),
    ...(q.suspectFlag !== null
      ? [{ id: "suspectFlag", l: "Nghi trùng theo cờ HIV INFO", sub: "Hồ sơ HIV INFO đã đánh dấu nghi trùng; chỉ báo, không gộp", v: q.suspectFlag }]
      : []),
    ...(q.secondary > 0
      ? [
          q.keepSecondary
            ? { l: "Ca phụ được giữ", sub: "Theo Cài đặt › Dữ liệu; không loại trước khi gộp trùng", v: q.secondary }
            : { l: "Ca phụ đã loại", sub: "Loại trước khi gộp trùng, như HEAD 1.0", v: q.secondary },
        ]
      : []),
  ];
  return (
    <Card
      title="Gộp trùng"
      className="min-[1180px]:col-span-5"
      aside={
        groups > 0 || q.exclusions > 0 ? (
          <button
            type="button"
            onClick={onReview}
            className="press min-h-8 cursor-pointer rounded-pill px-3 text-footnote font-semibold text-brand shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2"
          >
            Rà soát gộp trùng
          </button>
        ) : undefined
      }
    >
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

/** Gộp trùng theo bước (tuyến Viện: bảng số luôn hiện, như chế độ che định danh của HEAD 1.0). */
function DedupStepsCard({ result }: { result: AnalysisResult }) {
  const d = result.quality.dedup;
  const rows = DEDUP_STEPS.map((s) => {
    const k = s === "CCCD" ? "cccd" : s === "CMND" ? "cmnd" : "xnkd";
    return { s, groups: d.groups[k], records: d[k] };
  });
  return (
    <Card title="Gộp trùng theo bước" className="min-[1180px]:col-span-12">
      <table className="w-full table-fixed border-separate border-spacing-0 text-body tabular-nums">
        <thead>
          <tr className="text-footnote text-muted">
            <th scope="col" className={`${cell} w-[18%] text-left font-medium`}>Bước</th>
            <th scope="col" className={`${cell} w-[46%] text-left font-medium`}>Khóa gộp</th>
            <th scope="col" className={`${cell} w-[18%] text-right font-medium`}>Số nhóm</th>
            <th scope="col" className={`${cell} w-[18%] text-right font-medium`}>Bản ghi đã gộp</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.s}>
              <th scope="row" className={`${cell} text-left font-normal`}>{stepLabel(r.s)}</th>
              <td className={`${cell} text-muted`}>{stepCriteria(r.s)}</td>
              <td className={`${cell} text-right`}>{formatNumber(r.groups)}</td>
              <td className={`${cell} text-right`}>{formatNumber(r.records)}</td>
            </tr>
          ))}
          <tr className="font-semibold">
            <th scope="row" className={`${cell} border-b-0 text-left`}>Tổng</th>
            <td className={`${cell} border-b-0 font-normal text-muted`}>3 bước theo thứ tự</td>
            <td className={`${cell} border-b-0 text-right`}>{formatNumber(rows.reduce((a, r) => a + r.groups, 0))}</td>
            <td className={`${cell} border-b-0 text-right`}>{formatNumber(d.total)}</td>
          </tr>
        </tbody>
      </table>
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
      <div className="flex items-baseline gap-2.5 rounded-[12px] bg-surface-2 px-3.5 py-2.5 text-body">
        <span className="flex-1">Hồ sơ còn sống có ít nhất 1 lỗi logic</span>
        <ListLink open={open} id="logicAny" count={q.logicAny} className="text-headline font-semibold">
          {formatNumber(q.logicAny)}
        </ListLink>
        <span className="w-14 text-right text-footnote text-muted">{percent(q.logicAny, q.alive)}</span>
      </div>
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

/** Chọn cả kỳ hoặc một năm phát hiện: nút chuyển khi ít năm, bảng chọn khi nhiều năm. */
function YearPick({ years, value, onChange }: { years: number[]; value: number | null; onChange: (y: number | null) => void }) {
  if (years.length < 2) return null;
  if (years.length <= 6) {
    return (
      <Segmented<string>
        label="Năm phát hiện"
        value={value === null ? "all" : String(value)}
        onChange={(v) => onChange(v === "all" ? null : Number(v))}
        options={[{ value: "all", label: "Cả kỳ" }, ...years.map((y) => ({ value: String(y), label: String(y) }))]}
      />
    );
  }
  return (
    <PillMenu caption="Năm" value={value === null ? "Cả kỳ" : String(value)} set={value !== null} width={200} align="right">
      {(close) => (
        <ChoiceList
          label="Năm phát hiện"
          value={value === null ? "" : String(value)}
          options={[{ id: "", label: "Cả kỳ" }, ...years.map((y) => ({ id: String(y), label: String(y) }))]}
          onPick={(id) => {
            onChange(id === "" ? null : Number(id));
            close();
          }}
        />
      )}
    </PillMenu>
  );
}

function XnnmCard({ result, excel }: { result: AnalysisResult; excel?: ReactNode }) {
  const x = result.quality.xnnm;
  const [year, setYear] = useState<number | null>(null);
  const years = x?.byYear.map((y) => y.year) ?? [];
  const shown = year !== null && years.includes(year) ? year : null;
  const steps = x ? xnnmSteps(x, shown) : [];
  return (
    <Card
      title="Tình hình thực hiện XNNM"
      className="min-[1180px]:col-span-7"
      aside={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <YearPick years={years} value={shown} onChange={setYear} />
          {x !== null ? excel : null}
        </div>
      }
    >
      {x === null ? (
        <span className="text-body text-muted">Tệp không có các cột xét nghiệm nhiễm mới.</span>
      ) : (
        <>
          <span className="-mt-2 text-footnote text-muted">Năm phát hiện {shown ?? x.years}</span>
          <div className="flex flex-col gap-3">
            {steps.map((s, i) => {
              const first = steps[0]!.value;
              const prev = i > 0 ? steps[i - 1]!.value : 0;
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

/** Thời gian từ ngày XNKĐ đến ngày chuyển GSCB của ca mới 12 tháng gần nhất (mục D của HEAD 1.0). */
function TransferCard({ result, open }: { result: AnalysisResult; open: Open }) {
  const t = result.quality.transfer;
  const colors = ["var(--color-s-a)", "var(--color-s-c)", "var(--color-r3)", "var(--color-r5)"];
  const known = t ? t.counts.reduce((a, b) => a + b, 0) : 0;
  return (
    <Card title="Thời gian chuyển GSCB">
      {t === null ? (
        <span className="text-body text-muted">Tệp không có cột Ngày chuyển GSCB hoặc Ngày XNKĐ.</span>
      ) : (
        <>
          <span className="-mt-2 text-footnote text-muted">Từ ngày XNKĐ đến ngày chuyển GSCB · {formatNumber(t.base)} ca mới 12 tháng gần nhất</span>
          {known > 0 ? (
            <span aria-hidden className="flex h-3.5 gap-0.5 overflow-hidden rounded-[7px]">
              {t.counts.map((c, i) => (c > 0 ? <span key={i} className="block h-full" style={{ flexGrow: c, background: colors[i] }} /> : null))}
            </span>
          ) : null}
          <div className="grid grid-cols-4 gap-2.5">
            {t.labels.map((label, i) => (
              <span key={label} className="flex flex-col gap-0.5 text-footnote text-muted">
                <span className="flex items-center gap-1.5">
                  <span aria-hidden className="block size-2.5 flex-none rounded-[3px]" style={{ background: colors[i] }} />
                  {label}
                </span>
                <ListLink open={open} id={`transfer.${i}`} count={t.counts[i] ?? 0} className="self-start">
                  <b className="text-title3 font-semibold text-ink">{formatNumber(t.counts[i] ?? 0)}</b>
                </ListLink>
                <span>{percent(t.counts[i] ?? 0, t.base)}</span>
              </span>
            ))}
          </div>
          <span className="text-footnote text-muted">
            {t.base > known ? `${formatNumber(t.base - known)} ca chưa có ngày chuyển GSCB. ` : ""}Chuyển chậm làm số ca mới các tháng gần nhất thấp hơn thực tế.
          </span>
        </>
      )}
    </Card>
  );
}

/** B1 và B4 của HEAD 1.0: BN lao, nghi ngờ AIDS trong số được làm XNNM; RTRI (+) thiếu kết luận nhiễm mới. */
function RecentCard({ result, open }: { result: AnalysisResult; open: Open }) {
  const r = result.quality.recent;
  return (
    <Card title="Điểm cần rà soát" className="min-[1180px]:col-span-5">
      {r === null ? (
        <span className="text-body text-muted">Tệp không có cột Kết quả XN bằng sinh phẩm nhanh.</span>
      ) : (
        <div className="flex flex-col">
          <Tile title="BN lao hoặc nghi ngờ AIDS đồng ý làm XNNM">
            {r.tbAids === null ? (
              <span className="text-body text-muted">Tệp không có cột Đối tượng.</span>
            ) : (
              <>
                <b className="text-[30px] leading-[1.15] font-light">{percent(r.tbAids, r.tested)}</b>
                <span className="text-footnote text-muted">
                  <ListLink open={open} id="xnnm.tb" count={r.tbAids} className="font-semibold text-ink">
                    {formatNumber(r.tbAids)}
                  </ListLink>{" "}
                  / {formatNumber(r.tested)} hồ sơ được làm XNNM (kết quả XN nhanh nhiễm mới hoặc nhiễm lâu) là BN lao, người có triệu
                  chứng nghi ngờ AIDS
                </span>
              </>
            )}
          </Tile>
          <Tile title="RTRI (+) thiếu kết luận nhiễm mới">
            {r.rtriNoConclusion === null ? (
              <span className="text-body text-muted">Tệp không có cột Kết luận chẩn đoán nhiễm mới.</span>
            ) : (
              <>
                <ListLink open={open} id="xnnm.rtri" count={r.rtriNoConclusion} className="self-start">
                  <b className="text-[30px] leading-[1.15] font-light">{formatNumber(r.rtriNoConclusion)}</b>
                </ListLink>
                <span className="text-footnote text-muted">
                  trong {formatNumber(r.rtri)} hồ sơ XN nhanh nhiễm mới ({percent(r.rtriNoConclusion, r.rtri)}), cột Kết luận chẩn đoán nhiễm
                  mới để trống
                </span>
              </>
            )}
          </Tile>
        </div>
      )}
    </Card>
  );
}

function Tile({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border-b border-divider py-3 first:pt-0 last:border-b-0 last:pb-0">
      <span className="text-callout font-semibold">{title}</span>
      {children}
    </div>
  );
}

/** B3 của HEAD 1.0: nơi lấy máu XNNM của BN lao, nghi ngờ AIDS, theo năm XNKĐ; 8 nơi đầu và "Xem tất cả". */
function SitesCard({ result }: { result: AnalysisResult }) {
  const sites = result.quality.sites;
  const [all, setAll] = useState(false);
  const { years, rows } = sitePivot(sites ?? []);
  const shown = all ? rows : rows.slice(0, 8);
  return (
    <Card title="Nơi lấy máu làm XNNM cho BN lao, nghi ngờ AIDS" className="min-[1180px]:col-span-12">
      {sites === null ? (
        <span className="text-body text-muted">Tệp không có cột Nơi lấy máu hoặc Đồng ý làm XNNM.</span>
      ) : rows.length === 0 ? (
        <span className="text-body text-muted">Không có hồ sơ BN lao, nghi ngờ AIDS đồng ý làm XNNM có ghi nơi lấy máu.</span>
      ) : (
        <>
          <table className="w-full border-separate border-spacing-0 text-body">
            <thead>
              <tr className="text-footnote text-muted">
                <th scope="col" className={`${cell} text-left font-medium`}>Nơi lấy máu</th>
                {years.map((y) => (
                  <th key={y} scope="col" className={`${cell} text-right font-medium`}>{y}</th>
                ))}
                <th scope="col" className={`${cell} text-right font-medium`}>Tổng</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.site}>
                  <th scope="row" className={`${cell} text-left font-normal`}>{r.site}</th>
                  {r.counts.map((c, i) => (
                    <td key={years[i]} className={`${cell} text-right tabular-nums ${c === 0 ? "text-muted" : ""}`}>{c === 0 ? "—" : formatNumber(c)}</td>
                  ))}
                  <td className={`${cell} text-right font-semibold tabular-nums`}>{formatNumber(r.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length > 8 ? (
            <button type="button" onClick={() => setAll((v) => !v)} className="press cursor-pointer self-start text-body font-semibold text-brand hover:text-accent">
              {all ? "Thu gọn" : `Xem tất cả ${formatNumber(rows.length)} nơi`}
            </button>
          ) : null}
          <span className="text-footnote text-muted">Hồ sơ còn sống, XNKĐ từ năm 2017, đối tượng lao hoặc nghi ngờ AIDS, đồng ý làm XNNM. Năm là năm XNKĐ.</span>
        </>
      )}
    </Card>
  );
}

const UNKNOWN_PROVINCE = "Không xác định";

/** LECH-39 (D07): đối chiếu tỉnh sàng lọc với tỉnh XN khẳng định; ẩn hoàn toàn khi tệp thiếu cột. */
function ScreeningVsDxCard({ result }: { result: AnalysisResult }) {
  const [all, setAll] = useState(false);
  const data = result.quality.screeningVsDx;
  if (!data) return null;

  const shown = all ? data.pairs : data.pairs.slice(0, 10);
  const kindOf = (screening: string, dx: string, different: boolean) => {
    if (different) {
      return {
        label: "Khác tỉnh",
        badge: "bg-warn-wash text-warn font-semibold",
      };
    }
    if (screening === UNKNOWN_PROVINCE || dx === UNKNOWN_PROVINCE) {
      return {
        label: "Chưa đủ tỉnh",
        badge: "bg-surface-2 text-muted",
      };
    }
    return {
      label: "Cùng tỉnh",
      badge: "bg-ok-wash text-ok font-semibold",
    };
  };

  return (
    <Card title="Nơi sàng lọc và nơi xét nghiệm khẳng định" className="min-[1180px]:col-span-12">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 rounded-[12px] bg-surface-2 px-3.5 py-2.5 text-body">
        <span>
          Khác tỉnh:{" "}
          <b className={data.different > 0 ? "font-semibold text-warn" : "font-semibold"}>
            {formatNumber(data.different)}
          </b>{" "}
          / {formatNumber(data.total)} ca ({percent(data.different, data.total)})
        </span>
        <span className="text-muted">Cùng tỉnh: {formatNumber(data.same)}</span>
        {data.unknown > 0 ? <span className="text-muted">Chưa đủ tỉnh: {formatNumber(data.unknown)}</span> : null}
      </div>
      {data.pairs.length === 0 ? (
        <span className="text-body text-muted">Không có hồ sơ trong dữ liệu đang đánh giá.</span>
      ) : (
        <>
          <table className="w-full border-separate border-spacing-0 text-body">
            <thead>
              <tr className="text-footnote text-muted">
                <th scope="col" className={`${cell} text-left font-medium`}>Tỉnh sàng lọc</th>
                <th scope="col" className={`${cell} text-left font-medium`}>Tỉnh XNKĐ</th>
                <th scope="col" className={`${cell} text-left font-medium`}>Phân loại</th>
                <th scope="col" className={`${cell} text-right font-medium`}>Số ca</th>
                <th scope="col" className={`${cell} text-right font-medium`}>Tỷ lệ</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p) => {
                const kind = kindOf(p.screening, p.dx, p.different);
                return (
                  <tr key={`${p.screening}|${p.dx}`}>
                    <th scope="row" className={`${cell} text-left font-normal ${p.screening === UNKNOWN_PROVINCE ? "text-muted" : ""}`}>
                      {p.screening}
                    </th>
                    <td className={`${cell} ${p.dx === UNKNOWN_PROVINCE ? "text-muted" : ""}`}>{p.dx}</td>
                    <td className={cell}>
                      <span className={`inline-block rounded-pill px-2 py-0.5 text-footnote ${kind.badge}`}>
                        {kind.label}
                      </span>
                    </td>
                    <td className={`${cell} text-right font-semibold tabular-nums`}>{formatNumber(p.count)}</td>
                    <td className={`${cell} text-right tabular-nums`}>{percent(p.count, data.total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {data.pairs.length > 10 ? (
            <button type="button" onClick={() => setAll((v) => !v)} className="press cursor-pointer self-start text-body font-semibold text-brand hover:text-accent">
              {all ? "Thu gọn" : `Xem tất cả ${formatNumber(data.pairs.length)} cặp`}
            </button>
          ) : null}
          <span className="text-footnote text-muted">
            Đối chiếu tỉnh sàng lọc (Tỉnh NLM, nếu trống thì Tỉnh XNSL / mã tỉnh) với tỉnh XN khẳng định trên hồ sơ đã gộp trùng.
          </span>
        </>
      )}
    </Card>
  );
}

/** C1 của HEAD 1.0: 10 xã có hồ sơ có cờ nhiều nhất, bốn tỷ lệ trên hồ sơ còn sống, ô tô màu theo mức của bản đồ. */
function CommunesCard({ result, onPick, showProvince }: { result: AnalysisResult; onPick: ((key: string) => void) | null; showProvince: boolean }) {
  const communes = result.quality.communes;
  const tinted = (part: number, whole: number) => {
    const bg = qualityTint(part, whole);
    return (
      <td className={`${cell} text-right tabular-nums`} style={bg ? { background: bg } : undefined}>
        {percent(part, whole)}
      </td>
    );
  };
  return (
    <Card title="10 xã, phường nhiều vấn đề chất lượng nhất" className="min-[1180px]:col-span-12">
      {communes === null ? (
        <span className="text-body text-muted">Tệp không có cột Xã/Phường hiện tại.</span>
      ) : communes.length === 0 ? (
        <span className="text-body text-muted">Không có xã, phường có hồ sơ có cờ trong dữ liệu đang đánh giá.</span>
      ) : (
        <>
          <table className="w-full table-fixed border-separate border-spacing-0 text-body">
            <colgroup>
              {[18, 15, 9, 12, 13, 12, 9, 12].map((w, i) => (
                <col key={i} style={{ width: `${w}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr className="align-bottom text-footnote text-muted">
                <th scope="col" className={`${cell} text-left font-medium`}>Xã, phường</th>
                <th scope="col" className={`${cell} text-left font-medium`}>Khu vực</th>
                <th scope="col" className={`${cell} text-right font-medium`}>Còn sống</th>
                <th scope="col" className={`${cell} text-right font-medium`}>Thiếu CMND/CCCD</th>
                <th scope="col" className={`${cell} text-right font-medium`}>Thiếu, không rõ, không hợp lý đường lây</th>
                <th scope="col" className={`${cell} text-right font-medium`}>HTCT cần rà soát</th>
                <th scope="col" className={`${cell} text-right font-medium`}>Hồ sơ có cờ</th>
                <th scope="col" className={`${cell} text-right font-medium`}>Có cờ</th>
              </tr>
            </thead>
            <tbody>
              {communes.map((c) => (
                <tr key={c.key}>
                  <th scope="row" className={`${cell} text-left font-normal`}>
                    {onPick ? (
                      <button
                        type="button"
                        onClick={() => onPick(c.key)}
                        className="press cursor-pointer text-left decoration-brand/40 underline-offset-[3px] hover:text-brand hover:underline"
                      >
                        {c.name}
                      </button>
                    ) : (
                      c.name
                    )}
                    {showProvince ? <span className="block text-footnote text-muted">{c.key.split("|")[0]}</span> : null}
                  </th>
                  <td className={`${cell} text-muted`}>{c.region}</td>
                  <td className={`${cell} text-right tabular-nums`}>{formatNumber(c.alive)}</td>
                  {tinted(c.noId, c.alive)}
                  {tinted(c.route, c.alive)}
                  {tinted(c.residence, c.alive)}
                  <td className={`${cell} text-right tabular-nums`}>{formatNumber(c.flagged)}</td>
                  <td
                    className={`${cell} text-right font-semibold tabular-nums`}
                    style={qualityTint(c.flagged, c.alive) ? { background: qualityTint(c.flagged, c.alive) } : undefined}
                  >
                    {percent(c.flagged, c.alive)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <span className="text-footnote text-muted">
            Xếp theo số hồ sơ có cờ, rồi số còn sống. Ô tô màu theo các mức của bản đồ chất lượng (0%, dưới 5%, 5–10%, 10–20%, từ 20%).
            {onPick ? " Bấm tên xã để lọc theo xã, như bấm trên bản đồ." : ""}
          </span>
        </>
      )}
    </Card>
  );
}
