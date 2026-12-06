import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { convertImage } from "./ai/convert";
import { AiError } from "./ai/errors";
import { listTemplates } from "./ai/prompts";
import { exportStrokesToPng } from "./canvas/export";
import { HandwritingCanvas, type CanvasApi, type SelectionCommand } from "./canvas/HandwritingCanvas";
import { placeSnippet, toSnippet, type StrokeSnippet } from "./canvas/clipboard";
import { useSnippets, type Snippet } from "./state/snippets";
import { GRID_SIZES, type Stroke } from "./canvas/types";
import { copyText, downloadMarkdown, fileBaseName } from "./clipboard";
import { ConvertFab } from "./components/ConvertFab";
import { ConfirmDialog } from "./components/Dialog";
import { PageListDialog } from "./components/PageListDialog";
import { RefSidebar } from "./components/RefSidebar";
import { RefViewer } from "./components/RefViewer";
import { ResultPanel, type ConvertState } from "./components/ResultPanel";
import { AiSettingsDialog } from "./components/AiSettingsDialog";
import { SettingsDialog, type ClearKind } from "./components/SettingsDialog";
import { deleteAllKeys } from "./ai/keyStore";
import { deleteDatabase } from "./storage/db";
import { SETTINGS_KEY } from "./state/settings";
import { Snackbar } from "./components/Snackbar";
import { Toolbar } from "./components/Toolbar";
import { initPagesState, pagesReducer } from "./state/pages";
import { useRefImages } from "./state/refImages";
import { useSettings } from "./state/settings";
import { DEFAULT_SYMBOL_RULES } from "./state/symbolRules";

type Modal =
  | "none"
  | "clear"
  | "pages"
  | "settings"
  | "ai"
  | "deleteRef"
  | { clearData: ClearKind }
  | { deleteSnippet: Snippet };

const CLEAR_TEXT: Record<ClearKind, { title: string; message: string; confirm: string }> = {
  snippets: {
    title: "手書きメモをすべて削除しますか？",
    message: "サイドバーにストックした、すべての手書きメモを削除します。キャンバスに貼り付けた分は残ります。この操作は元に戻せません。",
    confirm: "削除",
  },
  refImages: {
    title: "参考画像をすべて削除しますか？",
    message: "保存したすべての参考画像と、画像への書き込みを削除します。この操作は元に戻せません。",
    confirm: "削除",
  },
  apiKeys: {
    title: "API キーをすべて削除しますか？",
    message: "この端末に保存した、すべての生成 AI の API キーとパスフレーズの設定を削除します。変換するには入力し直す必要があります。",
    confirm: "削除",
  },
  settings: {
    title: "設定を初期状態に戻しますか？",
    message: "ペン・背景・生成 AI のモデルなどの設定を初期状態に戻します。参考画像と API キーは残ります。",
    confirm: "初期状態に戻す",
  },
  all: {
    title: "すべてのデータを消去しますか？",
    message:
      "参考画像（書き込みを含む）、手書きメモ、API キー、設定をすべて消去し、アプリを開き直します。今書いているページと変換結果も消えます。この操作は元に戻せません。",
    confirm: "すべて消去",
  },
};

/** 変換テンプレート（prompts/templates/ をビルド時に取り込んだもの） */
const TEMPLATES = listTemplates();

/** ページごとの変換状態（Phase 2 はメモリ上のみ。Phase 3 で IndexedDB に保存） */
interface PageResult {
  state: ConvertState;
  /** 再変換で同じ画像を使うために保持 */
  image: string;
  templateId: string;
}

export default function App() {
  const [settings, updateSettings, resetSettings] = useSettings();
  const [state, dispatch] = useReducer(pagesReducer, undefined, initPagesState);
  const [modal, setModal] = useState<Modal>("none");
  const templates = TEMPLATES;
  const [results, setResults] = useState<Record<string, PageResult>>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const refImages = useRefImages();
  const memo = useSnippets();
  const canvasApi = useRef<CanvasApi>(null);
  /** アプリ内のクリップボード（コピー・切り取りしたストローク） */
  const [clipboard, setClipboard] = useState<StrokeSnippet | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const viewerImage = refImages.images.find((i) => i.id === viewerId) ?? null;

  const currentIndex = state.pages.findIndex((e) => e.page.id === state.currentId);
  const current = state.pages[currentIndex];
  const result = results[state.currentId];
  const converting = Object.values(results).some((r) => r.state.status === "loading");

  // 保存されていたテンプレートがなくなっていたら、先頭のテンプレートにする
  useEffect(() => {
    if (templates.length > 0 && !templates.some((t) => t.id === settings.templateId)) {
      updateSettings({ templateId: templates[0].id });
    }
  }, [templates, settings.templateId, updateSettings]);

  const onStrokeEnd = useCallback((stroke: Stroke) => dispatch({ type: "addStroke", stroke }), []);
  const onErase = useCallback((ids: string[]) => dispatch({ type: "erase", ids }), []);
  const onTransform = useCallback((strokes: Stroke[]) => dispatch({ type: "replaceStrokes", strokes }), []);

  /** ストロークのかたまりを貼り付け、すぐ動かせるよう選択状態にする（投げ縄ツールに切り替える） */
  const pasteSnippet = useCallback(
    (snippet: StrokeSnippet, at?: { x: number; y: number }) => {
      const api = canvasApi.current;
      if (!api) return;
      const center = at ?? api.viewCenter();
      const placed = placeSnippet(snippet, center.x, center.y);
      api.selectWhenAdded(placed.map((s) => s.id));
      dispatch({ type: "addStrokes", strokes: placed });
      updateSettings({ tool: "lasso" });
    },
    [updateSettings],
  );

  const onSelectionCommand = (command: SelectionCommand, strokes: Stroke[]) => {
    const snippet = toSnippet(strokes);
    if (!snippet) return;
    if (command === "copy" || command === "cut") {
      setClipboard(snippet);
      setSnackbar(command === "copy" ? `${strokes.length} 本をコピーしました` : `${strokes.length} 本を切り取りました`);
    } else if (command === "duplicate") {
      // 元のすぐ右下に置く
      pasteSnippet(snippet, { x: snippet.x + snippet.width / 2 + 24, y: snippet.y + snippet.height / 2 + 24 });
    } else {
      memo
        .addSnippet(snippet)
        .then(() => {
          setSnackbar("メモとしてストックしました");
          updateSettings({ refSidebarOpen: true, sidebarTab: "memos" });
        })
        .catch(() => setSnackbar("ストックできませんでした"));
    }
  };

  const onPaste = useCallback(() => {
    if (clipboard) pasteSnippet(clipboard);
  }, [clipboard, pasteSnippet]);

  // PC: Ctrl/⌘ + V で貼り付け（入力欄で編集中は通常の貼り付けにする）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== "v") return;
      if ((e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
      if (!clipboard || modal !== "none") return;
      e.preventDefault();
      onPaste();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [clipboard, modal, onPaste]);

  const onAddRefFiles = async (files: File[]) => {
    const { added, failed } = await refImages.addFiles(files);
    if (failed > 0) setSnackbar(`${failed} 件の画像を追加できませんでした`);
    else if (added > 0) setSnackbar(`${added} 件の画像を追加しました`);
  };
  const hideSnackbar = useCallback(() => setSnackbar(null), []);

  const templateName = (id: string) => templates.find((t) => t.id === id)?.name ?? id;

  const setPageResult = (pageId: string, r: PageResult) => setResults((prev) => ({ ...prev, [pageId]: r }));

  const runConvert = async (pageId: string, image: string, templateId: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const name = templateName(templateId);
    setPageResult(pageId, { image, templateId, state: { status: "loading", templateName: name } });
    setPanelOpen(true);
    try {
      const res = await convertImage(
        { image, template: templateId, symbolRules: DEFAULT_SYMBOL_RULES },
        settings.ai,
        controller.signal,
      );
      setPageResult(pageId, {
        image,
        templateId,
        state: {
          status: "done",
          templateName: name,
          markdown: res.markdown,
          provider: res.provider,
          model: res.model,
          truncated: Boolean(res.truncated),
          convertedAt: Date.now(),
        },
      });
    } catch (e) {
      if (controller.signal.aborted) return;
      const message = e instanceof AiError ? e.message : "予期しないエラーが発生しました。";
      // キーやモデルの設定が足りないときは、設定画面を開いてすぐ直せるようにする
      if (e instanceof AiError && (e.code === "no_key" || e.code === "locked" || e.code === "config")) setModal("ai");
      setPageResult(pageId, { image, templateId, state: { status: "error", templateName: name, message } });
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  };

  const clearData = async (kind: ClearKind) => {
    try {
      if (kind === "snippets") {
        await memo.clearSnippets();
        setSnackbar("手書きメモをすべて削除しました");
      } else if (kind === "refImages") {
        setViewerId(null);
        await refImages.clearAll();
        setSnackbar("参考画像をすべて削除しました");
      } else if (kind === "apiKeys") {
        await deleteAllKeys();
        setSnackbar("API キーをすべて削除しました");
      } else if (kind === "settings") {
        resetSettings();
        setSnackbar("設定を初期状態に戻しました");
      } else {
        abortRef.current?.abort();
        await deleteAllKeys();
        await deleteDatabase();
        localStorage.removeItem(SETTINGS_KEY);
        // メモリ上のページや変換結果も含めて、まっさらな状態で開き直す
        location.reload();
      }
    } catch {
      setSnackbar("データを消去できませんでした");
    }
  };

  const onConvert = () => {
    const image = exportStrokesToPng(current.page.strokes);
    if (!image) {
      setSnackbar("ページに何も書かれていません");
      return;
    }
    void runConvert(state.currentId, image, settings.templateId);
  };

  const onCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResults((prev) => {
      const next = { ...prev };
      delete next[state.currentId];
      return next;
    });
    setPanelOpen(false);
    setSnackbar("変換をキャンセルしました");
  };

  const onRetry = () => {
    if (result) void runConvert(state.currentId, result.image, result.templateId);
  };

  const onEdit = (markdown: string) => {
    if (result?.state.status !== "done") return;
    setPageResult(state.currentId, { ...result, state: { ...result.state, markdown } });
  };

  const showPanel = panelOpen && result !== undefined;

  return (
    <div className={`app ${showPanel ? "with-panel" : ""}`}>
      <div className="main-row">
      {settings.refSidebarOpen && (
        <RefSidebar
          images={refImages.images}
          activeId={viewerId}
          onAddFiles={(files) => void onAddRefFiles(files)}
          onOpen={setViewerId}
          tab={settings.sidebarTab}
          onTabChange={(sidebarTab) => updateSettings({ sidebarTab })}
          snippets={memo.snippets}
          onPasteSnippet={(sn) => pasteSnippet(sn)}
          onDeleteSnippet={(sn) => setModal({ deleteSnippet: sn })}
        />
      )}
      <div className="workspace">
        <HandwritingCanvas
          key={state.currentId}
          strokes={current.page.strokes}
          tool={settings.tool}
          color={settings.penType === "marker" ? settings.markerColor : settings.color}
          size={settings.size}
          penType={settings.penType}
          pressureCurve={settings.pressureCurve}
          smoothing={settings.smoothing}
          fingerDraws={settings.fingerDraws}
          background={settings.background}
          gridSize={GRID_SIZES[settings.gridSize]}
          onStrokeEnd={onStrokeEnd}
          onErase={onErase}
          onTransform={onTransform}
          apiRef={canvasApi}
          onSelectionCommand={onSelectionCommand}
        />
        <Toolbar
          tool={settings.tool}
          color={settings.color}
          markerColor={settings.markerColor}
          size={settings.size}
          penType={settings.penType}
          refSidebarOpen={settings.refSidebarOpen}
          canUndo={current.undo.length > 0}
          canRedo={current.redo.length > 0}
          pageLabel={`${currentIndex + 1} / ${state.pages.length}`}
          hasResult={result !== undefined}
          resultOpen={showPanel}
          onSelectPen={(color) => updateSettings({ tool: "pen", color })}
          onSelectMarkerColor={(markerColor) => updateSettings({ tool: "pen", markerColor })}
          onSelectSize={(size) => updateSettings({ tool: "pen", size })}
          onSelectPenType={(penType) => updateSettings({ tool: "pen", penType })}
          onSelectEraser={() => updateSettings({ tool: "eraser" })}
          onSelectLasso={() => updateSettings({ tool: "lasso" })}
          onToggleRefSidebar={() => updateSettings({ refSidebarOpen: !settings.refSidebarOpen })}
          onUndo={() => dispatch({ type: "undo" })}
          onRedo={() => dispatch({ type: "redo" })}
          onClear={() => current.page.strokes.length > 0 && setModal("clear")}
          canPaste={clipboard !== null}
          onPaste={onPaste}
          onOpenPages={() => setModal("pages")}
          onOpenSettings={() => setModal("settings")}
          onToggleResult={() => setPanelOpen((v) => !v)}
        />
        <ConvertFab
          templates={templates}
          templateId={settings.templateId}
          disabled={current.page.strokes.length === 0 || templates.length === 0}
          busy={converting}
          onSelectTemplate={(templateId) => updateSettings({ templateId })}
          onConvert={onConvert}
        />
        {viewerImage && (
          <RefViewer
            key={viewerImage.id}
            image={viewerImage}
            pen={{
              tool: settings.tool,
              color: settings.penType === "marker" ? settings.markerColor : settings.color,
              size: settings.size,
              penType: settings.penType,
              pressureCurve: settings.pressureCurve,
              smoothing: settings.smoothing,
              fingerDraws: settings.fingerDraws,
            }}
            onClose={() => setViewerId(null)}
            onDelete={() => setModal("deleteRef")}
            onStrokesChange={(strokes) => void refImages.updateStrokes(viewerImage.id, strokes)}
          />
        )}
        {snackbar && <Snackbar message={snackbar} onDone={hideSnackbar} />}
      </div>
      </div>

      {showPanel && (
        <ResultPanel
          key={state.currentId}
          state={result.state}
          onClose={() => setPanelOpen(false)}
          onCancel={onCancel}
          onRetry={onRetry}
          onEdit={onEdit}
          onCopy={async (md) => setSnackbar((await copyText(md)) ? "コピーしました" : "コピーできませんでした")}
          onDownload={(md) => downloadMarkdown(md, fileBaseName(md, new Date()))}
        />
      )}

      {modal === "clear" && (
        <ConfirmDialog
          title="全消去しますか？"
          message="このページの内容をすべて消去します。「元に戻す」で復元できます。"
          confirmLabel="消去"
          onConfirm={() => {
            dispatch({ type: "clear" });
            setModal("none");
          }}
          onCancel={() => setModal("none")}
        />
      )}
      {modal === "deleteRef" && viewerImage && (
        <ConfirmDialog
          title="画像を削除しますか？"
          message={`「${viewerImage.name}」を参考画像から削除します。この操作は元に戻せません。`}
          confirmLabel="削除"
          onConfirm={() => {
            const id = viewerImage.id;
            setModal("none");
            setViewerId(null);
            refImages.removeImage(id).catch(() => setSnackbar("削除できませんでした"));
          }}
          onCancel={() => setModal("none")}
        />
      )}
      {modal === "pages" && (
        <PageListDialog
          pages={state.pages.map((e) => e.page)}
          currentId={state.currentId}
          onSelect={(id) => {
            dispatch({ type: "selectPage", id });
            setModal("none");
          }}
          onNewPage={() => {
            dispatch({ type: "newPage" });
            setModal("none");
          }}
          onClose={() => setModal("none")}
        />
      )}
      {modal === "settings" && (
        <SettingsDialog
          settings={settings}
          onChange={updateSettings}
          onClose={() => setModal("none")}
          onOpenAi={() => setModal("ai")}
          refImageCount={refImages.images.length}
          snippetCount={memo.snippets.length}
          onClearData={(kind) => setModal({ clearData: kind })}
        />
      )}
      {typeof modal === "object" && "deleteSnippet" in modal && (
        <ConfirmDialog
          title="メモを削除しますか？"
          message={`ストックした「${modal.deleteSnippet.name}」を削除します。この操作は元に戻せません（キャンバスに貼り付けた分は残ります）。`}
          confirmLabel="削除"
          onConfirm={() => {
            const id = modal.deleteSnippet.id;
            setModal("none");
            memo.removeSnippet(id).catch(() => setSnackbar("削除できませんでした"));
          }}
          onCancel={() => setModal("none")}
        />
      )}
      {typeof modal === "object" && "clearData" in modal && (
        <ConfirmDialog
          title={CLEAR_TEXT[modal.clearData].title}
          message={CLEAR_TEXT[modal.clearData].message}
          confirmLabel={CLEAR_TEXT[modal.clearData].confirm}
          onConfirm={() => {
            const kind = modal.clearData;
            setModal("none");
            void clearData(kind);
          }}
          onCancel={() => setModal("settings")}
        />
      )}
      {modal === "ai" && (
        <AiSettingsDialog config={settings.ai} onChange={(ai) => updateSettings({ ai })} onClose={() => setModal("none")} />
      )}
    </div>
  );
}
