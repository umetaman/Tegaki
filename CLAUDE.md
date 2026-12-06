# tegaki-spec

タブレット（iPad + Apple Pencil を主に想定）で手書きした自由レイアウトのメモを、生成 AI の API（既定は Claude）で構造化された Markdown（仕様書・プロンプトなど）に変換する個人用 Web アプリ（PWA）。

詳細な仕様は `docs/SPEC.md`、作業の進め方は `docs/KICKOFF.md` を参照すること。

## 技術スタック

- フロントエンド: Vite + React + TypeScript
- 手書き: HTML Canvas + Pointer Events（外部の描画ライブラリは使わない。必要になったら相談する）
- 状態保存: IndexedDB（描画データと変換履歴）、localStorage（設定）
- バックエンド: Hono（Node.js 上で動かす）。役割は生成 AI の API への中継のみ
- 生成 AI: `.env` の `AI_PROVIDER` で切り替える（`server/src/providers/`）
  - `anthropic`（既定）: 公式 SDK `@anthropic-ai/sdk`。モデルは `ANTHROPIC_MODEL`
  - `gemini`: Gemini REST API を fetch で直接呼ぶ。モデルは `GEMINI_MODEL`
  - `openai`: OpenAI 互換 Chat Completions を fetch で直接呼ぶ。`OPENAI_BASE_URL` でローカル LLM（Ollama 等）も可
- Markdown 表示: `marked` + `DOMPurify`（AI の出力は必ずサニタイズしてから HTML にする）
- デザイン: Material Design 3 を参考にした自前の CSS（`web/src/index.css` の `--md-*` トークン）。UI ライブラリは使わない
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
  - キャンバスは無制限。表示は `view {x, y, s}`（ワールド座標 → 画面: `(p - view) * s`）。ピンチ/Ctrl+ホイールで拡大縮小（0.2〜5）
  - 投げ縄（`tool: "lasso"`）: 点の半分以上が多角形内のストロークを選択。移動・拡大縮小は live 層にアフィン変換で描き、確定時に `onTransform` → reducer `replaceStrokes`（同じ id のまま置き換えるので Undo 可）
- ストロークの描画は `web/src/canvas/render.ts`。Catmull-Rom で補間した点ごとの円と、隣接点を結ぶ台形を1つの Path2D にして塗る（Path2D はストロークごとにキャッシュ）
  - ペン種別（`ballpoint` / `pressure`）の太さ・入り抜きは `PEN_SPECS`（`types.ts`）。筆圧カーブと手ぶれ補正は設定から
  - `Stroke.w` は拡大中に書いた線の太さ倍率（`1 / s`）
  - 曲線は centripetal Catmull-Rom（点の間隔が不揃いでも角が出ない）。太さは前後のサンプルで平均して筆圧の揺れをならす
  - 蛍光マーカー（`pen: "marker"`、色は `MarkerColor`）は `multiply` で塗る。書いている途中は live 層に `mix-blend-mode: multiply` を付ける
- 参考画像への書き込みは `RefViewer` が `HandwritingCanvas` を `underlay`（下敷き画像）付きで再利用する。`readOnly` のときはペン・マウスでも移動だけ
- 参考画像は `web/src/state/refImages.ts` → `web/src/storage/db.ts`（IndexedDB "tegaki"、ストア `refImages`）。Phase 3 でストアを足すときは DB バージョンを上げて `onupgradeneeded` に追加する
- ページと Undo/Redo は `web/src/state/pages.ts` の reducer（メモリ上のみ。IndexedDB 保存は Phase 3）
- 変換: `web/src/canvas/export.ts` で PNG 化 → `POST /api/convert` → `server/src/convert.ts` → `getProvider()`。変換結果も Phase 3 まではメモリ上のみ
- 新しい生成 AI を足すときは `server/src/providers/` に `Provider` を実装して `index.ts` に登録する
- 設定（ツール・ペン種別・色・太さ・筆圧の感度・手ぶれ補正・指で描く・背景・サイドバー開閉）は localStorage（`tegaki.settings.v1`）

## 守るべきルール

- **APIキーは絶対にフロントエンドに含めない。** 各 API キーは server 側の `.env` からのみ読む。`.env` はコミットしない
- サーバーは受け取った画像を保存・ログ出力しない
- 変換用プロンプトはコードに直書きせず `prompts/` の Markdown ファイルから読み込む（ユーザーが自分で調整できるように）
- UI の文言は日本語
- タッチ操作はタブレット実機での使用を前提に設計する（ボタンは指で押せる大きさ、ペンと指の入力を区別する）
- 大きな設計変更や新しい依存ライブラリの追加は、実装前にユーザーに確認する
- 各 Phase の終わりに、タブレット実機での確認手順をユーザーに伝える
