// Màn Ghép nối HMED (concept đã duyệt 12/12/2026, nội dung theo tab Ghép nối của HEAD 1.0): số cặp và hồ sơ một nguồn, việc
// cần làm ưu tiên, tầng ghép, trạng thái quản lý OPC, chuỗi 95-95-95 (tuyến tỉnh), bộ dữ liệu chung, so sánh song song, đối
// soát tử vong HIV INFO – OPC (khi không dùng Sổ A6), lệch trạng thái, chưa ghép được, rà soát CCCD/CMND, quy tắc áp dụng.
// Danh sách có họ tên và mã hồ sơ: C# chỉ trả ở tuyến xã và tuyến tỉnh.
import { useState, type ReactNode } from "react";
import type { Bridge } from "../../bridge";
import { Legend } from "../../ui/charts";
import { Button, Card } from "../../ui/controls";
import { ChoiceList, PillMenu } from "../../ui/PillMenu";
import { HMED_STATUSES, pct, rate } from "../../work/hmed";
import {
  MANAGED,
  WARNINGS,
  cascadeBars,
  cascadeRows,
  comparisonAdvice,
  comparisonRows,
  demoText,
  priorities,
  statusDate,
  twoSourceAction,
  warningCount,
  type CascadeFilters,
  type CascadeReply,
  type Comparison,
  type ComparisonFilter,
  type DeathCase,
  type LinkQuery,
  type UnmatchedFilter,
  type LinkResult,
  type PriorityTarget,
} from "../../work/link";
import type { LinkRowsSource } from "../../work/useLink";
import { formatDate, formatNumber } from "../../work/work";
import { LinkExports, type LinkExportParams } from "./LinkExports";
import { Kpis, Pair, Person, RowsTable, Table, Tag } from "./LinkTable";

const big = "text-[34px] leading-[1.1] font-light tracking-[-0.01em]";
const selectClass =
  "min-h-10 w-full cursor-pointer rounded-[10px] bg-surface-2 px-3 text-body text-ink outline-none focus:shadow-[inset_0_0_0_2px_var(--color-brand)]";

/** Cuộn tới một mục của màn (Việc cần làm ưu tiên). */
export function jumpTo(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

type Update = (change: Partial<LinkQuery>) => void;

export function LinkCutoffPill({ result, query, update }: { result: LinkResult; query: LinkQuery; update: Update }) {
  return (
    <PillMenu caption="Ngày chốt" value={formatDate(result.cutoff)} set={query.cutoff !== null} align="right" width={300}>
      {(close) => (
        <CutoffPanel
          current={result.cutoff}
          fallback={result.defaultCutoff}
          hasHmed={result.source.hmedFiles > 0}
          onApply={(c) => {
            update({ cutoff: c });
            close();
          }}
        />
      )}
    </PillMenu>
  );
}

function CutoffPanel({ current, fallback, hasHmed, onApply }: { current: string; fallback: string; hasHmed: boolean; onApply: (c: string | null) => void }) {
  const [value, setValue] = useState(current);
  return (
    <div className="flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Xác định trạng thái tại ngày</span>
        <input type="date" value={value} onChange={(e) => setValue(e.target.value)} className={selectClass} />
      </label>
      <span className="text-footnote text-muted">
        Mặc định: {hasHmed ? "ngày khám mới nhất trong các tệp HMED" : "ngày chốt của tệp HIV INFO"} ({formatDate(fallback)}).
      </span>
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

/** Tên của lựa chọn không có tỉnh tham chiếu ở tuyến Trung ương. */
export const NATIONAL = "Toàn quốc";

/**
 * Tỉnh tham chiếu. Tuyến xã, tỉnh: chỉ hiện khi các tệp HMED thuộc từ hai tỉnh trở lên (HEAD 1.0, lk-local). Tuyến Trung ương
 * (LECH-33): luôn hiện, mặc định "Toàn quốc", chọn được một tỉnh trong các tỉnh của HIV INFO và HMED đã nạp.
 */
export function LocalProvincePill({ result, query, update }: { result: LinkResult; query: LinkQuery; update: Update }) {
  const central = result.tier.reference === true;
  const provinces = central ? (result.source.provinceChoices ?? []) : result.source.hmedProvinces;
  if (!central && provinces.length < 2) return null;
  const none = central ? NATIONAL : "Chưa chọn";
  return (
    <PillMenu caption="Tỉnh tham chiếu" value={query.localProvince || none} set={query.localProvince !== ""} align="right" width={280}>
      {(close) => (
        <div className="flex flex-col gap-2 p-3">
          <ChoiceList
            label="Tỉnh tham chiếu"
            options={[{ id: "", label: none }, ...provinces.map((p) => ({ id: p, label: p }))]}
            value={query.localProvince}
            onPick={(id) => {
              update({ localProvince: id });
              close();
            }}
          />
          <span className="px-1 text-footnote text-muted">
            {central
              ? "Toàn quốc: không chia trong tỉnh, ngoài tỉnh. Chọn một tỉnh thì bệnh nhân chỉ có ở HMED được xếp theo tỉnh đó và chuỗi 95-95-95 lọc sẵn theo tỉnh đó."
              : "Bệnh nhân chỉ có ở HMED được xếp trong tỉnh hay ngoài tỉnh theo tỉnh này."}
          </span>
        </div>
      )}
    </PillMenu>
  );
}

type Props = {
  bridge: Bridge;
  exportParams: LinkExportParams;
  rows: LinkRowsSource;
  result: LinkResult;
  cascade: { filters: CascadeFilters; setFilter: (c: Partial<CascadeFilters>) => void; estimate: string; setEstimate: (v: string) => void; reply: CascadeReply | null; error: string | null };
  onOpen: (target: PriorityTarget) => void;
  onSources: () => void;
};

export function Link({ bridge, exportParams, rows, result: r, cascade, onOpen, onSources }: Props) {
  const [filter, setFilter] = useState<ComparisonFilter>("");
  const hasHmed = r.source.hmedFiles > 0;
  const suspect = r.tiers.slice(1).reduce((n, t) => n + t.count, 0);
  const stats = [
    { k: "Có ở cả hai", v: r.link.pairs, sub: suspect ? `Trong đó ${formatNumber(suspect)} nghi trùng` : "Đều khớp theo giấy tờ" },
    { k: "Chỉ HIV INFO", v: r.link.unmatchedHiv, sub: "Chưa có thông tin điều trị" },
    { k: "Chỉ HMED", v: r.link.unmatchedHmed, sub: "Không có ở HIV INFO" },
    { k: "Khớp nhiều", v: r.link.ambiguous, sub: "Cần xác minh" },
  ];

  return (
    <>
      <span className="-mt-3 text-footnote text-muted">
        Ghép theo 5 tầng: CCCD/CMND, ngày XNKĐ, BHYT, địa chỉ thường trú, địa chỉ tạm trú/hiện tại. Trạng thái tính tại ngày chốt {formatDate(r.cutoff)}.
      </span>
      {hasHmed ? (
        <div className="flex flex-wrap items-stretch rounded-card bg-surface px-2 py-5 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          {stats.map((s, i) => (
            <div key={s.k} className={`flex flex-[1_1_150px] flex-col gap-1.5 px-[22px] py-0.5 ${i > 0 ? "border-l border-divider" : ""}`}>
              <span className="text-footnote text-muted">{s.k}</span>
              <span className={big}>{formatNumber(s.v)}</span>
              <span className="text-footnote text-muted">{s.sub}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-start gap-2 rounded-card bg-surface px-6 py-5 shadow-[inset_0_0_0_1px_var(--color-divider)]">
          <span className="text-headline font-semibold">Chưa có tệp HMED</span>
          <span className="text-body text-muted">Chỉ đối soát tử vong giữa HIV INFO và Sổ A6. Nạp tệp HMED để ghép hồ sơ điều trị.</span>
          <button type="button" onClick={onSources} className="press cursor-pointer text-body font-semibold text-brand hover:text-accent">
            Mở Nguồn dữ liệu ›
          </button>
        </div>
      )}

      <div className="grid items-start gap-[18px] min-[1180px]:grid-cols-12">
        <PriorityCard result={r} onOpen={onOpen} className={hasHmed ? "min-[1180px]:col-span-7" : "min-[1180px]:col-span-12"} />
        {hasHmed ? <TierCard result={r} onPick={(t) => (setFilter(`tier${t}` as ComparisonFilter), jumpTo("lk-compare"))} className="min-[1180px]:col-span-5" /> : null}
      </div>

      {hasHmed ? (
        <div className="grid items-start gap-[18px] min-[1180px]:grid-cols-12">
          <StatesCard result={r} className={r.tier.cascade ? "min-[1180px]:col-span-7" : "min-[1180px]:col-span-12"} />
          {r.tier.cascade ? <CascadeCard cascade={cascade} scope={cascadeScope(r)} className="min-[1180px]:col-span-5" /> : null}
        </div>
      ) : null}
      {hasHmed && r.tier.cascade ? <CascadeDetail cascade={cascade} /> : null}

      <CombinedCard result={r} />
      {hasHmed ? <CompareCard rows={rows} result={r} filter={filter} onFilter={setFilter} /> : null}
      {!r.tier.a6 ? <OpcDeathCard rows={rows} result={r} /> : null}
      {hasHmed ? <MismatchCard rows={rows} result={r} /> : null}
      <UnmatchedCard rows={rows} result={r} />
      {r.opc ? <IdentityCard rows={rows} result={r} /> : null}
      <RulesCard withA6={r.tier.a6} />
      <LinkExports bridge={bridge} kinds={["reconciliation", "warnings", "combined"]} params={exportParams} id="lk-export" />
    </>
  );
}

function PriorityCard({ result, onOpen, className }: { result: LinkResult; onOpen: (t: PriorityTarget) => void; className: string }) {
  const list = priorities(result).filter((p) => result.source.hmedFiles > 0 || p.target.screen === "a6");
  return (
    <section aria-label="Việc cần làm ưu tiên" className={`flex flex-col gap-1 rounded-card bg-surface px-6 pt-4 pb-2 shadow-[inset_0_0_0_1px_var(--color-divider)] ${className}`}>
      <h2 className="pb-1 text-headline font-semibold">Việc cần làm ưu tiên</h2>
      {list.map((p) => (
        <button
          key={p.key}
          type="button"
          onClick={() => onOpen(p.target)}
          disabled={p.count === 0}
          className="press flex cursor-pointer items-center gap-3.5 border-t border-divider py-3 text-left first-of-type:border-t-0 disabled:cursor-default disabled:opacity-60"
        >
          <span
            aria-hidden
            className={`size-2.5 flex-none rounded-pill ${p.count === 0 ? "bg-rule" : p.level === "red" ? "bg-alarm shadow-[0_0_0_4px_var(--color-alarm-wash)]" : "bg-warn shadow-[0_0_0_4px_var(--color-warn-wash)]"}`}
          />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-callout font-semibold">{p.label}</span>
            <span className="text-footnote text-muted">{p.sub}</span>
          </span>
          <b className="text-headline font-semibold">{formatNumber(p.count)}</b>
          <span aria-hidden className={`text-title3 text-muted ${p.count === 0 ? "invisible" : ""}`}>
            ›
          </span>
        </button>
      ))}
    </section>
  );
}

function TierCard({ result, onPick, className }: { result: LinkResult; onPick: (tier: number) => void; className: string }) {
  const top = Math.max(1, ...result.tiers.map((t) => t.count));
  return (
    <Card title="Tầng ghép" aside={<span className="text-footnote text-muted">{formatNumber(result.link.pairs)} cặp</span>} className={className}>
      <div className="flex flex-col gap-3">
        {result.tiers.map((t) => (
          <button key={t.tier} type="button" onClick={() => onPick(t.tier)} disabled={t.count === 0} className="press flex cursor-pointer flex-col gap-1.5 text-left disabled:cursor-default">
            <span className="flex gap-2.5 text-body">
              <span className="w-5 text-footnote text-muted">T{t.tier}</span>
              <span className="flex-1">{t.label}</span>
              <b className="font-semibold">{formatNumber(t.count)}</b>
              <span className="w-[52px] text-right text-footnote text-muted">{pct(t.count, result.link.pairs)}</span>
            </span>
            <span className="block h-2.5 overflow-hidden rounded-[5px] bg-divider">
              <span className={`block h-full rounded-[5px] ${t.tier === 1 ? "bg-brand" : "bg-warn"}`} style={{ width: `${(t.count / top) * 100}%` }} />
            </span>
          </button>
        ))}
      </div>
      <span className="text-footnote text-muted">Các cặp tầng 2–5 là nghi trùng. Rà soát trước khi cập nhật hồ sơ.</span>
    </Card>
  );
}

function StatesCard({ result, className }: { result: LinkResult; className: string }) {
  const total = result.opc?.total ?? 0;
  const states = result.states.filter((s) => s.all > 0 || s.matched > 0);
  const color = (label: string) => HMED_STATUSES.find((s) => s.label === label)?.color ?? "var(--color-rule)";
  const managed = result.states.filter((s) => MANAGED.includes(s.label)).reduce((n, s) => n + s.all, 0);
  return (
    <Card title="Trạng thái quản lý OPC" aside={<span className="text-footnote text-muted">{formatNumber(total)} bệnh nhân HMED</span>} className={className}>
      <span className="flex h-3 gap-0.5 overflow-hidden rounded-[6px]">
        {states.map((s) =>
          s.all > 0 ? <span key={s.label} title={`${s.label}: ${formatNumber(s.all)}`} style={{ width: `${(s.all / Math.max(1, total)) * 100}%`, background: color(s.label) }} /> : null,
        )}
      </span>
      <table className="w-full border-separate border-spacing-0 text-body tabular-nums">
        <thead>
          <tr className="text-footnote text-muted">
            <th scope="col" className="border-b border-divider py-2 text-left font-medium">
              Trạng thái
            </th>
            <th scope="col" className="w-[110px] border-b border-divider py-2 text-right font-medium">
              Toàn bộ OPC
            </th>
            <th scope="col" className="w-[90px] border-b border-divider py-2 text-right font-medium">
              Đã ghép
            </th>
            <th scope="col" className="w-[64px] border-b border-divider py-2 text-right font-medium">
              Tỷ lệ
            </th>
          </tr>
        </thead>
        <tbody>
          {states.map((s) => (
            <tr key={s.label}>
              <td className="border-b border-divider py-2">
                <Legend color={color(s.label)} label={s.label} />
              </td>
              <td className="border-b border-divider py-2 text-right font-semibold">{formatNumber(s.all)}</td>
              <td className="border-b border-divider py-2 text-right">{formatNumber(s.matched)}</td>
              <td className="border-b border-divider py-2 text-right text-footnote text-muted">{pct(s.all, total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <span className="text-footnote text-muted">Đang quản lý = Đang điều trị + Chuyển đến = {formatNumber(managed)} người. Tỷ lệ trên toàn bộ OPC.</span>
    </Card>
  );
}

type CascadeState = Props["cascade"];

/**
 * Ghi chú phạm vi của chuỗi 95-95-95 ở tuyến Trung ương. Mẫu số là mọi người nhiễm trong HIV INFO đã nạp, không phụ thuộc tỉnh
 * tham chiếu: "Toàn quốc" là toàn bộ dữ liệu đã nạp, chọn một tỉnh thì lọc sẵn theo tỉnh đó. Tuyến tỉnh không có ghi chú này.
 */
export function cascadeScope(r: LinkResult): string | null {
  if (r.tier.reference !== true) return null;
  return r.tier.national
    ? "Toàn quốc: mẫu số là mọi người nhiễm trong HIV INFO đã nạp, mọi tỉnh. Chỉ là số cả nước khi đã nạp dữ liệu cả nước."
    : `Lọc sẵn theo tỉnh tham chiếu ${r.localProvince}; đổi bộ lọc tỉnh ở phần chi tiết bên dưới.`;
}

function CascadeCard({ cascade, scope, className }: { cascade: CascadeState; scope: string | null; className: string }) {
  const v = cascade.reply?.result;
  const bars = v ? cascadeBars(v) : [];
  const top = Math.max(1, ...bars.map((b) => b.value ?? 0));
  const rates = v ? [null, ...(v.estimate ? [v.first95] : []), v.second95, v.coverage, v.third95] : [];
  return (
    <Card
      title="Chuỗi 95-95-95"
      aside={
        <PillMenu caption="Ước tính" value={cascade.estimate ? formatNumber(Number(cascade.estimate)) : "Chưa nhập"} set={cascade.estimate !== ""} align="right" width={300}>
          {(close) => <EstimatePanel value={cascade.estimate} onApply={(e) => (cascade.setEstimate(e), close())} />}
        </PillMenu>
      }
      className={className}
    >
      {cascade.error ? (
        <span role="alert" className="text-body text-alarm">
          {cascade.error}
        </span>
      ) : !v ? (
        <span className="text-body text-muted">Đang tính…</span>
      ) : (
        <div className="flex flex-col gap-3.5">
          {bars.map((b, i) => (
            <div key={b.label} className="flex flex-col gap-1.5">
              <span className="flex gap-2.5 text-body">
                <span className="flex-1">{b.label}</span>
                <b className="font-semibold">{b.value == null ? "–" : formatNumber(b.value)}</b>
                <span className="w-[52px] text-right text-footnote text-muted">{rates[i] != null ? rate(rates[i]) : ""}</span>
              </span>
              <span className="block h-2.5 overflow-hidden rounded-[5px] bg-divider">
                <span
                  className={`block h-full rounded-[5px] ${i === bars.length - 1 ? "bg-ok" : v.estimate && i === 0 ? "bg-brand-soft" : "bg-brand"}`}
                  style={{ width: `${((b.value ?? 0) / top) * 100}%` }}
                />
              </span>
            </div>
          ))}
        </div>
      )}
      {scope ? <span className="text-footnote text-ink">{scope}</span> : null}
      <span className="text-footnote text-muted">Tính đến ngày chốt, không theo kỳ. Số ước tính nhập tay cho đúng phạm vi đang lọc.</span>
    </Card>
  );
}

function EstimatePanel({ value, onApply }: { value: string; onApply: (v: string) => void }) {
  const [text, setText] = useState(value);
  const digits = text.replace(/\D/g, "");
  return (
    <div className="flex flex-col gap-3 p-4">
      <label className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Ước tính người nhiễm HIV còn sống trong phạm vi lọc</span>
        <input inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} className={selectClass} placeholder="Ví dụ 7000" />
      </label>
      <span className="text-footnote text-muted">Có số ước tính thì tính thêm 95 thứ nhất (biết tình trạng HIV).</span>
      <div className="flex justify-end gap-2">
        <Button kind="secondary" className="min-h-9" onClick={() => onApply("")}>
          Bỏ ước tính
        </Button>
        <Button kind="compact" disabled={!digits} onClick={() => onApply(String(Number(digits)))}>
          Áp dụng
        </Button>
      </div>
    </div>
  );
}

function CascadeDetail({ cascade }: { cascade: CascadeState }) {
  const o = cascade.reply?.options;
  const f = cascade.filters;
  const v = cascade.reply?.result;
  const choice = (caption: string, value: string, options: { value: string; label: string }[], onPick: (v: string) => void, disabled = false, all = true) => (
    <PillMenu caption={caption} value={options.find((x) => x.value === value)?.label ?? "Tất cả"} set={all && value !== ""} disabled={disabled} width={280}>
      {(close) => (
        <div className="max-h-[360px] overflow-y-auto p-3">
          <ChoiceList
            label={caption}
            options={[...(all ? [{ id: "", label: "Tất cả" }] : []), ...options.map((x) => ({ id: x.value, label: x.label }))]}
            value={value}
            onPick={(id) => (onPick(id), close())}
          />
        </div>
      )}
    </PillMenu>
  );
  return (
    <Card title="Chuỗi 95-95-95: cách tính" aside={<span className="text-footnote text-muted">Bản ghi sau ghép HIV INFO – HMED</span>}>
      <div className="flex flex-wrap items-center gap-2">
        {choice(
          "Địa bàn",
          f.residence,
          [
            { value: "current", label: "Hiện tại" },
            { value: "permanent", label: "Thường trú" },
          ],
          (id) => cascade.setFilter({ residence: id === "permanent" ? "permanent" : "current" }),
          false,
          false,
        )}
        {choice("Tỉnh", f.province, o?.provinces ?? [], (id) => cascade.setFilter({ province: id }))}
        {choice("Xã/phường", f.commune, o?.communes ?? [], (id) => cascade.setFilter({ commune: id }), !f.province)}
        {choice("Giới", f.sex, o?.sexes ?? [], (id) => cascade.setFilter({ sex: id }))}
        {choice("Nhóm tuổi", f.ageGroup, o?.ages ?? [], (id) => cascade.setFilter({ ageGroup: id }))}
      </div>
      <span className="text-footnote text-muted">Địa bàn: {f.residence === "current" ? "nơi ở hiện tại (thiếu thì lấy thường trú)" : "nơi thường trú"}.</span>
      {v ? (
        <table className="w-full table-fixed border-separate border-spacing-0 text-body tabular-nums">
          <thead>
            <tr className="text-footnote text-muted">
              <th scope="col" className="w-[30%] border-b border-divider px-3 py-2 text-left font-medium">
                Chỉ số
              </th>
              <th scope="col" className="w-[12%] border-b border-divider px-3 py-2 text-right font-medium">
                Số người
              </th>
              <th scope="col" className="w-[10%] border-b border-divider px-3 py-2 text-right font-medium">
                Tỷ lệ
              </th>
              <th scope="col" className="border-b border-divider px-3 py-2 text-left font-medium">
                Định nghĩa
              </th>
            </tr>
          </thead>
          <tbody>
            {cascadeRows(v).map((row) => (
              <tr key={row.label}>
                <td className="border-b border-divider px-3 py-2.5 align-top font-semibold">{row.label}</td>
                <td className="border-b border-divider px-3 py-2.5 text-right align-top">{row.count}</td>
                <td className={`border-b border-divider px-3 py-2.5 text-right align-top ${row.rate?.over ? "text-warn" : ""}`}>{row.rate?.text ?? ""}</td>
                <td className="border-b border-divider px-3 py-2.5 align-top text-footnote text-muted">{row.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {v ? (
        <span className="text-footnote text-muted">
          Không tính {formatNumber(v.missingDx)} hồ sơ thiếu ngày XNKĐ; {formatNumber(v.arvUnknown)} hồ sơ chưa xác định được tình trạng ARV tại ngày chốt. Tử vong theo HMED hoặc
          Sổ A6 không làm đổi mẫu số.
        </span>
      ) : null}
    </Card>
  );
}

function Section({ id, title, aside, children }: { id: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-6">
      <Card title={title} aside={aside}>
        {children}
      </Card>
    </section>
  );
}

function CombinedCard({ result }: { result: LinkResult }) {
  const c = result.combined.connection;
  return (
    <Section id="lk-combined" title="Bộ dữ liệu chung" aside={<span className="text-footnote text-muted">Mỗi người một dòng sau ghép</span>}>
      <Table
        rows={result.combined.groups}
        rowKey={(g) => `${g.nhom}|${g.subGroup}|${g.jurisdiction}`}
        columns={[
          { head: "Nguồn hồ sơ", width: "46%", cell: (g) => g.nhom },
          { head: "Trạng thái", width: "24%", cell: (g) => g.subGroup || "–" },
          { head: "Địa bàn", width: "16%", cell: (g) => g.jurisdiction || "–" },
          { head: "Số người", width: "14%", align: "right", cell: (g) => <b className="font-semibold">{formatNumber(g.count)}</b> },
        ]}
      />
      {result.source.hmedFiles > 0 ? (
        <span className="text-footnote text-muted">
          Có hồ sơ OPC đang quản lý trong nhóm HIV INFO còn sống: {formatNumber(c.connected)} / {formatNumber(c.alive)} ({rate(c.rate)}).
        </span>
      ) : null}
    </Section>
  );
}

const TIER_FILTERS: { id: ComparisonFilter; label: string }[] = [1, 2, 3, 4, 5].map((t) => ({ id: `tier${t}` as ComparisonFilter, label: `Tầng ${t}` }));

type CardProps = { rows: LinkRowsSource; result: LinkResult };

function CompareCard({ rows, result, filter, onFilter }: CardProps & { filter: ComparisonFilter; onFilter: (f: ComparisonFilter) => void }) {
  const source = comparisonRows(filter);
  const options = [
    { id: "", label: `Tất cả cặp (${formatNumber(result.counts.pairs)})` },
    ...WARNINGS.map((w) => ({ id: w.key, label: `${w.label} (${formatNumber(warningCount(result, w.key))})` })),
    ...TIER_FILTERS.map((t) => ({ ...t, label: `${t.label}: ${result.tiers[Number(t.id.slice(4)) - 1]?.label ?? ""}` })),
  ];
  const current = options.find((o) => o.id === filter)?.label ?? options[0]!.label;
  return (
    <Section
      id="lk-compare"
      title="So sánh song song HIV INFO và OPC"
      aside={
        <PillMenu caption="Hiển thị" value={current} set={filter !== ""} align="right" width={320}>
          {(close) => (
            <div className="max-h-[420px] overflow-y-auto p-3">
              <ChoiceList label="Hiển thị" options={options} value={filter} onPick={(id) => (onFilter(id as ComparisonFilter), close())} />
            </div>
          )}
        </PillMenu>
      }
    >
      <div className="flex flex-wrap gap-2">
        {WARNINGS.map((w) => {
          const n = warningCount(result, w.key);
          const on = filter === w.key;
          return (
            <button
              key={w.key}
              type="button"
              aria-pressed={on}
              onClick={() => onFilter(on ? "" : w.key)}
              className={`press inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-pill px-3.5 text-body ${on ? "bg-brand text-on-brand" : "bg-surface-2 text-ink hover:shadow-[inset_0_0_0_1px_var(--color-edge)]"}`}
            >
              {w.label}
              <b className="font-semibold">{formatNumber(n)}</b>
            </button>
          );
        })}
      </div>
      {source.list === "cmnd9" ? (
        <RowsTable
          source={rows}
          list="cmnd9"
          rowKey={(r) => r.hmed}
          columns={[
            { head: "Họ tên, mã hồ sơ", width: "30%", cell: (r) => <Person name={r.name} hivCode={r.hivCode} hmedCode={r.hmedCode} /> },
            { head: "Năm sinh / giới", width: "16%", cell: (r) => demoText(r) },
            { head: "Địa bàn", width: "30%", cell: (r) => r.area || "–" },
            { head: "Cần làm", width: "24%", cell: () => "Thu thập CCCD 12 số" },
          ]}
        />
      ) : (
        <RowsTable
          source={rows}
          list="compare"
          filter={source.filter}
          rowKey={(c) => `${c.hivIdx}-${c.hmedIdx}`}
          columns={[
            { head: "Họ tên, mã hồ sơ", width: "18%", cell: (c) => <Person name={c.name} hivCode={c.hivCode} hmedCode={c.hmedCode} /> },
            { head: "Tầng", width: "6%", cell: (c) => <Tag tone={c.tier === 1 ? "off" : "warn"}>T{c.tier}</Tag> },
            { head: "Năm sinh / giới", width: "14%", cell: (c) => <Pair nowrap hiv={demoText(c.left)} opc={demoText(c.right)} /> },
            { head: "Thường trú", width: "21%", cell: (c) => <Pair hiv={c.left.permanent} opc={c.right.permanent} /> },
            { head: "Ngày XNKĐ", width: "13%", cell: (c) => <Pair nowrap hiv={formatDate(c.left.dxDate || null)} opc={formatDate(c.right.dxDate || null)} /> },
            { head: "Cờ đối soát · đề xuất", width: "28%", cell: (c) => <Advice c={c} /> },
          ]}
        />
      )}
    </Section>
  );
}

function Advice({ c }: { c: Comparison }) {
  const a = comparisonAdvice(c);
  return (
    <span className="flex flex-col gap-1">
      {a.flags.length ? <span>{a.flags.join(" · ")}</span> : <span className="text-muted">Không có cờ</span>}
      {a.actions !== "–" ? <span className="text-footnote text-brand">{a.actions}</span> : null}
    </span>
  );
}

function OpcDeathCard({ rows, result }: CardProps) {
  const { matchedTwo, discrepancies } = result.counts.opcDeaths;
  return (
    <Section id="lk-opc-deaths" title="Đối soát tử vong HIV INFO – OPC">
      <Kpis
        items={[
          { label: "Tử vong HIV INFO", value: result.deaths.kpi.hivDeaths },
          { label: "Tử vong OPC", value: result.deaths.kpi.hmedDeaths },
          { label: "Khớp tử vong 2 nguồn", value: matchedTwo },
          { label: "Lệch tử vong HIV INFO – OPC", value: discrepancies, tone: "alarm" },
        ]}
      />
      <DeathRows rows={rows} action={twoSourceAction} />
    </Section>
  );
}

/** Danh sách lệch tử vong hai nguồn (bảng lk-opc-death-table của HEAD 1.0). */
function DeathRows({ rows, action }: { rows: LinkRowsSource; action: (row: DeathCase) => string }) {
  return (
    <RowsTable
      source={rows}
      list="opcDeaths"
      rowKey={(r, i) => `${r.hivIdx}-${r.hmedIdx}-${i}`}
      columns={[
        { head: "Họ tên, mã hồ sơ", width: "20%", cell: (r) => <Person name={r.name} hivCode={r.hivCode} hmedCode={r.hmedCode} /> },
        { head: "Năm sinh / giới", width: "11%", cell: (r) => demoText(r.demo) },
        { head: "HIV INFO · OPC", width: "22%", cell: (r) => <Pair hiv={statusDate(r.hivStatus, r.hivDate)} opc={statusDate(r.hmedStatus, r.hmedDate)} /> },
        { head: "Đề xuất", width: "17%", cell: (r) => [r.targetStatus, r.standardDeathDate ? formatDate(r.standardDeathDate) : "", r.deathDateSource].filter(Boolean).join(" · ") },
        { head: "Hướng xử lý", width: "30%", cell: action },
      ]}
    />
  );
}

function MismatchCard({ rows, result }: CardProps) {
  return (
    <Section id="lk-mismatch" title="Lệch trạng thái HIV INFO và OPC" aside={<span className="text-footnote text-muted">{formatNumber(result.counts.mismatch)} cặp</span>}>
      <RowsTable
        source={rows}
        list="mismatch"
        rowKey={(c) => `${c.hivIdx}-${c.hmedIdx}`}
        columns={[
          { head: "Họ tên, mã hồ sơ", width: "22%", cell: (c) => <Person name={c.name} hivCode={c.hivCode} hmedCode={c.hmedCode} /> },
          { head: "HIV INFO", width: "20%", cell: (c) => `${c.hivStatus} · ${c.hivTreatment || "Chưa rõ điều trị"}` },
          { head: "OPC", width: "14%", cell: (c) => c.hmedStatus },
          { head: "Ngày ARV", width: "14%", cell: (c) => <Pair nowrap hiv={formatDate(c.left.arvDate || null)} opc={formatDate(c.right.arvDate || null)} /> },
          { head: "Cảnh báo", width: "30%", cell: (c) => c.statusFlags.join(" · ") },
        ]}
      />
    </Section>
  );
}

function UnmatchedCard({ rows, result }: CardProps) {
  const [side, setSide] = useState<UnmatchedFilter>("");
  const options = [
    { id: "", label: `Tất cả (${formatNumber(result.counts.unmatched[""])})` },
    { id: "hiv", label: "Chỉ HIV INFO" },
    { id: "hmed", label: "Chỉ OPC" },
    { id: "ambiguous", label: "Khớp nhiều" },
  ];
  return (
    <Section
      id="lk-unmatched"
      title="Chưa ghép được"
      aside={
        <PillMenu caption="Hiển thị" value={options.find((o) => o.id === side)!.label} set={side !== ""} align="right" width={260}>
          {(close) => (
            <div className="p-3">
              <ChoiceList label="Hiển thị" options={options} value={side} onPick={(id) => (setSide(id as typeof side), close())} />
            </div>
          )}
        </PillMenu>
      }
    >
      <span className="text-footnote text-muted">
        Chỉ HIV INFO: {formatNumber(result.link.unmatchedHiv)} · Chỉ OPC: {formatNumber(result.link.unmatchedHmed)} · Khớp nhiều: {formatNumber(result.link.ambiguous)} nhóm.
      </span>
      <RowsTable
        source={rows}
        list="unmatched"
        filter={side}
        rowKey={(u, i) => `${u.hiv}-${u.hmed}-${i}`}
        columns={[
          { head: "Họ tên, mã hồ sơ", width: "22%", cell: (u) => <Person name={u.name} hivCode={u.hivCode} hmedCode={u.hmedCode} /> },
          { head: "Nhóm", width: "24%", cell: (u) => u.nhom },
          { head: "Trạng thái", width: "14%", cell: (u) => u.status || "–" },
          { head: "Địa bàn", width: "22%", cell: (u) => u.area || "–" },
          { head: "Giới", width: "8%", cell: (u) => u.sex || "–" },
          { head: "Nhóm tuổi", width: "10%", cell: (u) => u.ageGroup || "–" },
        ]}
      />
    </Section>
  );
}

function IdentityCard({ rows, result }: CardProps) {
  const id = result.opc!.identity;
  return (
    <Section id="lk-identity" title="Rà soát CCCD/CMND OPC">
      <Kpis
        items={[
          { label: "CMND 9 số cần đổi", value: id.cmnd9, tone: "warn" },
          { label: "CCCD 12 số", value: id.cccd12 },
          { label: "CCCD có lỗi cấu trúc", value: id.cccdErrors, tone: "alarm" },
          { label: "Sai định dạng", value: id.invalidFormat, tone: "warn" },
          { label: "Thiếu giấy tờ", value: id.missingId, tone: "warn" },
        ]}
      />
      <RowsTable
        source={rows}
        list="identities"
        rowKey={(r) => r.hmed}
        columns={[
          { head: "Họ tên, mã OPC", width: "28%", cell: (r) => <Person name={r.name} hivCode="" hmedCode={r.hmedCode} /> },
          { head: "Năm sinh / giới", width: "16%", cell: (r) => demoText(r) },
          { head: "Loại giấy tờ", width: "18%", cell: (r) => r.kind },
          { head: "Cần rà soát", width: "38%", cell: (r) => r.flags.join(" · ") || "Kiểm tra và bổ sung giấy tờ" },
        ]}
      />
    </Section>
  );
}

function RulesCard({ withA6 }: { withA6: boolean }) {
  return (
    <details className="group rounded-card bg-surface px-6 py-4 shadow-[inset_0_0_0_1px_var(--color-divider)]">
      <summary className="cursor-pointer text-headline font-semibold">Quy tắc áp dụng</summary>
      <ul className="mt-3 flex list-disc flex-col gap-2 pl-5 text-body text-muted">
        <li>
          Ghép theo họ tên chuẩn hóa, năm sinh và giới, lần lượt thêm giấy tờ, ngày XNKĐ, BHYT, địa bàn thường trú hoặc hiện tại/tạm trú. Các nhóm nhiều ứng viên được giữ để
          xác minh.
        </li>
        <li>
          Thứ tự xếp trạng thái OPC là Tử vong &gt; Chuyển đi &gt; Thiếu ngày khám (khi không có tình trạng ra khỏi chương trình và thiếu cả ngày khám gần nhất lẫn ngày hẹn tái
          khám) &gt; Bỏ trị/Mất dấu &gt; Chuyển đến &gt; Đang điều trị; nhóm “Chưa có đợt điều trị” giữ nguyên. Mốc quá hẹn là trên 90 ngày tính đến ngày chốt. Nhóm “Thiếu ngày
          khám” không tính là đang điều trị và không tính là mất dấu. Danh sách quản lý hiện tại gồm Đang điều trị và Chuyển đến.
        </li>
        {withA6 ? <li>Sổ A6 gộp dòng lặp theo họ tên, ngày sinh và ngày tử vong. Ca chưa ghép được vào hồ sơ HIV INFO hoặc HMED chỉ được tính tổng.</li> : null}
        <li>
          {withA6 ? "Ngày tử vong đề xuất ưu tiên Sổ A6, HMED rồi HIV INFO." : "Ngày tử vong đề xuất ưu tiên HMED rồi HIV INFO."} Kiểm tra tình trạng sống còn và giấy tờ trước
          khi cập nhật hệ thống nguồn.
        </li>
        <li>Đối chiếu giấy tờ OPC theo độ dài. Với CCCD 12 số, kiểm tra mã tỉnh, giới, thế kỷ và năm sinh.</li>
      </ul>
    </details>
  );
}
