// Màn Tình hình dịch (concept đã duyệt 12/12/2026; đủ biểu đồ của HEAD 1.0 theo concept TinhHinhDichDayDu.html duyệt 15/12/2026):
// chỉ số chính, bản đồ theo xã, xếp hạng, ca mới và tử vong theo năm (hoặc theo tháng), tình hình chung (so với khu vực và cả
// nước, khu vực tỉnh cũ, hai năm cuối kỳ, xu hướng theo đối tượng), ca mới phát hiện (trong kỳ hoặc theo năm, xu hướng tại các
// địa bàn trọng điểm), người nhiễm còn sống, tử vong. Số của các biểu đồ theo đặc tả của C# (cùng số với tệp xuất).
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { BarList, Columns, Donut, Legend, Pyramid, Ring, YearChart } from "../../ui/charts";
import { ChartLabelsToggle, useChartLabels } from "../../ui/chartLabels";
import { Button, Card, Segmented, StatStrip } from "../../ui/controls";
import { catColor, ComboChart, GroupedColumns, PairColumns, seqColor, ShareColumns, SplitBars, TrendRows } from "../../ui/trendCharts";
import {
  cleanPopulationInput,
  decimal,
  missingColumnsNote,
  NO_DATA_LABEL,
  percent,
  signedPercent,
  type AnalysisQuery,
  type AnalysisResult,
  type Cascade,
  type Count,
  type EpiChart,
  type EpiChartId,
  type KpiFieldAvailability,
  type PlaceRow,
} from "../../work/analysis";
import { cascadeNeeds, cascadeText, enoughToCompare, leading, leadingText } from "../../work/conclusion";
import { formatNumber, type TierSelection } from "../../work/work";
import type { ChartExportId } from "../../work/reports";
import { ChartExcelButton, ChartExportToast, useChartExport } from "./ChartExcelButton";
import { CompareCard } from "./CompareCard";
import { MovementCard } from "./MovementCard";
import { EpiMapCard, EpiMapTopCard, type MapDrill } from "./MapCards";
import { SectionNav, type NavSection } from "./SectionNav";
import type { MapStyle, MapStyleKey, MapStyles } from "../../work/mapStyle";
import { DEFAULT_MAP_LAYER, type MapLayer } from "../../work/communeMap";

type Props = {
  bridge: Bridge;
  result: AnalysisResult;
  tier: TierSelection;
  query: AnalysisQuery;
  update: (change: Partial<AnalysisQuery>) => void;
  /** Chạy lại phân tích với cùng truy vấn (sau khi lưu số khu vực, cả nước). */
  refresh: () => void;
  /** Chỉ số đang vẽ trên bản đồ (giữ ở AppShell). */
  metric: string;
  onMetric: (id: string) => void;
  /** Hiện nhãn số liệu trên biểu đồ (tùy chọn để không gãy caller cũ; mặc định tự đọc prefs ui.chartLabels). */
  showLabels?: boolean;
  onShowLabels?: (next: boolean) => void;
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

/** Mục lục ghim: các phần theo đúng thứ tự trên trang. */
const SECTIONS: readonly NavSection[] = [
  { id: "epi-tong-quan", label: "Tổng quan" },
  { id: "epi-ban-do", label: "Bản đồ" },
  { id: "epi-dien-bien", label: "Diễn biến" },
  { id: "epi-so-sanh", label: "So sánh" },
  { id: "epi-ca-moi", label: "Ca mới" },
  { id: "epi-con-song", label: "Còn sống" },
  { id: "epi-tu-vong", label: "Tử vong" },
];

const COL7 = "min-[1180px]:col-span-7";
const COL5 = "min-[1180px]:col-span-5";
const COL4 = "min-[1180px]:col-span-4";
const COL6 = "min-[1180px]:col-span-6";
const COL12 = "min-[1180px]:col-span-12";

function MissingKpi({ field }: { field: KpiFieldAvailability }) {
  return (
    <>
      <span className="text-[20px] leading-[1.3] font-medium text-muted">{NO_DATA_LABEL}</span>
      <span className="text-footnote text-muted">{missingColumnsNote(field)}</span>
    </>
  );
}

function PopulationTile({ bridge, result, xa, refresh }: { bridge: Bridge; result: AnalysisResult; xa: boolean; refresh: () => void }) {
  const e = result.epi;
  const av = e.availability;
  const meta = e.populationInfo ?? {
    key: e.population?.key ?? "",
    default: e.population?.default ?? e.population?.value ?? 0,
    value: e.population?.value ?? 0,
    overridden: Boolean(e.population?.overridden),
    missing: e.population?.missing ?? [],
    subProvince: xa,
  };
  return (
    <div className="flex flex-[2_1_320px] flex-col gap-1 px-[22px] py-0.5">
      <span className="text-footnote text-muted">Tỷ lệ nhiễm HIV / 100.000 dân</span>
      {!av.population.available ? (
        <MissingKpi field={av.population} />
      ) : (
        <>
          {e.population ? (
            <>
              <span className="text-[28px] leading-[1.15] font-light tracking-[-0.01em] tabular-nums">
                {decimal(e.population.perHundredK)} <span className="text-body font-normal text-muted">/ 100.000 dân</span>
              </span>
              <span className="text-footnote text-muted">
                {formatNumber(e.alive)} còn sống / {formatNumber(e.population.value)} dân ·{" "}
                {meta.overridden ? "dân số nhập tay" : "dân số TB 2025 (Cục Thống kê)"}
              </span>
            </>
          ) : (
            <>
              <span className="text-[28px] leading-[1.15] font-light text-muted">—</span>
              <span className="text-footnote text-muted">
                {meta.subProvince || xa
                  ? "Chưa có dân số cho phạm vi này — nhập dân số để tính tỷ lệ"
                  : meta.missing.length > 0
                    ? `Chưa có dân số mặc định (${meta.missing.join(", ")}) — nhập dân số để tính`
                    : "Chưa có dân số mặc định — nhập dân số để tính"}
              </span>
            </>
          )}
          <ScopeInput bridge={bridge} refresh={refresh} meta={meta} />
        </>
      )}
    </div>
  );
}

export function Epidemic({
  bridge,
  result,
  tier,
  query,
  update,
  refresh,
  metric,
  onMetric,
  showLabels,
  onShowLabels,
  layer = DEFAULT_MAP_LAYER,
  onLayer = () => {},
  drill,
  styles,
  onStyle,
  canCopyImage,
}: Props) {
  const e = result.epi;
  const av = e.availability;
  const single = result.period.y1 === result.period.y2;
  const [preferredView, setYearView] = useState<"years" | "months">("years");
  const yearView = single ? "months" : preferredView;
  const [newView, setNewView] = useState<"period" | "years">("period");
  const localLabels = useChartLabels(bridge, showLabels === undefined);
  const labelsOn = showLabels ?? localLabels.show;
  const setLabelsOn = onShowLabels ?? localLabels.set;
  const chartExport = useChartExport(bridge);
  const excel = (id: ChartExportId) => (
    <ChartExcelButton
      chartId={id}
      busy={chartExport.state.busy === id}
      disabled={chartExport.state.busy !== null}
      onClick={() => chartExport.exportChart(id, query)}
    />
  );
  const chart = (id: EpiChartId): EpiChart | undefined => e.charts[id];
  const xa = tier.id === "XA";
  // Ít ca thì không so theo nhóm: ẩn thẻ, không để khung gần như trống (thường gặp ở tuyến Xã).
  const movement = e.movement && av.periodNew.available && enoughToCompare(e.movement) ? e.movement : null;
  const byProvince = tier.id === "VIEN" || tier.id === "TW";
  const stats: { k: string; v: number; sub: string; avail: KpiFieldAvailability }[] = [
    { k: "Lũy tích", v: e.total, sub: e.firstYear ? `từ ${e.firstYear}` : "", avail: av.total },
    {
      k: "Còn sống",
      v: e.alive,
      sub: av.total.available ? `${percent(e.alive, e.total)} lũy tích` : "",
      avail: av.alive,
    },
    {
      k: "Tử vong",
      v: e.dead,
      sub: av.ratio.available ? `tỷ số còn sống ${e.ratio}` : missingColumnsNote(av.ratio),
      avail: av.dead,
    },
    {
      k: "Ca mới trong kỳ",
      v: e.periodNew,
      sub: e.change ? `${signedPercent(e.change.percent)} so với ${e.change.previous}` : result.period.label,
      avail: av.periodNew,
    },
  ];
  const trend = chart("trend");
  const monthly = chart("monthlyPeriod");
  const yearChartId: ChartExportId = yearView === "months" && monthly ? "monthlyPeriod" : "trend";

  return (
    <>
      <SectionNav sections={SECTIONS}>
        <ChartLabelsToggle checked={labelsOn} onChange={setLabelsOn} />
      </SectionNav>
      <section id="epi-tong-quan" aria-label="Tổng quan" className="flex flex-col gap-3">
        <StatStrip>
          {stats.map((s) => (
            <div key={s.k} className="flex flex-[1_1_150px] flex-col gap-1.5 px-[22px] py-0.5 @max-[850px]:flex-[1_1_130px] @max-[850px]:pr-2 @max-[850px]:not-first:pl-3.5">
              <span className="text-footnote text-muted">{s.k}</span>
              {s.avail.available ? (
                <>
                  <span className="text-[34px] leading-[1.1] font-light tracking-[-0.01em] tabular-nums">{formatNumber(s.v)}</span>
                  <span className="text-footnote text-muted">{s.sub}</span>
                </>
              ) : (
                <MissingKpi field={s.avail} />
              )}
            </div>
          ))}
          <div className={`flex flex-[1_1_220px] gap-4 px-[22px] py-0.5 @max-[850px]:flex-[1_1_144px] @max-[850px]:pr-2 @max-[850px]:pl-3.5 ${av.onArt.available ? "items-center" : "items-start"}`}>
            {av.onArt.available ? (
              <>
                {/* Dải hẹp: bỏ vòng (cùng số với chữ bên cạnh) để năm chỉ số nằm trên một hàng. */}
                <span className="@max-[850px]:hidden">
                  <Ring part={e.onArt} whole={e.alive} showLabels={labelsOn} label={`Đang điều trị ARV ${percent(e.onArt, e.alive)}`} />
                </span>
                <span className="flex flex-col gap-1.5">
                  <span className="text-footnote text-muted">Đang điều trị ARV</span>
                  <span className="text-[34px] leading-[1.1] font-light tracking-[-0.01em] tabular-nums">{percent(e.onArt, e.alive)}</span>
                  <span className="text-footnote text-muted">
                    {formatNumber(e.onArt)} / {formatNumber(e.alive)} còn sống
                  </span>
                </span>
              </>
            ) : (
              <span className="flex flex-col gap-1.5">
                <span className="text-footnote text-muted">Đang điều trị ARV</span>
                <MissingKpi field={av.onArt} />
              </span>
            )}
          </div>
        </StatStrip>
        <StatStrip className="py-4">
          <PopulationTile key={result.epi.populationInfo?.key} bridge={bridge} result={result} xa={xa} refresh={refresh} />
          <div className="flex flex-[1_1_190px] flex-col gap-1 px-[22px] py-0.5">
            <span className="text-footnote text-muted">Số xã/phường</span>
            {av.places.available ? (
              <>
                <span className="text-[28px] leading-[1.15] font-light tracking-[-0.01em] tabular-nums">{formatNumber(e.communeCount)}</span>
                <span className="text-footnote text-muted">địa bàn có ca nhiễm</span>
              </>
            ) : (
              <MissingKpi field={av.places} />
            )}
          </div>
          <div className="flex flex-[1_1_220px] flex-col gap-1 px-[22px] py-0.5">
            <span className="text-footnote text-muted">Chưa xác định địa bàn</span>
            {av.places.available ? (
              <>
                <span className={`text-[28px] leading-[1.15] font-light tracking-[-0.01em] tabular-nums ${e.unmapped > 0 ? "text-warn" : ""}`}>
                  {formatNumber(e.unmapped)}
                </span>
                <span className="text-footnote text-muted">
                  {e.unmapped > 0
                    ? `${av.total.available ? `${percent(e.unmapped, e.total)} lũy tích · ` : ""}thiếu xã hoặc chưa mapping`
                    : "không có hồ sơ thiếu địa bàn"}
                </span>
              </>
            ) : (
              <MissingKpi field={av.places} />
            )}
          </div>
        </StatStrip>
        {e.notes ? <span className="text-footnote text-muted">{e.notes}</span> : null}
      </section>

      {!xa && e.cascade && (
        <Card title="Chuỗi 95-95-95" aside={excel("cascade")}>
          <CascadeCard key={e.cascade.key} data={e.cascade} bridge={bridge} refresh={refresh} labels={labelsOn} />
        </Card>
      )}

      <div id="epi-ban-do" className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <EpiMapCard
          bridge={bridge}
          result={result}
          query={query}
          update={update}
          canFilter={!xa}
          metricId={metric}
          onMetric={onMetric}
          exporter={chartExport}
          layer={layer}
          onLayer={onLayer}
          drill={drill}
          styles={styles}
          onStyle={onStyle}
          canCopyImage={canCopyImage}
          className={COL7}
        />
        {xa ? (
          <BenchCard result={result} tier={tier} />
        ) : byProvince ? (
          <RankCard rows={e.provinces} title="Tỉnh/TP nhiều ca còn sống" whole={e.alive} empty="Chưa xác định được tỉnh của hồ sơ." />
        ) : (
          <RankCard rows={e.communes} title="Xã, phường nhiều ca còn sống" whole={e.alive} empty="Chưa xác định được xã, phường của hồ sơ." />
        )}
        <Card
          id="epi-dien-bien"
          title="Ca mới phát hiện và tử vong"
          className={COL7}
          aside={
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!single && <Segmented
                label="Cách xem"
                value={yearView}
                options={[
                  { value: "years", label: "Theo năm" },
                  { value: "months", label: "Theo tháng" },
                ]}
                onChange={setYearView}
              />}
              {excel(yearChartId)}
            </div>
          }
        >
          <span className="flex flex-wrap gap-x-4 gap-y-1.5">
            <Legend color="var(--color-s-c)" edge="var(--color-s-a)" label="Ca mới" />
            <Legend color="var(--color-s-b)" label="Tử vong" line />
            {yearView === "years" && trend ? <Legend color="var(--color-s-d)" label="Tử vong / ca mới (%, trục phải)" line /> : null}
          </span>
          {yearView === "years" || !monthly ? (
            <>
              <YearChart
                rows={e.years.map((y) => ({ label: y.label, bar: y.newCases, line: y.deaths }))}
                rate={trend?.series[2]?.data}
                showLabels={labelsOn}
                label={`Biểu đồ ca mới phát hiện và tử vong ${result.period.label}`}
              />
              <span className="text-footnote text-muted">{result.period.comparisonLabel}</span>
            </>
          ) : (
            <>
              <YearChart
                rows={monthly.labels.map((l, i) => ({ label: l, bar: monthly.series[0]?.data[i] ?? 0, line: monthly.series[1]?.data[i] ?? 0 }))}
                short={(l) => l.replace("Tháng ", "T")}
                showLabels={labelsOn}
                label={`Biểu đồ ca mới phát hiện và tử vong theo tháng, ${monthly.note}`}
              />
              <span className="text-footnote text-muted">
                {monthly.note} · ca mới {av.periodNew.available ? formatNumber(e.periodNew) : NO_DATA_LABEL}, tử vong{" "}
                {av.periodDeaths.available ? formatNumber(e.periodDeaths) : NO_DATA_LABEL}
              </span>
            </>
          )}
        </Card>
        <EpiMapTopCard bridge={bridge} result={result} metricId={metric} layer={layer} className={COL5} />
      </div>

      <h2 id="epi-so-sanh" className="mt-2.5 text-title2 font-semibold">Tình hình chung</h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        {!xa ? <CompareCard bridge={bridge} compare={e.compare} lifeCutoff={result.lifeCutoff} onSaved={refresh} excel={excel("kvpnChart")} className={COL5} /> : null}
        <ChartCard spec={chart("regionChart")} excel={excel("regionChart")} className={COL7}>
          {(c) => (
            <SplitBars
              names={["Còn sống", "Tử vong"]}
              rows={c.labels.map((label, i) => ({ label, a: c.series[1]?.data[i] ?? 0, b: c.series[2]?.data[i] ?? 0 }))}
            />
          )}
        </ChartCard>
        <ChartCard spec={chart("periodCompare")} title="Hai năm cuối kỳ" excel={excel("periodCompare")} className={COL5}>
          {(c) => (
            <PairColumns
              groups={c.labels.map((l) => (l === "Số HIV mới phát hiện" ? "Ca mới phát hiện" : l))}
              series={c.series.map((s) => ({ name: s.name, data: s.data.map((v) => v ?? 0), ...(s.labels ? { labels: s.labels } : {}) }))}
              showLabels={labelsOn}
              label={c.title}
            />
          )}
        </ChartCard>
        {movement ? (
          <MovementCard data={movement} note={result.period.comparisonLabel} excel={excel("newMovement")} className={xa ? COL12 : COL7} />
        ) : null}
        <ChartCard spec={chart("riskTrend")} showLabels={labelsOn} title="Xu hướng ca mới theo nhóm đối tượng" excel={excel("riskTrend")} className={xa || movement ? COL12 : COL7}>
          {(c) => (
            <ComboChart
              width={xa || movement ? 980 : 620}
              labels={c.labels}
              bars={{ name: "Tổng số ca mới", data: (c.series[0]?.data ?? []).map((v) => v ?? 0) }}
              lines={c.series.slice(1).map((s, i) => ({ name: s.name, data: s.data, color: LINE_COLORS[i % LINE_COLORS.length]! }))}
              showLabels={labelsOn}
              label={c.title}
            />
          )}
        </ChartCard>
      </div>

      <div id="epi-ca-moi" className="mt-2.5 flex flex-wrap items-center gap-3">
        <h2 className="flex-1 text-title2 font-semibold">
          Ca mới phát hiện{" "}
          <span className="text-callout font-medium text-muted">
            · {av.periodNew.available ? `${formatNumber(e.periodNew)} ca trong kỳ` : NO_DATA_LABEL}
          </span>
        </h2>
        <Segmented
          label="Cách xem ca mới"
          value={newView}
          options={[
            { value: "period", label: "Trong kỳ" },
            { value: "years", label: single ? "Theo tháng" : "Theo năm" },
          ]}
          onChange={setNewView}
        />
      </div>
      {newView === "period" ? (
        !av.periodNew.available ? (
          <Card>
            <span className="text-body text-muted">
              {NO_DATA_LABEL} ({missingColumnsNote(av.periodNew)}).
            </span>
          </Card>
        ) : e.periodNew === 0 ? (
          <Card>
            <span className="text-body text-muted">Không có ca mới phát hiện trong kỳ {result.period.label}.</span>
          </Card>
        ) : (
          <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
            <Card title="Giới tính" className={COL6} aside={excel("newSexPeriod")}>
              <Conclusion rows={e.newSex} />
              <Donut
                rows={e.newSex}
                total={e.periodNew}
                sublabel="ca mới"
                colors={{ Nam: "var(--color-s-a)", Nữ: "var(--color-s-c)" }}
                showLabels={labelsOn}
                label="Ca mới theo giới tính"
              />
            </Card>
            <Card title="Nhóm tuổi" className={COL6} aside={excel("newAgePeriod")}>
              <Conclusion rows={e.newAge} prefix="Nhóm " />
              <Columns rows={e.newAge} highlight={leading(e.newAge)?.label} showLabels={labelsOn} label="Ca mới theo nhóm tuổi" />
            </Card>
            <Card title="Đường lây" className={COL6} aside={excel("newRoutePeriod")}>
              <Conclusion rows={e.newRoute} />
              <Donut
                rows={e.newRoute}
                total={e.periodNew}
                sublabel="ca mới"
                colors={{
                  "Tình dục": "var(--color-s-a)",
                  "Đường máu": "var(--color-s-c)",
                  "Mẹ truyền sang con": "var(--color-s-b)",
                }}
                showLabels={labelsOn}
                label="Ca mới theo đường lây"
              />
            </Card>
            <Card title="Nhóm đối tượng" className={COL6} aside={excel("riskChart")}>
              <Conclusion rows={e.newRisk} />
              <BarList rows={top(e.newRisk, 5)} highlight={leading(e.newRisk)?.label} />
            </Card>
          </div>
        )
      ) : (
        <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
          <ShareCard spec={chart("sexNew")} title="Giới tính" colors={["var(--color-s-a)", "var(--color-s-c)"]} showLabels={labelsOn} excel={excel("sexNew")} />
          <ShareCard spec={chart("ageChart")} title="Nhóm tuổi" ordered showLabels={labelsOn} excel={excel("ageChart")} />
          <ShareCard spec={chart("routeChart")} title="Đường lây" showLabels={labelsOn} excel={excel("routeChart")} />
          <ShareCard spec={byGroup(chart("riskTrend2"))} title="Nhóm đối tượng" showLabels={labelsOn} excel={excel("riskTrend2")} />
        </div>
      )}
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <ChartCard spec={chart("communeTrend")} showLabels={labelsOn} excel={excel("communeTrend")} className={COL12}>
          {(c) => {
            const series = c.series.map((s) => ({ name: s.name, data: s.data.map((v) => v ?? 0) }));
            return c.labels.length <= 8 ? (
              <GroupedColumns labels={c.labels} series={series} showLabels={labelsOn} label={c.title} />
            ) : (
              <TrendRows labels={c.labels} series={series} label={c.title} />
            );
          }}
        </ChartCard>
      </div>

      <h2 id="epi-con-song" className="mt-2.5 text-title2 font-semibold">
        Người nhiễm còn sống <span className="text-callout font-medium text-muted">· tính đến ngày chốt</span>
      </h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <Card
          title="Tháp tuổi"
          className={COL4}
          aside={
            <div className="flex flex-wrap items-center justify-end gap-3">
              <span className="flex gap-4">
                <Legend color="var(--color-s-a)" label="Nam" />
                <Legend color="var(--color-s-c)" label="Nữ" />
              </span>
              {excel("aliveAgeSex")}
            </div>
          }
        >
          <Pyramid rows={e.pyramid} showLabels={labelsOn} label="Tháp tuổi người nhiễm còn sống" />
          <Unknown pyramid={e.pyramid} />
        </Card>
        <ChartCard spec={chart("aliveRisk")} title="Nhóm đối tượng" excel={excel("aliveRisk")} className={COL4}>
          {(c) => <ExpandList rows={rowsOf(c)} whole={e.alive} />}
        </ChartCard>
        <Card title="Dân tộc" className={COL4} aside={excel("aliveEthnicity")}>
          <ExpandList rows={e.ethnicity} whole={e.alive} initial={5} most={12} />
        </Card>
      </div>

      <h2 id="epi-tu-vong" className="mt-2.5 text-title2 font-semibold">
        Tử vong{" "}
        <span className="text-callout font-medium text-muted">
          · {av.dead.available ? `${formatNumber(e.dead)} ca` : NO_DATA_LABEL}
        </span>
      </h2>
      <div className="grid gap-[18px] min-[1180px]:grid-cols-12">
        <ShareCard spec={chart("deadAge")} title="Nhóm tuổi" ordered showLabels={labelsOn} excel={excel("deadAge")} className={COL4} foot="Tỷ trọng theo năm tử vong" />
        <ChartCard spec={chart("deadRisk")} title="Nhóm đối tượng" excel={excel("deadRisk")} className={COL4}>
          {(c) => <ExpandList rows={rowsOf(c)} whole={e.dead} tone="death" />}
        </ChartCard>
        <ChartCard spec={chart("deadCause")} title="Nguyên nhân tử vong" excel={excel("deadCause")} className={COL4}>
          {(c) => <ExpandList rows={rowsOf(c)} whole={e.dead} tone="death" />}
        </ChartCard>
      </div>
      <ChartExportToast state={chartExport.state} onDismiss={chartExport.dismiss} />
    </>
  );
}

const LINE_COLORS = ["var(--color-s-b)", "var(--color-s-a)", "var(--color-s-d)"];

/** Câu kết luận dưới tên thẻ; không đủ cơ sở thì không hiện gì. */
function Conclusion({ rows, prefix = "" }: { rows: Count[]; prefix?: string }) {
  const l = leading(rows);
  if (!l) return null;
  return (
    <p data-conclusion className="-mt-2.5 text-body">
      <b className="font-semibold">{prefix + l.label}</b> {leadingText(l, decimal(l.share * 100) + "%")}
    </p>
  );
}

/** N nhóm lớn nhất, phần còn lại gộp vào "Còn lại". */
function top(rows: Count[], n: number): Count[] {
  if (rows.length <= n) return rows;
  const sorted = [...rows].sort((a, b) => b.value - a.value);
  const rest = sorted.slice(n - 1).reduce((s, r) => s + r.value, 0);
  return [...sorted.slice(0, n - 1), { label: "Còn lại", value: rest }];
}

const rowsOf = (c: EpiChart): Count[] => c.labels.map((label, i) => ({ label, value: c.series[0]?.data[i] ?? 0 }));
const hasNumbers = (c: EpiChart) => c.series.some((s) => s.data.some((v) => (v ?? 0) > 0));

/** riskTrend2 (nhóm × năm) thành dạng của các biểu đồ tỷ trọng (năm × nhóm). */
function byGroup(c: EpiChart | undefined): EpiChart | undefined {
  if (!c || c.kind === "area") return c;
  return {
    ...c,
    labels: c.series.map((s) => s.name),
    series: c.labels.map((g, k) => ({ name: g, data: c.series.map((s) => s.data[k] ?? 0) })),
  };
}

/**
 * Thẻ của một biểu đồ theo đặc tả: tiêu đề theo tuyến (hoặc tiêu đề ngắn), ghi chú kỳ; không có số thì báo, kèm lời của
 * đặc tả (ví dụ tệp không có cột nguyên nhân tử vong).
 */
function ChartCard({ spec, showLabels = true, title, className = COL6, children, foot, excel }: {
  spec: EpiChart | undefined;
  title?: string;
  showLabels?: boolean;
  className?: string;
  children: (c: EpiChart) => ReactNode;
  foot?: string;
  excel?: ReactNode;
}) {
  if (!spec) return null;
  const ok = spec.labels.length > 0 && hasNumbers(spec);
  const note = [ok && !spec.kind ? foot : undefined, spec.note, spec.warning].filter(Boolean).join(" · ");
  return (
    <Card title={spec.kind ? spec.title : title ?? spec.title} aside={excel} className={className}>
      {ok ? spec.kind === "area" ? <MonthlyArea spec={spec} showLabels={showLabels} />
        : spec.kind === "hbar" ? <BarList rows={spec.labels.map((label, i) => ({ label, value: spec.series[0]?.data[i] ?? 0 }))} />
        : children(spec) : <span className="text-body text-muted">{spec.empty || "Không có số liệu."}</span>}
      {note ? <span className="text-footnote text-muted">{note}</span> : null}
    </Card>
  );
}

/** Tỷ trọng (%) từng nhóm theo năm: đặc tả có mỗi dãy là một nhóm, mỗi nhãn là một năm. */
function ShareCard({ spec, title, colors, ordered, className = COL6, foot, excel, showLabels = true }: {
  spec: EpiChart | undefined;
  title: string;
  colors?: string[];
  ordered?: boolean;
  className?: string;
  foot?: string;
  excel?: ReactNode;
  showLabels?: boolean;
}) {
  return (
    <ChartCard spec={spec} showLabels={showLabels} title={title} className={className} excel={excel} {...(foot ? { foot } : {})}>
      {(c) => {
        const groups = c.series.map((s) => ({ name: s.name, values: s.data.map((v) => v ?? 0) }));
        const palette = colors ?? groups.map((_, i) => (ordered ? seqColor(i, groups.length) : catColor(i)));
        // Rộng của khung vẽ gần với rộng thật của thẻ để chữ trên cột không quá nhỏ.
        const width = className === COL4 ? 340 : 520;
        return <ShareColumns width={width} labels={c.labels} groups={groups} colors={palette} showLabels={showLabels} label={`${c.title} (tỷ trọng theo năm)`} />;
      }}
    </ChartCard>
  );
}

/** Danh sách thanh với tỷ lệ, hiện vài dòng đầu và nút xem thêm (most: số dòng tối đa khi mở, như HEAD 1.0). */
function ExpandList({ rows, whole, initial = 6, most, tone }: { rows: Count[]; whole: number; initial?: number; most?: number; tone?: "death" }) {
  const [all, setAll] = useState(false);
  const limit = Math.min(most ?? rows.length, rows.length);
  const shown = rows.slice(0, all ? limit : initial);
  return (
    <>
      <BarList
        rows={shown}
        {...(tone ? { tone } : {})}
        aside={(v) => <span className="w-[52px] text-right text-footnote text-muted">{percent(v, whole)}</span>}
      />
      {limit > initial ? (
        <Button kind="link" className="self-start" onClick={() => setAll((v) => !v)}>
          {all ? "Thu gọn" : `Xem ${formatNumber(limit)} nhóm`}
        </Button>
      ) : null}
    </>
  );
}

function Unknown({ pyramid }: { pyramid: { label: string; unknown: number }[] }) {
  const n = pyramid.reduce((s, r) => s + r.unknown, 0);
  return n > 0 ? <span className="text-footnote text-muted">{formatNumber(n)} người không rõ giới tính, không vẽ trên tháp.</span> : null;
}

function RankCard({ rows: all, title, whole, empty }: { rows: PlaceRow[]; title: string; whole: number; empty: string }) {
  const [order, setOrder] = useState<"high" | "low">("high");
  const many = new Set(all.map((c) => c.province).filter(Boolean)).size > 1;
  const rows = [...all].sort((a, b) => (order === "high" ? b.alive - a.alive : a.alive - b.alive)).slice(0, 8);
  const max = Math.max(1, ...all.map((c) => c.alive));
  return (
    <Card
      title={title}
      className={COL5}
      aside={
        <Segmented
          label="Thứ tự"
          value={order}
          options={[
            { value: "high", label: "Cao nhất" },
            { value: "low", label: "Thấp nhất" },
          ]}
          onChange={setOrder}
        />
      }
    >
      {rows.length === 0 ? <span className="text-body text-muted">{empty}</span> : null}
      <div className="flex flex-col">
        {rows.map((c, i) => (
          <div key={c.key} className="flex flex-col gap-[7px] border-b border-divider py-2.5 last:border-b-0">
            <span className="flex items-baseline gap-2.5">
              <span className="w-[18px] text-footnote text-muted">{i + 1}</span>
              <span className="flex-1 text-callout">
                {c.name}
                {many ? <span className="text-footnote text-muted"> · {c.province}</span> : null}
              </span>
              <span className="text-callout font-semibold">{formatNumber(c.alive)}</span>
              <span className="w-[58px] text-right text-footnote text-muted">{percent(c.alive, whole)}</span>
            </span>
            <span aria-hidden className="ml-7 block h-1 overflow-hidden rounded-[2px] bg-divider">
              <span className="block h-full rounded-[2px] bg-brand" style={{ width: `${(c.alive / max) * 100}%` }} />
            </span>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">Cột phải: tỷ lệ trong số người nhiễm còn sống của địa bàn</span>
    </Card>
  );
}

function BenchCard({ result, tier }: { result: AnalysisResult; tier: TierSelection }) {
  const e = result.epi;
  const rows = [
    { name: tier.area.communeName ?? tier.areaLabel, alive: e.alive, dead: e.dead, own: true },
    ...(e.bench ? [{ name: e.bench.label, alive: e.bench.alive, dead: e.bench.dead, own: false }] : []),
  ];
  return (
    <Card title="So với toàn tỉnh" className="min-[1180px]:col-span-5">
      <table className="w-full border-separate border-spacing-0 text-body">
        <thead>
          <tr className="text-footnote text-muted">
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-left font-medium">Địa bàn</th>
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-right font-medium">Còn sống</th>
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-right font-medium">Tử vong</th>
            <th scope="col" className="border-b border-divider px-2 py-2.5 text-right font-medium">Phần của tỉnh</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name}>
              <th scope="row" className={`border-b border-divider px-2 py-2.5 text-left ${r.own ? "font-semibold" : "font-medium"}`}>
                {r.name}
              </th>
              <td className="border-b border-divider px-2 py-2.5 text-right">{formatNumber(r.alive)}</td>
              <td className="border-b border-divider px-2 py-2.5 text-right">{formatNumber(r.dead)}</td>
              <td className="border-b border-divider px-2 py-2.5 text-right">{e.bench ? percent(r.alive, e.bench.alive) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <span className="text-footnote text-muted">Phần của tỉnh: tỷ lệ trong số người nhiễm còn sống của tỉnh. Số toàn tỉnh lấy từ cùng tệp, cùng ngày chốt.</span>
    </Card>
  );
}


function ScopeInput({ bridge, refresh, meta, estimate = false }: {
  bridge: Bridge; refresh: () => void; estimate?: boolean;
  meta: { key: string; value: number; overridden: boolean; subProvince?: boolean };
}) {
  const method = estimate ? "analysis.estimateSet" : "analysis.populationSet";
  const label = estimate ? "Số ước tính" : "Dân số";
  const syncedText = meta.overridden || (!meta.subProvince && meta.value > 0) ? formatNumber(meta.value) : "";
  const [draft, setDraft] = useState(syncedText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) setDraft(syncedText);
    setError(null);
  }, [meta.key, syncedText]);

  async function save(raw: string) {
    if (!meta.key || busy) return;
    const trimmed = raw.trim();
    if (trimmed === "") {
      if (!meta.overridden) {
        setDraft(syncedText);
        setError(null);
        return;
      }
      setBusy(true);
      setError(null);
      try {
        await bridge.call(method, { key: meta.key, value: null });
        refresh();
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : "Không đặt lại được dân số.");
      } finally {
        setBusy(false);
      }
      return;
    }

    const parsed = cleanPopulationInput(trimmed);
    if (parsed === null) {
      setError(label + " phải là số nguyên dương");
      return;
    }
    if ((meta.overridden || !meta.subProvince) && parsed === meta.value) {
      setDraft(formatNumber(parsed));
      setError(null);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      await bridge.call(method, { key: meta.key, value: parsed });
      setDraft(formatNumber(parsed));
      refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Không lưu được dân số.");
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!meta.key || !meta.overridden || busy) return;
    setBusy(true);
    setError(null);
    try {
      await bridge.call(method, { key: meta.key, value: null });
      refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Không đặt lại được dân số.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-1 flex flex-wrap items-center gap-2">
      <label className="inline-flex items-center gap-1.5 text-footnote text-muted">
        <span>{label}</span>
        <input
          type="text"
          inputMode="numeric"
          aria-label={label}
          disabled={busy || !meta.key}
          placeholder={estimate ? "Nhập ước tính" : "Nhập dân số"}
          value={draft}
          onFocus={() => {
            focusedRef.current = true;
          }}
          onChange={(ev) => {
            setDraft(ev.target.value);
            setError(null);
          }}
          onBlur={(ev) => {
            focusedRef.current = false;
            void save(ev.target.value);
          }}
          onKeyDown={(ev) => {
            if (ev.key === "Enter") {
              ev.preventDefault();
              focusedRef.current = false;
              void save(ev.currentTarget.value);
            } else if (ev.key === "Escape") {
              focusedRef.current = false;
              setDraft(syncedText);
              setError(null);
              ev.currentTarget.blur();
            }
          }}
          className="h-8 w-[132px] rounded-[8px] bg-surface-2 px-2.5 text-body font-medium text-ink tabular-nums outline-none placeholder:font-normal placeholder:text-muted/70 focus:shadow-[inset_0_0_0_1.5px_var(--color-brand)] disabled:opacity-50"
        />
      </label>
      <button
        type="button"
        disabled={busy || !meta.key || !meta.overridden}
        onMouseDown={(ev) => ev.preventDefault()}
        onClick={() => void reset()}
        title={estimate ? "Xóa số ước tính" : "Trở về dân số mặc định (Cục Thống kê 2025)"}
        className="press h-8 cursor-pointer rounded-[8px] bg-surface-2 px-2.5 text-footnote font-medium text-ink hover:bg-surface-3 disabled:cursor-default disabled:opacity-45"
      >
        ↺ Mặc định
      </button>
      {error ? (
        <span role="alert" className="text-footnote text-alarm">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function CascadeCard({ data, bridge, refresh, labels }: {
  data: Cascade; bridge: Bridge; refresh: () => void; labels: boolean;
}) {
  const counts = [data.estimate, data.alive, data.treated, data.suppressed];
  const maximum = Math.max(1, ...counts.map(n => n ?? 0));
  const needs = cascadeNeeds(data);
  const text = cascadeText(data);
  const missing = [data.estimate === null ? "cần số ước tính" : "—", "chưa có số ARV", data.treated > 0 ? "chưa có tải lượng" : "—"];
  const unread = data.interpretable === null || data.tested === null ? 0 : data.tested - data.interpretable;
  const untested = data.treated - (data.tested ?? 0);
  const high = data.treated - data.suppressed - untested - unread;
  return (
    <div className="@container flex flex-col gap-4">
      {text ? <p data-conclusion className="-mt-2.5 text-body">{text.before}<b className="font-semibold">{text.step}</b>{text.after}</p> : null}
      <ScopeInput estimate bridge={bridge} refresh={refresh}
        meta={{ key: data.key, value: data.estimate ?? 0, overridden: data.estimate !== null }} />
      {data.estimateYear != null && <p className="text-footnote text-muted">Đang dùng số ước tính năm {data.estimateYear}{data.estimateSource ? `, nguồn: ${data.estimateSource}` : ""}. Sửa ở đây là sửa số của năm {data.estimateYear}.</p>}
      {data.estimateConflict && <p role="alert" className="text-footnote text-alarm">{data.estimateConflict} Nhập số cần giữ vào ô trên.</p>}
      {data.estimate === null && !data.estimateConflict && <p className="text-footnote text-muted">Chưa có số ước tính cho phạm vi này — nhập để tính</p>}
      <div className="grid gap-6 @min-[680px]:grid-cols-2 @min-[900px]:grid-cols-[3fr_2fr]">
        <div className="grid gap-3">
          {["Ước tính", "Biết tình trạng và còn sống", "Đang ARV", "Ức chế tải lượng virus"].map((name, i) => {
            const n = counts[i] ?? null;
            const value = n === null ? "—" : formatNumber(n);
            return (
              <div key={name} className="grid grid-cols-[130px_1fr_56px] @min-[900px]:grid-cols-[minmax(130px,200px)_1fr_72px] items-center gap-2 text-footnote" title={name + ": " + value}>
                {name}
                <div className="h-5 overflow-hidden rounded bg-surface-2">
                  <div className="h-full rounded" style={{ width: (n ?? 0) / maximum * 100 + "%", background: ["var(--color-muted)", "var(--color-s-a)", "var(--color-q4)", "var(--color-ok)"][i] }} />
                </div>
                <span className="text-right font-semibold tabular-nums">{labels || n === null ? value : ""}</span>
              </div>
            );
          })}
        </div>
        <div className="grid content-start gap-2 rounded-xl bg-surface-2 p-4">
          <div className="flex justify-between text-footnote font-medium"><span>Mục tiêu 95%</span><span>Cần thêm</span></div>
          {data.rates.map((rate, i) => {
            const value = rate === null ? "—" : decimal(rate * 100) + "%";
            return (
              <div key={i} title={value} className="grid grid-cols-[56px_1fr_48px_112px] items-center gap-2 text-footnote">
                95 thứ {i + 1}
                <div className="relative h-3 rounded bg-surface">
                  <div className="absolute -top-1 -bottom-1 left-[95%] border-l-2 border-ink" />
                  <div className="h-full rounded bg-brand" style={{ width: Math.min(100, (rate ?? 0) * 100) + "%" }} />
                </div>
                <span className="text-right tabular-nums">{labels || rate === null ? value : ""}</span>
                <span className={`text-right tabular-nums ${needs[i] ? "font-semibold" : "text-muted"}`}>
                  {needs[i] == null ? missing[i] : needs[i] === 0 ? "đã đạt" : formatNumber(needs[i]) + " người"}
                </span>
              </div>
            );
          })}
          {needs[2] ? (
            <p className="mt-1 border-t border-divider pt-2 text-footnote text-muted">
              95 thứ 3: còn {formatNumber(data.treated - data.suppressed)} người chưa ghi nhận ức chế, gồm {[
                [untested, "chưa có tải lượng trong 12 tháng"], [high, "có kết quả nhưng chưa ức chế"], [unread, "có kết quả không đọc được"],
              ].filter(([n]) => Number(n) > 0).map(([n, t]) => `${formatNumber(Number(n))} ${t}`).join(", ")}.
            </p>
          ) : null}
        </div>
      </div>
      <p className="text-footnote text-muted">Cần thêm: tính riêng từng bước trên số hiện có, không cộng ba số với nhau. Số theo HIV INFO; số đầy đủ hơn (có HMED) ở màn Ghép nối.</p>
    </div>
  );
}

// Chiều cao mỗi miền là số ca của nhóm trong tháng.
function MonthlyArea({ spec, showLabels }: { spec: EpiChart; showLabels: boolean }) {
  const { labels, series } = spec;
  const sums = labels.map((_, i) => series.reduce((n, s) => n + (s.data[i] ?? 0), 0));
  const step = Math.max(1, Math.ceil(Math.max(...sums) / 4));
  const x = (i: number) => 48 + (labels.length === 1 ? 256 : 512 * i / (labels.length - 1));
  const y = (n: number) => 218 - 46 * n / step;
  const base = labels.map(() => 0);
  return (
    <div>
      <svg role="img" aria-label={spec.title} viewBox="0 0 600 258" className="w-full text-muted" fontSize="13">
        {[0, 1, 2, 3, 4].map(tick => (
          <g key={tick} transform={`translate(0 ${y(tick * step)})`}>
            <line x1={48} x2={560} stroke="currentColor" opacity={0.18} />
            <text x={40} y={4} textAnchor="end" fill="currentColor">{formatNumber(tick * step)}</text>
          </g>
        ))}
        {series.map(s => {
          const low = [...base];
          const top = base.map((n, i) => base[i] = n + (s.data[i] ?? 0));
          const points = (values: number[]) => values.length === 1
            ? [`254,${y(values[0]!)}`, `354,${y(values[0]!)}`]
            : values.map((v, i) => `${x(i)},${y(v)}`);
          return <polygon key={s.name} points={[...points(top), ...points(low).reverse()].join(" ")} fill={s.color} stroke="var(--color-surface)" strokeWidth={1}>
            <title>{s.name} · {s.data.join(" / ")}</title>
          </polygon>;
        })}
        {labels.map((label, i) => (
          <g key={label} textAnchor="middle" fill="currentColor">
            <text x={x(i)} y={241}>{label.replace("Tháng ", "T")}</text>
            {showLabels && <text x={x(i)} y={y(sums[i]!) - 8}>{formatNumber(sums[i]!)}</text>}
            <rect x={x(i) - 18} y={12} width={36} height={210} fill="transparent">
              <title>{label + "\n" + series.map(s => s.name + ": " + formatNumber(s.data[i] ?? 0)).join("\n")}</title>
            </rect>
          </g>
        ))}
      </svg>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {series.map(s => <Legend key={s.name} color={s.color ?? "var(--color-brand)"} label={s.name} />)}
      </div>
    </div>
  );
}
