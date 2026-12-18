// Thẻ bản đồ theo xã của màn Tình hình dịch (11 chỉ số + chế độ Cảnh báo dịch PHCR) và Chất lượng dữ liệu (4 chỉ số chất
// lượng), kèm danh sách xã có giá trị cao nhất hoặc đang cảnh báo PHCR. Bấm vào xã để lọc theo xã (trừ tuyến xã).
import { useCallback, useMemo, useRef } from "react";
import type { Bridge } from "../../bridge";
import { loadMapShapes, MapLegend, MapView, useMapShapes } from "../../ui/CommuneMap";
import { Card } from "../../ui/controls";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import { decimal, setFilter, type AnalysisQuery, type AnalysisResult } from "../../work/analysis";
import {
  PHCR_METRIC_ID,
  formatMapValue,
  insetNote,
  metricFill,
  metricLegend,
  monthLabel,
  phcrFill,
  phcrLegend,
  phcrTooltipLines,
  phcrTopUnits,
  provincesLabel,
  qualityFill,
  qualityLegend,
  toggleCommune,
  topUnits,
  type EpiMap,
  type MapShapes,
  type QualityMap,
} from "../../work/communeMap";
import { epiMapPicture, qualityMapPicture } from "../../work/mapPicture";
import { formatNumber } from "../../work/work";
import { ChartExcelButton, ChartExportToast, useChartExport, type ChartExporter } from "./ChartExcelButton";

type Props = {
  bridge: Bridge;
  result: AnalysisResult;
  query: AnalysisQuery;
  update: (change: Partial<AnalysisQuery>) => void;
  /** Bấm xã để lọc (tuyến xã đã cố định địa bàn nên không lọc được). */
  canFilter: boolean;
  className?: string;
  /** Bộ xuất biểu đồ dùng chung của màn; bỏ trống thì thẻ tự quản lý riêng. */
  exporter?: ChartExporter;
};

const plain = (n: number) => (Number.isInteger(n) ? String(n) : decimal(n, 2).replace(/,?0+$/, ""));

/** Lọc theo xã khi bấm: dùng chung cho hai bản đồ. */
function usePick(map: EpiMap | QualityMap | null, query: AnalysisQuery, update: Props["update"], canFilter: boolean) {
  const current = query.filter.communeKey;
  const pickable = useCallback((i: number) => canFilter && (map?.communeKeys[i]?.length ?? 0) > 0, [canFilter, map]);
  const picked = useCallback(
    (i: number) => !!current && current.length > 0 && (map?.communeKeys[i] ?? []).some((k) => current.includes(k)),
    [current, map],
  );
  const onPick = (i: number) => update({ filter: setFilter(query.filter, "communeKey", toggleCommune(current, map?.communeKeys[i] ?? [])) });
  return { pickable, picked, onPick };
}

function MapBody({ shapes, error, children }: { shapes: MapShapes | null; error: string | null; children: (s: MapShapes) => React.ReactNode }) {
  if (error) return <span className="text-body text-muted">Không vẽ được bản đồ: {error}</span>;
  if (!shapes) return <div aria-busy className="aspect-[730/610] w-full animate-pulse rounded-[12px] bg-surface-2" />;
  return <>{children(shapes)}</>;
}

const unitName = (s: MapShapes, i: number, many: boolean) => {
  const u = s.units[i]!;
  return many ? `${u.name} · ${u.province}` : u.name;
};

export function EpiMapCard({ bridge, result, query, update, canFilter, className = "", metricId, onMetric, exporter }: Props & { metricId: string; onMetric: (id: string) => void }) {
  const localExport = useChartExport(bridge);
  const exp = exporter ?? localExport;
  const map = result.map.epi;
  const { shapes, error } = useMapShapes(bridge, map?.key ?? null);
  const lastMetricRef = useRef(metricId !== PHCR_METRIC_ID ? metricId : (map?.metrics[0]?.id ?? "cumulative"));
  if (metricId !== PHCR_METRIC_ID) lastMetricRef.current = metricId;

  const phcr = map?.phcr ?? null;
  const isPhcr = metricId === PHCR_METRIC_ID && Boolean(phcr);
  const metric = map?.metrics.find((m) => m.id === (isPhcr ? lastMetricRef.current : metricId)) ?? map?.metrics[0];
  const { pickable, picked, onPick } = usePick(map, query, update, canFilter);
  const fills = useMemo(() => {
    if (!map) return [];
    if (isPhcr && phcr) return map.inFilter.map((f, i) => phcrFill(phcr, i, f));
    return metric ? map.inFilter.map((f, i) => metricFill(metric, i, f)) : [];
  }, [map, isPhcr, phcr, metric]);

  if (!map || !metric) {
    return (
      <Card title="Bản đồ theo xã, phường" className={className}>
        <span className="text-body text-muted">Không ghép được địa giới cho Tỉnh/TP trong bộ lọc.</span>
      </Card>
    );
  }
  const many = map.provinces.length > 1;
  const outside = map.inFilter.some((f) => !f);
  const exportEpiMap = () => {
    const activeMetric = isPhcr ? PHCR_METRIC_ID : metric.id;
    exp.exportWithParams("mapSvg", async () => {
      const s = shapes ?? (await loadMapShapes(bridge, map.key));
      const pic = await epiMapPicture(map, s, activeMetric);
      if (!pic) throw new Error("Không vẽ được ảnh bản đồ để xuất.");
      return { ...query, only: "mapSvg", maps: { epi: pic } };
    });
  };
  return (
    <>
      <Card
        title="Bản đồ theo xã, phường"
        className={className}
        aside={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {phcr ? (
              <button
                type="button"
                aria-pressed={isPhcr}
                onClick={() => onMetric(isPhcr ? lastMetricRef.current : PHCR_METRIC_ID)}
                className={`press inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-pill px-3.5 text-body font-semibold transition-colors ${
                  isPhcr
                    ? "bg-alarm-wash text-alarm shadow-[inset_0_0_0_1.5px_var(--color-alarm)]"
                    : "bg-surface text-muted shadow-[inset_0_0_0_1px_var(--color-edge)] hover:text-ink hover:shadow-[inset_0_0_0_1px_var(--color-warn)]"
                }`}
              >
                <span aria-hidden>⚠</span>
                <span>Cảnh báo dịch</span>
              </button>
            ) : null}
            <PillMenu caption="Chỉ số" value={isPhcr ? "Cảnh báo dịch (PHCR)" : metric.label} width={340} align="right">
              {(close) => (
                <ChoiceList
                  label="Chỉ số của bản đồ"
                  options={map.metrics}
                  value={isPhcr ? "" : metric.id}
                  onPick={(id) => {
                    onMetric(id);
                    close();
                  }}
                />
              )}
            </PillMenu>
            <ChartExcelButton
              chartId="mapSvg"
              kind="map"
              busy={exp.state.busy === "mapSvg"}
              disabled={exp.state.busy !== null}
              onClick={exportEpiMap}
            />
          </div>
        }
      >
        <MapBody shapes={shapes} error={error}>
          {(s) => (
            <MapView
              shapes={s}
              fills={fills}
              label={`Bản đồ theo xã, phường, ${provincesLabel(map.provinces)}: ${isPhcr ? "Cảnh báo dịch (PHCR)" : metric.label}`}
              pickable={pickable}
              picked={picked}
              onPick={onPick}
              tip={(i) => {
                if (!map.inFilter[i]) {
                  return (
                    <span className="flex flex-col gap-0.5">
                      <span className="font-semibold text-ink">{unitName(s, i, many)}</span>
                      <span>Ngoài bộ lọc địa bàn</span>
                    </span>
                  );
                }
                if (isPhcr && phcr && phcr.units[i]) {
                  const [l1, l2] = phcrTooltipLines(phcr.units[i]!, phcr.evalMonth);
                  return (
                    <span className="flex flex-col gap-0.5">
                      <span className="font-semibold text-ink">{unitName(s, i, many)}</span>
                      <span>{l1}</span>
                      <span className="text-muted">{l2}</span>
                    </span>
                  );
                }
                return (
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold text-ink">{unitName(s, i, many)}</span>
                    <span>{formatMapValue(metric.values[i] ?? null, metric.kind)}</span>
                  </span>
                );
              }}
            />
          )}
        </MapBody>
        <MapLegend items={isPhcr && phcr ? phcrLegend(phcr, map.inFilter) : metricLegend(metric, outside)} />
        <MapNotes
          notes={[
            isPhcr && phcr
              ? `Cảnh báo PHCR (Theo dự thảo HD PHCR 01/12/2026 – chưa ban hành · tháng T = ${phcr.evalMonth} · ${phcr.sdLabel} · X > μ + ${plain(phcr.excessOverMean)}): ${formatNumber(phcr.red)} xã Đỏ, ${formatNumber(phcr.yellow)} xã Vàng${!phcr.hasSufficientBaseline ? ` · ${phcr.baselineMessage}` : ""}.`
              : `Dữ liệu đã lọc trùng, theo Bộ lọc chung · tháng đánh giá ${monthLabel(map.latest)}${metric.id === "period" ? ` · kỳ ${result.period.label}` : ""}`,
            map.unmatched > 0 ? `${formatNumber(map.unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định hoặc khác tên).` : null,
            insetNote(shapes),
          ]}
          hint={canFilter ? "Bấm vào xã để lọc theo xã" : null}
        />
      </Card>
      {!exporter ? <ChartExportToast state={localExport.state} onDismiss={localExport.dismiss} /> : null}
    </>
  );
}

function MapNotes({ notes, hint }: { notes: (string | null)[]; hint: string | null }) {
  return (
    <div className="flex flex-wrap items-start gap-x-4 gap-y-1 text-footnote text-muted">
      <span className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
        {notes.filter(Boolean).map((n) => (
          <span key={n}>{n}</span>
        ))}
      </span>
      {hint ? <span>{hint}</span> : null}
    </div>
  );
}

/** Bản đồ chất lượng (7 cột) và mười xã có tỷ lệ cao nhất (5 cột). */
export function QualityMapCards({
  bridge,
  result,
  query,
  update,
  canFilter,
  fieldId,
  onField,
  exporter,
}: Omit<Props, "className"> & { fieldId: string; onField: (id: string) => void }) {
  const localExport = useChartExport(bridge);
  const exp = exporter ?? localExport;
  const map = result.map.quality;
  const { shapes, error } = useMapShapes(bridge, map?.key ?? null);
  const field = map?.fields.find((f) => f.id === fieldId) ?? map?.fields[0];
  const { pickable, picked, onPick } = usePick(map, query, update, canFilter);
  const fills = useMemo(() => (map && field ? map.inFilter.map((f, i) => qualityFill(field, i, f)) : []), [map, field]);

  if (!map || !field) {
    return (
      <Card title="Bản đồ chất lượng theo xã, phường" className="min-[1180px]:col-span-12">
        <span className="text-body text-muted">Không ghép được địa giới cho Tỉnh/TP trong bộ lọc.</span>
      </Card>
    );
  }
  const many = map.provinces.length > 1;
  const top = topUnits(field.values);
  const exportQualityMap = () => {
    exp.exportWithParams("qmapSvg", async () => {
      const s = shapes ?? (await loadMapShapes(bridge, map.key));
      const pic = await qualityMapPicture(map, s, field.id);
      if (!pic) throw new Error("Không vẽ được ảnh bản đồ để xuất.");
      return { ...query, only: "qmapSvg", maps: { quality: pic } };
    });
  };
  return (
    <>
      <Card
        title="Bản đồ chất lượng theo xã, phường"
        className="min-[1180px]:col-span-7"
        aside={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <PillMenu caption="Chỉ số" value={field.label} width={380} align="right">
              {(close) => (
                <ChoiceList
                  label="Chỉ số của bản đồ chất lượng"
                  options={map.fields.map((f) => ({ id: f.id, label: f.available ? f.label : `${f.label} (tệp không có cột)`, disabled: !f.available }))}
                  value={field.id}
                  onPick={(id) => {
                    onField(id);
                    close();
                  }}
                />
              )}
            </PillMenu>
            <ChartExcelButton
              chartId="qmapSvg"
              kind="map"
              busy={exp.state.busy === "qmapSvg"}
              disabled={exp.state.busy !== null || !map.fields.some((f) => f.available)}
              onClick={exportQualityMap}
            />
          </div>
        }
      >
        <MapBody shapes={shapes} error={error}>
          {(s) => (
            <MapView
              shapes={s}
              fills={fills}
              label={`Bản đồ chất lượng theo xã, phường, ${provincesLabel(map.provinces)}: ${field.label}`}
              pickable={pickable}
              picked={picked}
              onPick={onPick}
              tip={(i) => (
                <span className="flex flex-col gap-0.5">
                  <span className="font-semibold text-ink">{unitName(s, i, many)}</span>
                  <span>
                    {!map.inFilter[i]
                      ? "Ngoài bộ lọc địa bàn"
                      : `${formatMapValue(field.values[i] ?? null, "percent")} (${formatNumber(field.bad[i] ?? 0)}/${formatNumber(field.denominators[i] ?? 0)} hồ sơ)`}
                  </span>
                </span>
              )}
            />
          )}
        </MapBody>
        <MapLegend items={qualityLegend(map.inFilter.some((f) => !f))} />
        <MapNotes
          notes={[
            `Dữ liệu thô còn sống tại ngày chốt, theo Bộ lọc chung · tháng đánh giá ${monthLabel(map.latest)}`,
            map.unmatched > 0 ? `${formatNumber(map.unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định hoặc khác tên).` : null,
            insetNote(shapes),
          ]}
          hint={canFilter ? "Bấm vào xã để lọc theo xã" : null}
        />
      </Card>
      <Card title="Xã, phường tỷ lệ cao nhất" className="min-[1180px]:col-span-5">
        {top.length === 0 ? <span className="text-body text-muted">Không có xã, phường nào có hồ sơ thuộc chỉ số này.</span> : null}
        <div className="flex flex-col">
          {top.map((i, n) => (
            <div key={i} className="flex items-baseline gap-2.5 border-b border-divider py-2.5 last:border-b-0">
              <span className="w-[18px] text-footnote text-muted">{n + 1}</span>
              <span className="flex-1 text-callout">
                {shapes ? shapes.units[i]?.name : ""}
                {many && shapes ? <span className="text-footnote text-muted"> · {shapes.units[i]?.province}</span> : null}
              </span>
              <span className="text-callout font-semibold">{formatMapValue(field.values[i] ?? null, "percent")}</span>
              <span className="min-w-[84px] text-right text-footnote whitespace-nowrap text-muted">
                {formatNumber(field.bad[i] ?? 0)}/{formatNumber(field.denominators[i] ?? 0)} hồ sơ
              </span>
            </div>
          ))}
        </div>
        <span className="text-footnote text-muted">Tỷ lệ trên hồ sơ còn sống của xã · {field.label}</span>
      </Card>
      {!exporter ? <ChartExportToast state={localExport.state} onDismiss={localExport.dismiss} /> : null}
    </>
  );
}

/** Mười xã có giá trị cao nhất theo chỉ số đang vẽ trên bản đồ dịch tễ, hoặc xã đang cảnh báo dịch (PHCR). */
export function EpiMapTopCard({ bridge, result, metricId, className = "" }: { bridge: Bridge; result: AnalysisResult; metricId: string; className?: string }) {
  const map = result.map.epi;
  const { shapes } = useMapShapes(bridge, map?.key ?? null);
  const phcr = map?.phcr ?? null;
  const isPhcr = metricId === PHCR_METRIC_ID && Boolean(phcr);
  const metric = map?.metrics.find((m) => m.id === metricId) ?? map?.metrics[0];
  if (!map || (!isPhcr && !metric)) return null;

  const many = map.provinces.length > 1;
  if (isPhcr && phcr) {
    const alerted = phcrTopUnits(phcr, map.inFilter);
    return (
      <Card title="Xã, phường cảnh báo dịch (PHCR)" className={className}>
        {alerted.length === 0 ? <span className="text-body text-muted">Không có xã, phường nào vượt ngưỡng cảnh báo dịch.</span> : null}
        <div className="flex flex-col">
          {alerted.map((i, n) => {
            const u = phcr.units[i]!;
            const isRed = u.level === "red";
            return (
              <div key={i} className="flex items-baseline gap-2.5 border-b border-divider py-2 last:border-b-0">
                <span className="w-[18px] text-footnote text-muted">{n + 1}</span>
                <span className="flex-1 text-callout">
                  {shapes ? shapes.units[i]?.name : ""}
                  {many && shapes ? <span className="text-footnote text-muted"> · {shapes.units[i]?.province}</span> : null}
                </span>
                <span className={`text-callout font-semibold ${isRed ? "text-alarm" : "text-warn"}`}>
                  {isRed ? `Đỏ · ${formatNumber(u.x)} ca` : `Vàng · T:${formatNumber(u.monthT)}`}
                </span>
              </div>
            );
          })}
        </div>
        <span className="text-footnote text-muted">
          Tháng T = {phcr.evalMonth} · {phcr.sdLabel}
          {!phcr.hasSufficientBaseline ? ` · ${phcr.baselineMessage}` : ""}
        </span>
      </Card>
    );
  }

  const top = topUnits(metric!.values);
  return (
    <Card title="Xã, phường cao nhất theo bản đồ" className={className}>
      {top.length === 0 ? <span className="text-body text-muted">Không có xã, phường nào có số liệu của chỉ số này.</span> : null}
      <div className="flex flex-col">
        {top.map((i, n) => (
          <div key={i} className="flex items-baseline gap-2.5 border-b border-divider py-2 last:border-b-0">
            <span className="w-[18px] text-footnote text-muted">{n + 1}</span>
            <span className="flex-1 text-callout">
              {shapes ? shapes.units[i]?.name : ""}
              {many && shapes ? <span className="text-footnote text-muted"> · {shapes.units[i]?.province}</span> : null}
            </span>
            <span className="text-callout font-semibold">{formatMapValue(metric!.values[i] ?? null, metric!.kind)}</span>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">{metric!.label}</span>
    </Card>
  );
}
