import type { ImportOutcome } from "./work/useWork";
import { draftComplete, draftFrom, forPlace } from "./work/work";
// Gốc giao diện HEAD 2.0: nối với C#, rồi chọn màn theo trạng thái phiên (thiết kế mục 4.2, 11, 12).
//   chưa có tài khoản → Khởi tạo; đã khóa → Mở khóa; mở bằng mã khôi phục → Đặt mật khẩu mới;
//   đã mở và chọn đủ địa bàn → Khung chính, nếu chưa thì Chọn tuyến.
// Khi C# được mở với --report (CI), chạy màn tự kiểm tra P0 thay cho giao diện sản phẩm.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { TierPicker } from "./screens/tier/TierPicker";
import type { SessionStatus, Theme } from "./session/session";
import { useWorkspace } from "./work/useWork";
import type { Bridge } from "./bridge";
import { connectHost, type HostInfo } from "./host";
import { NewPassword, Unlock } from "./screens/auth/Unlock";
import { Preparing } from "./screens/auth/Preparing";
import { Setup } from "./screens/auth/Setup";
import { SelfCheck } from "./selfcheck/SelfCheck";
import { useSession, useTheme } from "./session/useSession";
import { AppShell } from "./shell/AppShell";
import { FrameOverlay, useWindowFrame, type WindowFrame } from "./shell/TitleBar";

type Boot = { phase: "connecting" } | { phase: "nohost" } | { phase: "ready"; bridge: Bridge; host: HostInfo | null };

export function App() {
  const [boot, setBoot] = useState<Boot>({ phase: "connecting" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const bridge = await connectHost();
      if (!bridge) {
        if (!cancelled) setBoot({ phase: "nohost" });
        return;
      }
      const host = await bridge.call<HostInfo>("host.info").catch(() => null);
      if (!cancelled) setBoot({ phase: "ready", bridge, host });
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (boot.phase === "connecting") return null;
  if (boot.phase === "nohost") return <SelfCheck bridge={null} />;
  if (boot.host?.selfCheck) return <SelfCheck bridge={boot.bridge} />;
  return <Product bridge={boot.bridge} host={boot.host} />;
}

function Product({ bridge, host }: { bridge: Bridge; host: HostInfo | null }) {
  const { status, error, epoch, refresh } = useSession(bridge);
  const { theme, setTheme } = useTheme(bridge, status?.state === "Unlocked");
  // Trên Windows giao diện tự vẽ thanh tiêu đề: màn nào cũng phải có chỗ kéo cửa sổ và nút cửa sổ.
  const frame = useWindowFrame(bridge, host);
  const overlay = (body: ReactNode, tone?: "auth") => (
    <>
      <FrameOverlay frame={frame} tone={tone} />
      {body}
    </>
  );

  if (!status) {
    return overlay(
      error ? (
        <div className="grid min-h-screen place-items-center p-8 text-body text-alarm" role="alert">
          Không đọc được trạng thái phiên: {error}
        </div>
      ) : null,
    );
  }

  if (status.preparing) return overlay(<Preparing />, "auth");

  const done = () => void refresh();
  switch (status.state) {
    case "NoAccount":
      return overlay(<Setup key={epoch} bridge={bridge} onDone={done} />, "auth");
    case "Locked":
      return overlay(<Unlock key={epoch} bridge={bridge} status={status} onUnlocked={done} />, "auth");
    default:
      return status.passwordChangeRequired ? (
        overlay(<NewPassword key={epoch} bridge={bridge} status={status} onDone={done} />, "auth")
      ) : (
        <Workspace key={epoch} bridge={bridge} status={status} host={host} theme={theme} onTheme={setTheme} onStatusChanged={done} frame={frame} />
      );
  }
}

type WorkspaceProps = {
  bridge: Bridge;
  status: SessionStatus;
  host: HostInfo | null;
  theme: Theme;
  onTheme: (t: Theme) => void;
  onStatusChanged: () => void;
  frame: WindowFrame;
};

/** Phiên đã mở: chỉ cần tuyến và địa bàn hợp lệ (G10a). */
export function Workspace(props: WorkspaceProps) {
  const { bridge, status } = props;
  const ws = useWorkspace(bridge);
  const [initialReports, setInitialReports] = useState<ImportOutcome[]>([]);
  const [view, setView] = useState<"picker" | "shell" | null>(null);
  const ready = !!ws.tier && draftComplete(draftFrom(ws.tier));
  const here = useMemo(() => ws.data && ws.tier ? forPlace(ws.data, ws.tier.id, ws.tier.area) : ws.data, [ws.data, ws.tier]);
  useEffect(() => {
    if (!ws.loaded) return;
    setView(v => !ready ? "picker" : v ?? "shell");
  }, [ws.loaded, ready]);

  if (ws.error && !ws.loaded) {
    return (
      <>
        <FrameOverlay frame={props.frame} />
        <div className="grid min-h-screen place-items-center p-8 text-body text-alarm" role="alert">
          Không đọc được tuyến và nguồn dữ liệu: {ws.error}
        </div>
      </>
    );
  }
  if (view === null || !ws.data) return <FrameOverlay frame={props.frame} />;

  if (view === "picker" || !ws.tier || !ready) {
    return (
      <>
      <FrameOverlay frame={props.frame} />
      <TierPicker
        bridge={bridge}
        status={status}
        host={props.host}
        tier={ws.tier}
        data={ws.data}
        onDataChanged={ws.refreshData}
        onEnter={(t, reports) => {
          setInitialReports(reports);
          ws.setTier(t);
          setView("shell");
        }}
        onCancel={ready ? () => setView("shell") : undefined}
      />
      </>
    );
  }

  return (
    <AppShell
      {...props}
      tier={ws.tier}
      data={here!}
      onDataChanged={() => void ws.refresh()}
      initialReports={initialReports}
      onChangeTier={() => { setInitialReports([]); setView("picker"); }}
    />
  );
}
