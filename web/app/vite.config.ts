/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

// Chỉ khi chạy `npm run dev`: bỏ thẻ CSP vì CSP chặn đoạn mã nạp nóng của Vite (script nội tuyến, websocket).
// Bản dựng (`npm run build`) giữ nguyên CSP.
const devWithoutCsp: Plugin = {
  name: "head-dev-without-csp",
  apply: "serve",
  transformIndexHtml: (html) => html.replace(/<meta\s+http-equiv="Content-Security-Policy"[\s\S]*?\/>/, ""),
};

// Bản dựng được nhúng vào HEAD và phục vụ qua custom scheme app://head/, nên mọi đường dẫn là tương đối
// và mọi tài nguyên (gồm phông Quicksand) nằm trong gói: không tải gì từ mạng.
export default defineConfig(({ mode }) => ({
  base: "./",
  // Vitest đối chiếu bảng hướng dẫn với bộ quy tắc trong Engine.
  server: { fs: { allow: mode === "test" ? [".", "../../docs/ke-hoach/2.1.0", "../../src/Head.Engine/Data"] : ["."] } },
  plugins: [react(), tailwindcss(), devWithoutCsp],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["src/**/*.test.{ts,tsx}"],
  },
}));
