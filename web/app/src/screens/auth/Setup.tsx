// Khởi tạo lần đầu (concept 1): tạo tài khoản trên máy, rồi (nếu chọn) lưu mã khôi phục.
import { useState, type FormEvent } from "react";
import { BridgeRequestError, type Bridge } from "../../bridge";
import { CONFIRM_GROUPS, confirmsRecovery, passwordChecks, recoveryGroups, sessionErrorText } from "../../session/session";
import { Button, Field, Switch } from "../../ui/controls";
import { NavIcon } from "../../ui/icons";
import { AuthLayout } from "./AuthLayout";

const FACTS = [
  "Mỗi máy một tài khoản, không có tài khoản quản trị dùng chung",
  "Dữ liệu đã nạp được mã hóa bằng khóa sinh từ mật khẩu",
  "Quên mật khẩu mà không có mã khôi phục thì phải nạp lại dữ liệu",
];

export function Setup({ bridge, onDone }: { bridge: Bridge; onDone: () => void }) {
  const [code, setCode] = useState<string | null>(null);
  return (
    <AuthLayout
      width={440}
      aside={
        <ul className="flex flex-col gap-3.5 text-callout text-on-rail-dim">
          {FACTS.map((f) => (
            <li key={f} className="flex gap-2.5">
              <span className="text-on-rail">·</span>
              {f}
            </li>
          ))}
        </ul>
      }
    >
      <Steps current={code ? 2 : 1} />
      {code ? <SaveRecovery code={code} onDone={onDone} /> : <CreateAccount bridge={bridge} onCreated={(c) => (c ? setCode(c) : onDone())} />}
    </AuthLayout>
  );
}

function Steps({ current }: { current: 1 | 2 }) {
  const step = (n: 1 | 2, label: string) => (
    <span className={`flex items-center gap-2 text-footnote ${current === n ? "text-ink" : "text-muted"}`} aria-current={current === n ? "step" : undefined}>
      <i
        className={`grid size-[22px] place-items-center rounded-pill text-caption font-semibold not-italic ${
          current === n ? "bg-brand text-on-brand" : "shadow-[inset_0_0_0_1.5px_var(--color-edge)]"
        }`}
      >
        {n}
      </i>
      {label}
    </span>
  );
  return (
    <div className="flex items-center gap-3.5">
      {step(1, "Tài khoản")}
      <span className="h-px flex-1 bg-edge" />
      {step(2, "Mã khôi phục")}
    </div>
  );
}

function CreateAccount({ bridge, onCreated }: { bridge: Bridge; onCreated: (recoveryCode: string | null) => void }) {
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [withRecovery, setWithRecovery] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: "name" | "password" | "form"; text: string } | null>(null);
  const [touchedAgain, setTouchedAgain] = useState(false);

  const checks = passwordChecks(password, name);
  const mismatch = touchedAgain && again !== "" && again !== password;
  const ready = name.trim() !== "" && checks.longEnough && checks.noName && again === password;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const reply = await bridge.call<{ recoveryCode: string | null }>("session.create", { userName: name.trim(), password, withRecovery });
      onCreated(reply.recoveryCode);
    } catch (err) {
      const code = err instanceof BridgeRequestError ? err.code : "";
      setError({ field: code.startsWith("password") ? "password" : code === "name.empty" ? "name" : "form", text: sessionErrorText(code, err instanceof Error ? err.message : "") });
      setBusy(false);
    }
  }

  const rule = (ok: boolean, text: string) => (
    <span className={`flex items-center gap-2 ${ok ? "text-ok" : "text-muted"}`}>
      <NavIcon name={ok ? "tick" : "dot"} size={14} />
      {text}
    </span>
  );

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      <h1 className="text-title2 font-semibold">Tạo tài khoản trên máy này</h1>
      <Field label="Tên hiển thị" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus error={error?.field === "name" ? error.text : null} />
      <Field
        label="Mật khẩu"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoComplete="new-password"
        error={error?.field === "password" ? error.text : null}
        hint={
          <span className="flex flex-col gap-1">
            {rule(checks.longEnough, "Ít nhất 10 ký tự")}
            {rule(checks.noName && password !== "", "Không chứa tên hiển thị")}
          </span>
        }
      />
      <Field
        label="Nhập lại mật khẩu"
        type="password"
        value={again}
        onChange={(e) => setAgain(e.target.value)}
        onBlur={() => setTouchedAgain(true)}
        autoComplete="new-password"
        error={mismatch ? "Hai lần nhập không giống nhau." : null}
      />
      <Switch checked={withRecovery} onChange={setWithRecovery} label="Tạo mã khôi phục" description="Mở lại dữ liệu khi quên mật khẩu" />
      {error?.field === "form" ? (
        <span role="alert" className="text-footnote text-alarm">
          {error.text}
        </span>
      ) : null}
      <Button kind="primary" type="submit" disabled={!ready} busy={busy}>
        Tiếp tục
      </Button>
    </form>
  );
}

function SaveRecovery({ code, onDone }: { code: string; onDone: () => void }) {
  const [typed, setTyped] = useState<Record<number, string>>({});
  const groups = recoveryGroups(code);
  const ok = confirmsRecovery(code, typed);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) onDone();
      }}
    >
      <h1 className="text-title2 font-semibold">Lưu mã khôi phục</h1>
      <p className="text-body">Mã chỉ hiện một lần. Ghi ra giấy và cất ở nơi an toàn, tách khỏi máy này.</p>
      <div className="grid grid-cols-3 gap-2 select-text" aria-label={`Mã khôi phục: ${groups.join(" ")}`}>
        {groups.map((g, i) => (
          <span key={i} className="rounded-[10px] bg-surface-2 py-2.5 text-center font-mono text-title3 font-semibold tracking-[.08em] tabular-nums">
            {g}
          </span>
        ))}
      </div>
      <p className="text-footnote text-muted">Gõ lại hai nhóm dưới đây để xác nhận đã ghi đúng.</p>
      <div className="grid grid-cols-2 gap-3">
        {CONFIRM_GROUPS.map((g) => (
          <Field
            key={g}
            label={`Nhóm thứ ${g}`}
            value={typed[g] ?? ""}
            maxLength={4}
            autoComplete="off"
            spellCheck={false}
            placeholder="XXXX"
            className="[&_input]:font-mono [&_input]:tracking-[.08em] [&_input]:uppercase"
            onChange={(e) => setTyped((t) => ({ ...t, [g]: e.target.value }))}
          />
        ))}
      </div>
      <Button kind="primary" type="submit" disabled={!ok}>
        Hoàn tất
      </Button>
    </form>
  );
}
