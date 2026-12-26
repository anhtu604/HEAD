// Khung chỉnh màu và thang đo của một bản đồ (D11): bảng màu, cách chia thang, số mức, ngưỡng tự nhập; nút "Mặc định" trả về
// màu và thang của HEAD 1.0. Không dùng cho chế độ Cảnh báo dịch (PHCR).
import { useState } from "react";
import { Button, Segmented } from "../../ui/controls";
import { onRadioKey } from "../../ui/focus";
import { PillMenu } from "../../ui/PillMenu";
import {
  isDefaultStyle,
  MAX_LEVELS,
  METHODS,
  MIN_LEVELS,
  PALETTE_CHOICES,
  PALETTES,
  paletteColors,
  styleError,
  defaultStyle,
  type MapStyle,
  type MapStyleKey,
  type ScaleMethod,
} from "../../work/mapStyle";

/** Chữ ngắn trên viên: "Mặc định", tên bảng màu (chỉ đổi màu) hoặc "Phân vị · 6 mức". */
export function styleSummary(key: MapStyleKey, s: MapStyle): string {
  if (isDefaultStyle(key, s)) return "Mặc định";
  const method = METHODS.find((m) => m.value === s.method)!.label;
  return s.method === "default" ? PALETTES[s.palette].label : `${method} · ${s.levels} mức`;
}

const SCOPE: Record<MapStyleKey, string> = {
  epiCount: "Áp dụng cho các chỉ số đếm ca của bản đồ dịch tễ.",
  epiPercent: "Áp dụng cho các chỉ số tỷ lệ của bản đồ dịch tễ.",
  quality: "Áp dụng cho mọi chỉ số của bản đồ chất lượng.",
};

/** "1,5" hoặc "1.5" → 1.5; ô trống hoặc sai → NaN. */
const parseNumber = (t: string) => (t.trim() === "" ? NaN : Number(t.trim().replace(/\s/g, "").replace(",", ".")));
const showNumber = (n: number) => (Number.isFinite(n) ? String(n).replace(".", ",") : "");

function Panel({ styleKey, value, onApply, close }: { styleKey: MapStyleKey; value: MapStyle; onApply: (s: MapStyle) => void; close: () => void }) {
  const [palette, setPalette] = useState(value.palette);
  const [method, setMethod] = useState<ScaleMethod>(value.method);
  const [levels, setLevels] = useState(value.levels);
  const [texts, setTexts] = useState<string[]>(value.thresholds.map(showNumber));
  const percent = styleKey !== "epiCount";
  const cells = Array.from({ length: levels - 1 }, (_, i) => texts[i] ?? "");
  const draft: MapStyle = { palette, method, levels, thresholds: method === "custom" ? cells.map(parseNumber) : [] };
  const error = styleError(styleKey, draft);
  return (
    <div className="flex flex-col gap-3.5 p-4">
      <div role="radiogroup" aria-label="Bảng màu" onKeyDown={onRadioKey} className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Bảng màu</span>
        {PALETTE_CHOICES[styleKey].map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={palette === id}
            tabIndex={palette === id ? 0 : -1}
            onClick={() => setPalette(id)}
            className={`press flex cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 py-1.5 text-left text-callout ${
              palette === id ? "bg-chosen font-semibold text-brand shadow-[inset_0_0_0_1.5px_var(--color-brand)]" : "hover:bg-surface-2"
            }`}
          >
            <span aria-hidden className="flex overflow-hidden rounded-[4px] shadow-[inset_0_0_0_1px_var(--color-edge)]">
              {paletteColors(id, 7).map((c) => (
                <span key={c} className="h-3.5 w-4" style={{ background: c }} />
              ))}
            </span>
            <span className="flex-1">{PALETTES[id].label}</span>
            {id === PALETTE_CHOICES[styleKey][0] ? <span className="text-footnote text-muted">mặc định</span> : null}
          </button>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Cách chia thang</span>
        <Segmented label="Cách chia thang" value={method} options={METHODS.map((m) => ({ value: m.value, label: m.label }))} onChange={setMethod} />
        <span className="text-footnote text-muted">
          {method === "default"
            ? "Thang như HEAD 1.0 (5 mức)."
            : method === "equal"
              ? percent
                ? "Chia 0–100% thành các khoảng bằng nhau."
                : "Chia từ 0 đến số lớn nhất đang vẽ thành các khoảng bằng nhau."
              : method === "quantile"
                ? "Mỗi mức có số địa bàn gần bằng nhau."
                : "Nhập ngưỡng dưới của từng mức, tăng dần."}
        </span>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-footnote text-muted">Số mức</span>
        <Segmented
          label="Số mức"
          value={levels}
          disabled={method === "default"}
          options={Array.from({ length: MAX_LEVELS - MIN_LEVELS + 1 }, (_, i) => ({ value: MIN_LEVELS + i, label: String(MIN_LEVELS + i) }))}
          onChange={setLevels}
        />
      </div>
      {method === "custom" ? (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-footnote text-muted">Ngưỡng{percent ? " (%)" : " (số ca)"}</legend>
          <div className="flex flex-wrap gap-2">
            {cells.map((t, i) => (
              <label key={i} className="flex flex-col gap-0.5 text-footnote text-muted">
                Mức {i + 2} từ
                <input
                  inputMode="decimal"
                  aria-label={`Ngưỡng của mức ${i + 2}`}
                  value={t}
                  onChange={(e) => setTexts(cells.map((x, j) => (j === i ? e.target.value : x)))}
                  className="h-9 w-[76px] rounded-[8px] border border-edge bg-canvas px-2 text-callout text-ink outline-none focus:bg-surface"
                />
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      {error ? (
        <span role="alert" className="text-footnote text-alarm">
          {error}
        </span>
      ) : null}
      <span className="text-footnote text-muted">{SCOPE[styleKey]} Lưu theo tài khoản.</span>
      <div className="flex justify-end gap-2">
        <Button
          kind="secondary"
          className="min-h-9"
          onClick={() => {
            onApply(defaultStyle(styleKey));
            close();
          }}
        >
          Mặc định
        </Button>
        <Button
          kind="compact"
          disabled={error !== null}
          onClick={() => {
            onApply(draft);
            close();
          }}
        >
          Áp dụng
        </Button>
      </div>
    </div>
  );
}

/** Viên "Màu, thang" của thẻ bản đồ. */
export function MapStylePill({ styleKey, value, onApply }: { styleKey: MapStyleKey; value: MapStyle; onApply: (s: MapStyle) => void }) {
  return (
    <PillMenu caption="Màu, thang" value={styleSummary(styleKey, value)} hideValue={isDefaultStyle(styleKey, value)} set={!isDefaultStyle(styleKey, value)} width={360}>
      {(close) => <Panel key={JSON.stringify(value)} styleKey={styleKey} value={value} onApply={onApply} close={close} />}
    </PillMenu>
  );
}
