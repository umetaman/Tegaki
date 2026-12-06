import { useCallback, useReducer, useState } from "react";
import { HandwritingCanvas } from "./canvas/HandwritingCanvas";
import type { Stroke } from "./canvas/types";
import { ConfirmDialog } from "./components/Dialog";
import { PageListDialog } from "./components/PageListDialog";
import { SettingsDialog } from "./components/SettingsDialog";
import { Toolbar } from "./components/Toolbar";
import { initPagesState, pagesReducer } from "./state/pages";
import { useSettings } from "./state/settings";

type Modal = "none" | "clear" | "pages" | "settings";

export default function App() {
  const [settings, updateSettings] = useSettings();
  const [state, dispatch] = useReducer(pagesReducer, undefined, initPagesState);
  const [modal, setModal] = useState<Modal>("none");

  const currentIndex = state.pages.findIndex((e) => e.page.id === state.currentId);
  const current = state.pages[currentIndex];

  const onStrokeEnd = useCallback((stroke: Stroke) => dispatch({ type: "addStroke", stroke }), []);
  const onErase = useCallback((ids: string[]) => dispatch({ type: "erase", ids }), []);

  return (
    <div className="app">
      <HandwritingCanvas
        key={state.currentId}
        strokes={current.page.strokes}
        tool={settings.tool}
        color={settings.color}
        size={settings.size}
        fingerDraws={settings.fingerDraws}
        background={settings.background}
        onStrokeEnd={onStrokeEnd}
        onErase={onErase}
      />
      <Toolbar
        tool={settings.tool}
        color={settings.color}
        size={settings.size}
        canUndo={current.undo.length > 0}
        canRedo={current.redo.length > 0}
        pageLabel={`${currentIndex + 1} / ${state.pages.length}`}
        onSelectPen={(color) => updateSettings({ tool: "pen", color })}
        onSelectSize={(size) => updateSettings({ tool: "pen", size })}
        onSelectEraser={() => updateSettings({ tool: "eraser" })}
        onUndo={() => dispatch({ type: "undo" })}
        onRedo={() => dispatch({ type: "redo" })}
        onClear={() => current.page.strokes.length > 0 && setModal("clear")}
        onOpenPages={() => setModal("pages")}
        onOpenSettings={() => setModal("settings")}
      />

      {modal === "clear" && (
        <ConfirmDialog
          title="全消去"
          message="このページの内容をすべて消去します。「元に戻す」で復元できます。"
          confirmLabel="消去する"
          onConfirm={() => {
            dispatch({ type: "clear" });
            setModal("none");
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
        <SettingsDialog settings={settings} onChange={updateSettings} onClose={() => setModal("none")} />
      )}
    </div>
  );
}
