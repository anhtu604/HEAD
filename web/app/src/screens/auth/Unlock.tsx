// Mở khóa (concept 2; giao diện theo concept DangNhap, phong cách loop): mật khẩu; quên mật khẩu → mã khôi phục hoặc đặt lại
// ứng dụng. Cùng một màn cho lúc mở ứng dụng và khi phiên đã khóa (HEAD không có đăng nhập riêng), chỉ khác dòng phụ.
// Sau khi mở bằng mã khôi phục phải đặt mật khẩu mới (NewPassword).
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { BridgeRequestError, type Bridge } from "../../bridge";
import {
  attemptsLeft,
  countdown,
  formatRecoveryInput,
  lockedLine,
  normalizeRecovery,
  passwordChecks,
  RECOVERY_LENGTH,
  sessionErrorText,
  type SessionStatus,
  type UnlockReply,
} from "../../session/session";
import { Field } from "../../ui/controls";
import { NavIcon, type IconName } from "../../ui/icons";
import { archiveErrorText } from "../../work/update";
import { MigrationFailed } from "../../shell/UpdateCard";
import { AuthAccount, AuthAlert, AuthButton, AuthHeading, AuthLayout, AuthLink, AuthWait } from "./AuthLayout";

type Mode = "password" | "forgot" | "recovery" | "reset";

export function Unlock({ bridge, status, onUnlocked }: { bridge: Bridge; status: SessionStatus; onUnlocked: () => void }) {
  const [mode, setMode] = useState<Mode>("password");
  const [waitUntil, setWaitUntil] = useState(0);
  const remaining = useRemaining(waitUntil);

  return (
    <AuthLayout>
      {/* Đổi bước thì nội dung thẻ hiện dần, thẻ đứng yên. */}
      <div key={mode} className="fade-in flex flex-col gap-5">
        {mode === "password" ? (
          <>
            <AuthHeading title="Mở khóa" sub={lockedLine(status) ?? "Nhập mật khẩu để mở dữ liệu trên máy này."} />
            <AuthAccount name={status.userName} />
            {status.archiveError ? (
              <p role="alert" className="rounded-[10px] bg-warn-wash px-3.5 py-3 text-footnote leading-relaxed [overflow-wrap:anywhere]">
                {archiveErrorText(status.archiveError)} Nên chép trước khi mở khóa.
              </p>
            ) : null}
            <PasswordForm bridge={bridge} remaining={remaining} onWait={setWaitUntil} onUnlocked={onUnlocked} onForgot={() => setMode("forgot")} />
          </>
        ) : mode === "forgot" ? (
          <Forgot hasRecovery={status.hasRecovery} onPick={setMode} />
        ) : mode === "recovery" ? (
          <RecoveryForm bridge={bridge} remaining={remaining} onWait={setWaitUntil} onUnlocked={onUnlocked} onBack={() => setMode("forgot")} />
        ) : (
          <ResetForm bridge={bridge} phrase={status.resetPhrase} onDone={onUnlocked} onBack={() => setMode("forgot")} />
        )}
      </div>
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
  const [migration, setMigration] = useState(false);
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
      // db.migration: bản vừa cập nhật không nâng được dữ liệu; đề nghị quay về bản cũ (MigrationFailed).
      if (e instanceof BridgeRequestError && e.code === "db.migration") setMigration(true);
      setMessage(sessionErrorText(e instanceof BridgeRequestError ? e.code : "", e instanceof Error ? e.message : ""));
    } finally {
      setBusy(false);
    }
  }
  const migrationDialog = migration ? <MigrationFailed bridge={bridge} onClose={() => setMigration(false)} /> : null;
  return { busy, message, attempt, migrationDialog };
}

function WaitNotice({ seconds }: { seconds: number }) {
  return <AuthWait>Nhập sai nhiều lần. Thử lại sau {countdown(seconds)}.</AuthWait>;
}

function PasswordForm(props: SecretProps & { onForgot: () => void }) {
  const [password, setPassword] = useState("");
  const { busy, message, attempt, migrationDialog } = useUnlockAttempt(props, "session.unlock", "password");
  const waiting = props.remaining > 0;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (password && !waiting) void attempt(password).then(() => setPassword(""));
  }
  return (
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <Field
        tone="auth"
        label="Mật khẩu"
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        autoFocus
        autoComplete="current-password"
        disabled={waiting}
        invalid={!waiting && !!message}
      />
      {waiting ? <WaitNotice seconds={props.remaining} /> : null}
      <AuthButton className="mt-1" disabled={!password || waiting} busy={busy} busyLabel="Đang kiểm tra…">
        Mở khóa
      </AuthButton>
      <AuthLink onClick={props.onForgot}>Quên mật khẩu?</AuthLink>
      {!waiting && message ? <AuthAlert>{message}</AuthAlert> : null}
      {migrationDialog}
    </form>
  );
}

function Option({ icon, title, sub, danger, onClick }: { icon: IconName; title: string; sub: string; danger?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="press flex w-full cursor-pointer items-center gap-3.5 rounded-[14px] border border-edge bg-surface px-3.5 py-3.5 text-left transition-colors hover:bg-surface-2"
    >
      <span className={`grid size-10 flex-none place-items-center rounded-[10px] ${danger ? "bg-alarm-wash text-alarm" : "bg-surface-2 text-brand"}`}>
        <NavIcon name={icon} size={20} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className={`text-callout font-semibold ${danger ? "text-alarm" : ""}`}>{title}</span>
        <span className="text-footnote text-muted">{sub}</span>
      </span>
      <span aria-hidden className="text-muted">
        <svg width="16" height="16" viewBox="0 0 18 18">
          <path d="m7 4 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </button>
  );
}

function Back({ onClick, children = "‹ Quay lại" }: { onClick: () => void; children?: ReactNode }) {
  return <AuthLink onClick={onClick}>{children}</AuthLink>;
}

function Forgot({ hasRecovery, onPick }: { hasRecovery: boolean; onPick: (m: Mode) => void }) {
  return (
    <>
      <AuthHeading
        title="Quên mật khẩu"
        sub={
          hasRecovery
            ? "Dữ liệu được mã hóa bằng khóa sinh từ mật khẩu, nên chỉ có hai cách mở lại."
            : "Tài khoản này không có mã khôi phục, nên chỉ còn cách đặt lại ứng dụng."
        }
      />
      <div className="flex flex-col gap-3">
        {hasRecovery ? <Option icon="key" title="Dùng mã khôi phục" sub="Mở dữ liệu, rồi đặt mật khẩu mới" onClick={() => onPick("recovery")} /> : null}
        <Option icon="trash" title="Đặt lại ứng dụng" sub="Xóa dữ liệu trên máy, nạp lại từ HIV INFO" danger onClick={() => onPick("reset")} />
      </div>
      <Back onClick={() => onPick("password")} />
    </>
  );
}

function RecoveryForm(props: SecretProps & { onBack: () => void }) {
  const [code, setCode] = useState("");
  const { busy, message, attempt, migrationDialog } = useUnlockAttempt(props, "session.unlockRecovery", "code");
  const waiting = props.remaining > 0;
  const complete = normalizeRecovery(code).length === RECOVERY_LENGTH;
  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (complete && !waiting) void attempt(code);
      }}
    >
      <AuthHeading title="Mã khôi phục" sub="Mã 24 ký tự đã ghi ra giấy khi tạo tài khoản." />
      <Field
        tone="auth"
        label="Mã khôi phục"
        value={code}
        onChange={(e) => setCode(formatRecoveryInput(e.target.value))}
        placeholder="XXXX-XXXX-XXXX-XXXX-XXXX-XXXX"
        autoFocus
        autoComplete="off"
        spellCheck={false}
        disabled={waiting}
        invalid={!waiting && !!message}
        className="[&_input]:font-mono [&_input]:text-[14px] md:[&_input]:text-[15px] md:[&_input]:tracking-[.03em]"
        hint="24 ký tự, nhóm 4. O được hiểu là 0; I và L là 1."
      />
      {waiting ? <WaitNotice seconds={props.remaining} /> : null}
      <AuthButton className="mt-1" disabled={!complete || waiting} busy={busy} busyLabel="Đang kiểm tra…">
        Mở bằng mã khôi phục
      </AuthButton>
      <Back onClick={props.onBack} />
      {!waiting && message ? <AuthAlert>{message}</AuthAlert> : null}
      {migrationDialog}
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
    <form className="flex flex-col gap-5" onSubmit={submit}>
      <AuthHeading title="Đặt lại ứng dụng" sub="Xóa toàn bộ dữ liệu đã nạp, cài đặt và tài khoản trên máy này. Không hoàn tác được." />
      <Field tone="auth" label={`Gõ “${phrase}” để xác nhận`} value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" spellCheck={false} invalid={!!error} />
      <AuthButton className="mt-1" danger disabled={!ok} busy={busy} busyLabel="Đang đặt lại…">
        Đặt lại ứng dụng
      </AuthButton>
      <Back onClick={onBack}>Hủy</Back>
      {error ? <AuthAlert>{error}</AuthAlert> : null}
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
    <AuthLayout>
      <form className="flex flex-col gap-5" onSubmit={submit}>
        <AuthHeading title="Đặt mật khẩu mới" sub="Dữ liệu đã mở bằng mã khôi phục. Đặt mật khẩu mới để tiếp tục; mã khôi phục cũ vẫn dùng được." />
        <Field
          tone="auth"
          label="Mật khẩu mới"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="new-password"
          invalid={!!error}
          hint="Ít nhất 10 ký tự, không chứa tên hiển thị."
        />
        <Field
          tone="auth"
          label="Nhập lại mật khẩu mới"
          type="password"
          value={again}
          onChange={(e) => setAgain(e.target.value)}
          autoComplete="new-password"
          error={again && again !== password ? "Hai lần nhập không giống nhau." : null}
        />
        <AuthButton className="mt-1" disabled={!ready} busy={busy} busyLabel="Đang lưu…">
          Lưu mật khẩu
        </AuthButton>
        {error ? <AuthAlert>{error}</AuthAlert> : null}
      </form>
    </AuthLayout>
  );
}
