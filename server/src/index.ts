import { serve } from "@hono/node-server";
import { Hono } from "hono";

// Phase 1 ではヘルスチェックのみ。Claude API への中継（/api/convert）は Phase 2 で追加する。
// 注意: ANTHROPIC_API_KEY はこのサーバー内でのみ扱い、画像は保存・ログ出力しない。

const app = new Hono();

app.get("/api/health", (c) =>
  c.json({
    ok: true,
    apiKeyConfigured: Boolean(process.env.ANTHROPIC_API_KEY),
    model: process.env.ANTHROPIC_MODEL ?? null,
  }),
);

const port = Number(process.env.API_PORT ?? 8787);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`API サーバー起動: http://localhost:${info.port}`);
});
