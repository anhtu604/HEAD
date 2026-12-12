// Gốc giao diện HEAD 2.0: nối với C#, rồi chọn màn theo trạng thái phiên (thiết kế mục 11, 12).
//   chưa có tài khoản → Khởi tạo; đã khóa → Mở khóa; mở bằng mã khôi phục → Đặt mật khẩu mới; đã mở → Khung chính.
// Khi C# được mở với --report (CI), chạy màn tự kiểm tra P0 thay cho giao diện sản phẩm.
import { useEffect, useState } from "react";
import type { Bridge } from "./bridge";
import { connectHost, type HostInfo } from "./host";
import { NewPassword, Unlock } from "./screens/auth/Unlock";
import { Setup } from "./screens/auth/Setup";
import { SelfCheck } from "./selfcheck/SelfCheck";
import { useSession, useTheme } from "./session/useSession";
import { AppShell } from "./shell/AppShell";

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

  if (!status) {
    return error ? (
      <div className="grid min-h-screen place-items-center p-8 text-body text-alarm" role="alert">
        Không đọc được trạng thái phiên: {error}
      </div>
    ) : null;
  }

  const done = () => void refresh();
  switch (status.state) {
    case "NoAccount":
      return <Setup key={epoch} bridge={bridge} onDone={done} />;
    case "Locked":
      return <Unlock key={epoch} bridge={bridge} status={status} onUnlocked={done} />;
    default:
      return status.passwordChangeRequired ? (
        <NewPassword key={epoch} bridge={bridge} status={status} onDone={done} />
      ) : (
        <AppShell key={epoch} bridge={bridge} status={status} host={host} theme={theme} onTheme={setTheme} onStatusChanged={done} />
      );
  }
}
