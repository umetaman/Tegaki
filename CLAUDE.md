# Tegaki

タブレット（iPad + Apple Pencil を主に想定）で手書きした自由レイアウトのメモを、生成 AI の API（既定は Claude）で構造化された Markdown（仕様書・プロンプトなど）に変換する個人用 Web アプリ（PWA）。

詳細な仕様は `docs/SPEC.md`、作業の進め方は `docs/KICKOFF.md` を参照すること。

## 技術スタック

- フロントエンド: Vite + React + TypeScript
- 手書き: HTML Canvas + Pointer Events（外部の描画ライブラリは使わない。必要になったら相談する）
- 状態保存: IndexedDB（描画データと変換履歴）、localStorage（設定）
- バックエンド: なし。**ブラウザだけで完結する静的サイト**。生成 AI の API はブラウザから直接呼ぶ（`web/src/ai/`）
- 生成 AI: アプリの「生成 AI の設定」で切り替える（設定は localStorage、API キーは `ai/keyStore.ts`）
  - Claude（既定）: Messages API を fetch で直接呼ぶ（`anthropic-dangerous-direct-browser-access` ヘッダー、`anthropic-version: 2026-10-21`）。SDK を web に入れるのは依存追加になるため未導入
  - Gemini: REST API `generateContent`（キーは `x-goog-api-key` ヘッダー）
  - OpenAI 互換: Chat Completions。接続先 URL を変えればローカル LLM（Ollama 等。CORS 許可が必要）も可
- Markdown 表示: `marked` + `DOMPurify`（AI の出力は必ずサニタイズしてから HTML にする）
- デザイン: Apple の Liquid Glass を参考にした自前の CSS（`web/src/index.css`）。トークン名は M3 由来の `--md-*` のまま値を iOS 配色にし、ガラスは `--glass-*`（`backdrop-filter`）。浮いている部品の見た目はファイル末尾の「Liquid Glass」節でまとめて上書きしている。UI ライブラリは使わない
  - サイドバー・結果パネルもキャンバスの上に浮かぶカード（`position: absolute`）。重なりを避けるため `.app.sidebar-open` / `.app.with-panel` でツールバー等をずらす
  - 画面のキーボード: iPad の Safari はキーボードが出てもページの高さを変えないので、`keyboardInset.ts` が `visualViewport` を CSS 変数 `--vv-top` / `--vv-height` にし、`.dialog-backdrop` を見えている範囲に収める（入力中の欄はダイアログ内でスクロールして見せる）
- PWA: `vite-plugin-pwa`（`web/vite.config.ts`。manifest・Workbox の Service Worker でサイトのファイルを precache し、オフラインでも起動。API への通信はキャッシュしない）
  - 更新は `registerType: "prompt"`。`components/UpdatePrompt.tsx` が「新しいバージョンがあります」を出し、押したときだけ切り替える（書いている途中に再読み込みしないため）
  - アイコンは `web/public/`（元は `icon.svg`、角丸は `favicon.svg`）。PNG（180 / 192 / 512 / maskable）は SVG から書き出したもの。デザインを変えたら作り直す
- パッケージマネージャー: npm

## ディレクトリ構成（目標）

```
Tegaki/
├── CLAUDE.md
├── .env.example     # ビルド時の任意設定（CSP の通信許可の追加のみ。API キーは書かない）
├── docs/            # SPEC.md, KICKOFF.md
├── prompts/         # 変換用のシステムプロンプトと出力テンプレート（Markdown。ビルド時に取り込む）
└── web/             # アプリ本体（Vite）
```

## コマンド

npm workspaces 構成（`web/` のみ）。ルートで実行する。

- `npm install` — 依存関係のインストール
- `npm run dev` — 開発サーバー（Vite, :5173, `--host` で LAN 公開）
- `npm run build` — 本番ビルド（`web/dist`。相対パスで出力するので、どの静的ホスティングにも置ける）
- `npm run preview` — ビルド結果の確認（:4173。CSP 付きの本番と同じ状態）
- `npm run typecheck` / `npm run lint` — 型チェックとリント

公開: GitHub Pages（https://umetaman.github.io/Tegaki/、リポジトリ umetaman/Tegaki）。`master` に push すると `.github/workflows/deploy.yml` がリント・ビルドして公開する。リポジトリは public なので、秘密情報をコミットしないこと

## 実装メモ

- 手書きの中核は `web/src/canvas/engine.ts`（`CanvasEngine`）。React から切り離し、ネイティブ Pointer Events で処理する
  - 2層構成: `base`（背景 + 確定ストローク）と `live`（書いている途中のストローク）。描画中は live に差分だけ描く
  - パン・拡大中（`requestRedraw(true)`）は、直前の全部描き直しが重かったら（8ms 超か 2 万点超）、base の画像を動かすだけの `quickRedraw` にして、止まって 160ms 後に全部描き直す
  - 消しゴムは消したストロークの外接矩形だけ描き直す（`requestPartialRedraw` → `redrawArea`。切り抜きは画面の画素の境目にそろえる）。確定時（`setStrokes`）に消した分が取り除かれただけなら描き直さない
  - ペン/マウスは描画。キャンバスの移動・拡大縮小は2本指だけ（1本指では動かさない。`beginGestureIfAllowed`）。「指でも描く」オン時は1本指で描く。ペン接地中の指は無視。`readOnly`（参考画像を見るだけ）のときは1本指・ペン・マウスでも動かす
  - 指でこすって消す（設定 `fingerErase`、既定オン）: 指1本で触れてから 700ms 以内に向きを2回切り返したら（`trackRub`）、その指を消しゴム（半径 18px）にする。それまでなぞった所も消す
  - ペンのサイドボタン（`buttons & 32`）は消しゴム扱い
  - キャンバスは無制限。表示は `view {x, y, s}`（ワールド座標 → 画面: `(p - view) * s`）。ピンチ/Ctrl+ホイールで拡大縮小（0.2〜5）
  - 投げ縄（`tool: "lasso"`）: 点の半分以上が多角形内のストロークを選択。移動・拡大縮小は live 層にアフィン変換で描き、確定時に `onTransform` → reducer `replaceStrokes`（同じ id のまま置き換えるので Undo 可）
- ストロークの描画は `web/src/canvas/render.ts`。Catmull-Rom で補間したサンプルを間引き（`simplify`）、中心線の両側の輪郭 + 両端の半円を1つの多角形にした Path2D で塗る（ストロークごとにキャッシュ）
  - 輪郭が折り返す所（急な角・太さに比べてきつい曲がり）で多角形を分ける。どの多角形も同じ向きに回るので nonzero で抜けない
  - 以前の「サンプルごとの円 + 台形」より、パス作成が約 7 倍、塗りが約 2.5〜6 倍速い
  - ペン種別（`ballpoint` / `pressure`）の太さ・入り抜きは `PEN_SPECS`（`types.ts`）。筆圧カーブと手ぶれ補正は設定から
  - 万年筆（`pressure`）は筆圧で 0.2〜1 倍の強弱。ペンを離す直前 50ms の速さが 0.5px/ms を超えたら「払い」として末尾の筆圧を落として尖らせ、遅ければ末尾の筆圧を保って丸く止める（`commitDrawing` / `flickSpeed`）
  - `Stroke.w` は拡大中に書いた線の太さ倍率（`1 / s`）
  - 曲線は centripetal Catmull-Rom（点の間隔が不揃いでも角が出ない）。太さは前後のサンプルで平均して筆圧の揺れをならす
  - 蛍光マーカー（`pen: "marker"`、色は `MarkerColor`）は `multiply` で塗る。書いている途中は live 層に `mix-blend-mode: multiply` を付ける
- コピー・貼り付け: `canvas/clipboard.ts` の `toSnippet`（左上を原点にそろえる）／`placeSnippet`（新しい id で配置）。貼り付けは reducer `addStrokes` → `CanvasApi.selectWhenAdded` で選択状態にする。手書きメモのストックは `state/snippets.ts`（IndexedDB `snippets`）
- 参考画像への書き込みは `RefViewer` が `HandwritingCanvas` を `underlay`（下敷き画像）付きで再利用する。`readOnly` のときはペン・マウスでも移動だけ
- 参考画像は `web/src/state/refImages.ts` → `web/src/storage/db.ts`（IndexedDB "tegaki" v2、ストア `refImages` と `secrets`）。Phase 3 でストアを足すときは DB バージョンを上げて `onupgradeneeded` に追加する
- プロジェクト（キャンバス1枚 + 参考画像 + メモ）は `state/projects.ts`（IndexedDB `projects`。開いている id は localStorage `tegaki.currentProject.v1`）。参考画像・メモは `projectId` を持ち、持たない古いデータは `LEGACY_PROJECT_ID` のもの
  - 保存するときストロークの点は `canvas/strokeCodec.ts` で Float32Array（x, y, p の並び）にまとめる（ストロークごとにキャッシュ）。点をオブジェクトのまま保存すると、たくさん書いたキャンバスでは保存のたびに画面が止まる（25 万点で 80〜100ms → 約 10ms）。読み込みは古い形（点がオブジェクト）もそのまま読める
- 開いているキャンバスと Undo/Redo は `state/canvasHistory.ts` の reducer（履歴はメモリ上のみ）。`App.tsx` が書き終えて 1 秒たってから自動保存し（字と字の間で保存しない）、切り替え・pagehide の前にすぐ保存する
- 変換: `web/src/canvas/export.ts` で PNG 化 → `ai/prompts.ts` の `buildSystemPrompt` で指示を組み立て → `ai/convert.ts`（キー取得・90 秒タイムアウト）→ `ai/providers.ts` の `generate()`
  - 範囲を指定して変換: 変換ボタン横の「範囲」→ engine の `regionMode`（ペン・マウス・指1本のドラッグで四角。2本指は移動）→ `onRegion`。`exportStrokesToPng(strokes, region)` が範囲で切り抜く。範囲は `App.tsx` の `regionState`（プロジェクト id 付き。切り替えると無効）でメモリ上のみ
  - テンプレート: `prompts/templates/*.md`。frontmatter `mode: standalone` なら本文が指示の全体（`transcribe.md` = 文字起こし）。ユーザーが作るプロンプトは設定 `customPrompts`（id は `custom-` で始まる。`PromptsDialog` で作成・編集・削除、組み込みを複製して編集も可）。本文の `{{customInstructions}}` / `{{symbolRules}}` を置き換える
  - 変換の履歴は `state/history.ts`（IndexedDB `history`、DB v5。プロジェクトごと。結果の Markdown・テンプレート・モデル・追加の指示・変換した PNG を保存）。結果パネルでの編集は 0.6 秒遅らせて履歴にも反映。一覧は `HistoryDialog`（ツールバーの時計のアイコン）
  - 追加の指示: 設定 `customInstructions`（すべてのプロジェクト共通）。`prompts/system.md` の `{{customInstructions}}` に入る（空なら「（なし）」）。編集は変換ボタン横のテンプレートのメニュー →「追加の指示…」
  - 送る: 結果パネルの「送る」は Web Share API（`clipboard.ts` の `shareMarkdown`。.md ファイル、だめならテキスト）。AirDrop・LocalSend などで同じネットワークの別の端末へ送る。使えない環境ではボタンを出さない
  - プロンプトは `ai/prompts.ts` が `import.meta.glob` で `prompts/` をビルド時に取り込む
  - 新しい生成 AI を足すときは `ai/providers.ts` に generate/testConnection の分岐を足し、`ai/types.ts` の `ProviderId` に追加。CSP の `connect-src`（`web/vite.config.ts`）にも接続先を足す
- API キー: `ai/keyStore.ts`。保存方法は device（取り出し不可の AES-GCM 鍵で暗号化して IndexedDB `secrets`）／passphrase（PBKDF2 60 万回）／session（メモリのみ）。Web Crypto は安全な接続（https・localhost）でしか使えないので、LAN の http では session のみ
- データの消去は設定画面から（`App.tsx` の `clearData`）。全消去は `deleteDatabase()` で IndexedDB ごと消してから再読み込み。`openDb` は `onversionchange` で接続を閉じる（別タブの削除・更新を妨げないため）
- 本番ビルドには CSP（`web/vite.config.ts` の `csp()`）が入る。`script-src 'self'`、`connect-src` は生成 AI の API と localhost のみ
- 設定（ツール・ペン種別・色・太さ・筆圧の感度・手ぶれ補正・指で描く・背景・サイドバー開閉）は localStorage（`tegaki.settings.v1`）

## 守るべきルール

- **API キーをコード・ビルド・リポジトリに含めない。** キーはユーザーがアプリの設定画面で入力し、`ai/keyStore.ts` で暗号化して端末内だけに保存する
  - キーは HTTP ヘッダーでのみ送る（URL・クエリ・ログ・エラーメッセージ・localStorage に平文で置かない）
  - キーの送信先は選んだ生成 AI の API だけ。本番は CSP の `connect-src` で通信先を制限している（広げるときはユーザーに確認）
- 手書きの画像やキーを console に出さない
- AI の出力は必ず DOMPurify でサニタイズしてから HTML にする（XSS はキーの漏えいに直結する）
- 変換用プロンプトはコードに直書きせず `prompts/` の Markdown ファイルから読み込む（ユーザーが自分で調整できるように）
- UI の文言は日本語
- タッチ操作はタブレット実機での使用を前提に設計する（ボタンは指で押せる大きさ、ペンと指の入力を区別する）
- 大きな設計変更や新しい依存ライブラリの追加は、実装前にユーザーに確認する
- 各 Phase の終わりに、タブレット実機での確認手順をユーザーに伝える
