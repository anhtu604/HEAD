// Thẻ bản đồ của màn Tình hình dịch (11 chỉ số, concept đã duyệt) và Chất lượng dữ liệu (4 chỉ số chất lượng), kèm danh sách
// có giá trị cao nhất. Bản đồ từ 2 tỉnh có hai lớp Tỉnh | Xã (concept docs/concept/BanDoTinh.html, duyệt 17/12/2026): lớp tỉnh
// bấm tỉnh để lọc theo tỉnh (chỉ khi có bộ lọc Tỉnh/TP), lớp xã bấm xã để lọc theo xã (trừ tuyến xã).
import { useCallback, useMemo, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { MapLegend, MapView, useMapShapes } from "../../ui/CommuneMap";
import { Card, Segmented } from "../../ui/controls";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import { setFilter, type AnalysisQuery, type AnalysisResult } from "../../work/analysis";
import {
  epiLayer,
  formatMapValue,
  insetNote,
  metricFill,
  metricLegend,
  monthLabel,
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
import { formatNumber } from "../../work/work";

type Props = {
  bridge: Bridge;
  result: AnalysisResult;
  query: AnalysisQuery;
  update: (change: Partial<AnalysisQuery>) => void;
  /** Bấm xã để lọc (tuyến xã đã cố định địa bàn nên không lọc được). */
  canFilter: boolean;
  /** Lớp đã chọn của bản đồ nhiều tỉnh (chung cho hai màn và ảnh xuất). */
  layer: MapLayer;
  onLayer: (layer: MapLayer) => void;
  className?: string;
};

type ProvinceView = { provinces: string[]; inFilter: boolean[]; filterValues: string[][] };

/**
 * Bấm để lọc, dùng chung cho hai bản đồ. Lớp xã: lọc theo khóa xã của hồ sơ trong xã. Lớp tỉnh: Tỉnh/TP của Bộ lọc chung
 * chuyển về tỉnh đó (bản đồ còn một tỉnh, hiện các xã); chỉ khi tuyến có bộ lọc Tỉnh/TP và tỉnh trong bộ lọc địa bàn.
 */
function usePick(
  map: EpiMap | QualityMap | null,
  prov: ProvinceView | null,
  groups: number[] | null,
  { query, update, canFilter, result }: Pick<Props, "query" | "update" | "canFilter" | "result">,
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
  const onPick = (i: number) => {
    if (prov) {
      const values = prov.filterValues[provinceOf(i)] ?? [];
      if (values.length > 0) update({ filter: setFilter(query.filter, "province", values) });
      return;
    }
    update({ filter: setFilter(query.filter, "communeKey", toggleCommune(current, map?.communeKeys[i] ?? [])) });
  };
  const hint = prov ? (canProvince ? "Bấm vào tỉnh để xem theo xã" : null) : canFilter ? "Bấm vào xã để lọc theo xã" : null;
  return { pickable, picked, onPick, provinceOf, hint };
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

/** Nút chuyển lớp, chỉ có khi bản đồ có lớp tỉnh (từ 2 tỉnh), cạnh nút chọn chỉ số. */
function MapAside({ map, layer, onLayer, children }: { map: EpiMap | QualityMap; layer: MapLayer; onLayer: (l: MapLayer) => void; children: ReactNode }) {
  return (
    <span className="flex flex-wrap items-center justify-end gap-2">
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
  layer,
  onLayer,
  className = "",
  metricId,
  onMetric,
}: Props & { metricId: string; onMetric: (id: string) => void }) {
  const map = result.map.epi;
  const { shapes, error } = useMapShapes(bridge, map?.key ?? null);
  const view = useMemo(() => (map ? epiLayer(map, metricId, layer) : null), [map, metricId, layer]);
  const prov = view?.prov ?? null;
  const metric = view?.metric;
  const inFilter = view?.inFilter;
  const groups = useGroups(shapes, prov);
  const { pickable, picked, onPick, provinceOf, hint } = usePick(map, prov, groups, { query, update, canFilter, result });
  const fills = useMemo(
    () => (shapes && metric && inFilter ? unitFills(shapes, groups, (i) => metricFill(metric, i, inFilter[i] ?? false)) : []),
    [shapes, groups, metric, inFilter],
  );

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
  return (
    <Card
      title={title}
      className={className}
      aside={
        <MapAside map={map} layer={layer} onLayer={onLayer}>
          <PillMenu caption="Chỉ số" value={metric.label} width={340} align="right">
            {(close) => (
              <ChoiceList
                label="Chỉ số của bản đồ"
                options={map.metrics}
                value={metric.id}
                onPick={(id) => {
                  onMetric(id);
                  close();
                }}
              />
            )}
          </PillMenu>
        </MapAside>
      }
    >
      <MapBody shapes={shapes} error={error}>
        {(s) => (
          <MapView
            shapes={s}
            fills={fills}
            groups={groups}
            label={`${title}, ${provincesLabel(map.provinces)}: ${metric.label}`}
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
                  <span>{at < 0 ? "Chưa có số liệu" : inFilter[at] ? formatMapValue(metric.values[at] ?? null, metric.kind) : "Ngoài bộ lọc địa bàn"}</span>
                </span>
              );
            }}
          />
        )}
      </MapBody>
      <MapLegend items={metricLegend(metric, outside)} />
      <MapNotes
        notes={[
          `Dữ liệu đã lọc trùng, theo Bộ lọc chung · tháng đánh giá ${monthLabel(map.latest)}${metric.id === "period" ? ` · kỳ ${result.period.label}` : ""}`,
          ...(prov
            ? provinceNotes(map.unmatched, prov)
            : [map.unmatched > 0 ? `${formatNumber(map.unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định hoặc khác tên).` : null]),
          insetNote(shapes),
        ]}
        hint={hint}
      />
    </Card>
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
  layer,
  onLayer,
  fieldId,
  onField,
}: Omit<Props, "className"> & { fieldId: string; onField: (id: string) => void }) {
  const map = result.map.quality;
  const { shapes, error } = useMapShapes(bridge, map?.key ?? null);
  const view = useMemo(() => (map ? qualityLayer(map, fieldId, layer) : null), [map, fieldId, layer]);
  const prov = view?.prov ?? null;
  const field = view?.field;
  const inFilter = view?.inFilter;
  const groups = useGroups(shapes, prov);
  const { pickable, picked, onPick, provinceOf, hint } = usePick(map, prov, groups, { query, update, canFilter, result });
  const fills = useMemo(
    () => (shapes && field && inFilter ? unitFills(shapes, groups, (i) => qualityFill(field, i, inFilter[i] ?? false)) : []),
    [shapes, groups, field, inFilter],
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
  return (
    <>
      <Card
        title={title}
        className="min-[1180px]:col-span-7"
        aside={
          <MapAside map={map} layer={layer} onLayer={onLayer}>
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
          </MapAside>
        }
      >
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
        <MapLegend items={qualityLegend(inFilter.some((f) => !f))} />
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
    </>
  );
}

/** Mười xã hoặc tỉnh có giá trị cao nhất theo chỉ số đang vẽ trên bản đồ dịch tễ. */
export function EpiMapTopCard({
  bridge,
  result,
  metricId,
  layer,
  className = "",
}: {
  bridge: Bridge;
  result: AnalysisResult;
  metricId: string;
  layer: MapLayer;
  className?: string;
}) {
  const map = result.map.epi;
  const { shapes } = useMapShapes(bridge, map?.key ?? null);
  if (!map) return null;
  const { prov, metric } = epiLayer(map, metricId, layer);
  if (!metric) return null;
  const many = map.provinces.length > 1;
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
