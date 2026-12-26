// Thẻ bản đồ của màn Tình hình dịch (11 chỉ số + chế độ Cảnh báo dịch PHCR) và Chất lượng dữ liệu (4 chỉ số chất lượng),
// kèm danh sách có giá trị cao nhất hoặc đang cảnh báo PHCR. Bản đồ từ 2 tỉnh có hai lớp Tỉnh | Xã (concept
// docs/concept/BanDoTinh.html, duyệt 17/12/2026): lớp tỉnh bấm tỉnh để lọc theo tỉnh (chỉ khi có bộ lọc Tỉnh/TP), lớp xã
// bấm xã để lọc theo xã (trừ tuyến xã). Chế độ PHCR luôn vẽ theo lớp xã.
import { useCallback, useMemo, useRef, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { loadMapShapes, MapLegend, MapView, useMapShapes } from "../../ui/CommuneMap";
import { Card, Segmented } from "../../ui/controls";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import { setFilter, type AnalysisQuery, type AnalysisResult } from "../../work/analysis";
import {
  DEFAULT_MAP_LAYER,
  PHCR_METRIC_ID,
  epiLayer,
  formatMapValue,
  formatPhcrParam,
  insetNote,
  mapPaint,
  metricFill,
  metricLegend,
  monthLabel,
  phcrFill,
  phcrLegend,
  phcrTooltipLines,
  phcrTopUnits,
  provinceNotes,
  provincesLabel,
  qualityFill,
  qualityLayer,
  qualityLegend,
  toggleCommune,
  topUnits,
  unitFills,
  unitProvinces,
  type EpiMap,
  type MapLayer,
  type MapShapes,
  type QualityMap,
} from "../../work/communeMap";
import { drillCrumbs, drillPath, drillSteps, drillUpTo, type DrillStep } from "../../work/mapDrill";
import { defaultStyle, styleKeyOf, type MapStyle, type MapStyleKey, type MapStyles } from "../../work/mapStyle";
import { MapStylePill } from "./MapStylePanel";
import { epiMapPicture, qualityMapPicture } from "../../work/mapPicture";
import { formatNumber } from "../../work/work";
import { ChartCopyButton, ChartExcelButton, ChartExportToast, useChartExport, type ChartExporter } from "./ChartExcelButton";

type Props = {
  bridge: Bridge;
  result: AnalysisResult;
  query: AnalysisQuery;
  update: (change: Partial<AnalysisQuery>) => void;
  /** Bấm xã để lọc (tuyến xã đã cố định địa bàn nên không lọc được). */
  canFilter: boolean;
  /** Lớp đã chọn của bản đồ nhiều tỉnh (chung cho hai màn và ảnh xuất). */
  layer?: MapLayer;
  onLayer?: (layer: MapLayer) => void;
  className?: string;
  /** Bộ xuất biểu đồ dùng chung của màn; bỏ trống thì thẻ tự quản lý riêng. */
  exporter?: ChartExporter;
  /** Tầng của bản đồ ở tuyến Trung ương, Viện (D10); bỏ trống ở tuyến xã, tỉnh. */
  drill?: MapDrill | undefined;
  /** Màu và thang đo người dùng chọn (D11, lưu theo tài khoản); bỏ trống thì mặc định, không có nút chỉnh. */
  styles?: MapStyles | undefined;
  onStyle?: ((key: MapStyleKey, style: MapStyle) => void) | undefined;
  /** Máy chép được ảnh vào bộ nhớ tạm (D12, host.info clipboardImage): hiện nút "Chép ảnh" cạnh nút Excel. */
  canCopyImage?: boolean | undefined;
};

/** Tầng của bản đồ giữ ở khung chính (mapDrill.ts): tên gốc và ngăn xếp các lần bấm xuống. */
export type MapDrill = { root: string; steps: DrillStep[]; setSteps: (steps: DrillStep[]) => void };

type ProvinceView = { provinces: string[]; inFilter: boolean[]; filterValues: string[][] };

/**
 * Bấm để lọc, dùng chung cho hai bản đồ. Lớp xã: lọc theo khóa xã của hồ sơ trong xã. Lớp tỉnh: Tỉnh/TP của Bộ lọc chung
 * chuyển về tỉnh đó (bản đồ còn một tỉnh, hiện các xã); chỉ khi tuyến có bộ lọc Tỉnh/TP và tỉnh trong bộ lọc địa bàn.
 */
function usePick(
  map: EpiMap | QualityMap | null,
  prov: ProvinceView | null,
  groups: number[] | null,
  { query, update, canFilter, result, drill, nameOf }: Pick<Props, "query" | "update" | "canFilter" | "result" | "drill"> & { nameOf: (i: number) => string },
) {
  const current = query.filter.communeKey;
  const canProvince = canFilter && result.filters.options.province !== undefined;
  const provinceOf = useCallback((i: number) => (prov && groups ? (groups[i] ?? -1) : -1), [prov, groups]);
  const pickable = useCallback(
    (i: number) => {
      if (prov) {
        const p = provinceOf(i);
        return canProvince && p >= 0 && !!prov.inFilter[p] && (prov.filterValues[p]?.length ?? 0) > 0;
      }
      return canFilter && (map?.communeKeys[i]?.length ?? 0) > 0;
    },
    [prov, provinceOf, canProvince, canFilter, map],
  );
  const picked = useCallback(
    (i: number) => !prov && !!current && current.length > 0 && (map?.communeKeys[i] ?? []).some((k) => current.includes(k)),
    [prov, current, map],
  );
  // Mỗi lần bấm xuống ghi một tầng (ở tuyến có tầng): nhớ bộ lọc trước lần bấm để "Lên một tầng" trả lại.
  const steps = drill && map ? drillSteps(drill.steps, query.filter, map.provinces) : [];
  const onPick = (i: number) => {
    if (prov) {
      const p = provinceOf(i);
      const values = prov.filterValues[p] ?? [];
      if (values.length === 0) return;
      // Một tầng tỉnh: "Lên một tầng" trả lại Tỉnh/TP của bộ lọc trước lần bấm (có thể là vài tỉnh).
      drill?.setSteps([{ kind: "province", label: prov.provinces[p] ?? "", before: query.filter.province, after: values }]);
      update({ filter: setFilter(query.filter, "province", values) });
      return;
    }
    const next = toggleCommune(current, map?.communeKeys[i] ?? []);
    if (drill) {
      const above = steps.filter((s) => s.kind === "province");
      drill.setSteps(next.length > 0 ? [...above, { kind: "commune", label: nameOf(i), before: current, after: next }] : above);
    }
    update({ filter: setFilter(query.filter, "communeKey", next) });
  };
  const hint = prov ? (canProvince ? "Bấm vào tỉnh để xem theo xã" : null) : canFilter ? "Bấm vào xã để lọc theo xã" : null;
  return { pickable, picked, onPick, provinceOf, hint, steps };
}

/**
 * Thanh đường dẫn theo tầng (D10): "Toàn quốc › Tỉnh X › Xã Y" và nút "Lên một tầng". Bấm một mục để lên thẳng tầng đó; ở
 * tầng gốc nút lên tầng bị tắt.
 */
function DrillBar({ drill, steps, query, update }: { drill: MapDrill; steps: DrillStep[]; query: AnalysisQuery; update: Props["update"] }) {
  const crumbs = drillCrumbs(drill.root, steps);
  const go = (level: number) => {
    const next = drillUpTo(query.filter, steps, level);
    drill.setSteps(next.steps);
    update({ filter: next.filter });
  };
  return (
    <nav aria-label="Tầng bản đồ" className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-callout">
      <ol className="flex flex-wrap items-center gap-x-1.5">
        {crumbs.map((c, i) => {
          const last = i === crumbs.length - 1;
          return (
            <li key={`${i}-${c.label}`} className="flex items-center gap-1.5">
              {i > 0 ? <span aria-hidden className="text-muted">›</span> : null}
              {last ? (
                <span aria-current="page" className="font-semibold text-ink">
                  {c.label}
                </span>
              ) : (
                <button type="button" onClick={() => go(i)} className="cursor-pointer text-brand hover:underline">
                  {c.label}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      <button
        type="button"
        disabled={steps.length === 0}
        onClick={() => go(steps.length - 1)}
        className="press ml-auto inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-pill px-3 text-footnote font-semibold text-brand shadow-[inset_0_0_0_1px_var(--color-edge)] disabled:cursor-default disabled:text-muted disabled:opacity-60"
      >
        <span aria-hidden>↑</span> Lên một tầng
      </button>
    </nav>
  );
}

/** Tỉnh của từng xã khi đang vẽ lớp tỉnh; null ở lớp xã hoặc khi chưa có hình. */
function useGroups(shapes: MapShapes | null, prov: ProvinceView | null): number[] | null {
  return useMemo(() => (shapes && prov ? unitProvinces(shapes, prov.provinces) : null), [shapes, prov]);
}

function MapBody({ shapes, error, children }: { shapes: MapShapes | null; error: string | null; children: (s: MapShapes) => ReactNode }) {
  if (error) return <span className="text-body text-muted">Không vẽ được bản đồ: {error}</span>;
  if (!shapes) return <div aria-busy className="aspect-[730/610] w-full animate-pulse rounded-[12px] bg-surface-2" />;
  return <>{children(shapes)}</>;
}

/** Hàng công cụ dưới tiêu đề của thẻ bản đồ (nút xuất nằm trên hàng tiêu đề). Nút chuyển lớp chỉ có khi bản đồ có lớp tỉnh (từ 2 tỉnh). */
function MapTools({ map, layer, onLayer, children }: { map: EpiMap | QualityMap; layer: MapLayer; onLayer: (l: MapLayer) => void; children: ReactNode }) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      {map.byProvince ? (
        <Segmented
          label="Lớp bản đồ"
          value={layer}
          options={[
            { value: "province", label: "Tỉnh" },
            { value: "commune", label: "Xã" },
          ]}
          onChange={onLayer}
        />
      ) : null}
      {children}
    </span>
  );
}

const unitName = (s: MapShapes, i: number, many: boolean) => {
  const u = s.units[i]!;
  return many ? `${u.name} · ${u.province}` : u.name;
};

/** Một dòng của danh sách cao nhất: thứ tự, tên (kèm tỉnh khi bản đồ nhiều tỉnh), giá trị, chữ phụ. */
function TopRow({ n, name, sub, value, extra, roomy }: { n: number; name: string; sub?: string | null | undefined; value: string; extra?: string; roomy?: boolean }) {
  return (
    <div className={`flex items-baseline gap-2.5 border-b border-divider last:border-b-0 ${roomy ? "py-2.5" : "py-2"}`}>
      <span className="w-[18px] text-footnote text-muted">{n + 1}</span>
      <span className="flex-1 text-callout">
        {name}
        {sub ? <span className="text-footnote text-muted"> · {sub}</span> : null}
      </span>
      <span className="text-callout font-semibold">{value}</span>
      {extra !== undefined ? <span className="min-w-[84px] text-right text-footnote whitespace-nowrap text-muted">{extra}</span> : null}
    </div>
  );
}

export function EpiMapCard({
  bridge,
  result,
  query,
  update,
  canFilter,
  layer = DEFAULT_MAP_LAYER,
  onLayer = () => {},
  className = "",
  metricId,
  onMetric,
  exporter,
  drill,
  styles,
  onStyle,
  canCopyImage = false,
}: Props & { metricId: string; onMetric: (id: string) => void }) {
  const localExport = useChartExport(bridge);
  const exp = exporter ?? localExport;
  const map = result.map.epi;
  const { shapes, error } = useMapShapes(bridge, map?.key ?? null);
  const lastMetricRef = useRef(metricId !== PHCR_METRIC_ID ? metricId : (map?.metrics[0]?.id ?? "cumulative"));
  if (metricId !== PHCR_METRIC_ID) lastMetricRef.current = metricId;

  const phcr = map?.phcr ?? null;
  const isPhcr = metricId === PHCR_METRIC_ID && Boolean(phcr);
  const view = useMemo(
    () => (map ? epiLayer(map, isPhcr ? PHCR_METRIC_ID : metricId, isPhcr ? "commune" : layer) : null),
    [map, isPhcr, metricId, layer],
  );
  const prov = isPhcr ? null : (view?.prov ?? null);
  const metric = isPhcr
    ? (map?.metrics.find((m) => m.id === lastMetricRef.current) ?? map?.metrics[0])
    : view?.metric;
  const inFilter = isPhcr ? map?.inFilter : view?.inFilter;
  const groups = useGroups(shapes, prov);
  const nameOf = (i: number) => (shapes ? unitName(shapes, i, (map?.provinces.length ?? 0) > 1) : "");
  const { pickable, picked, onPick, provinceOf, hint, steps } = usePick(map, prov, groups, { query, update, canFilter, result, drill, nameOf });
  const path = drill ? drillPath(drillCrumbs(drill.root, steps)) : undefined;
  // Màu, thang người dùng chọn (D11); chế độ PHCR luôn theo màu nghiệp vụ.
  const styleKey = metric ? styleKeyOf("epi", metric.kind) : "epiCount";
  const style = styles?.[styleKey];
  const paint = useMemo(
    () => (!isPhcr && metric && inFilter ? mapPaint(styleKey, style, metric.values, inFilter, metric.kind === "percent") : undefined),
    [isPhcr, metric, inFilter, styleKey, style],
  );
  const fills = useMemo(() => {
    if (!map || !shapes) return [];
    if (isPhcr && phcr) return map.inFilter.map((f, i) => phcrFill(phcr, i, f));
    return metric && inFilter ? unitFills(shapes, groups, (i) => metricFill(metric, i, inFilter[i] ?? false, paint)) : [];
  }, [map, shapes, isPhcr, phcr, groups, metric, inFilter, paint]);

  if (!map || !metric || !inFilter) {
    return (
      <Card title="Bản đồ theo xã, phường" className={className}>
        <span className="text-body text-muted">Không ghép được địa giới cho Tỉnh/TP trong bộ lọc.</span>
      </Card>
    );
  }
  const many = map.provinces.length > 1;
  const outside = inFilter.some((f) => !f);
  const title = prov ? "Bản đồ theo tỉnh, thành phố" : "Bản đồ theo xã, phường";
  const handleLayer = (next: MapLayer) => {
    if (isPhcr && next === "province") {
      onMetric(lastMetricRef.current);
    }
    onLayer(next);
  };
  const togglePhcr = () => {
    if (isPhcr) {
      onMetric(lastMetricRef.current);
    } else {
      onMetric(PHCR_METRIC_ID);
      if (layer === "province") onLayer("commune");
    }
  };
  // Ảnh dùng chung cho Excel và "Chép ảnh": cùng chỉ số, lớp, tầng, màu như đang xem.
  const epiPicture = async () => {
    const activeMetric = isPhcr ? PHCR_METRIC_ID : metric.id;
    const activeLayer: MapLayer = isPhcr ? "commune" : layer;
    const s = shapes ?? (await loadMapShapes(bridge, map.key));
    const pic = await epiMapPicture(map, s, activeMetric, activeLayer, path, styles);
    if (!pic) throw new Error("Không vẽ được ảnh bản đồ.");
    return pic;
  };
  const exportEpiMap = () => {
    exp.exportWithParams("mapSvg", async () => ({ ...query, only: "mapSvg", maps: { epi: await epiPicture() } }));
  };
  const copyEpiMap = () => {
    exp.copyPicture("mapSvg", async () => (await epiPicture()).png);
  };
  return (
    <>
      <Card
        title={title}
        className={className}
        aside={
          <span className="flex items-center gap-2">
            <ChartExcelButton
              chartId="mapSvg"
              kind="map"
              busy={exp.state.busy === "mapSvg" && exp.state.action !== "copy"}
              disabled={exp.state.busy !== null}
              onClick={exportEpiMap}
            />
            {canCopyImage ? (
              <ChartCopyButton chartId="mapSvg" busy={exp.state.busy === "mapSvg" && exp.state.action === "copy"} disabled={exp.state.busy !== null} onClick={copyEpiMap} />
            ) : null}
          </span>
        }
        tools={
          <MapTools map={map} layer={isPhcr ? "commune" : layer} onLayer={handleLayer}>
            {phcr ? (
              <button
                type="button"
                aria-pressed={isPhcr}
                onClick={togglePhcr}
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
            <PillMenu shrink caption="Chỉ số" value={isPhcr ? "Cảnh báo dịch (PHCR)" : metric.label} width={340}>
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
            {!isPhcr && onStyle ? <MapStylePill styleKey={styleKey} value={style ?? defaultStyle(styleKey)} onApply={(st) => onStyle(styleKey, st)} /> : null}
          </MapTools>
        }
      >
        {drill ? <DrillBar drill={drill} steps={steps} query={query} update={update} /> : null}
        <MapBody shapes={shapes} error={error}>
          {(s) => (
            <MapView
              shapes={s}
              fills={fills}
              groups={groups}
              label={`${title}, ${provincesLabel(map.provinces)}: ${isPhcr ? "Cảnh báo dịch (PHCR)" : metric.label}`}
              pickable={pickable}
              picked={picked}
              onPick={onPick}
              tip={(i) => {
                if (isPhcr && phcr) {
                  if (!map.inFilter[i]) {
                    return (
                      <span className="flex flex-col gap-0.5">
                        <span className="font-semibold text-ink">{unitName(s, i, many)}</span>
                        <span>Ngoài bộ lọc địa bàn</span>
                      </span>
                    );
                  }
                  if (phcr.units[i]) {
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
                      <span>Chưa có số liệu</span>
                    </span>
                  );
                }
                const p = provinceOf(i);
                const at = prov ? p : i;
                const name = prov ? (prov.provinces[p] ?? s.units[i]!.province) : unitName(s, i, many);
                return (
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold text-ink">{name}</span>
                    <span>{at < 0 ? "Chưa có số liệu" : inFilter[at] ? formatMapValue(metric.values[at] ?? null, metric.kind) : "Ngoài bộ lọc địa bàn"}</span>
                  </span>
                );
              }}
            />
          )}
        </MapBody>
        <MapLegend items={isPhcr && phcr ? phcrLegend(phcr, map.inFilter) : metricLegend(metric, outside, paint)} />
        <MapNotes
          notes={[
            isPhcr && phcr
              ? `Cảnh báo PHCR (Theo dự thảo HD PHCR 01/12/2026 – chưa ban hành · tháng T = ${phcr.evalMonth} · ${phcr.sdLabel} · X > μ + ${formatPhcrParam(phcr.excessOverMean)}): ${formatNumber(phcr.red)} xã Đỏ, ${formatNumber(phcr.yellow)} xã Vàng${!phcr.hasSufficientBaseline ? ` · ${phcr.baselineMessage}` : ""}.`
              : `Dữ liệu đã lọc trùng, theo Bộ lọc chung · tháng đánh giá ${monthLabel(map.latest)}${metric.id === "period" ? ` · kỳ ${result.period.label}` : ""}`,
            ...(prov
              ? provinceNotes(map.unmatched, prov)
              : [map.unmatched > 0 ? `${formatNumber(map.unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định hoặc khác tên).` : null]),
            insetNote(shapes),
          ]}
          hint={hint}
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

/** Bản đồ chất lượng (7 cột) và mười xã hoặc tỉnh có tỷ lệ cao nhất (5 cột). */
export function QualityMapCards({
  bridge,
  result,
  query,
  update,
  canFilter,
  layer = DEFAULT_MAP_LAYER,
  onLayer = () => {},
  fieldId,
  onField,
  exporter,
  drill,
  styles,
  onStyle,
  canCopyImage = false,
}: Omit<Props, "className"> & { fieldId: string; onField: (id: string) => void }) {
  const localExport = useChartExport(bridge);
  const exp = exporter ?? localExport;
  const map = result.map.quality;
  const { shapes, error } = useMapShapes(bridge, map?.key ?? null);
  const view = useMemo(() => (map ? qualityLayer(map, fieldId, layer) : null), [map, fieldId, layer]);
  const prov = view?.prov ?? null;
  const field = view?.field;
  const inFilter = view?.inFilter;
  const groups = useGroups(shapes, prov);
  const nameOf = (i: number) => (shapes ? unitName(shapes, i, (map?.provinces.length ?? 0) > 1) : "");
  const { pickable, picked, onPick, provinceOf, hint, steps } = usePick(map, prov, groups, { query, update, canFilter, result, drill, nameOf });
  const path = drill ? drillPath(drillCrumbs(drill.root, steps)) : undefined;
  const style = styles?.quality;
  const paint = useMemo(() => (field && inFilter ? mapPaint("quality", style, field.values, inFilter, true) : undefined), [field, inFilter, style]);
  const fills = useMemo(
    () => (shapes && field && inFilter ? unitFills(shapes, groups, (i) => qualityFill(field, i, inFilter[i] ?? false, paint)) : []),
    [shapes, groups, field, inFilter, paint],
  );

  if (!map || !field || !inFilter) {
    return (
      <Card title="Bản đồ chất lượng theo xã, phường" className="min-[1180px]:col-span-12">
        <span className="text-body text-muted">Không ghép được địa giới cho Tỉnh/TP trong bộ lọc.</span>
      </Card>
    );
  }
  const many = map.provinces.length > 1;
  const top = topUnits(field.values);
  const title = prov ? "Bản đồ chất lượng theo tỉnh, thành phố" : "Bản đồ chất lượng theo xã, phường";
  const share = (at: number) => `${formatNumber(field.bad[at] ?? 0)}/${formatNumber(field.denominators[at] ?? 0)} hồ sơ`;
  const qualityPicture = async () => {
    const s = shapes ?? (await loadMapShapes(bridge, map.key));
    const pic = await qualityMapPicture(map, s, field.id, layer, path, styles);
    if (!pic) throw new Error("Không vẽ được ảnh bản đồ.");
    return pic;
  };
  const exportQualityMap = () => {
    exp.exportWithParams("qmapSvg", async () => ({ ...query, only: "qmapSvg", maps: { quality: await qualityPicture() } }));
  };
  const copyQualityMap = () => {
    exp.copyPicture("qmapSvg", async () => (await qualityPicture()).png);
  };
  return (
    <>
      <Card
        title={title}
        className="min-[1180px]:col-span-7"
        aside={
          <span className="flex items-center gap-2">
            <ChartExcelButton
              chartId="qmapSvg"
              kind="map"
              busy={exp.state.busy === "qmapSvg" && exp.state.action !== "copy"}
              disabled={exp.state.busy !== null || !map.fields.some((f) => f.available)}
              onClick={exportQualityMap}
            />
            {canCopyImage ? (
              <ChartCopyButton
                chartId="qmapSvg"
                busy={exp.state.busy === "qmapSvg" && exp.state.action === "copy"}
                disabled={exp.state.busy !== null || !map.fields.some((f) => f.available)}
                onClick={copyQualityMap}
              />
            ) : null}
          </span>
        }
        tools={
          <MapTools map={map} layer={layer} onLayer={onLayer}>
            <PillMenu shrink caption="Chỉ số" value={field.label} width={380}>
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
            {onStyle ? <MapStylePill styleKey="quality" value={style ?? defaultStyle("quality")} onApply={(st) => onStyle("quality", st)} /> : null}
          </MapTools>
        }
      >
        {drill ? <DrillBar drill={drill} steps={steps} query={query} update={update} /> : null}
        <MapBody shapes={shapes} error={error}>
          {(s) => (
            <MapView
              shapes={s}
              fills={fills}
              groups={groups}
              label={`${title}, ${provincesLabel(map.provinces)}: ${field.label}`}
              pickable={pickable}
              picked={picked}
              onPick={onPick}
              tip={(i) => {
                const p = provinceOf(i);
                const at = prov ? p : i;
                const name = prov ? (prov.provinces[p] ?? s.units[i]!.province) : unitName(s, i, many);
                return (
                  <span className="flex flex-col gap-0.5">
                    <span className="font-semibold text-ink">{name}</span>
                    <span>
                      {at < 0 ? "Chưa có số liệu" : !inFilter[at] ? "Ngoài bộ lọc địa bàn" : `${formatMapValue(field.values[at] ?? null, "percent")} (${share(at)})`}
                    </span>
                  </span>
                );
              }}
            />
          )}
        </MapBody>
        <MapLegend items={qualityLegend(inFilter.some((f) => !f), paint)} />
        <MapNotes
          notes={[
            `Dữ liệu thô còn sống tại ngày chốt, theo Bộ lọc chung · tháng đánh giá ${monthLabel(map.latest)}`,
            ...(prov
              ? provinceNotes(map.unmatched, prov)
              : [map.unmatched > 0 ? `${formatNumber(map.unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định hoặc khác tên).` : null]),
            insetNote(shapes),
          ]}
          hint={hint}
        />
      </Card>
      <Card title={prov ? "Tỉnh/TP tỷ lệ cao nhất" : "Xã, phường tỷ lệ cao nhất"} className="min-[1180px]:col-span-5">
        {top.length === 0 ? (
          <span className="text-body text-muted">{prov ? "Không có Tỉnh/TP nào có hồ sơ thuộc chỉ số này." : "Không có xã, phường nào có hồ sơ thuộc chỉ số này."}</span>
        ) : null}
        <div className="flex flex-col">
          {top.map((i, n) => (
            <TopRow
              key={i}
              n={n}
              roomy
              name={prov ? (prov.provinces[i] ?? "") : (shapes?.units[i]?.name ?? "")}
              sub={!prov && many ? shapes?.units[i]?.province : null}
              value={formatMapValue(field.values[i] ?? null, "percent")}
              extra={share(i)}
            />
          ))}
        </div>
        <span className="text-footnote text-muted">
          Tỷ lệ trên hồ sơ còn sống của {prov ? "tỉnh" : "xã"} · {field.label}
        </span>
      </Card>
      {!exporter ? <ChartExportToast state={localExport.state} onDismiss={localExport.dismiss} /> : null}
    </>
  );
}

/** Mười xã hoặc tỉnh có giá trị cao nhất theo chỉ số đang vẽ trên bản đồ dịch tễ, hoặc xã đang cảnh báo dịch (PHCR). */
export function EpiMapTopCard({
  bridge,
  result,
  metricId,
  layer = DEFAULT_MAP_LAYER,
  className = "",
}: {
  bridge: Bridge;
  result: AnalysisResult;
  metricId: string;
  layer?: MapLayer;
  className?: string;
}) {
  const map = result.map.epi;
  const { shapes } = useMapShapes(bridge, map?.key ?? null);
  if (!map) return null;
  const phcr = map.phcr ?? null;
  const isPhcr = metricId === PHCR_METRIC_ID && Boolean(phcr);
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

  const { prov, metric } = epiLayer(map, metricId, layer);
  if (!metric) return null;
  const top = topUnits(metric.values);
  return (
    <Card title={prov ? "Tỉnh/TP cao nhất theo bản đồ" : "Xã, phường cao nhất theo bản đồ"} className={className}>
      {top.length === 0 ? (
        <span className="text-body text-muted">{prov ? "Không có Tỉnh/TP nào có số liệu của chỉ số này." : "Không có xã, phường nào có số liệu của chỉ số này."}</span>
      ) : null}
      <div className="flex flex-col">
        {top.map((i, n) => (
          <TopRow
            key={i}
            n={n}
            name={prov ? (prov.provinces[i] ?? "") : (shapes?.units[i]?.name ?? "")}
            sub={!prov && many ? shapes?.units[i]?.province : null}
            value={formatMapValue(metric.values[i] ?? null, metric.kind)}
          />
        ))}
      </div>
      <span className="text-footnote text-muted">{metric.label}</span>
    </Card>
  );
}
