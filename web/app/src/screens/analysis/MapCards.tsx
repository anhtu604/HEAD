// Thẻ bản đồ theo xã của màn Tình hình dịch (11 chỉ số, concept đã duyệt) và Chất lượng dữ liệu (4 chỉ số chất lượng),
// kèm danh sách xã có giá trị cao nhất cho bản đồ chất lượng. Bấm vào xã để lọc theo xã (trừ tuyến xã).
import { useCallback, useMemo, useState } from "react";
import type { Bridge } from "../../bridge";
import { MapLegend, MapView, useMapShapes } from "../../ui/CommuneMap";
import { Card } from "../../ui/controls";
import { PillMenu } from "../../ui/PillMenu";
import { setFilter, type AnalysisQuery, type AnalysisResult } from "../../work/analysis";
import {
  formatMapValue,
  metricFill,
  metricLegend,
  monthLabel,
  provincesLabel,
  qualityFill,
  qualityLegend,
  toggleCommune,
  topUnits,
  type EpiMap,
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
  className?: string;
};

/** Danh sách chọn một mục trong bảng nổi của viên "Chỉ số". */
function Choice({ label, options, value, onPick }: { label: string; options: { id: string; label: string; disabled?: boolean }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col p-1.5">
      {options.map((o) => {
        const on = o.id === value;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={o.disabled}
            onClick={() => onPick(o.id)}
            className={`flex min-h-10 cursor-pointer items-center gap-3 rounded-[10px] px-3 text-left text-body hover:bg-surface-2 disabled:cursor-default disabled:opacity-50 ${on ? "font-semibold text-brand" : "text-ink"}`}
          >
            <span aria-hidden className={`size-2 flex-none rounded-full ${on ? "bg-brand" : "bg-transparent"}`} />
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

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

export function EpiMapCard({ bridge, result, query, update, canFilter, className = "", metricId, onMetric }: Props & { metricId: string; onMetric: (id: string) => void }) {
  const map = result.map.epi;
  const { shapes, error } = useMapShapes(bridge, map?.key ?? null);
  const metric = map?.metrics.find((m) => m.id === metricId) ?? map?.metrics[0];
  const { pickable, picked, onPick } = usePick(map, query, update, canFilter);
  const fills = useMemo(() => (map && metric ? map.inFilter.map((f, i) => metricFill(metric, i, f)) : []), [map, metric]);

  if (!map || !metric) {
    return (
      <Card title="Bản đồ theo xã, phường" className={className}>
        <span className="text-body text-muted">Không ghép được địa giới cho Tỉnh/TP trong bộ lọc.</span>
      </Card>
    );
  }
  const many = map.provinces.length > 1;
  const outside = map.inFilter.some((f) => !f);
  return (
    <Card
      title="Bản đồ theo xã, phường"
      className={className}
      aside={
        <PillMenu caption="Chỉ số" value={metric.label} width={340} align="right">
          {(close) => (
            <Choice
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
      }
    >
      <MapBody shapes={shapes} error={error}>
        {(s) => (
          <MapView
            shapes={s}
            fills={fills}
            label={`Bản đồ theo xã, phường, ${provincesLabel(map.provinces)}: ${metric.label}`}
            pickable={pickable}
            picked={picked}
            onPick={onPick}
            tip={(i) => (
              <span className="flex flex-col gap-0.5">
                <span className="font-semibold text-ink">{unitName(s, i, many)}</span>
                <span>{map.inFilter[i] ? formatMapValue(metric.values[i] ?? null, metric.kind) : "Ngoài bộ lọc địa bàn"}</span>
              </span>
            )}
          />
        )}
      </MapBody>
      <MapLegend items={metricLegend(metric, outside)} />
      <MapNotes
        notes={[
          `Dữ liệu đã lọc trùng, theo Bộ lọc chung · tháng đánh giá ${monthLabel(map.latest)}${metric.id === "period" ? ` · kỳ ${result.period.label}` : ""}`,
          map.unmatched > 0 ? `${formatNumber(map.unmatched)} hồ sơ chưa ghép được vào ranh giới xã (chưa xác định hoặc khác tên).` : null,
          shapes?.island ? "* Côn Đảo vẽ riêng, không theo tỷ lệ." : null,
        ]}
        hint={canFilter ? "Bấm vào xã để lọc theo xã" : null}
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

/** Bản đồ chất lượng (7 cột) và mười xã có tỷ lệ cao nhất (5 cột). */
export function QualityMapCards({ bridge, result, query, update, canFilter }: Omit<Props, "className">) {
  const map = result.map.quality;
  const [fieldId, setFieldId] = useState("flag");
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
  return (
    <>
      <Card
        title="Bản đồ chất lượng theo xã, phường"
        className="min-[1180px]:col-span-7"
        aside={
          <PillMenu caption="Chỉ số" value={field.label} width={380} align="right">
            {(close) => (
              <Choice
                label="Chỉ số của bản đồ chất lượng"
                options={map.fields.map((f) => ({ id: f.id, label: f.available ? f.label : `${f.label} (tệp không có cột)`, disabled: !f.available }))}
                value={field.id}
                onPick={(id) => {
                  setFieldId(id);
                  close();
                }}
              />
            )}
          </PillMenu>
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
            shapes?.island ? "* Côn Đảo vẽ riêng, không theo tỷ lệ." : null,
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
    </>
  );
}

/** Mười xã có giá trị cao nhất theo chỉ số đang vẽ trên bản đồ dịch tễ. */
export function EpiMapTopCard({ bridge, result, metricId, className = "" }: { bridge: Bridge; result: AnalysisResult; metricId: string; className?: string }) {
  const map = result.map.epi;
  const { shapes } = useMapShapes(bridge, map?.key ?? null);
  const metric = map?.metrics.find((m) => m.id === metricId) ?? map?.metrics[0];
  if (!map || !metric) return null;
  const many = map.provinces.length > 1;
  const top = topUnits(metric.values);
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
            <span className="text-callout font-semibold">{formatMapValue(metric.values[i] ?? null, metric.kind)}</span>
          </div>
        ))}
      </div>
      <span className="text-footnote text-muted">{metric.label}</span>
    </Card>
  );
}
