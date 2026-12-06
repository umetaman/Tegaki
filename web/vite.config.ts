import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => {
  // ルートの .env から API サーバーのポートだけを読む（VITE_ 接頭辞のない値はクライアントに埋め込まれない）
  const env = loadEnv(mode, "..", "");
  const apiPort = env.API_PORT ?? "8787";
  return {
    plugins: [react()],
    server: {
      host: true,
      port: 5173,
      proxy: {
        "/api": `http://localhost:${apiPort}`,
      },
    },
  };
});
