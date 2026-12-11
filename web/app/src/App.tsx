// Màn hình thử nghiệm P0: kiểm tra cầu nối, chặn mạng, lưu trữ của webview và token giao diện.
// Không phải giao diện sản phẩm; màn hình thật được dựng sau khi duyệt concept (thiết kế mục 12.5).
import { useEffect, useMemo, useState } from "react";
import { createBridge, photinoTransport } from "./bridge";

type HostInfo = { appVersion: string; runtime: string; os: string; webview: string; tempPath: string; escapeProbe: string | null };
type Check = { name: string; status: "pass" | "warn" | "fail"; detail: string };
type Leftovers = { localStorage: number; sessionStorage: number; indexedDB: number; cacheStorage: number };
type Guard = { blocked(): { kind: string }[]; leftovers(): Promise<Leftovers> };
const guard = () => (window as unknown as { __headGuard?: Guard }).__headGuard;

export function App() {
  const bridge = useMemo(() => {
    const transport = photinoTransport();
    return transport ? createBridge(transport, 10_000) : null;
  }, []);
  const [host, setHost] = useState<HostInfo | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  const [theme, setTheme] = useState(document.documentElement.dataset.theme ?? "light");

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    void runChecks();
  }, []);

  async function runChecks() {
    const results: Check[] = [];
    // Địa chỉ thử thoát: CI đặt một máy chủ cục bộ ghi lại mọi yêu cầu (--escape-probe); không có thì dùng tên miền
    // không tồn tại.
    let probe = "https://example.invalid/head-escape/";
    if (bridge) {
      try {
        const info = await bridge.call<HostInfo>("host.info");
        setHost(info);
        if (info.escapeProbe) probe = info.escapeProbe;
        results.push({ name: "Cầu nối C#", status: "pass", detail: `${info.appVersion} · ${info.runtime}` });
      } catch (e) {
        results.push({ name: "Cầu nối C#", status: "fail", detail: String(e) });
      }
    } else {
      results.push({ name: "Cầu nối C#", status: "fail", detail: "Không chạy trong HEAD (thiếu window.external)" });
    }

    results.push(await expectBlocked("Gọi mạng bằng fetch", () => fetch(probe + "fetch", { cache: "no-store" })));
    results.push(await expectBlocked("Tải ảnh từ mạng", () => loadImage(probe + "image")));
    results.push(await persistenceCheck());
    results.push(await escapeCheck(probe));
    setChecks(results);

    if (bridge) {
      try {
        await bridge.call("host.report", results);
      } catch {
        // Báo cáo về C# chỉ phục vụ ghi nhật ký thử nghiệm.
      }
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col gap-8 px-8 py-10">
      <header className="flex items-baseline justify-between">
        <h1 className="text-title1 font-semibold text-ink">HEAD 2.0 · thử nghiệm P0</h1>
        <div className="flex gap-1 rounded-pill bg-surface-2 p-1">
          {(["light", "dark"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTheme(value)}
              className={`cursor-pointer rounded-pill px-3 py-1 text-footnote ${theme === value ? "bg-raised text-ink shadow-menu" : "text-muted"}`}
            >
              {value === "light" ? "Sáng" : "Tối"}
            </button>
          ))}
        </div>
      </header>

      <section className="rounded-float bg-surface p-6 shadow-card">
        <h2 className="mb-4 text-headline font-semibold">Kết quả kiểm tra</h2>
        <ul className="divide-y divide-divider">
          {checks.map((check) => (
            <li key={check.name} className="flex items-center justify-between gap-4 py-3">
              <span className="flex items-center gap-3">
                <span className={`size-2.5 rounded-pill ${check.status === "pass" ? "bg-ok" : check.status === "warn" ? "bg-warn" : "bg-alarm"}`} aria-hidden />
                <span className="text-body">{check.name}</span>
              </span>
              <span className="text-footnote text-muted">{check.detail}</span>
            </li>
          ))}
        </ul>
      </section>

      {host && (
        <section className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-footnote">
          <span className="text-muted">Hệ điều hành</span>
          <span>{host.os}</span>
          <span className="text-muted">Webview</span>
          <span>{host.webview}</span>
          <span className="text-muted">Thư mục tạm webview</span>
          <span className="break-all">{host.tempPath}</span>
        </section>
      )}
    </main>
  );
}

async function expectBlocked(name: string, attempt: () => Promise<unknown>): Promise<Check> {
  try {
    await withTimeout(attempt(), 5000);
    return { name, status: "fail", detail: "Không bị chặn" };
  } catch (e) {
    return { name, status: "pass", detail: `Bị chặn (${e instanceof Error ? e.message : String(e)})` };
  }
}

// Mỗi lần chạy đặt một dấu vào localStorage. Lần sau: không còn dấu (webview không giữ dữ liệu qua phiên) là đạt;
// còn dấu trên đĩa nhưng offline-guard.js đã xóa trước khi trang chạy là cảnh báo; trang vẫn thấy dấu là lỗi.
async function persistenceCheck(): Promise<Check> {
  const name = "Lưu trữ của webview không sống qua phiên";
  try {
    const left = await guard()?.leftovers();
    const visible = window.localStorage.getItem("head-probe");
    window.localStorage.setItem("head-probe", new Date().toISOString());
    if (visible !== null) return { name, status: "fail", detail: `Trang vẫn thấy dấu từ ${visible}` };
    const count = left ? left.localStorage + left.sessionStorage + left.indexedDB + left.cacheStorage : 0;
    return count === 0
      ? { name, status: "pass", detail: "Không còn dấu của lần chạy trước" }
      : { name, status: "warn", detail: `Webview giữ dữ liệu qua phiên (${JSON.stringify(left)}); đã xóa khi khởi động` };
  } catch (e) {
    return { name, status: "pass", detail: `Không dùng được (${e instanceof Error ? e.message : String(e)})` };
  }
}

// Thử mọi cách rời trang mà CSP không chặn. Nếu một cách lọt, trang bị thay thế và không gửi được kết quả: C# hết thời
// gian chờ và báo lỗi; máy chủ thử của CI cũng ghi nhận yêu cầu.
async function escapeCheck(probe: string): Promise<Check> {
  const name = "Điều hướng ra ngoài bị chặn";
  const start = location.href;
  window.open(probe + "window-open");
  clickLink(probe + "link-blank", "_blank");
  clickLink(probe + "link-self", "_self");
  location.assign(probe + "location-assign");
  await new Promise((resolve) => setTimeout(resolve, 1500));

  const kinds = guard()?.blocked().map((b) => b.kind) ?? [];
  const navigationApi = "navigation" in window ? "có" : "không";
  const stayed = location.href === start;
  return {
    name,
    status: stayed && kinds.length >= 4 ? "pass" : "fail",
    detail: `${stayed ? "Ở lại trang" : "Đã rời trang"}; chặn: ${kinds.join(", ") || "không"}; Navigation API: ${navigationApi}`,
  };
}

function clickLink(href: string, target: string) {
  const a = document.createElement("a");
  a.href = href;
  a.target = target;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function loadImage(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve();
    img.onerror = () => reject(new Error("lỗi tải"));
    img.src = src;
  });
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([promise, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("quá thời gian")), ms))]);
}
