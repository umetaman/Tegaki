import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { convertImage } from "./ai/convert";
import { AiError } from "./ai/errors";
import { buildSystemPrompt, listTemplates } from "./ai/prompts";
import { exportStrokesToPng } from "./canvas/export";
import { HandwritingCanvas, type CanvasApi, type SelectionCommand } from "./canvas/HandwritingCanvas";
import { placeSnippet, toSnippet, type StrokeSnippet } from "./canvas/clipboard";
import { useSnippets, type Snippet } from "./state/snippets";
import { GRID_SIZES, type Stroke } from "./canvas/types";
import type { Bounds } from "./canvas/render";
import { canShare, copyText, downloadMarkdown, fileBaseName, shareMarkdown } from "./clipboard";
import { ConvertFab } from "./components/ConvertFab";
import { PromptsDialog } from "./components/PromptsDialog";
import { ConfirmDialog } from "./components/Dialog";
import { ProjectListDialog, RenameDialog } from "./components/ProjectListDialog";
import { HistoryDialog } from "./components/HistoryDialog";
import { InstructionsDialog } from "./components/InstructionsDialog";
import { countAllHistory, useHistory, type HistoryEntry } from "./state/history";
import { RefSidebar } from "./components/RefSidebar";
import { RefViewer } from "./components/RefViewer";
import { ResultPanel, type ConvertState } from "./components/ResultPanel";
import { AiSettingsDialog } from "./components/AiSettingsDialog";
import { SettingsDialog, type ClearKind } from "./components/SettingsDialog";
import { deleteAllKeys } from "./ai/keyStore";
import { deleteDatabase } from "./storage/db";
import { SETTINGS_KEY } from "./state/settings";
import { Snackbar } from "./components/Snackbar";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { Toolbar } from "./components/Toolbar";
import { canvasReducer, initialCanvasState } from "./state/canvasHistory";
import { useProjects, type Project } from "./state/projects";
import { useRefImages } from "./state/refImages";
import { useSettings } from "./state/settings";
import { DEFAULT_SYMBOL_RULES } from "./state/symbolRules";

type Modal =
  | "none"
  | "clear"
  | "projects"
  | "history"
  | "instructions"
  | "prompts"
  | { deleteHistory: HistoryEntry }
  | { renameProject: Project }
  | { deleteProject: Project }
  | "settings"
  | "ai"
  | "deleteRef"
  | { clearData: ClearKind }
  | { deleteSnippet: Snippet };

const CLEAR_TEXT: Record<ClearKind, { title: string; message: string; confirm: string }> = {
  snippets: {
    title: "手書きメモをすべて削除しますか？",
    message: "すべてのプロジェクトの、サイドバーにストックした手書きメモを削除します。キャンバスに貼り付けた分は残ります。この操作は元に戻せません。",
    confirm: "削除",
  },
  history: {
    title: "変換の履歴をすべて削除しますか？",
    message: "すべてのプロジェクトの、変換の履歴（結果のテキストと変換した画像）を削除します。この操作は元に戻せません。",
    confirm: "削除",
  },
  refImages: {
    title: "参考画像をすべて削除しますか？",
    message: "すべてのプロジェクトの参考画像と、画像への書き込みを削除します。この操作は元に戻せません。",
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
      "すべてのプロジェクト（キャンバス・参考画像・手書きメモ・変換の履歴）、API キー、設定を消去し、アプリを開き直します。変換結果も消えます。この操作は元に戻せません。",
    confirm: "すべて消去",
  },
};


/** プロジェクトごとの変換状態（メモリ上のみ） */
interface ProjectResult {
  state: ConvertState;
  /** 再変換で同じ画像を使うために保持 */
  image: string;
  templateId: string;
  /** 保存した変換の履歴の id（編集を履歴にも反映する） */
  historyId?: string;
}

export default function App() {
  const [settings, updateSettings, resetSettings] = useSettings();
  const {
    projects: projectList,
    currentId,
    ready,
    select: selectProject,
    create: createProject,
    rename: renameProject,
    saveStrokes,
    removeProject,
  } = useProjects();
  const [canvas, dispatch] = useReducer(canvasReducer, initialCanvasState);
  const [modal, setModal] = useState<Modal>("none");
  /** 変換テンプレート（prompts/templates/ をビルド時に取り込んだもの + ユーザーが作ったプロンプト） */
  const templates = useMemo(() => listTemplates(settings.customPrompts), [settings.customPrompts]);
  /** 変換する範囲（null なら全体）と、囲んでいる途中か。開いているプロジェクトのものだけ有効（切り替えたら解除） */
  const [regionState, setRegionState] = useState<{ projectId: string; rect: Bounds | null; selecting: boolean } | null>(null);
  const ownRegion = regionState && regionState.projectId === canvas.projectId ? regionState : null;
  const region = ownRegion?.rect ?? null;
  const regionMode = ownRegion?.selecting ?? false;
  const setRegion = useCallback(
    (rect: Bounds | null) => setRegionState(canvas.projectId ? { projectId: canvas.projectId, rect, selecting: false } : null),
    [canvas.projectId],
  );
  const setRegionMode = useCallback(
    (selecting: boolean) =>
      setRegionState((prev) =>
        canvas.projectId
          ? { projectId: canvas.projectId, rect: prev?.projectId === canvas.projectId ? prev.rect : null, selecting }
          : null,
      ),
    [canvas.projectId],
  );
  const [results, setResults] = useState<Record<string, ProjectResult>>({});
  const [panelOpen, setPanelOpen] = useState(false);
  const [snackbar, setSnackbar] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const refImages = useRefImages(currentId);
  const memo = useSnippets(currentId);
  const history = useHistory(currentId);
  const [historyCount, setHistoryCount] = useState(0);
  const historySaveTimer = useRef(0);
  const canvasApi = useRef<CanvasApi>(null);
  /** アプリ内のクリップボード（コピー・切り取りしたストローク） */
  const [clipboard, setClipboard] = useState<StrokeSnippet | null>(null);
  const [viewerId, setViewerId] = useState<string | null>(null);
  const viewerImage = refImages.images.find((i) => i.id === viewerId) ?? null;

  const projectId = canvas.projectId;
  const currentProject = projectList.find((p) => p.id === projectId);
  const result = projectId ? results[projectId] : undefined;

  // ---- キャンバスの自動保存（書き終えて 1 秒たったら IndexedDB へ。書いている途中の字と字の間では保存しない。閉じる・切り替える前にはすぐ保存）
  /** 読み込んだ・保存済みのストローク（同じなら保存しない） */
  const savedStrokes = useRef<Stroke[] | null>(null);
  const pendingSave = useRef<{ id: string; strokes: Stroke[] } | null>(null);
  const saveTimer = useRef(0);
  const flushSave = useCallback(() => {
    window.clearTimeout(saveTimer.current);
    const p = pendingSave.current;
    pendingSave.current = null;
    if (p) saveStrokes(p.id, p.strokes).catch(() => setSnackbar("キャンバスを保存できませんでした"));
  }, [saveStrokes]);

  useEffect(() => {
    if (!projectId || canvas.strokes === savedStrokes.current) return;
    savedStrokes.current = canvas.strokes;
    pendingSave.current = { id: projectId, strokes: canvas.strokes };
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(flushSave, 1000);
  }, [projectId, canvas.strokes, flushSave]);

  useEffect(() => {
    const onVisibility = () => document.visibilityState === "hidden" && flushSave();
    window.addEventListener("pagehide", flushSave);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flushSave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [flushSave]);

  /** プロジェクトのキャンバスを開く（Undo 履歴は空から） */
  const loadProject = useCallback((p: Project) => {
    savedStrokes.current = p.strokes;
    dispatch({ type: "load", projectId: p.id, strokes: p.strokes });
  }, []);

  // 起動時: 前回開いていたプロジェクトを開く
  useEffect(() => {
    if (!ready || canvas.projectId !== null) return;
    const p = projectList.find((e) => e.id === currentId);
    if (p) loadProject(p);
  }, [ready, canvas.projectId, currentId, projectList, loadProject]);

  const openProject = (p: Project) => {
    setModal("none");
    if (p.id === projectId) return;
    flushSave();
    selectProject(p.id);
    loadProject(p);
    setViewerId(null);
  };
  const converting = Object.values(results).some((r) => r.state.status === "loading");

  // 保存されていたテンプレートがなくなっていたら、先頭のテンプレートにする
  useEffect(() => {
    if (templates.length > 0 && !templates.some((t) => t.id === settings.templateId)) {
      updateSettings({ templateId: templates[0].id });
    }
  }, [templates, settings.templateId, updateSettings]);

  const onRegion = useCallback((r: Bounds) => setRegion(r), [setRegion]);

  // 範囲を囲んでいる途中は Esc でやめる
  useEffect(() => {
    if (!regionMode) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setRegionMode(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [regionMode, setRegionMode]);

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

  const setPageResult = (pageId: string, r: ProjectResult) => setResults((prev) => ({ ...prev, [pageId]: r }));

  const runConvert = async (pageId: string, image: string, templateId: string) => {
    const instructions = settings.customInstructions;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const name = templateName(templateId);
    const prompt = buildSystemPrompt(templateId, settings.customPrompts, DEFAULT_SYMBOL_RULES, instructions);
    setPanelOpen(true);
    if (!prompt) {
      setPageResult(pageId, {
        image,
        templateId,
        state: { status: "error", templateName: name, message: `テンプレート「${name}」が見つかりません。別のテンプレートを選んでください。` },
      });
      return;
    }
    setPageResult(pageId, { image, templateId, state: { status: "loading", templateName: name } });
    try {
      const res = await convertImage({ image, system: prompt.system }, settings.ai, controller.signal);
      const convertedAt = Date.now();
      // 履歴に残す（保存できなくても結果は表示する）
      const entry = await history
        .addEntry({
          projectId: pageId,
          createdAt: convertedAt,
          templateId,
          templateName: name,
          markdown: res.markdown,
          provider: res.provider,
          model: res.model,
          truncated: Boolean(res.truncated),
          instructions,
          image,
        })
        .catch(() => null);
      if (!entry) setSnackbar("変換の履歴を保存できませんでした");
      setPageResult(pageId, {
        image,
        templateId,
        historyId: entry?.id,
        state: {
          status: "done",
          templateName: name,
          markdown: res.markdown,
          provider: res.provider,
          model: res.model,
          truncated: Boolean(res.truncated),
          convertedAt,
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
      if (kind === "history") {
        await history.clearAll();
        setResults((prev) => Object.fromEntries(Object.entries(prev).map(([k, r]) => [k, { ...r, historyId: undefined }])));
        setSnackbar("変換の履歴をすべて削除しました");
      } else if (kind === "snippets") {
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
    if (!projectId) return;
    const image = exportStrokesToPng(canvas.strokes, region);
    if (!image) {
      setSnackbar(region ? "指定した範囲の中に何も書かれていません" : "キャンバスに何も書かれていません");
      return;
    }
    void runConvert(projectId, image, settings.templateId);
  };

  const onCancel = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResults((prev) => {
      const next = { ...prev };
      if (projectId) delete next[projectId];
      return next;
    });
    setPanelOpen(false);
    setSnackbar("変換をキャンセルしました");
  };

  const onRetry = () => {
    if (result && projectId) void runConvert(projectId, result.image, result.templateId);
  };

  const onEdit = (markdown: string) => {
    if (result?.state.status !== "done" || !projectId) return;
    setPageResult(projectId, { ...result, state: { ...result.state, markdown } });
    // 編集は少し待ってから履歴にも反映する（1文字ごとに保存しない）
    const id = result.historyId;
    if (id) {
      window.clearTimeout(historySaveTimer.current);
      historySaveTimer.current = window.setTimeout(() => {
        history.updateMarkdown(id, markdown).catch(() => setSnackbar("履歴を更新できませんでした"));
      }, 600);
    }
  };

  /** 履歴の1件を結果パネルに開く */
  const openHistory = (e: HistoryEntry) => {
    setModal("none");
    setResults((prev) => ({
      ...prev,
      [e.projectId]: {
        image: e.image,
        templateId: e.templateId,
        historyId: e.id,
        state: {
          status: "done",
          templateName: e.templateName,
          markdown: e.markdown,
          provider: e.provider,
          model: e.model,
          truncated: e.truncated,
          convertedAt: e.createdAt,
        },
      },
    }));
    setPanelOpen(true);
  };

  const onShare = async (md: string) => {
    const r = await shareMarkdown(md, fileBaseName(md, new Date()));
    if (r === "failed") setSnackbar("送れませんでした。コピーか .md の保存をお使いください");
  };

  const showPanel = panelOpen && result !== undefined;

  if (!ready || !projectId) return <div className="app app-loading" aria-busy="true" />;

  return (
    <div className={`app ${showPanel ? "with-panel" : ""} ${settings.refSidebarOpen ? "sidebar-open" : ""}`}>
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
          key={projectId}
          strokes={canvas.strokes}
          tool={settings.tool}
          color={settings.penType === "marker" ? settings.markerColor : settings.color}
          size={settings.size}
          penType={settings.penType}
          pressureCurve={settings.pressureCurve}
          smoothing={settings.smoothing}
          fingerDraws={settings.fingerDraws}
          fingerErase={settings.fingerErase}
          background={settings.background}
          gridSize={GRID_SIZES[settings.gridSize]}
          onStrokeEnd={onStrokeEnd}
          onErase={onErase}
          onTransform={onTransform}
          apiRef={canvasApi}
          onSelectionCommand={onSelectionCommand}
          regionMode={regionMode}
          region={region}
          onRegion={onRegion}
        />
        {regionMode && (
          <div className="region-hint" role="status">
            <span>変換する範囲を、ペン・マウス・指でドラッグして囲んでください（2本指で移動）</span>
            <button className="btn btn-text" onClick={() => setRegionMode(false)}>
              やめる
            </button>
          </div>
        )}
        <Toolbar
          tool={settings.tool}
          color={settings.color}
          markerColor={settings.markerColor}
          size={settings.size}
          penType={settings.penType}
          refSidebarOpen={settings.refSidebarOpen}
          canUndo={canvas.undo.length > 0}
          canRedo={canvas.redo.length > 0}
          projectName={currentProject?.name ?? ""}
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
          onClear={() => canvas.strokes.length > 0 && setModal("clear")}
          canPaste={clipboard !== null}
          onPaste={onPaste}
          onOpenProjects={() => setModal("projects")}
          onOpenSettings={() => {
            setModal("settings");
            countAllHistory()
              .then(setHistoryCount)
              .catch(() => setHistoryCount(0));
          }}
          onOpenHistory={() => setModal("history")}
          onToggleResult={() => setPanelOpen((v) => !v)}
        />
        <ConvertFab
          templates={templates}
          templateId={settings.templateId}
          disabled={canvas.strokes.length === 0 || templates.length === 0}
          busy={converting}
          onSelectTemplate={(templateId) => updateSettings({ templateId })}
          onConvert={onConvert}
          hasInstructions={settings.customInstructions.trim().length > 0}
          onEditInstructions={() => setModal("instructions")}
          onEditPrompts={() => setModal("prompts")}
          region={regionMode ? "selecting" : region ? "set" : "none"}
          onRegionButton={() => {
            if (regionMode) setRegionMode(false);
            else if (region) setRegion(null);
            else setRegionMode(true);
          }}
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
              fingerErase: settings.fingerErase,
            }}
            onClose={() => setViewerId(null)}
            onDelete={() => setModal("deleteRef")}
            onStrokesChange={(strokes) => void refImages.updateStrokes(viewerImage.id, strokes)}
          />
        )}
        {snackbar && <Snackbar message={snackbar} onDone={hideSnackbar} />}
        <UpdatePrompt />
      </div>
      </div>

      {showPanel && (
        <ResultPanel
          key={projectId}
          state={result.state}
          onClose={() => setPanelOpen(false)}
          onCancel={onCancel}
          onRetry={onRetry}
          onEdit={onEdit}
          onCopy={async (md) => setSnackbar((await copyText(md)) ? "コピーしました" : "コピーできませんでした")}
          onDownload={(md) => downloadMarkdown(md, fileBaseName(md, new Date()))}
          onShare={canShare() ? (md) => void onShare(md) : undefined}
        />
      )}

      {modal === "clear" && (
        <ConfirmDialog
          title="全消去しますか？"
          message="このプロジェクトのキャンバスをすべて消去します。「元に戻す」で復元できます。"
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
      {modal === "projects" && (
        <ProjectListDialog
          projects={projectList}
          currentId={projectId}
          onSelect={(id) => {
            const p = projectList.find((e) => e.id === id);
            if (p) openProject(p);
          }}
          onCreate={() => {
            createProject()
              .then((p) => {
                openProject(p);
                setSnackbar(`「${p.name}」を作りました`);
              })
              .catch(() => setSnackbar("プロジェクトを作れませんでした"));
          }}
          onRename={(p) => setModal({ renameProject: p })}
          onDelete={(p) => setModal({ deleteProject: p })}
          onClose={() => setModal("none")}
        />
      )}
      {typeof modal === "object" && "renameProject" in modal && (
        <RenameDialog
          initial={modal.renameProject.name}
          onSave={(name) => {
            renameProject(modal.renameProject.id, name).catch(() => setSnackbar("名前を変更できませんでした"));
            setModal("projects");
          }}
          onCancel={() => setModal("projects")}
        />
      )}
      {typeof modal === "object" && "deleteProject" in modal && (
        <ConfirmDialog
          title="プロジェクトを削除しますか？"
          message={`「${modal.deleteProject.name}」のキャンバス・参考画像・手書きメモをすべて削除します。この操作は元に戻せません。`}
          confirmLabel="削除"
          onConfirm={() => {
            const target = modal.deleteProject;
            const wasOpen = target.id === projectId;
            setModal("projects");
            if (wasOpen) {
              // 消すプロジェクトの保存待ちは捨てる（消した後に書き戻さないため）
              window.clearTimeout(saveTimer.current);
              pendingSave.current = null;
            }
            setResults((prev) => {
              const next = { ...prev };
              delete next[target.id];
              return next;
            });
            removeProject(target.id)
              .then((next) => {
                if (wasOpen) {
                  selectProject(next.id);
                  loadProject(next);
                  setViewerId(null);
                }
                setSnackbar(`「${target.name}」を削除しました`);
              })
              .catch(() => setSnackbar("削除できませんでした"));
          }}
          onCancel={() => setModal("projects")}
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
          historyCount={historyCount}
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
      {modal === "history" && (
        <HistoryDialog
          entries={history.entries}
          activeId={result?.historyId ?? null}
          onOpen={openHistory}
          onDelete={(e) => setModal({ deleteHistory: e })}
          onClose={() => setModal("none")}
        />
      )}
      {typeof modal === "object" && "deleteHistory" in modal && (
        <ConfirmDialog
          title="履歴を削除しますか？"
          message="この変換の履歴（結果のテキストと変換した画像）を削除します。この操作は元に戻せません。"
          confirmLabel="削除"
          onConfirm={() => {
            const id = modal.deleteHistory.id;
            setModal("history");
            setResults((prev) =>
              Object.fromEntries(Object.entries(prev).map(([k, r]) => [k, r.historyId === id ? { ...r, historyId: undefined } : r])),
            );
            history.removeEntry(id).catch(() => setSnackbar("削除できませんでした"));
          }}
          onCancel={() => setModal("history")}
        />
      )}
      {modal === "instructions" && (
        <InstructionsDialog
          initial={settings.customInstructions}
          onSave={(customInstructions) => {
            updateSettings({ customInstructions });
            setModal("none");
            setSnackbar(customInstructions ? "追加の指示を保存しました" : "追加の指示を空にしました");
          }}
          onCancel={() => setModal("none")}
        />
      )}
      {modal === "prompts" && (
        <PromptsDialog
          builtins={templates.filter((t) => !t.custom)}
          prompts={settings.customPrompts}
          onChange={(customPrompts) => updateSettings({ customPrompts })}
          onUse={(templateId) => updateSettings({ templateId })}
          onClose={() => setModal("none")}
        />
      )}
      {modal === "ai" && (
        <AiSettingsDialog config={settings.ai} onChange={(ai) => updateSettings({ ai })} onClose={() => setModal("none")} />
      )}
    </div>
  );
}
