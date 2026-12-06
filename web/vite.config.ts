import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

/** ブラウザから直接呼ぶ生成 AI の API（API キーを送ってよい先はここだけ） */
const AI_ENDPOINTS = [
  "https://api.anthropic.com",
  "https://generativelanguage.googleapis.com",
  "https://api.openai.com",
  // この端末で動かすローカル LLM（Ollama など）
  "http://localhost:*",
  "http://127.0.0.1:*",
];

/**
 * 本番ビルドに Content Security Policy を入れる。
 * - スクリプトは自分のファイルだけ（外部スクリプトやインラインスクリプトは実行させない）
 * - 通信先は自分と上の API だけ（万一スクリプトが混入しても、API キーをほかへ送れないようにする）
 * 開発サーバーは HMR のために inline script や WebSocket を使うので、ビルド時だけ付ける。
 */
function csp(extraConnect: string[]): Plugin {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src 'self' ${[...AI_ENDPOINTS, ...extraConnect].join(" ")}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join("; ");
  return {
    name: "tegaki-csp",
    apply: "build",
    transformIndexHtml: () => [
      { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: policy }, injectTo: "head-prepend" },
      { tag: "meta", attrs: { name: "referrer", content: "no-referrer" }, injectTo: "head-prepend" },
    ],
  };
}

export default defineConfig(({ mode }) => {
  // OpenAI 互換の別サービスを使うときは、ルートの .env に CSP_CONNECT_SRC（空白区切りの URL）を書いてビルドする
  // （VITE_ 接頭辞のない値はクライアントのコードには埋め込まれない）
  const env = loadEnv(mode, "..", "");
  const extra = (env.CSP_CONNECT_SRC ?? "").split(/\s+/).filter(Boolean);
  return {
    plugins: [
      react(),
      csp(extra),
      // PWA: ホーム画面に追加してアプリとして起動・オフラインでも開ける。
      // Service Worker はこのサイトのファイルだけをキャッシュする（生成 AI の API への通信には関わらない）
      VitePWA({
        registerType: "prompt",
        injectRegister: false,
        includeAssets: ["favicon.svg", "apple-touch-icon.png"],
        manifest: {
          name: "Tegaki",
          short_name: "Tegaki",
          description: "手書きのメモを生成 AI で Markdown の仕様書やプロンプトに変換するアプリ",
          lang: "ja",
          start_url: "./",
          scope: "./",
          display: "standalone",
          orientation: "any",
          background_color: "#f5f5f7",
          theme_color: "#f5f5f7",
          icons: [
            { src: "icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
          ],
        },
        workbox: {
          globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
          // 大きいアイコンはインストール時に OS が取りに来るだけなので、オフライン用には持たない
          globIgnores: ["icon-512.png", "icon-maskable-512.png"],
          navigateFallback: "index.html",
          cleanupOutdatedCaches: true,
        },
      }),
    ],
    // 静的サイトとしてどこに置いても動くよう、相対パスで出力する
    base: "./",
    server: {
      host: true,
      port: 5173,
    },
  };
});
