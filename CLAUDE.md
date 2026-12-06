# tegaki-spec

タブレット（iPad + Apple Pencil を主に想定）で手書きした自由レイアウトのメモを、Claude API で構造化された Markdown（仕様書・プロンプトなど）に変換する個人用 Web アプリ（PWA）。

詳細な仕様は `docs/SPEC.md`、作業の進め方は `docs/KICKOFF.md` を参照すること。

## 技術スタック

- フロントエンド: Vite + React + TypeScript
- 手書き: HTML Canvas + Pointer Events（外部の描画ライブラリは使わない。必要になったら相談する）
- 状態保存: IndexedDB（描画データと変換履歴）、localStorage（設定）
- バックエンド: Hono（Node.js 上で動かす）。役割は Claude API への中継のみ
- Claude API: 公式 SDK `@anthropic-ai/sdk`。モデル名は環境変数 `ANTHROPIC_MODEL` で指定する
- PWA: `vite-plugin-pwa`（Phase 4 で導入）
- パッケージマネージャー: npm

## ディレクトリ構成（目標）

```
tegaki-spec/
├── CLAUDE.md
├── .env.example
├── docs/            # SPEC.md, KICKOFF.md
├── prompts/         # 変換用のシステムプロンプトと出力テンプレート（Markdown）
├── web/             # フロントエンド（Vite）
└── server/          # Hono の API サーバー
```

## コマンド

npm workspaces 構成（`web/`, `server/`）。ルートで実行する。

- `npm install` — 依存関係のインストール
- `npm run dev` — web（Vite, :5173, `--host` で LAN 公開）と server（Hono, `API_PORT` 既定 8787）を同時に起動。`/api` は Vite から server へプロキシ
- `npm run build` — 本番ビルド（web: `web/dist`, server: `server/dist`）
- `npm run typecheck` / `npm run lint` — 型チェックとリント

## 実装メモ

- 手書きの中核は `web/src/canvas/engine.ts`（`CanvasEngine`）。React から切り離し、ネイティブ Pointer Events で処理する
  - 2層構成: `base`（背景 + 確定ストローク）と `live`（書いている途中のストローク）。描画中は live に差分だけ描く
  - ペン/マウスは描画。指は既定でパン（1本指）、「指でも描く」オン時は2本指でパン。ペン接地中の指は無視
  - ペンのサイドボタン（`buttons & 32`）は消しゴム扱い
- ページは固定サイズ（`PAGE_WIDTH` x `PAGE_HEIGHT`、`web/src/canvas/types.ts`）。倍率は 1 固定
- ページと Undo/Redo は `web/src/state/pages.ts` の reducer（Phase 1 はメモリ上のみ。IndexedDB 保存は Phase 3）
- 設定（ツール・色・太さ・指で描く・背景）は localStorage（`tegaki.settings.v1`）

## 守るべきルール

- **APIキーは絶対にフロントエンドに含めない。** `ANTHROPIC_API_KEY` は server 側の `.env` からのみ読む。`.env` はコミットしない
- サーバーは受け取った画像を保存・ログ出力しない
- 変換用プロンプトはコードに直書きせず `prompts/` の Markdown ファイルから読み込む（ユーザーが自分で調整できるように）
- UI の文言は日本語
- タッチ操作はタブレット実機での使用を前提に設計する（ボタンは指で押せる大きさ、ペンと指の入力を区別する）
- 大きな設計変更や新しい依存ライブラリの追加は、実装前にユーザーに確認する
- 各 Phase の終わりに、タブレット実機での確認手順をユーザーに伝える
