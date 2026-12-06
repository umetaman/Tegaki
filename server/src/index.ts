import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { handleConvert } from "./convert.js";
import { listTemplates } from "./prompts.js";
import { getProvider } from "./providers/index.js";

// 役割は生成 AI の API（Claude / Gemini / OpenAI 互換）への中継のみ。
// API キーはこのサーバー内でのみ扱い、受け取った画像は保存・ログ出力しない。

const app = new Hono();

app.get("/api/health", (c) => {
  try {
    const p = getProvider();
    return c.json({ ok: true, provider: p.label, model: p.model || null, configError: p.configError() });
  } catch (e) {
    return c.json({ ok: false, configError: e instanceof Error ? e.message : String(e) });
  }
});

app.get("/api/templates", async (c) => {
  try {
    return c.json({ templates: await listTemplates() });
  } catch {
    return c.json({ error: { code: "upstream_error", message: "テンプレートを読み込めませんでした。" } }, 500);
  }
});

app.post(
  "/api/convert",
  // base64 にすると約 4/3 倍になるので、画像 5MB + 余裕分
  bodyLimit({
    maxSize: 7 * 1024 * 1024 + 64 * 1024,
    onError: (c) =>
      c.json({ error: { code: "payload_too_large", message: "画像が大きすぎます（上限 5MB）。" } }, 413),
  }),
  handleConvert,
);

const port = Number(process.env.API_PORT ?? 8787);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API サーバー起動: http://localhost:${info.port}`);
});
