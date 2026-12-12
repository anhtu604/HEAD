// Thanh lọc chung của Tình hình dịch và Chất lượng dữ liệu; viên Kỳ báo cáo và Ngày chốt.
import { useState } from "react";
import { Button, Segmented } from "../../ui/controls";
import { CheckList, PillMenu } from "../../ui/PillMenu";
import {
  FILTERS,
  MONTHS,
  activeFilterCount,
  filterValue,
  periodPill,
  setFilter,
  type AnalysisQuery,
  type AnalysisResult,
  type PeriodQuery,
} from "../../work/analysis";
import { formatDate } from "../../work/work";

type Props = {
  result: AnalysisResult;
  query: AnalysisQuery;
  update: (change: Partial<AnalysisQuery>) => void;
  withPeriod?: boolean;
};

export function FilterBar({ result, query, update, withPeriod }: Props) {
  const options = result.filters.options;
  const applied = result.filters.applied;
  const any = activeFilterCount(query.filter) > 0 || (withPeriod === true && query.period !== null);
  return (
    <div className="flex flex-wrap items-center gap-2">
      {FILTERS.filter((f) => options[f.key]).map((f) => {
        const selected = applied[f.key] ?? [];
        return (
          <PillMenu key={f.key} caption={f.label} value={filterValue(selected, options[f.key])} set={selected.length > 0}>
            {() => (
              <CheckList
                label={f.label}
                options={options[f.key] ?? []}
                selected={query.filter[f.key] ?? []}
                onChange={(values) => update({ filter: setFilter(query.filter, f.key, values) })}
              />
            )}
          </PillMenu>
        );
      })}
      {withPeriod ? (
        <>
          <span aria-hidden className="mx-1.5 h-6 w-px bg-rule" />
          <PillMenu caption="Kỳ báo cáo" value={periodPill(result.period)} set={query.period !== null} width={340}>
            {(close) => (
              <PeriodPanel
                period={basePeriod(query, result)}
                years={result.dataYears}
                onApply={(p) => {
                  update({ period: p });
                  close();
                }}
              />
            )}
          </PillMenu>
          <Segmented
            label="Cách so sánh các năm"
            value={basePeriod(query, result).full ? "full" : "same"}
            options={[
              { value: "same", label: "Cùng kỳ" },
              { value: "full", label: "Cả năm" },
            ]}
            onChange={(v) => update({ period: { ...basePeriod(query, result), full: v === "full" } })}
          />
        </>
      ) : null}
      {any ? (
        <button
          type="button"
          onClick={() => update(withPeriod ? { filter: {}, period: null } : { filter: {} })}
          className="press ml-1.5 cursor-pointer text-body font-semibold text-brand hover:text-accent"
        >
          Xóa lọc
        </button>
      ) : null}
    </div>
  );
}

/** Kỳ đang chọn: kỳ vừa đặt (kể cả khi kết quả mới chưa về), không thì kỳ mặc định của tệp. */
function basePeriod(query: AnalysisQuery, result: AnalysisResult): PeriodQuery {
  const p = query.period ?? result.period;
  return { y1: p.y1, y2: p.y2, m1: p.m1, m2: p.m2, full: p.full };
}

const selectClass =
  "min-h-10 w-full cursor-pointer rounded-[10px] bg-surface-2 px-3 text-body text-ink outline-none focus:shadow-[inset_0_0_0_2px_var(--color-brand)]";

function PeriodPanel({ period, years, onApply }: { period: PeriodQuery; years: number[]; onApply: (p: PeriodQuery) => void }) {
  const [draft, setDraft] = useState<PeriodQuery>({ y1: period.y1, y2: period.y2, m1: period.m1, m2: period.m2, full: period.full });
  const yearList = years.length > 0 ? years : [period.y1, period.y2];
  const invalid = draft.y2 < draft.y1;
  const field = (label: string, value: number, list: number[], set: (v: number) => void, prefix = "") => (
    <label className="flex flex-col gap-1.5">
      <span className="text-footnote text-muted">{label}</span>
      <select value={value} onChange={(e) => set(Number(e.target.value))} className={selectClass}>
        {list.map((v) => (
          <option key={v} value={v}>
            {prefix}
            {v}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="grid grid-cols-2 gap-3">
        {field("Từ năm", draft.y1, yearList, (v) => setDraft({ ...draft, y1: v }))}
        {field("Đến năm", draft.y2, yearList, (v) => setDraft({ ...draft, y2: v }))}
        {field("Từ tháng", draft.m1, MONTHS, (v) => setDraft({ ...draft, m1: v }), "Tháng ")}
        {field("Đến tháng", draft.m2, MONTHS, (v) => setDraft({ ...draft, m2: v }), "Tháng ")}
      </div>
      {invalid ? <span className="text-footnote text-alarm">Năm kết thúc phải từ năm bắt đầu trở đi.</span> : null}
      <Button kind="compact" disabled={invalid} onClick={() => onApply(draft)} className="self-end">
        Áp dụng
      </Button>
    </div>
  );
}

/** Viên Ngày chốt: mặc định là ngày XNKĐ mới nhất của tệp; người dùng đặt ngày khác được. */
export function CutoffPill({ result, query, update }: Omit<Props, "withPeriod">) {
  return (
    <PillMenu caption="Ngày chốt" value={formatDate(result.cutoff)} set={query.cutoff !== null} align="right" width={300}>
      {(close) => (
        <CutoffPanel
          current={result.cutoff}
          fallback={result.defaultCutoff}
          onApply={(c) => {
            update({ cutoff: c, period: null });
            close();
          }}
        />
      )}
    </PillMenu>
  );
}

function CutoffPanel({ current, fallback, onApply }: { current: string | null; fallback: string | null; onApply: (c: string | null) => void }) {
  const [value, setValue] = useState(current ?? "");
  return (
    <div className="flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Tính còn sống, tử vong và kỳ báo cáo đến ngày</span>
        <input type="date" value={value} onChange={(e) => setValue(e.target.value)} className={selectClass} />
      </label>
      <span className="text-footnote text-muted">Mặc định: ngày XNKĐ mới nhất trong tệp ({formatDate(fallback)}).</span>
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
