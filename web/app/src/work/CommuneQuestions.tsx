// Hỏi trước khi nạp tệp Thông tư 05 của xã: tên trong tệp khác xã đang chọn, hoặc nhiều nơi cùng tên xã. Mỗi tệp một câu hỏi.
import { useState } from "react";
import { Button, Dialog } from "../ui/controls";
import type { CommuneQuestion } from "./tt05Commune";

export function CommuneQuestions({ questions, onAnswer }: { questions: CommuneQuestion[]; /** Các tệp được nạp. */ onAnswer: (files: number[]) => Promise<void> }) {
  const [at, setAt] = useState(0);
  const [yes, setYes] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const q = questions[at];
  if (!q) return null;
  const same = q.kind === "ambiguous";
  const reply = async (use: boolean) => {
    const files = use ? [...yes, q.index] : yes;
    setYes(files);
    if (at + 1 < questions.length) { setAt(at + 1); return; }
    setBusy(true);
    await onAnswer(files);
    setBusy(false);
  };
  const place = `${q.selected}, ${q.province}`;
  return <Dialog title={same ? `Tệp này có đúng là của ${q.selected}, ${q.province}?` : "Tệp có đúng là của xã đang chọn?"} width={580}>
    {questions.length > 1 && <p className="text-footnote text-muted">Tệp {at + 1} trong {questions.length} tệp cần hỏi</p>}
    <dl className="grid text-body grid-cols-[130px_1fr] gap-x-3 gap-y-2">
      {([["Tệp", q.name], ["Tên trong tệp", q.commune], ["Đang chọn", place]] as const).map(([k, v]) => <div key={k} className="contents">
        <dt className="text-muted">{k}</dt><dd className="font-semibold break-words">{v}</dd></div>)}
    </dl>
    {same ? <div className="flex flex-col gap-2 rounded-ctl bg-warn-wash px-4 py-3 text-body">
      <p>Có <b>{q.provinces.length} nơi</b> cùng tên {q.commune}, mà tệp không ghi tỉnh nên HEAD không tự biết:</p>
      <ul className="grid grid-cols-2 gap-x-4 gap-y-1">{q.provinces.map(p => <li key={p} className={p === q.province ? "font-bold" : ""}>{p}{p === q.province && " (đang chọn)"}</li>)}</ul>
    </div> : <p className="rounded-ctl bg-warn-wash px-4 py-3 text-body">Hai tên không giống nhau. Nếu nạp, HEAD dùng số trong tệp làm số của <b>{q.selected}</b>.</p>}
    <p className="text-footnote text-muted">Tệp chưa được nạp. {same ? "Xem tài khoản HIV INFO đã xuất tệp này là của tỉnh nào." : "Chọn nhầm tệp thì bấm Không nạp."}</p>
    <div className="flex flex-wrap justify-end gap-2.5">
      <Button kind={same ? "secondary" : "compact"} className="min-h-11" disabled={busy} onClick={() => void reply(false)}>Không nạp</Button>
      <Button kind={same ? "compact" : "secondary"} className="min-h-11" busy={busy} onClick={() => void reply(true)}>{same ? `Đúng là ${place}` : `Nạp cho ${q.selected}`}</Button>
    </div>
  </Dialog>;
}
