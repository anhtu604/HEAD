import type { ImportOutcome } from "../../work/useWork";
// G10a. Lưu tuyến trước khi nạp nguồn có giới hạn tuyến, để backend luôn kiểm tra quyền.
import { SourceButton, SourceReport, useSourceReports } from "../../work/SourceButton";
import { available, describe } from "../../work/sourceAccess";
import { HelpEntry } from "../../help/HelpEntry";
import { displayVersion, FULL_NAME } from "../../ui/brand";
import { VietnamMap } from "../../ui/VietnamMap";
import { VN_PROVINCES } from "../../ui/vietnamMapData";
import { useEffect, useState } from "react";
import { BridgeRequestError, type Bridge } from "../../bridge";
import type { HostInfo } from "../../host";
import { initials, type SessionStatus } from "../../session/session";
import { Avatar, Button } from "../../ui/controls";
import { onRadioKey } from "../../ui/focus";
import { NavIcon } from "../../ui/icons";
import { Logo } from "../../ui/Logo";
import { Picker } from "../../ui/Picker";

import {
  datasetLine,
  draftComplete,
  draftFrom,
  forPlace,
  placeTitle,
  TIER_CARDS,
  type Catalog,
  type Commune,
  sourcesFor, type DatasetKind, type DataList,
  type Draft,
  type TierId,
  type TierSelection,
} from "../../work/work";

type Props = {
  bridge: Bridge;
  status: SessionStatus;
  host?: HostInfo | null;
  tier: TierSelection | null;
  data: DataList;
  onDataChanged: () => void;
  onEnter: (tier: TierSelection, reports: ImportOutcome[]) => void;
  /** Có khi mở từ khung chính để đổi tuyến: quay lại mà không lưu. */
  onCancel?: (() => void) | undefined;
};

const BARS = [8, 13, 18, 22];

export function TierPicker({ bridge, status, host, tier, data: stored, onDataChanged, onEnter, onCancel }: Props) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(tier));
  const { report, reports, notices, setReports } = useSourceReports();
  useEffect(() => setReports([]), [draft.id, draft.provinceCode, draft.communeCode, draft.institute, setReports]);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [communes, setCommunes] = useState<{ province: string; list: Commune[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const busy = loading || saving;

  useEffect(() => {
    bridge
      .call<Catalog>("tier.catalog")
      .then(setCatalog)
      .catch(() => setError("Không đọc được danh mục địa bàn."));
  }, [bridge]);

  const province = draft.provinceCode;
  useEffect(() => {
    if (draft.id !== "XA" || !province || communes?.province === province) return;
    let stale = false;
    bridge
      .call<Commune[]>("tier.communes", { provinceCode: province })
      .then((list) => {
        if (!stale) setCommunes({ province, list });
      })
      .catch(() => setError("Không đọc được danh sách xã, phường."));
    return () => {
      stale = true;
    };
  }, [bridge, draft.id, province, communes?.province]);

  const pickTier = (id: TierId) => setDraft((d) => ({ ...d, id }));
  const pickProvince = (code: string) => setDraft((d) => (d.provinceCode === code ? d : { ...d, provinceCode: code, communeCode: null }));
  const communeList = communes?.province === province ? communes.list : null;

  const names = {
    province: catalog?.provinces.find((p) => p.code === draft.provinceCode)?.name,
    commune: communeList?.find((c) => c.code === draft.communeCode)?.name,
    institute: catalog?.institutes.find((i) => i.id === draft.institute)?.name,
  };

  const save = async (choice: Draft) => {
    setError(null);
    const { id, ...area } = choice;
    try { return await bridge.call<TierSelection>("tier.set", { id, area }); }
    catch (e) {
      setError(e instanceof BridgeRequestError ? e.message : "Không lưu được tuyến.");
      return null;
    }
  };
  const prepare = async (kind: DatasetKind) =>
    (kind !== "a6" && kind !== "tt05") || !!(await save(draft));
  const enter = async (cancel = false) => {
    setSaving(true);
    const saved = await save(cancel ? draftFrom(tier) : draft);
    if (saved) {
      if (cancel) onCancel?.();
      else onEnter(saved, reports);
    }
    setSaving(false);
  };

  const complete = draftComplete(draft);
  const mapHighlight =
    draft.id === "TW"
      ? VN_PROVINCES.map(([code]) => code)
      : (draft.id === "XA" || draft.id === "TINH") && draft.provinceCode
        ? [draft.provinceCode]
        : [];
  const blocker = !complete ? "Chọn đủ địa bàn để vào phân tích" : null;
  const data = forPlace(stored, draft.id, draft);
  const have = available(data, draft.id);

  return (
    <div className="flex min-h-screen flex-wrap bg-canvas">
      <aside className="flex max-w-[460px] flex-[1_1_380px] flex-col gap-7 bg-rail px-11 py-12 text-on-rail">
        <div className="flex items-center gap-3.5">
          <Logo size={44} />
          <span className="flex flex-col">
            <span className="text-title1 font-semibold">HEAD</span>
            <span className="text-footnote text-on-rail-dim">{FULL_NAME}</span>
          </span>
        </div>
        {/* Bản đồ Việt Nam: tỉnh đang chọn (tuyến xã, tỉnh) hoặc cả nước (tuyến Trung ương) tô đậm hơn. */}
        <div className="relative min-h-[220px] flex-[3_1_0]">
          <VietnamMap tone="rail" highlight={mapHighlight} labelSize={24} className="absolute inset-0 size-full" />
        </div>
        <div key={placeTitle(draft, names)} className="fade-in text-title2 font-semibold">
          {placeTitle(draft, names)}
        </div>
        <div className="flex-1" />
        <HelpEntry />
        <div className="flex flex-col gap-1.5 text-footnote text-on-rail-dim">
          <span className="flex items-center gap-2">
            <NavIcon name="shield" size={16} />
            Ngoại tuyến hoàn toàn · dữ liệu không rời khỏi máy
          </span>
          <span>HEAD {displayVersion(host?.appVersion)} · © 2026 Cục Phòng bệnh</span>
        </div>
      </aside>

      <main className="fade-in flex min-w-0 flex-[999_1_560px] flex-col gap-8 px-14 pt-[52px] pb-12">
        <div className="flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={() => void bridge.call("session.lock").catch(() => {})}
            aria-label="Khóa ngay"
            className="press grid size-10 cursor-pointer place-items-center rounded-pill text-muted shadow-[inset_0_0_0_1px_var(--color-edge)] hover:text-ink"
          >
            <NavIcon name="lock" size={18} />
          </button>
          <span role="img" aria-label={`Tài khoản: ${status.userName ?? ""}`}>
            <Avatar text={initials(status.userName)} size={40} />
          </span>
        </div>

        <section inert={busy} className="flex flex-col gap-4">
          <h1 className="text-title1 font-semibold">Tuyến công tác</h1>
          <div role="radiogroup" aria-label="Tuyến công tác" onKeyDown={onRadioKey} className="grid max-w-[1000px] grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-3.5">
            {TIER_CARDS.map((t, i) => {
              const on = t.id === draft.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  tabIndex={on || (!draft.id && i === 0) ? 0 : -1}
                  aria-label={`${t.name}: ${t.sub}`}
                  onClick={() => pickTier(t.id)}
                  className={`press flex cursor-pointer flex-col gap-3.5 rounded-[16px] px-[18px] pt-[18px] pb-4 text-left transition-[box-shadow,background-color] ${
                    on ? "bg-chosen shadow-[inset_0_0_0_2px_var(--color-brand)]" : "bg-surface shadow-[inset_0_0_0_1px_var(--color-edge)] hover:shadow-[inset_0_0_0_1px_var(--color-brand)]"
                  }`}
                >
                  <span className="flex h-[22px] items-end gap-[3px]" aria-hidden>
                    {BARS.map((h, i) => (
                      <span key={h} className={`w-1.5 rounded-[3px] ${i < t.level ? "bg-brand" : "bg-edge"}`} style={{ height: h }} />
                    ))}
                  </span>
                  <span className="flex flex-col gap-1">
                    <span className="text-headline font-semibold">{t.name}</span>
                    <span className={`text-footnote ${on ? "text-muted-chosen" : "text-muted"}`}>{t.sub}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section inert={busy} className="flex flex-col gap-4">
          <h2 className="text-title2 font-semibold">Địa bàn</h2>
          <div className="grid max-w-[760px] grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-3.5">
            {draft.id === "XA" || draft.id === "TINH" ? (
              <Picker
                label="Tỉnh, thành phố"
                placeholder="Chọn tỉnh, thành phố"
                value={draft.provinceCode}
                loading={!catalog}
                disabled={!catalog}
                options={(catalog?.provinces ?? []).map((p) => ({ value: p.code, label: p.name, hint: `${p.communes} xã` }))}
                onChange={pickProvince}
              />
            ) : null}
            {draft.id === "XA" ? (
              <Picker
                label="Xã, phường, đặc khu"
                placeholder={draft.provinceCode ? "Chọn xã, phường" : "Chọn tỉnh trước"}
                value={draft.communeCode}
                loading={!!draft.provinceCode && !communeList}
                disabled={!communeList}
                options={(communeList ?? []).map((c) => ({ value: c.code, label: c.name }))}
                onChange={(code) => setDraft((d) => ({ ...d, communeCode: code }))}
              />
            ) : null}
            {draft.id === "TINH" ? (
              <div className="flex items-end pb-3 text-footnote text-muted">So sánh với khu vực Viện phụ trách theo QĐ 1108/QĐ-BYT</div>
            ) : null}
            {draft.id === "VIEN" ? (
              <Picker
                label="Viện khu vực"
                placeholder="Chọn Viện khu vực"
                value={draft.institute}
                loading={!catalog}
                disabled={!catalog}
                options={(catalog?.institutes ?? []).map((i) => ({ value: i.id, label: i.name, hint: `${i.provinces} tỉnh` }))}
                onChange={(id) => setDraft((d) => ({ ...d, institute: id }))}
              />
            ) : null}
            {draft.id === "TW" ? <div className="col-span-full text-callout text-muted">Toàn quốc · 34 tỉnh, thành phố · 4 Viện khu vực</div> : null}
          </div>
        </section>

        <section className="flex max-w-[1000px] flex-col gap-3">
          <h2 className="text-title2 font-semibold">Bạn đang có dữ liệu nào?</h2>
          <p className="text-footnote text-muted">Có thể nạp nhiều nguồn hoặc vào HEAD trước. Nạp {draft.id === "XA" ? "Sổ A6, Thông tư 05" : "Thông tư 05"} sẽ lưu tuyến đang chọn.</p>
          <div className="grid grid-cols-3 gap-3">
            <SourceReport value={report}>
            {sourcesFor(draft.id).filter(s => s.kind !== "tt05year").map(({ kind, name }) => {
              const files = data.datasets.filter(d => d.active && d.kind === kind);
              const restricted = kind === "tt05" || kind === "a6";
              return <div key={kind} className="flex min-w-0 flex-col gap-2 rounded-[16px] border border-edge bg-surface p-4">
                <h3 className="text-headline font-semibold text-brand">{kind === "a6" ? "Sổ A6" : name}</h3>
                <p className="text-footnote text-muted">{describe(kind === "hivinfo" ? "epi" : kind, draft.id)}</p>
                {!!files.length && <div className="max-h-36 overflow-y-auto text-footnote">
                  {files.map(file => <div className="border-t border-divider py-1" key={file.id}>
                    <b className="break-all">{file.fileName}</b>
                    <p className="text-muted">{datasetLine(file)}</p>
                  </div>)}
                </div>}
                <div className="mt-auto flex flex-col items-start gap-2 [&>button]:order-last">
                  <SourceButton bridge={bridge} kind={kind} onDataChanged={onDataChanged} prepare={prepare} onBusy={setLoading}
                    disabled={busy || (restricted && !complete)} label={!files.length ? "Nạp tệp" : kind === "hivinfo" ? "Chọn tệp khác" : "Nạp thêm"} />
                </div>
              </div>;
            })}
            </SourceReport>
          </div>
          {notices}
        </section>

        {error ? (
          <div role="alert" className="max-w-[760px] rounded-[12px] bg-alarm-wash px-4 py-3 text-body">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-[18px] pt-1">
          <Button kind="primary" className="px-[26px] text-headline" busy={saving} disabled={!!blocker || busy} onClick={() => void enter()}>
            {have.size ? "Vào HEAD" : "Vào, nạp dữ liệu sau"}
            <NavIcon name="arrow" />
          </Button>
          {onCancel ? (
            <Button kind="secondary" className="min-h-11" disabled={busy} onClick={() => void enter(true)}>
              Giữ tuyến cũ
            </Button>
          ) : null}
          <span className="text-footnote text-muted">{blocker ?? "Có thể đổi tuyến bất cứ lúc nào trong Cài đặt"}</span>
        </div>
      </main>
    </div>
  );
}

