// Màn Phân tích HMED (concept đã duyệt 12/12/2026, nội dung theo tab Phân tích HMED của HEAD 1.0): chỉ số chính, trạng thái
// điều trị theo cơ sở, cơ cấu trạng thái, quá hạn tái khám, bệnh nhân bắt đầu ARV, giữ chân theo năm bắt đầu, tháp tuổi,
// nhóm đối tượng, tải lượng vi rút, lao, địa bàn và bản đồ xã, chất lượng dữ liệu, nhận định. Số liệu từ hmed.run. Cuối màn
// là hai thẻ xuất tệp như HEAD 1.0 (Excel tổng hợp, trình chiếu), gửi kèm ảnh biểu đồ vẽ theo bộ lọc và chế độ đang xem.
import { useState } from "react";
import type { Bridge } from "../../bridge";
import { loadMapShapes, MapLegend, MapView, useMapShapes } from "../../ui/CommuneMap";
import { BarList, Legend, Pyramid, Ring, YearChart } from "../../ui/charts";
import { ChartLabelsToggle, useChartLabels } from "../../ui/chartLabels";
import { Button, Card, Segmented } from "../../ui/controls";
import { CheckList, ChoiceList, PillMenu } from "../../ui/PillMenu";
import { filterValue } from "../../work/analysis";
import { EMPTY, insetNote } from "../../work/communeMap";
import {
  HMED_FILTERS,
  HMED_STATUSES,
  arvRangePill,
  hmedExportFiles,
  hmedFilterCount,
  hmedMapClass,
  pct,
  rate,
  setHmedFilter,
  type HmedMap,
  type HmedQuery,
  type HmedReport,
  type HmedResult,
  type Retention,
} from "../../work/hmed";
import { hmedPictures } from "../../work/hmedPictures";
import { formatDate, formatNumber } from "../../work/work";
import { ExportCard, ExportStatus, useExport } from "./ExportCard";

type Update = (change: Partial<HmedQuery>) => void;

// Viết đủ tên biến: Tailwind chỉ giữ biến màu của @theme khi thấy nguyên tên trong mã nguồn.
const BLUES = ["var(--color-q1)", "var(--color-q2)", "var(--color-q3)", "var(--color-q4)", "var(--color-q5)"];

const big = "text-[34px] leading-[1.1] font-light tracking-[-0.01em]";
const selectClass =
  "min-h-10 w-full cursor-pointer rounded-[10px] bg-surface-2 px-3 text-body text-ink outline-none focus:shadow-[inset_0_0_0_2px_var(--color-brand)]";

/** Thanh lọc riêng của màn: sáu bộ lọc nhiều mục, khoảng ngày bắt đầu ARV. */
export function HmedFilterBar({ result, query, update }: { result: HmedResult; query: HmedQuery; update: Update }) {
  const f = query.filter;
  const any = hmedFilterCount(f, true) > 0;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {HMED_FILTERS.map((x) => {
        const options = result.options[x.key] ?? [];
        const selected = f[x.key] || [];
        const noneSelected = f[x.key] === false;
        return (
          <PillMenu key={x.key} caption={x.label} value={noneSelected ? "0 mục" : filterValue(selected, options)} set={noneSelected || selected.length > 0} disabled={options.length === 0 && !noneSelected && selected.length === 0}>
            {() => (
              <CheckList label={x.label} options={options} selected={selected} noneSelected={noneSelected} onChange={(values, none) => update({ filter: setHmedFilter(f, x.key, values, none) })} />
            )}
          </PillMenu>
        );
      })}
      <PillMenu caption="Bắt đầu ARV" value={arvRangePill(f)} set={!!(f.arvFrom || f.arvTo)} width={320}>
        {(close) => (
          <ArvRangePanel
            from={f.arvFrom ?? ""}
            to={f.arvTo ?? ""}
            onApply={(from, to) => {
              const { arvFrom: _from, arvTo: _to, ...rest } = f;
              update({ filter: { ...rest, ...(from ? { arvFrom: from } : {}), ...(to ? { arvTo: to } : {}) } });
              close();
            }}
          />
        )}
      </PillMenu>
      {any ? (
        <button type="button" onClick={() => update({ filter: {} })} className="press ml-1.5 cursor-pointer text-body font-semibold text-brand hover:text-accent">
          Xóa lọc
        </button>
      ) : null}
    </div>
  );
}

function ArvRangePanel({ from, to, onApply }: { from: string; to: string; onApply: (from: string, to: string) => void }) {
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const invalid = !!a && !!b && b < a;
  return (
    <div className="flex flex-col gap-3 p-4">
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1.5">
          <span className="text-footnote text-muted">Từ ngày</span>
          <input type="date" value={a} onChange={(e) => setA(e.target.value)} className={selectClass} />
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-footnote text-muted">Đến ngày</span>
          <input type="date" value={b} onChange={(e) => setB(e.target.value)} className={selectClass} />
        </label>
      </div>
      <span className="text-footnote text-muted">Chỉ tính bệnh nhân có ngày bắt đầu ARV trong khoảng; khoảng này cũng là kỳ của chỉ số Mới điều trị trong kỳ.</span>
      {invalid ? <span className="text-footnote text-alarm">Ngày kết thúc phải từ ngày bắt đầu trở đi.</span> : null}
      <div className="flex justify-end gap-2">
        <Button kind="secondary" className="min-h-9" onClick={() => onApply("", "")}>
          Tất cả
        </Button>
        <Button kind="compact" disabled={invalid || (!a && !b)} onClick={() => onApply(a, b)}>
          Áp dụng
        </Button>
      </div>
    </div>
  );
}

/** Viên Ngày chốt: mặc định là ngày khám mới nhất trong các tệp HMED. */
export function HmedCutoffPill({ result, query, update }: { result: HmedResult; query: HmedQuery; update: Update }) {
  return (
    <PillMenu caption="Ngày chốt" value={formatDate(result.cutoff)} set={query.cutoff !== null} align="right" width={300}>
      {(close) => (
        <CutoffPanel
          current={result.cutoff}
          fallback={result.defaultCutoff}
          onApply={(c) => {
            update({ cutoff: c });
            close();
          }}
        />
      )}
    </PillMenu>
  );
}

function CutoffPanel({ current, fallback, onApply }: { current: string; fallback: string | null; onApply: (c: string | null) => void }) {
  const [value, setValue] = useState(current);
  return (
    <div className="flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Xác định trạng thái điều trị tại ngày</span>
        <input type="date" value={value} onChange={(e) => setValue(e.target.value)} className={selectClass} />
      </label>
      <span className="text-footnote text-muted">Mặc định: ngày khám mới nhất trong các tệp HMED ({formatDate(fallback)}).</span>
      <div className="flex justify-end gap-2">
        <Button kind="secondary" className="min-h-9" onClick={() => onApply(null)}>
          Dùng mặc định
        </Button>
        <Button kind="compact" disabled={!value} onClick={() => onApply(value || null)}>
          Áp dụng
        </Button>
      </div>
    </div>
  );
}

export function Hmed({ bridge, result, query, update, showLabels, onShowLabels }: {
  bridge: Bridge;
  result: HmedResult;
  query: HmedQuery;
  update: Update;
  showLabels?: boolean;
  onShowLabels?: (next: boolean) => void;
}) {
  // Chế độ của biểu đồ bắt đầu ARV: ảnh xuất vẽ đúng chế độ đang xem, như HEAD 1.0 chụp biểu đồ đang hiện.
  const [trendMode, setTrendMode] = useState<"quarter" | "year">("quarter");
  const localLabels = useChartLabels(bridge, showLabels === undefined);
  const labelsOn = showLabels ?? localLabels.show;
  const setLabelsOn = onShowLabels ?? localLabels.set;
  const exporting = useExport(bridge);
  const r = result.report;
  const k = r.kpi;
  if (k.total === 0) {
    const note = r.insights[0];
    return (
      <Card>
        <span className="text-headline font-semibold">{note?.title ?? "Không có hồ sơ trong bộ lọc hiện tại"}</span>
        <span className="text-body text-muted">{note?.question}</span>
      </Card>
    );
  }

  const files = hmedExportFiles(r.cutoffDate);
  const stats = [
    {
      k: "Tổng bệnh nhân",
      v: k.total,
      sub: k.uniqueUuids && k.uniqueUuids !== k.total ? `${formatNumber(k.uniqueUuids)} UUID duy nhất (${formatNumber(k.total - k.uniqueUuids)} dòng lặp)` : `${formatNumber(r.byFacility.length)} cơ sở`,
    },
    { k: "Đang quản lý", v: k.managed, sub: `Đang điều trị ${formatNumber(k.active)} · chuyển đến ${formatNumber(k.transferredIn)}` },
    { k: "Bỏ trị / Mất dấu", v: k.lost, sub: `${pct(k.lost, k.total)} · lý do kết thúc ${formatNumber(k.lostByReason)} · quá hẹn ${formatNumber(k.lostByOverdue)}` },
    { k: "Mới điều trị trong kỳ", v: k.newInPeriod, sub: k.newPeriodLabel },
  ];

  return (
    <>
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-footnote text-muted">
            Trạng thái tại ngày chốt {formatDate(r.cutoffDate)} · {result.source.summary}
          </span>
          <ChartLabelsToggle checked={labelsOn} onChange={setLabelsOn} />
        </div>
        <div className="flex flex-wrap items-stretch rounded-card bg-surface px-2 py-5 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          {stats.map((s, i) => (
            <div key={s.k} className={`flex flex-[1_1_150px] flex-col gap-1.5 px-[22px] py-0.5 ${i > 0 ? "border-l border-divider" : ""}`}>
              <span className="text-footnote text-muted">{s.k}</span>
              <span className={big}>{formatNumber(s.v)}</span>
              <span className="text-footnote text-muted">{s.sub}</span>
            </div>
          ))}
          <div className="flex flex-[1_1_230px] items-center gap-4 border-l border-divider px-[22px] py-0.5">
            <Ring part={k.vl12mCount} whole={k.managed} tone="brand" showLabels={labelsOn} label={`Có xét nghiệm tải lượng vi rút trong 12 tháng ${rate(k.vl12mPct)}`} />
            <span className="flex flex-col gap-1">
              <span className="text-footnote text-muted">Có XN TLVR 12 tháng</span>
              <span className={big}>{rate(k.vl12mPct)}</span>
              <span className="text-footnote text-muted">
                {formatNumber(k.vl12mCount)} / {formatNumber(k.managed)} đang quản lý
                {k.vlUndatedManagedCount ? ` (+${formatNumber(k.vlUndatedManagedCount)} không ghi ngày)` : ""}
              </span>
            </span>
          </div>
        </div>
      </section>

      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <FacilityCard report={r} className="min-[1180px]:col-span-7" />
        <StatusCard report={r} className="min-[1180px]:col-span-5" />
        <TrendCard report={r} mode={trendMode} onMode={setTrendMode} showLabels={labelsOn} className="min-[1180px]:col-span-7" />
        <OverdueCard report={r} className="min-[1180px]:col-span-5" />
      </div>

      <RetentionCard report={r} />

      <h2 className="mt-2.5 text-title2 font-semibold">
        Đặc điểm bệnh nhân <span className="text-callout font-medium text-muted">· {formatNumber(k.managed)} đang quản lý</span>
      </h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <PyramidCard report={r} showLabels={labelsOn} className="min-[1180px]:col-span-7" />
        <Card title="Nhóm đối tượng" className="min-[1180px]:col-span-5">
          <BarList rows={r.risk.map((x) => ({ label: x.label, value: x.count }))} aside={(v) => <span className="w-[52px] text-right text-footnote text-muted">{pct(v, k.total)}</span>} />
          <span className="text-footnote text-muted">Trên tổng bệnh nhân trong bộ lọc; một hồ sơ có thể thuộc nhiều nhóm.</span>
        </Card>
      </div>

      <h2 className="mt-2.5 text-title2 font-semibold">Tải lượng vi rút và lao</h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <ViralLoadCard report={r} showLabels={labelsOn} className="min-[1180px]:col-span-7" />
        <TbCard report={r} className="min-[1180px]:col-span-5" />
      </div>

      <h2 className="mt-2.5 text-title2 font-semibold">
        Địa bàn <span className="text-callout font-medium text-muted">· nơi thường trú của bệnh nhân đang quản lý</span>
      </h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <JurisdictionCard report={r} className="min-[1180px]:col-span-5" />
        <HmedMapCard bridge={bridge} map={result.map} managed={k.managed} cutoff={r.cutoffDate} update={update} query={query} className="min-[1180px]:col-span-7" />
      </div>

      <h2 className="mt-2.5 text-title2 font-semibold">Chất lượng dữ liệu HMED</h2>
      <QualityCard report={r} />

      <h2 className="mt-2.5 text-title2 font-semibold">Nhận định</h2>
      <InsightsCard report={r} />

      <section aria-label="Xuất tệp" className="mt-2.5 flex flex-col gap-2.5">
        <h2 className="text-title2 font-semibold">Xuất tệp</h2>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
          {(
            [
              { method: "hmed.exportExcel", label: "Tổng hợp Excel", format: "xlsx", file: files.excel },
              { method: "hmed.exportSlides", label: "Trình chiếu", format: "pptx", file: files.slides },
            ] as const
          ).map((x) => (
            <ExportCard
              key={x.method}
              format={x.format}
              label={x.label}
              fileName={x.file}
              busy={exporting.state.busy === x.method}
              disabled={exporting.state.busy !== null}
              describedBy="hmed-export-status"
              onClick={() =>
                exporting.run(x.method, async () => ({
                  ...query,
                  trendMode,
                  images: await hmedPictures(r, result.map, trendMode, (key) => loadMapShapes(bridge, key)),
                }))
              }
            />
          ))}
        </div>
        <ExportStatus id="hmed-export-status" state={exporting.state} idle="Số liệu tổng hợp, không định danh, theo bộ lọc và ngày chốt đang xem; kèm ảnh các biểu đồ." />
      </section>
    </>
  );
}

/** Thanh chồng trạng thái của một nhóm; chú thích khi trỏ. */
function StatusBar({ statuses, total, width = 100 }: { statuses: Record<string, number>; total: number; width?: number }) {
  return (
    <span className="flex h-2.5 gap-0.5 overflow-hidden rounded-[5px]" style={{ width: `${width}%` }}>
      {HMED_STATUSES.map((s) => {
        const v = statuses[s.label] ?? 0;
        return v > 0 ? (
          <span key={s.label} title={`${s.label}: ${formatNumber(v)} (${pct(v, total)})`} style={{ width: `${(v / total) * 100}%`, background: s.color }} />
        ) : null;
      })}
    </span>
  );
}

function FacilityCard({ report, className }: { report: HmedReport; className: string }) {
  // Tối đa 15 cơ sở, phần còn lại gộp vào "Cơ sở khác", như HEAD 1.0.
  const max = 15;
  const rows = report.byFacility.slice(0, max);
  if (report.byFacility.length > max) {
    const rest = report.byFacility.slice(max);
    const statuses: Record<string, number> = {};
    for (const f of rest) for (const [s, v] of Object.entries(f.statuses)) statuses[s] = (statuses[s] ?? 0) + v;
    rows.push({ facility: `Cơ sở khác (${report.byFacility.length - max})`, total: rest.reduce((n, f) => n + f.total, 0), statuses });
  }
  const top = Math.max(1, ...rows.map((f) => f.total));
  const present = HMED_STATUSES.filter((s) => (report.status6[s.label] ?? 0) > 0);
  return (
    <Card title="Trạng thái điều trị theo cơ sở" aside={<span className="text-footnote text-muted">{formatNumber(report.byFacility.length)} cơ sở</span>} className={className}>
      <div className="flex flex-col gap-3.5">
        {rows.map((f) => (
          <div key={f.facility} className="flex flex-col gap-1.5">
            <span className="flex gap-2.5 text-body">
              <span className="flex-1">{f.facility}</span>
              <b className="font-semibold">{formatNumber(f.total)}</b>
            </span>
            <StatusBar statuses={f.statuses} total={f.total} width={(f.total / top) * 100} />
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {present.map((s) => (
          <Legend key={s.label} color={s.color} label={s.label} />
        ))}
      </div>
    </Card>
  );
}

function StatusCard({ report, className }: { report: HmedReport; className: string }) {
  const total = report.kpi.total;
  return (
    <Card title="Cơ cấu trạng thái" className={className}>
      <StatusBar statuses={report.status6} total={total} />
      <div className="flex flex-col">
        {HMED_STATUSES.filter((s) => (report.status6[s.label] ?? 0) > 0 || HMED_STATUSES.indexOf(s) < 7).map((s) => {
          const v = report.status6[s.label] ?? 0;
          return (
            <span key={s.label} className="flex items-center gap-2.5 border-b border-divider py-2 text-body last:border-b-0">
              <span aria-hidden className="size-2.5 flex-none rounded-[3px]" style={{ background: s.color }} />
              <span className="flex-1">{s.label}</span>
              <b className="font-semibold">{formatNumber(v)}</b>
              <span className="w-[52px] text-right text-footnote text-muted">{pct(v, total)}</span>
            </span>
          );
        })}
      </div>
      <span className="text-footnote text-muted">Các nhóm loại trừ nhau, cộng lại bằng tổng bệnh nhân. Thiếu ngày khám không tính là đang điều trị hay mất dấu.</span>
    </Card>
  );
}

function TrendCard({ report, mode, onMode, showLabels, className }: {
  report: HmedReport;
  mode: "quarter" | "year";
  onMode: (mode: "quarter" | "year") => void;
  showLabels: boolean;
  className: string;
}) {
  const quarters = report.trend.byQuarter.slice(-20);
  const rows =
    mode === "year"
      ? report.trend.byYear.map((y) => ({ label: y.label, full: y.label, bar: y.newCount, line: y.allCount }))
      : quarters.map((q) => ({ label: q.key.replace(/^\d{2}(\d{2})-Q(\d)$/, "Q$2/$1"), full: q.label, bar: q.newCount, line: q.allCount }));
  const full = new Map(rows.map((x) => [x.label, x.full]));
  return (
    <Card
      title="Bắt đầu điều trị ARV"
      className={className}
      aside={
        <Segmented
          label="Theo quý hoặc năm"
          value={mode}
          options={[
            { value: "quarter", label: "Theo quý" },
            { value: "year", label: "Theo năm" },
          ]}
          onChange={onMode}
        />
      }
    >
      {rows.length === 0 ? (
        <span className="text-body text-muted">Không có bệnh nhân có ngày bắt đầu ARV đến ngày chốt.</span>
      ) : (
        <YearChart
          rows={rows}
          showLabels={showLabels}
          label={`Số bệnh nhân bắt đầu ARV ${mode === "year" ? "theo năm" : "theo quý"}`}
          tip={(x) => `${full.get(x.label) ?? x.label}: ${formatNumber(x.bar)} bệnh nhân mới, ${formatNumber(x.line)} tất cả loại bệnh nhân`}
        />
      )}
      <span className="flex flex-wrap gap-4">
        <Legend color="var(--color-s-a)" label="Bệnh nhân mới" />
        <Legend color="var(--color-s-b)" label="Tất cả loại bệnh nhân (gồm chuyển đến, điều trị lại)" line />
      </span>
      {mode === "quarter" && report.trend.byQuarter.length > 20 ? <span className="text-footnote text-muted">20 quý gần nhất đến ngày chốt.</span> : null}
    </Card>
  );
}

function OverdueCard({ report, className }: { report: HmedReport; className: string }) {
  const o = report.overdue;
  const rows = [
    { label: "1–30 ngày", value: o.le30, tone: "brand" as const },
    { label: "31–90 ngày", value: o.d31_90, tone: "warn" as const },
    { label: "Trên 90 ngày", value: o.gt90, tone: "warn" as const },
  ];
  const max = Math.max(1, ...rows.map((x) => x.value));
  return (
    <Card title="Quá hạn tái khám" aside={<span className="text-footnote text-muted">{formatNumber(o.totalOverdue)} bệnh nhân</span>} className={className}>
      <div className="flex flex-col gap-3">
        {rows.map((x) => (
          <div key={x.label} className="flex flex-col gap-1.5">
            <span className="flex items-baseline gap-2.5 text-body">
              <span className="flex-1">{x.label}</span>
              <b className="font-semibold">{formatNumber(x.value)}</b>
              <span className="w-[52px] text-right text-footnote text-muted">{pct(x.value, o.totalOverdue)}</span>
            </span>
            <span aria-hidden className="block h-2 overflow-hidden rounded-[4px] bg-divider">
              <span className={`block h-full rounded-[4px] ${x.tone === "warn" ? "bg-warn" : "bg-brand-soft"}`} style={{ width: `${(x.value / max) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">
        Đúng hẹn hoặc chưa đến hẹn {formatNumber(o.onTime)} · thiếu ngày hẹn {formatNumber(o.noAppt)}. Quá hẹn trên 90 ngày được tính là Bỏ trị / Mất dấu.
      </span>
    </Card>
  );
}

/** Ô tỷ lệ giữ chân: nền đậm dần theo tỷ lệ (concept); chưa đủ thời gian quan sát thì ghi "chưa đủ". */
function RetentionCell({ value }: { value: Retention }) {
  if (value.eligible === 0) return <td className="border-b border-divider px-2 py-2.5 text-right text-muted">chưa đủ</td>;
  const evaluated = value.retained + value.discontinued;
  const alpha = value.rate == null ? 0 : Math.max(0.06, Math.min(0.32, (value.rate - 0.5) * 0.64));
  return (
    <td className="border-b border-divider px-2 py-2.5 text-right">
      <span className="inline-flex flex-col items-end gap-0.5">
        <span className="inline-block min-w-[58px] rounded-[8px] px-2 py-1 text-center font-semibold" style={{ background: `color-mix(in srgb, var(--color-brand) ${(alpha * 100).toFixed(0)}%, transparent)` }}>
          {rate(value.rate)}
        </span>
        <span className="text-caption text-muted">
          {formatNumber(value.retained)}/{formatNumber(evaluated)}
          {value.unknown ? ` · chưa rõ ${formatNumber(value.unknown)}` : ""}
        </span>
      </span>
    </td>
  );
}

function RetentionCard({ report }: { report: HmedReport }) {
  const o = report.retention.overall;
  const head = "border-b border-divider px-2 py-2.5 text-right font-medium";
  const has = o.m6.eligible + o.m12.eligible + o.m24.eligible > 0;
  return (
    <Card title="Giữ chân điều trị theo năm bắt đầu" aside={<span className="text-footnote text-muted">Bệnh nhân mới đủ thời gian quan sát</span>}>
      {!has ? (
        <span className="text-body text-muted">Chưa có bệnh nhân mới đủ 6 tháng quan sát đến ngày chốt.</span>
      ) : (
        <table className="w-full border-separate border-spacing-0 text-body tabular-nums">
          <thead>
            <tr className="text-footnote text-muted">
              <th scope="col" className="border-b border-divider px-2 py-2.5 text-left font-medium">
                Năm bắt đầu ARV
              </th>
              <th scope="col" className={head}>6 tháng</th>
              <th scope="col" className={head}>12 tháng</th>
              <th scope="col" className={head}>24 tháng</th>
            </tr>
          </thead>
          <tbody>
            {report.retention.byCohort.map((c) => (
              <tr key={c.cohort}>
                <th scope="row" className="border-b border-divider px-2 py-2.5 text-left font-medium">
                  {c.cohort}
                </th>
                <RetentionCell value={c.m6} />
                <RetentionCell value={c.m12} />
                <RetentionCell value={c.m24} />
              </tr>
            ))}
            <tr>
              <th scope="row" className="px-2 py-2.5 text-left font-semibold">
                Chung
              </th>
              <RetentionCell value={o.m6} />
              <RetentionCell value={o.m12} />
              <RetentionCell value={o.m24} />
            </tr>
          </tbody>
        </table>
      )}
      <span className="text-footnote text-muted">
        Còn giữ: có lần khám từ mốc trở đi trong đợt đầu, hoặc đợt đầu kết thúc sau mốc; đã dừng: đợt đầu kết thúc trước hoặc đúng mốc. Tỷ lệ = còn giữ ÷ (còn giữ + đã
        dừng); hồ sơ thiếu bằng chứng tái khám là chưa rõ, không tính vào mẫu số.
      </span>
    </Card>
  );
}

function PyramidCard({ report, showLabels, className }: { report: HmedReport; showLabels: boolean; className: string }) {
  const p = report.pyramid;
  const male = p.male.reduce((a, b) => a + b, 0);
  const female = p.female.reduce((a, b) => a + b, 0);
  const rows = p.bands.map((label, i) => ({ label, male: p.male[i] ?? 0, female: p.female[i] ?? 0 }));
  return (
    <Card
      title="Tháp tuổi"
      className={className}
      aside={
        <span className="flex gap-4">
          <Legend color="var(--color-s-a)" label={`Nam ${formatNumber(male)}`} />
          <Legend color="var(--color-s-c)" label={`Nữ ${formatNumber(female)}`} />
        </span>
      }
    >
      <Pyramid rows={rows} showLabels={showLabels} label="Tháp tuổi bệnh nhân đang quản lý" />
      <span className="text-footnote text-muted">
        Tuổi tính theo năm của ngày chốt.
        {p.unknownAge || p.unknownSex ? ` Thiếu tuổi hoặc giới tính ${formatNumber(p.unknownAge + p.unknownSex)} bệnh nhân, không vẽ trên tháp.` : ""}
      </span>
    </Card>
  );
}

function ViralLoadCard({ report, showLabels, className }: { report: HmedReport; showLabels: boolean; className: string }) {
  const k = report.kpi;
  const cell = "border-b border-divider px-2 py-2.5 text-right";
  return (
    <Card title="Xét nghiệm tải lượng vi rút theo năm" className={className}>
      <div className="flex items-center gap-4">
        <Ring part={k.vlSuppressedCount} whole={k.vlInterpretableCount} showLabels={showLabels} label={`Ức chế tải lượng vi rút ${rate(k.vlSuppressedPct)}`} />
        <span className="flex flex-col gap-1">
          <span className="text-footnote text-muted">Ức chế dưới 1.000 bản sao/mL</span>
          <span className="text-title2 font-semibold">{rate(k.vlSuppressedPct)}</span>
          <span className="text-footnote text-muted">
            {k.vlInterpretableCount
              ? `${formatNumber(k.vlSuppressedCount)} / ${formatNumber(k.vlInterpretableCount)} đang quản lý có kết quả đọc được · không phát hiện ${formatNumber(k.vlUndetectedCount)}`
              : "Chưa có kết quả tải lượng vi rút đọc được"}
          </span>
        </span>
      </div>
      {report.vlByYear.length === 0 ? (
        <span className="text-body text-muted">Chưa có kết quả tải lượng vi rút đến ngày chốt.</span>
      ) : (
        <table className="w-full border-separate border-spacing-0 text-body tabular-nums">
          <thead>
            <tr className="text-footnote text-muted">
              <th scope="col" className="border-b border-divider px-2 py-2.5 text-left font-medium">Năm</th>
              <th scope="col" className={`${cell} font-medium`}>Có XN</th>
              <th scope="col" className={`${cell} font-medium`}>Đọc được</th>
              <th scope="col" className={`${cell} font-medium`}>Ức chế</th>
              <th scope="col" className={`${cell} font-medium`}>Tỷ lệ ức chế</th>
              <th scope="col" className={`${cell} font-medium`}>Không phát hiện</th>
            </tr>
          </thead>
          <tbody>
            {report.vlByYear.map((v) => (
              <tr key={v.year}>
                <th scope="row" className="border-b border-divider px-2 py-2.5 text-left font-medium">{v.year}</th>
                <td className={cell}>{formatNumber(v.tested)}</td>
                <td className={cell}>{formatNumber(v.interpretable)}</td>
                <td className={cell}>{formatNumber(v.suppressed)}</td>
                <td className={`${cell} font-semibold`}>{rate(v.supPct)}</td>
                <td className={cell}>{formatNumber(v.undetected)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <span className="text-footnote text-muted">Theo năm của kết quả gần nhất đến ngày chốt, mọi bệnh nhân trong bộ lọc; kết quả không ghi ngày xếp vào “Không rõ năm”.</span>
    </Card>
  );
}

function TbCard({ report, className }: { report: HmedReport; className: string }) {
  const t = report.tb;
  const l = report.ltbi;
  const row = (label: string, v: number, of: number | null) => (
    <span key={label} className="flex items-baseline gap-2.5 border-b border-divider py-2 text-body last:border-b-0">
      <span className="flex-1">{label}</span>
      <b className="font-semibold">{formatNumber(v)}</b>
      <span className="w-[52px] text-right text-footnote text-muted">{of == null ? "" : pct(v, of)}</span>
    </span>
  );
  return (
    <Card title="Lao" className={className}>
      <div className="flex flex-col">
        {row("Bệnh nhân có đợt điều trị", t.withEpisode, null)}
        {row("Được sàng lọc lao", t.screened, t.withEpisode)}
        {row("Điều trị lao", t.treated, t.withEpisode)}
      </div>
      <h3 className="text-callout font-semibold">Điều trị lao tiềm ẩn (TPT)</h3>
      {l.hasData ? (
        <div className="flex flex-col">
          {row("Đang quản lý, chưa mắc lao", l.eligible, null)}
          {row("Điều trị lao tiềm ẩn", l.treated, l.eligible)}
          {row("Hoàn thành TPT", l.completed, l.eligible)}
        </div>
      ) : (
        <span className="text-body text-muted">Tệp HMED đã nạp chưa có thông tin điều trị lao tiềm ẩn (TPT, INH, 3HP).</span>
      )}
    </Card>
  );
}

function JurisdictionCard({ report, className }: { report: HmedReport; className: string }) {
  const j = report.jurisdiction;
  const m = report.kpi.managed;
  const rows = j.byProvince.slice(0, 12);
  const max = Math.max(1, ...rows.map((p) => p.count));
  return (
    <Card title="Tỉnh thường trú" className={className}>
      <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-footnote text-muted">
        <span>
          Tỉnh của cơ sở <b className="font-semibold text-ink">{j.localProvinceLabel}</b>
        </span>
        <span>
          Trong tỉnh <b className="font-semibold text-ink">{formatNumber(j.inProvince)}</b> · {pct(j.inProvince, m)}
        </span>
        <span>
          Ngoại tỉnh <b className="font-semibold text-ink">{formatNumber(j.outProvince)}</b> · {pct(j.outProvince, m)}
        </span>
        {j.unknownProvince ? (
          <span>
            Không rõ <b className="font-semibold text-ink">{formatNumber(j.unknownProvince)}</b> · {pct(j.unknownProvince, m)}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-3">
        {rows.map((p) => (
          <div key={p.normKey || "unknown"} className="flex flex-col gap-1.5">
            <span className="flex items-baseline gap-2.5 text-body">
              <span className="flex-1">
                {p.province}
                {p.isLocal ? <span className="text-footnote text-muted"> · tỉnh của cơ sở</span> : null}
              </span>
              <b className="font-semibold">{formatNumber(p.count)}</b>
              <span className="w-[52px] text-right text-footnote text-muted">{pct(p.count, m)}</span>
            </span>
            <span aria-hidden className="block h-1 overflow-hidden rounded-[2px] bg-divider">
              <span className={`block h-full rounded-[2px] ${!p.normKey ? "bg-muted" : p.isLocal ? "bg-brand" : "bg-brand-soft"}`} style={{ width: `${(p.count / max) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">Tỉnh cũ được quy về 34 tỉnh sau sáp nhập 2025 trước khi so với tỉnh của cơ sở.</span>
    </Card>
  );
}

function HmedMapCard({ bridge, map, managed, cutoff, query, update, className }: {
  bridge: Bridge;
  map: HmedMap | null;
  managed: number;
  cutoff: string;
  query: HmedQuery;
  update: Update;
  className: string;
}) {
  const { shapes, error } = useMapShapes(bridge, map?.shapeKey || null);
  const current = map?.provinces.find((p) => p.key === map.province);
  return (
    <Card
      title="Bản đồ xã"
      className={className}
      aside={
        map && map.provinces.length > 0 ? (
          <PillMenu caption="Tỉnh" value={current?.label ?? ""} set={query.mapProvince !== null} align="right" width={300}>
            {(close) => (
              <ChoiceList
                label="Tỉnh vẽ bản đồ"
                options={map.provinces.map((p) => ({ id: p.key, label: p.label, hint: `${formatNumber(p.count)} BN${p.local ? " · tỉnh của cơ sở" : ""}` }))}
                value={map.province}
                onPick={(id) => {
                  update({ mapProvince: id });
                  close();
                }}
              />
            )}
          </PillMenu>
        ) : null
      }
    >
      {!map ? (
        <span className="text-body text-muted">Không có bệnh nhân đang quản lý có tỉnh thường trú để vẽ bản đồ.</span>
      ) : !map.shapeKey ? (
        <span className="text-body text-muted">Không tìm thấy địa giới của tỉnh đã chọn.</span>
      ) : error ? (
        <span className="text-body text-muted">Không vẽ được bản đồ: {error}</span>
      ) : !shapes ? (
        <div aria-busy className="aspect-[730/610] w-full animate-pulse rounded-[12px] bg-surface-2" />
      ) : (
        <div className="grid gap-5 min-[900px]:grid-cols-[minmax(0,1fr)_200px]">
          <div className="flex min-w-0 flex-col gap-2">
          <MapView
            shapes={shapes}
            fills={shapes.units.map((u) => {
              const n = map.counts[u.code] ?? 0;
              return n > 0 ? BLUES[hmedMapClass(n, map.step)]! : EMPTY;
            })}
            label={`Số bệnh nhân đang quản lý theo xã, ${map.provinceName}`}
            tip={(i) => {
              const u = shapes.units[i]!;
              return (
                <>
                  <b className="font-semibold">{u.name}</b>
                  <br />
                  {formatNumber(map.counts[u.code] ?? 0)} bệnh nhân đang quản lý
                </>
              );
            }}
          />
          {insetNote(shapes) ? <span className="text-footnote text-muted">{insetNote(shapes)}</span> : null}
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-footnote font-semibold text-muted">10 xã nhiều nhất</span>
            {map.top.length === 0 ? <span className="text-footnote text-muted">Chưa xã nào có bệnh nhân.</span> : null}
            {map.top.map((t, i) => (
              <span key={t.name + i} className="flex gap-2 text-footnote">
                <span className="w-4 text-muted">{i + 1}</span>
                <span className="flex-1">{t.name}</span>
                <b className="font-semibold">{formatNumber(t.count)}</b>
              </span>
            ))}
          </div>
        </div>
      )}
      {map && map.shapeKey ? (
        <>
          <MapLegend items={[{ fill: EMPTY, label: "0 BN" }, ...map.legend.map((label, i) => ({ fill: BLUES[i]!, label }))]} />
          <span className="text-footnote text-muted">
            Ngày chốt {formatDate(cutoff)}: đã ghép {formatNumber(map.matched)} bệnh nhân vào {formatNumber(map.communesWithPatients)}/{formatNumber(map.totalCommunes)} xã
            {map.unmatched ? `, ${formatNumber(map.unmatched)} bệnh nhân chưa khớp tên xã trên bản đồ` : ""}. Tổng đang quản lý trong bộ lọc {formatNumber(managed)}.
          </span>
        </>
      ) : null}
    </Card>
  );
}

function QualityCard({ report }: { report: HmedReport }) {
  const q = report.quality;
  // Ngưỡng tô màu theo HEAD 1.0: 0 là tốt; từ ngưỡng (%) trở lên là đỏ, dưới ngưỡng là cam.
  const tone = (count: number, bad: number) => (!count ? "ok" : (q.total ? (count / q.total) * 100 : 0) >= bad ? "bad" : "warn");
  const tiles = [
    { label: "Thiếu năm sinh", count: q.missingBirthYear, sub: `${pct(q.missingBirthYear, q.total)} tổng hồ sơ`, tone: tone(q.missingBirthYear, 2) },
    { label: "Thiếu địa chỉ thường trú", count: q.missingPermanentAddress, sub: `${pct(q.missingPermanentAddress, q.total)} thiếu tỉnh hoặc xã`, tone: tone(q.missingPermanentAddress, 5) },
    { label: "Thiếu địa chỉ tạm trú", count: q.missingCurrentAddress, sub: `${pct(q.missingCurrentAddress, q.total)} thiếu tỉnh hoặc xã`, tone: tone(q.missingCurrentAddress, 15) },
    { label: "Thiếu nhóm đối tượng", count: q.missingRisk, sub: `${pct(q.missingRisk, q.total)} trống hoặc không rõ`, tone: tone(q.missingRisk, 15) },
    { label: "Ngày hẹn trước ngày khám", count: q.appointmentBeforeVisit, sub: `${pct(q.appointmentBeforeVisit, q.total)} lỗi lịch tái khám`, tone: tone(q.appointmentBeforeVisit, 5) },
    { label: "Có ngày kết thúc, thiếu lý do", count: q.endDateNoReason, sub: `${pct(q.endDateNoReason, q.total)} tổng hồ sơ`, tone: tone(q.endDateNoReason, 2) },
    { label: "CMND 9 số cần đổi CCCD", count: q.cmnd9, sub: `${pct(q.cmnd9, q.total)} tổng hồ sơ`, tone: tone(q.cmnd9, 5) },
    { label: "CCCD sai cấu trúc, sai định dạng", count: q.cccdInvalidTotal, sub: `CCCD lỗi ${formatNumber(q.cccdErrors)} · sai định dạng ${formatNumber(q.invalidFormat)}`, tone: tone(q.cccdInvalidTotal, 2) },
  ];
  const extras = [
    ["UUID lặp trong sheet bệnh nhân", `${formatNumber(q.duplicateUuidRows)} dòng`],
    ["Thiếu ngày khám hoặc ngày hẹn (có đợt điều trị)", formatNumber(q.missingVisitOrAppointment)],
    ["ARV trước ngày XNKĐ", formatNumber(q.arvBeforeDiagnosis)],
    ["Ngày kết thúc trước ngày bắt đầu đợt", formatNumber(q.episodeEndBeforeStart)],
    ["Thiếu CMND/CCCD", `${formatNumber(q.missingId)} · ${pct(q.missingId, q.total)}`],
  ];
  return (
    <Card>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-3">
        {tiles.map((t) => (
          <div
            key={t.label}
            className={`flex flex-col gap-1 rounded-[14px] px-4 py-3.5 ${t.tone === "bad" ? "bg-alarm-wash" : t.tone === "warn" ? "bg-warn-wash" : "bg-surface-2"}`}
          >
            <span className="text-footnote text-muted">{t.label}</span>
            <span className={`text-title2 font-semibold ${t.tone === "bad" ? "text-alarm" : t.tone === "warn" ? "text-warn" : "text-ok"}`}>{formatNumber(t.count)}</span>
            <span className="text-caption text-muted">{t.sub}</span>
          </div>
        ))}
      </div>
      <dl className="grid gap-x-6 gap-y-0 min-[900px]:grid-cols-2">
        {extras.map(([label, value]) => (
          <div key={label} className="flex gap-3 border-b border-divider py-2 text-body">
            <dt className="flex-1 text-muted">{label}</dt>
            <dd className="font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <span className="text-footnote text-muted">Tính trên {formatNumber(q.total)} hồ sơ trong bộ lọc; không hiện thông tin định danh hay mã bệnh án.</span>
    </Card>
  );
}

function InsightsCard({ report }: { report: HmedReport }) {
  return (
    <Card>
      <div className="flex flex-col">
        {report.insights.map((it) => (
          <div key={it.title} className="flex gap-3.5 border-b border-divider py-3.5 first:pt-0 last:border-b-0 last:pb-0">
            <span
              aria-hidden
              className={`mt-1.5 size-2.5 flex-none rounded-pill ${
                it.level === "high" ? "bg-alarm shadow-[0_0_0_4px_var(--color-alarm-wash)]" : it.level === "warn" ? "bg-warn shadow-[0_0_0_4px_var(--color-warn-wash)]" : "bg-brand-soft"
              }`}
            />
            <dl className="flex flex-1 flex-col gap-1.5 text-body">
              <dt className="text-callout font-semibold">
                {it.title}
                <span className="sr-only">{it.level === "high" ? " (mức cao)" : it.level === "warn" ? " (cần lưu ý)" : ""}</span>
              </dt>
              <dd className="leading-relaxed">
                <span className="mr-2 text-footnote font-semibold text-muted">Dữ kiện</span>
                {it.fact}
              </dd>
              <dd className="leading-relaxed">
                <span className="mr-2 text-footnote font-semibold text-muted">Câu hỏi rà soát</span>
                {it.question}
              </dd>
            </dl>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">Dữ kiện tính từ số liệu đang lọc kèm câu hỏi gợi ý rà soát; không suy đoán nguyên nhân.</span>
    </Card>
  );
}
