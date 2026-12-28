import { useEffect, useState } from "react";
import { Button, Card } from "../../ui/controls";
import { groups, type Actions, type Group, type Rule } from "../../work/tt05";
import { fold } from "../../work/work";

const field = "min-w-0 rounded-ctl border border-edge bg-surface px-3 py-2 text-body text-ink";
const tone = { fix: "bg-alarm-wash text-alarm", review: "bg-warn-wash text-warn", info: "bg-surface-2 text-brand" };

function Badge({ group }: { group: Group }) {
  return <span className={`mr-2 inline-block rounded-pill px-2.5 py-1 text-footnote font-semibold ${tone[group]}`}>{groups[group]}</span>;
}

function Advice({ rule }: { rule: Rule }) {
  return <>
    {rule.mayBeValid !== "Không có." && <p><b>Trường hợp vẫn đúng</b>　{rule.mayBeValid}</p>}
    <p><b>Cần làm</b>　{rule.action}</p>
  </>;
}

const sections = ["Cấu trúc và tệp", ...Array.from({length:9}, (_,i) => "Bảng " + (i+1)), "So với quý trước", "Đối chiếu nguồn"];
const glossary = [
  ["ARV", "Thuốc điều trị HIV"], ["PrEP", "Dự phòng trước phơi nhiễm HIV"],
  ["PCR", "Xét nghiệm phát hiện vật liệu di truyền của vi rút"],
  ["MSM", "Nam quan hệ tình dục với nam"], ["HMED", "Hệ thống quản lý điều trị HIV"],
  ["HIV INFO", "Hệ thống quản lý thông tin người nhiễm HIV"],
];

/** Giải thích và bật tắt từng quy tắc. Mã và mức chỉ hiện ở đây và trong Excel. */
export function RuleGuide({ rules, target, update, saving, commune }: Pick<Actions, "rules" | "update" | "saving"> & { commune: boolean; target: string }) {
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("");
  const [off, setOff] = useState(false);
  const all = [...rules.values()];
  const matches = all.filter(r => (!section || section === r.section) && (!off || !r.visible) &&
    fold([r.code, r.short, r.name, r.checks, r.example, r.mayBeValid, r.action, r.condition, r.advice].join(" ")).includes(fold(query.trim())));
  useEffect(() => {
    if (!target) return;
    const el = document.getElementById("rule-" + target) as HTMLDetailsElement | null;
    if (el) {
      el.open = true;
      el.scrollIntoView?.({ block: "center" });
      el.querySelector("summary")?.focus({ preventScroll: true });
    }
  }, [target]);
  return <>
    <Card title="HEAD kiểm gì trong báo cáo Thông tư 05">
      <p>HEAD kiểm phép cộng, so giữa các quý và {commune ? "so số của xã với tổng các đơn vị trong xã" : "đối chiếu với HMED, HIV INFO"}. Ô trống là thiếu dữ liệu, số 0 là đã ghi nhận không có.</p>
      <div className="flex flex-wrap gap-3 text-footnote">
        <span><Badge group="fix" />Sai phép cộng hoặc vô lý</span>
        <span><Badge group="review" />Bất thường, có thể vẫn đúng</span>
        <span><Badge group="info" />Thường hợp lệ</span>
      </div>
      <p>Đọc tên cảnh báo, đơn vị, quý và số lệch. Xem trường hợp vẫn đúng và việc cần làm trước khi kết luận. Sửa ở hệ thống báo cáo, xuất lại tệp rồi nạp vào HEAD.</p>
      <div className="flex flex-wrap justify-between gap-3">
        {!commune && <details className="basis-auto open:basis-full">
          <summary className="cursor-pointer font-semibold text-brand">Khi tỉnh sáp nhập hoặc cơ sở đổi tên</summary>
          <p className="mt-2">HEAD tìm quý trước trong tệp đang kiểm rồi đến các tệp đã nạp. Khi so tỉnh mới với địa giới cũ, HEAD chỉ cộng khi đủ các tỉnh thành phần cùng quý, cùng biểu và mỗi tỉnh có một dòng. Nếu thiếu thành phần, trùng dòng hoặc chưa xác định được địa giới để quy đổi, hãy kiểm tra tên tỉnh và nạp đủ tệp trước khi so lại.</p>
          <p className="mt-2">Cơ sở phải khớp cả tỉnh và tên. HEAD không tự quy đổi cơ sở giữa hai địa giới. Với tên cũ và mới trong cùng tỉnh, hãy xác minh trước khi ghép. Sau khi ghép, nếu cùng kỳ và trùng toàn bộ số liệu thì giữ một dòng. Nếu số khác nhau, HEAD giữ cả hai và bỏ qua phép so cần dòng duy nhất.</p>
        </details>}
        <details className="open:basis-full">
          <summary className="cursor-pointer font-semibold text-brand">Từ viết tắt</summary>
          <table className="mt-2 text-left"><tbody>{glossary.map(([abbr,text]) => <tr key={abbr}><th className="pr-4">{abbr}</th><td>{text}</td></tr>)}</tbody></table>
        </details>
      </div>
    </Card>
    <Card title="Giải thích quy tắc" aside={<>
      <span className="text-footnote text-muted">Bộ quy tắc 0.2 · {commune ? "Bản cho tuyến xã" : "Bản thử"} · Đang bật {all.filter(r => r.visible).length} / {rules.size}</span>
      <Button kind="secondary" disabled={saving} onClick={() => update({ reset: true })}>Về mặc định</Button>
    </>}>
      <div className="flex flex-wrap items-center gap-3">
        <input className={field + " flex-1 basis-56"} type="search" aria-label="Tìm quy tắc" placeholder="Tìm tên, nội dung hoặc mã quy tắc" value={query} onChange={e => setQuery(e.target.value)} />
        <select className={field} aria-label="Bảng báo cáo" value={section} onChange={e => setSection(e.target.value)}>
          <option value="">Tất cả bảng</option>{sections.filter(s => all.some(r => r.section === s)).map(s => <option key={s}>{s}</option>)}
        </select>
        <label className="flex items-center gap-2"><input className="size-4 cursor-pointer accent-[var(--color-brand)]" type="checkbox" checked={off} onChange={e => setOff(e.target.checked)} />Đang tắt</label>
      </div>
      <p className="text-footnote text-muted">Mặc định hiện tất cả. Khi tắt một mã, HEAD vẫn tính và ghi số dòng đã tắt trên màn hình và trong Excel.</p>
      {!matches.length && <p>Không có quy tắc phù hợp.</p>}
      {sections.map(s => {
        const items = matches.filter(r => r.section === s);
        return items.length > 0 && <section key={s}>
          <h3 className="mb-1 font-bold text-brand">{s} · {items.length}</h3>
          {items.map(r => <article key={r.code} className="flex items-start gap-2 border-t border-divider py-3">
            <details id={"rule-" + r.code} className="min-w-0 flex-1">
              <summary className="cursor-pointer font-semibold"><Badge group={r.group} />{r.short}</summary>
              <div className="mt-3 flex flex-col gap-2 rounded-ctl bg-surface-2 p-4">
                <p><b>HEAD kiểm gì?</b>　{r.checks}</p>
                {r.threshold != null && <p className="text-footnote text-muted">Ngưỡng {Number((100*r.threshold).toFixed(4)).toLocaleString("vi-VN")}% · Mẫu số tối thiểu {r.minDen}</p>}
                <p><b>Ví dụ</b>　{r.example}</p>
                <Advice rule={r} />
                <p className="text-footnote text-muted">{r.code} · Mức {r.level}</p>
              </div>
            </details>
            <label className={"flex cursor-pointer items-center gap-2 py-1 text-footnote font-semibold " + (r.visible ? "" : "text-warn")}>
              <input type="checkbox" aria-label={"Hiện " + r.code} disabled={saving} checked={r.visible}
                className="size-4 cursor-pointer accent-[var(--color-brand)]" onChange={e => update({ code:r.code, visible:e.target.checked })} />
              {r.visible ? "Hiện" : "Đang tắt"}
            </label>
          </article>)}
        </section>;
      })}
    </Card>
  </>;
}
