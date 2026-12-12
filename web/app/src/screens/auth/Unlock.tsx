// Mở khóa (concept 2): mật khẩu; quên mật khẩu → mã khôi phục hoặc đặt lại ứng dụng. Sau khi mở bằng mã khôi phục phải
// đặt mật khẩu mới (NewPassword).
import { useEffect, useState, type FormEvent } from "react";
import { BridgeRequestError, type Bridge } from "../../bridge";
import {
  attemptsLeft,
  countdown,
  formatRecoveryInput,
  initials,
  lockedLine,
  normalizeRecovery,
  passwordChecks,
  RECOVERY_LENGTH,
  sessionErrorText,
  type SessionStatus,
  type UnlockReply,
} from "../../session/session";
import { Avatar, Button, Field } from "../../ui/controls";
import { NavIcon } from "../../ui/icons";
import { AuthLayout } from "./AuthLayout";

type Mode = "password" | "forgot" | "recovery" | "reset";

export function Unlock({ bridge, status, onUnlocked }: { bridge: Bridge; status: SessionStatus; onUnlocked: () => void }) {
  const [mode, setMode] = useState<Mode>("password");
  const [waitUntil, setWaitUntil] = useState(0);
  const remaining = useRemaining(waitUntil);
  const line = lockedLine(status);

  return (
    <AuthLayout width={400}>
      <div className="flex flex-col items-center gap-2.5 text-center">
        <Avatar text={initials(status.userName)} size={64} />
        <h1 className="text-title2 font-semibold">{status.userName}</h1>
        {line ? <span className="text-footnote text-muted">{line}</span> : null}
      </div>
      {mode === "password" ? (
        <PasswordForm bridge={bridge} remaining={remaining} onWait={setWaitUntil} onUnlocked={onUnlocked} onForgot={() => setMode("forgot")} />
      ) : mode === "forgot" ? (
        <Forgot hasRecovery={status.hasRecovery} onPick={setMode} />
      ) : mode === "recovery" ? (
        <RecoveryForm bridge={bridge} remaining={remaining} onWait={setWaitUntil} onUnlocked={onUnlocked} onBack={() => setMode("password")} />
      ) : (
        <ResetForm bridge={bridge} phrase={status.resetPhrase} onDone={onUnlocked} onBack={() => setMode("password")} />
      )}
    </AuthLayout>
  );
}

/** Số giây còn phải chờ, đếm lùi mỗi giây. */
function useRemaining(until: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [until]);
  return Math.max(0, (until - now) / 1000);
}

type SecretProps = { bridge: Bridge; remaining: number; onWait: (until: number) => void; onUnlocked: () => void };

/** Kết quả mở khóa → thông báo; LockedOut thì bắt đầu đếm lùi. */
function useUnlockAttempt({ bridge, onWait, onUnlocked }: Omit<SecretProps, "remaining">, method: string, param: string) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  async function attempt(secret: string) {
    setBusy(true);
    setMessage(null);
    try {
      const r = await bridge.call<UnlockReply>(method, { [param]: secret });
      if (r.outcome === "Success" || r.outcome === "AlreadyUnlocked") {
        onUnlocked();
        return;
      }
      if (r.outcome === "LockedOut") {
        onWait(Date.now() + r.retryAfterSeconds * 1000);
      } else if (r.outcome === "WrongSecret") {
        const left = attemptsLeft(r.failedCount);
        const what = param === "code" ? "Mã khôi phục không đúng." : "Mật khẩu không đúng.";
        setMessage(left <= 2 ? `${what} Còn ${left} lần thử trước khi phải chờ.` : what);
      } else if (r.outcome === "NoRecovery") {
        setMessage("Tài khoản này chưa tạo mã khôi phục.");
      } else {
        onUnlocked();
      }
    } catch (e) {
      setMessage(sessionErrorText(e instanceof BridgeRequestError ? e.code : "", e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  }
  return { busy, message, attempt };
}

function WaitNotice({ seconds }: { seconds: number }) {
  return (
    <span role="status" className="flex items-center gap-2 rounded-[12px] bg-warn-wash px-3 py-2.5 text-footnote">
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="flex-none text-warn">
        <circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      Nhập sai nhiều lần. Thử lại sau {countdown(seconds)}.
    </span>
  );
}

function PasswordForm(props: SecretProps & { onForgot: () => void }) {
  const [password, setPassword] = useState("");
  const { busy, message, attempt } = useUnlockAttempt(props, "session.unlock", "password");
  const waiting = props.remaining > 0;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (password && !waiting) void attempt(password).then(() => setPassword(""));
  }
  return (
    <form className="flex flex-col gap-3.5" onSubmit={submit}>
      <Field label="Mật khẩu" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="current-password" disabled={waiting} error={waiting ? null : message} />
      {waiting ? <WaitNotice seconds={props.remaining} /> : null}
      <Button kind="primary" type="submit" disabled={!password || waiting} busy={busy}>
        Mở khóa
      </Button>
      <Button kind="link" className="self-center" onClick={props.onForgot}>
        Quên mật khẩu?
      </Button>
    </form>
  );
}

function Forgot({ hasRecovery, onPick }: { hasRecovery: boolean; onPick: (m: Mode) => void }) {
  const option = (mode: Mode, icon: "key" | "trash", title: string, sub: string, danger?: boolean) => (
    <button
      type="button"
      onClick={() => onPick(mode)}
      className="press flex w-full cursor-pointer items-center gap-3.5 rounded-[14px] px-4 py-3.5 text-left shadow-[inset_0_0_0_1px_var(--color-edge)] hover:bg-surface-2"
    >
      <span className={danger ? "text-alarm" : "text-brand"}>
        <NavIcon name={icon} size={22} />
      </span>
      <span className="flex flex-col gap-0.5">
        <span className={`text-callout font-semibold ${danger ? "text-alarm" : ""}`}>{title}</span>
        <span className="text-footnote text-muted">{sub}</span>
      </span>
    </button>
  );
  return (
    <div className="flex flex-col gap-2.5">
      {hasRecovery ? option("recovery", "key", "Dùng mã khôi phục", "Mở dữ liệu, rồi đặt mật khẩu mới") : (
        <span className="rounded-[12px] bg-surface-2 px-4 py-3 text-footnote text-muted">Tài khoản này không có mã khôi phục.</span>
      )}
      {option("reset", "trash", "Đặt lại ứng dụng", "Xóa dữ liệu trên máy, nạp lại từ HIV INFO", true)}
      <Button kind="link" className="mt-1.5 self-center" onClick={() => onPick("password")}>
        Quay lại
      </Button>
    </div>
  );
}

function RecoveryForm(props: SecretProps & { onBack: () => void }) {
  const [code, setCode] = useState("");
  const { busy, message, attempt } = useUnlockAttempt(props, "session.unlockRecovery", "code");
  const waiting = props.remaining > 0;
  const complete = normalizeRecovery(code).length === RECOVERY_LENGTH;
  return (
    <form
      className="flex flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (complete && !waiting) void attempt(code);
      }}
    >
      <Field
        label="Mã khôi phục"
        value={code}
        onChange={(e) => setCode(formatRecoveryInput(e.target.value))}
        placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        disabled={waiting}
        className="[&_input]:font-mono [&_input]:text-body [&_input]:tracking-[.02em]"
        error={waiting ? null : message}
        hint="24 ký tự, nhóm 4. O được hiểu là 0; I và L là 1."
      />
      {waiting ? <WaitNotice seconds={props.remaining} /> : null}
      <Button kind="primary" type="submit" disabled={!complete || waiting} busy={busy}>
        Mở bằng mã khôi phục
      </Button>
      <Button kind="link" className="self-center" onClick={props.onBack}>
        Quay lại
      </Button>
    </form>
  );
}

function ResetForm({ bridge, phrase, onDone, onBack }: { bridge: Bridge; phrase: string; onDone: () => void; onBack: () => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = typed.trim().normalize("NFC").toLocaleUpperCase("vi") === phrase;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    try {
      await bridge.call("session.reset", { confirmation: typed });
      onDone();
    } catch (err) {
      setError(sessionErrorText(err instanceof BridgeRequestError ? err.code : "", err instanceof Error ? err.message : ""));
      setBusy(false);
    }
  }
  return (
    <form className="flex flex-col gap-3.5" onSubmit={submit}>
      <p className="text-body">Xóa toàn bộ dữ liệu đã nạp, cài đặt và tài khoản trên máy này. Không hoàn tác được.</p>
      <Field label={`Gõ “${phrase}” để xác nhận`} value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" spellCheck={false} error={error} />
      <Button kind="danger" type="submit" disabled={!ok} busy={busy}>
        Đặt lại ứng dụng
      </Button>
      <Button kind="link" className="self-center" onClick={onBack}>
        Hủy
      </Button>
    </form>
  );
}

/** Sau khi mở bằng mã khôi phục: đặt mật khẩu mới trước khi làm việc. */
export function NewPassword({ bridge, status, onDone }: { bridge: Bridge; status: SessionStatus; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checks = passwordChecks(password, status.userName ?? "");
  const ready = checks.longEnough && checks.noName && password === again;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      await bridge.call("session.setNewPassword", { password });
      onDone();
    } catch (err) {
      setError(sessionErrorText(err instanceof BridgeRequestError ? err.code : "", err instanceof Error ? err.message : ""));
      setBusy(false);
    }
  }
  return (
    <AuthLayout width={420}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <h1 className="text-title2 font-semibold">Đặt mật khẩu mới</h1>
        <p className="text-body">Dữ liệu đã mở bằng mã khôi phục. Đặt mật khẩu mới để tiếp tục; mã khôi phục cũ vẫn dùng được.</p>
        <Field label="Mật khẩu mới" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus autoComplete="new-password" error={error} hint="Ít nhất 10 ký tự, không chứa tên hiển thị." />
        <Field label="Nhập lại mật khẩu mới" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" error={again && again !== password ? "Hai lần nhập không giống nhau." : null} />
        <Button kind="primary" type="submit" disabled={!ready} busy={busy}>
          Lưu mật khẩu
        </Button>
      </form>
    </AuthLayout>
  );
}
