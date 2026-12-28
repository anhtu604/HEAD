import { SavedColumnMappings } from "../work/ColumnMapping";
// Cài đặt (concept 9): phần đã có lõi C# — giao diện, tự khóa, tài khoản, mã khôi phục, cập nhật (concept CapNhat), đặt lại
// ứng dụng. Số nhập tay và cấu hình được thêm khi có phần lõi tương ứng.
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { BridgeRequestError, type Bridge } from "../bridge";
import type { HostInfo } from "../host";
import { IDLE_CHOICES, passwordChecks, recoveryGroups, sessionErrorText, type SessionStatus, type Theme } from "../session/session";
import { Button, Card, Dialog, Field, Segmented, Switch } from "../ui/controls";
import { COPYRIGHT_NOTICE, displayVersion, FULL_NAME } from "../ui/brand";
import { NavIcon } from "../ui/icons";
import { identifiedExportLabel, type IdentifiedExportLog } from "../work/records";
import { formatNumber, formatStamp, type TierSelection } from "../work/work";
import { archiveKeysText } from "../work/update";
import { ThresholdsCard } from "./ThresholdsCard";
import { UpdateCard } from "./UpdateCard";

/** Yêu cầu từ menu tài khoản trên thanh tiêu đề: mở hộp Đổi mật khẩu, hoặc cuộn tới phần Tài khoản. n tăng mỗi lần bấm. */
export type SettingsRequest = { open: "password" | "account" | null; n: number };

type Props = {
  bridge: Bridge;
  status: SessionStatus;
  host: HostInfo | null;
  theme: Theme;
  onTheme: (t: Theme) => void;
  onStatusChanged: () => void;
  tier: TierSelection;
  onChangeTier: () => void;
  request?: SettingsRequest | null;
  /** Chạy lại phân tích sau khi đổi thiết lập dữ liệu (giữ ca phụ). */
  onDataSettings?: () => void;
};

const KEEP_SECONDARY = "analysis.keepSecondary";
const logCell = "border-b border-divider px-2 py-2.5";

function Row({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-4 border-b border-divider py-3.5 last:border-b-0">
      <span className="flex min-w-[220px] flex-1 flex-col gap-0.5">
        <span className="text-callout font-semibold">{title}</span>
        {sub ? <span className="text-footnote text-muted">{sub}</span> : null}
      </span>
      {children}
    </div>
  );
}

const errorText = (e: unknown) => sessionErrorText(e instanceof BridgeRequestError ? e.code : "", e instanceof Error ? e.message : "");

export function Settings({ bridge, status, host, theme, onTheme, onStatusChanged, tier, onChangeTier, request, onDataSettings }: Props) {
  const [idle, setIdle] = useState(status.idleMinutes);
  const [keepSecondary, setKeepSecondary] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    bridge
      .call<string | null>("prefs.get", { key: KEEP_SECONDARY })
      .then((v) => live && setKeepSecondary(v === "on"))
      .catch(() => live && setKeepSecondary(false));
    return () => {
      live = false;
    };
  }, [bridge]);

  async function changeKeepSecondary(on: boolean) {
    setKeepSecondary(on);
    try {
      await bridge.call("prefs.set", { key: KEEP_SECONDARY, value: on ? "on" : "off" });
      onDataSettings?.();
    } catch {
      setKeepSecondary(!on);
    }
  }
  const [dialog, setDialog] = useState<null | "password" | "recovery" | "removeRecovery" | "reset">(null);
  const [notice, setNotice] = useState<string | null>(null);
  const account = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (request?.open === "password") setDialog("password");
    if (request?.open === "account") account.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [request]);

  async function changeIdle(minutes: number) {
    const before = idle;
    setIdle(minutes);
    try {
      await bridge.call("session.setIdleMinutes", { minutes });
      onStatusChanged();
    } catch {
      setIdle(before);
    }
  }

  const close = (message?: string) => {
    setDialog(null);
    if (message) setNotice(message);
    onStatusChanged();
  };

  return (
    <div className="flex max-w-[820px] flex-col gap-[18px]">
      {notice ? (
        <div role="status" className="fade-in flex items-center gap-3 rounded-[12px] bg-ok-wash px-4 py-3 text-body">
          <span className="text-ok">
            <NavIcon name="tick" />
          </span>
          <span className="flex-1">{notice}</span>
          <Button kind="link" onClick={() => setNotice(null)}>
            Đóng
          </Button>
        </div>
      ) : null}

      <Card title="Tuyến công tác" className="gap-0 pb-1.5">
        <Row title={tier.label} sub={tier.areaLabel || undefined}>
          <Button onClick={onChangeTier}>Đổi tuyến</Button>
        </Row>
      </Card>

      <SavedColumnMappings bridge={bridge} />

      <Card title="Dữ liệu">
        <Switch
          checked={keepSecondary ?? false}
          disabled={keepSecondary === null}
          onChange={(v) => void changeKeepSecondary(v)}
          label="Giữ ca phụ khi phân tích"
          description="Mặc định tắt: loại dòng “Ca phụ” (cột Phân loại ca) trước khi gộp trùng, như HEAD 1.0. Đổi thì dữ liệu đang mở chạy lại."
        />
      </Card>

      <ThresholdsCard bridge={bridge} />

      <IdentifiedExportsCard bridge={bridge} />

      <Card title="Giao diện" className="gap-0 pb-1.5">
        <Row title="Chế độ màu" sub={theme === "auto" ? "Theo cài đặt của hệ điều hành" : undefined}>
          <Segmented<Theme>
            label="Chế độ màu"
            value={theme}
            onChange={onTheme}
            options={[
              { value: "light", label: "Sáng", icon: <NavIcon name="sun" size={14} /> },
              { value: "dark", label: "Tối", icon: <NavIcon name="moon" size={14} /> },
              { value: "auto", label: "Tự động", icon: <NavIcon name="monitor" size={14} /> },
            ]}
          />
        </Row>
      </Card>

      <Card title="Phiên làm việc" className="gap-0 pb-1.5">
        <Row title="Tự khóa khi không thao tác" sub="Khi khóa, dữ liệu đang mở được bỏ khỏi bộ nhớ">
          <Segmented<number> label="Tự khóa sau" value={idle} onChange={(m) => void changeIdle(m)} options={IDLE_CHOICES.map((m) => ({ value: m, label: `${m} phút` }))} />
        </Row>
        <Row title="Khóa khi máy ngủ hoặc khóa màn hình" sub="Luôn bật" />
      </Card>

      <div ref={account} className="scroll-mt-4">
      <Card title="Tài khoản" className="gap-0 pb-1.5">
        <Row title={status.userName ?? ""} sub="Tài khoản duy nhất trên máy này" />
        <Row title="Mật khẩu">
          <Button onClick={() => setDialog("password")}>Đổi mật khẩu</Button>
        </Row>
        <Row title="Mã khôi phục" sub={status.hasRecovery ? "Đã tạo. Tạo mã mới thì mã cũ hết hiệu lực." : "Chưa có. Quên mật khẩu thì phải đặt lại ứng dụng."}>
          <span className="flex gap-2">
            {status.hasRecovery ? <Button onClick={() => setDialog("removeRecovery")}>Bỏ mã</Button> : null}
            <Button onClick={() => setDialog("recovery")}>{status.hasRecovery ? "Tạo mã mới" : "Tạo mã"}</Button>
          </span>
        </Row>
      </Card>
      </div>

      <UpdateCard bridge={bridge} host={host} />

      <Card title="Thông tin ứng dụng" className="gap-0 pb-1.5">
        <Row title={`HEAD ${displayVersion(host?.appVersion)}`} sub={FULL_NAME} />
        <div className="flex flex-col gap-1.5 py-3.5 text-footnote text-muted">
          <p className="leading-relaxed text-ink">{host?.copyright || COPYRIGHT_NOTICE}</p>
        </div>
      </Card>

      <section className="flex flex-col rounded-card bg-surface px-6 pt-4 pb-1.5 shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--color-alarm)_35%,transparent)]">
        <Row title="Đặt lại ứng dụng" sub="Xóa dữ liệu đã nạp, cài đặt và tài khoản trên máy này. Không hoàn tác được.">
          <Button className="text-alarm" onClick={() => setDialog("reset")}>
            Đặt lại…
          </Button>
        </Row>
      </section>

      {dialog === "password" ? <ChangePassword bridge={bridge} userName={status.userName ?? ""} onClose={close} /> : null}
      {dialog === "recovery" ? <NewRecovery bridge={bridge} onClose={close} /> : null}
      {dialog === "removeRecovery" ? <RemoveRecovery bridge={bridge} onClose={close} /> : null}
      {dialog === "reset" ? <ResetApp bridge={bridge} phrase={status.resetPhrase} onClose={close} /> : null}
    </div>
  );
}

/** Nhật ký xuất tệp có định danh (5 trường: thời điểm, tuyến, tài khoản, loại tệp, số dòng; không có nội dung hay đường dẫn). */
function IdentifiedExportsCard({ bridge }: { bridge: Bridge }) {
  const [rows, setRows] = useState<IdentifiedExportLog[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    bridge
      .call<IdentifiedExportLog[]>("session.identifiedExports", { limit: 200 })
      .then((list) => {
        if (!live) return;
        setRows(list);
        setError(null);
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : "Không đọc được nhật ký xuất định danh.");
      });
    return () => {
      live = false;
    };
  }, [bridge]);

  return (
    <Card title="Nhật ký xuất dữ liệu định danh">
      <p className="text-footnote text-muted">
        Ghi lại thời điểm, tuyến, tài khoản, loại tệp và số dòng của mỗi lần xuất có định danh trong CSDL mã hóa (không lưu nội dung hồ sơ hay đường dẫn).
      </p>
      {error ? (
        <p className="text-body text-alarm">{error}</p>
      ) : rows === null ? (
        <p className="text-body text-muted">Đang tải nhật ký…</p>
      ) : rows.length === 0 ? (
        <p className="text-body text-muted">Chưa có lần xuất dữ liệu định danh nào.</p>
      ) : (
        <div className="max-h-[280px] overflow-y-auto">
          <table className="w-full table-fixed border-separate border-spacing-0 text-body tabular-nums">
            <thead className="sticky top-0 bg-surface">
              <tr className="text-footnote text-muted">
                <th scope="col" className={`${logCell} w-[19%] text-left font-medium`}>Thời điểm</th>
                <th scope="col" className={`${logCell} w-[21%] text-left font-medium`}>Tuyến</th>
                <th scope="col" className={`${logCell} w-[19%] text-left font-medium`}>Tài khoản</th>
                <th scope="col" className={`${logCell} w-[30%] text-left font-medium`}>Loại tệp</th>
                <th scope="col" className={`${logCell} w-[11%] text-right font-medium`}>Số dòng</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className={`${logCell} truncate text-muted`}>{formatStamp(r.at)}</td>
                  <td className={`${logCell} truncate`}>{r.tierLabel || r.tier || "—"}</td>
                  <td className={`${logCell} truncate`}>{r.account || "—"}</td>
                  <td className={`${logCell} truncate font-medium`}>{identifiedExportLabel(r.type)}</td>
                  <td className={`${logCell} text-right font-semibold`}>{formatNumber(r.rows)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

type DialogProps = { bridge: Bridge; onClose: (message?: string) => void };

type KeysReply = { archivesFailed?: number } | null;

/** Bản lưu cũ chưa đổi khóa theo thì nói rõ ngay cạnh lời báo đã đổi. */
const withArchives = (text: string, r: KeysReply) => [text, archiveKeysText(r?.archivesFailed ?? 0)].filter(Boolean).join(" ");

function ChangePassword({ bridge, userName, onClose }: DialogProps & { userName: string }) {
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: "current" | "password"; text: string } | null>(null);
  const checks = passwordChecks(password, userName);
  const ready = current !== "" && checks.longEnough && checks.noName && password === again;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      const r = await bridge.call<KeysReply>("session.changePassword", { current, password });
      onClose(withArchives("Đã đổi mật khẩu.", r));
    } catch (err) {
      const code = err instanceof BridgeRequestError ? err.code : "";
      setError({ field: code === "password.wrong" ? "current" : "password", text: errorText(err) });
      setBusy(false);
    }
  }
  return (
    <Dialog title="Đổi mật khẩu" onClose={() => onClose()}>
      <form className="flex flex-col gap-4" onSubmit={submit}>
        <Field label="Mật khẩu hiện tại" type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoFocus autoComplete="current-password" error={error?.field === "current" ? error.text : null} />
        <Field label="Mật khẩu mới" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" error={error?.field === "password" ? error.text : null} hint="Ít nhất 10 ký tự, không chứa tên hiển thị." />
        <Field label="Nhập lại mật khẩu mới" type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" error={again && again !== password ? "Hai lần nhập không giống nhau." : null} />
        <div className="flex justify-end gap-2">
          <Button onClick={() => onClose()}>Hủy</Button>
          <Button kind="primary" type="submit" className="min-h-9 px-5 text-body" disabled={!ready} busy={busy}>
            Đổi mật khẩu
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function NewRecovery({ bridge, onClose }: DialogProps) {
  const [code, setCode] = useState<string | null>(null);
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create() {
    setBusy(true);
    try {
      const r = await bridge.call<{ recoveryCode: string } & KeysReply>("session.regenerateRecovery");
      setDone(withArchives("Đã tạo mã khôi phục mới.", r));
      setCode(r.recoveryCode);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  if (code) {
    return (
      <Dialog title="Mã khôi phục mới" width={460}>
        <p className="text-body">Mã chỉ hiện một lần. Ghi ra giấy và cất ở nơi an toàn, tách khỏi máy này. Mã cũ đã hết hiệu lực.</p>
        <div className="grid grid-cols-3 gap-2 select-text">
          {recoveryGroups(code).map((g, i) => (
            <span key={i} className="rounded-[10px] bg-surface-2 py-2.5 text-center font-mono text-title3 font-semibold tracking-[.08em]">
              {g}
            </span>
          ))}
        </div>
        <div className="flex justify-end">
          <Button kind="primary" className="min-h-9 px-5 text-body" onClick={() => onClose(done)}>
            Đã ghi lại
          </Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="Tạo mã khôi phục" onClose={() => onClose()}>
      <p className="text-body">Mã mới thay cho mã cũ (nếu có). Mã cũ hết hiệu lực ngay.</p>
      {error ? <span className="text-footnote text-alarm">{error}</span> : null}
      <div className="flex justify-end gap-2">
        <Button onClick={() => onClose()}>Hủy</Button>
        <Button kind="primary" className="min-h-9 px-5 text-body" busy={busy} onClick={() => void create()}>
          Tạo mã
        </Button>
      </div>
    </Dialog>
  );
}

function RemoveRecovery({ bridge, onClose }: DialogProps) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Bỏ mã khôi phục" onClose={() => onClose()}>
      <p className="text-body">Sau khi bỏ, quên mật khẩu thì chỉ còn cách đặt lại ứng dụng và nạp lại dữ liệu.</p>
      <div className="flex justify-end gap-2">
        <Button onClick={() => onClose()}>Hủy</Button>
        <Button
          kind="danger"
          className="min-h-9 px-5 text-body"
          busy={busy}
          onClick={() => {
            setBusy(true);
            bridge.call<KeysReply>("session.removeRecovery").then((r) => onClose(withArchives("Đã bỏ mã khôi phục.", r)), () => setBusy(false));
          }}
        >
          Bỏ mã
        </Button>
      </div>
    </Dialog>
  );
}

function ResetApp({ bridge, phrase, onClose }: DialogProps & { phrase: string }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ok = typed.trim().normalize("NFC").toLocaleUpperCase("vi") === phrase;
  return (
    <Dialog title="Đặt lại ứng dụng" onClose={() => onClose()}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          setBusy(true);
          bridge.call("session.reset", { confirmation: typed }).then(
            () => onClose(),
            (err: unknown) => {
              setError(errorText(err));
              setBusy(false);
            },
          );
        }}
      >
        <p className="text-body">Xóa toàn bộ dữ liệu đã nạp, cài đặt và tài khoản trên máy này. Không hoàn tác được.</p>
        <Field label={`Gõ “${phrase}” để xác nhận`} value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus autoComplete="off" spellCheck={false} error={error} />
        <div className="flex justify-end gap-2">
          <Button onClick={() => onClose()}>Hủy</Button>
          <Button kind="danger" type="submit" className="min-h-9 px-5 text-body" disabled={!ok} busy={busy}>
            Đặt lại ứng dụng
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
