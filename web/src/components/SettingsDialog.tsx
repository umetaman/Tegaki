import type { Background, GridSize, PressureCurve, Smoothing } from "../canvas/types";
import { useEffect, useState } from "react";
import type { Settings } from "../state/settings";
import { Dialog } from "./Dialog";
import { CheckIcon } from "./icons";

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
  onOpenAi: () => void;
  refImageCount: number;
  snippetCount: number;
  historyCount: number;
  onClearData: (kind: ClearKind) => void;
}

/** 消去できるデータの種類 */
export type ClearKind = "refImages" | "snippets" | "history" | "apiKeys" | "settings" | "all";

export interface Option<T extends string> {
  id: T;
  label: string;
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Option<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented">
      {options.map((o) => (
        <button key={o.id} className={value === o.id ? "active" : ""} onClick={() => onChange(o.id)} aria-pressed={value === o.id}>
          {value === o.id && <CheckIcon />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

const BACKGROUNDS: Option<Background>[] = [
  { id: "plain", label: "無地" },
  { id: "grid", label: "方眼" },
  { id: "dots", label: "ドット" },
];

const GRID_OPTIONS: Option<GridSize>[] = [
  { id: "xs", label: "細かい" },
  { id: "s", label: "やや細かい" },
  { id: "m", label: "標準" },
  { id: "l", label: "粗い" },
];

const CURVES: Option<PressureCurve>[] = [
  { id: "soft", label: "やわらか" },
  { id: "normal", label: "標準" },
  { id: "hard", label: "かため" },
];

const SMOOTHING: Option<Smoothing>[] = [
  { id: "off", label: "なし" },
  { id: "low", label: "弱" },
  { id: "high", label: "強" },
];

export function SettingsDialog({
  settings,
  onChange,
  onClose,
  onOpenAi,
  refImageCount,
  snippetCount,
  historyCount,
  onClearData,
}: Props) {
  const usage = useStorageUsage();
  return (
    <Dialog title="設定" onClose={onClose} footer={<button className="btn btn-text" onClick={onClose}>閉じる</button>}>
      <section className="setting-row">
        <div className="setting-label">生成 AI</div>
        <button className="btn btn-tonal" onClick={onOpenAi}>
          生成 AI と API キーの設定…
        </button>
      </section>
      <section className="setting-row">
        <div className="setting-label">筆圧の感度</div>
        <Segmented options={CURVES} value={settings.pressureCurve} onChange={(pressureCurve) => onChange({ pressureCurve })} />
        <p className="setting-help">
          やわらか: 軽い力でも太くなります。かため: しっかり押したときだけ太くなります。
          万年筆でよく効き、ボールペンではわずかに反映されます。
        </p>
      </section>
      <section className="setting-row">
        <div className="setting-label">手ぶれ補正</div>
        <Segmented options={SMOOTHING} value={settings.smoothing} onChange={(smoothing) => onChange({ smoothing })} />
        <p className="setting-help">強くするほど線がなめらかになりますが、ペン先への追従が少し遅れます。</p>
      </section>
      <section className="setting-row">
        <label className="switch-row">
          <span>指でも描く</span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={settings.fingerDraws}
            onChange={(e) => onChange({ fingerDraws: e.target.checked })}
          />
        </label>
        <p className="setting-help">
          オフ: 指では描きません（手のひらが触れても描かれません）。
          <br />
          オン: 指でも描けます。
          <br />
          どちらも、ページの移動と拡大縮小は2本指で行います。
        </p>
      </section>
      <section className="setting-row">
        <label className="switch-row">
          <span>指でこすって消す</span>
          <input
            type="checkbox"
            role="switch"
            className="switch"
            checked={settings.fingerErase}
            onChange={(e) => onChange({ fingerErase: e.target.checked })}
          />
        </label>
        <p className="setting-help">指1本で小刻みにこすると、その指が消しゴムになり、なぞった線を消します。</p>
      </section>
      <section className="setting-row">
        <div className="setting-label">背景</div>
        <Segmented options={BACKGROUNDS} value={settings.background} onChange={(background) => onChange({ background })} />
      </section>
      <section className="setting-row">
        <div className="setting-label">方眼・ドットの間隔</div>
        <Segmented options={GRID_OPTIONS} value={settings.gridSize} onChange={(gridSize) => onChange({ gridSize })} />
        {settings.background === "plain" && <p className="setting-help">背景を「方眼」か「ドット」にすると表示されます。</p>}
      </section>
      <section className="setting-row">
        <div className="setting-label">保存されているデータ</div>
        <p className="setting-help">
          この端末のブラウザの中にだけ保存されています{usage ? `（使用量: 約 ${usage}）` : ""}。消去したデータは元に戻せません。
        </p>
        <div className="data-actions">
          <button className="btn btn-outlined" onClick={() => onClearData("refImages")} disabled={refImageCount === 0}>
            参考画像をすべて削除{refImageCount > 0 ? `（${refImageCount} 枚）` : ""}
          </button>
          <button className="btn btn-outlined" onClick={() => onClearData("snippets")} disabled={snippetCount === 0}>
            手書きメモをすべて削除{snippetCount > 0 ? `（${snippetCount} 件）` : ""}
          </button>
          <button className="btn btn-outlined" onClick={() => onClearData("history")} disabled={historyCount === 0}>
            変換の履歴をすべて削除{historyCount > 0 ? `（${historyCount} 件）` : ""}
          </button>
          <button className="btn btn-outlined" onClick={() => onClearData("apiKeys")}>
            API キーをすべて削除
          </button>
          <button className="btn btn-outlined" onClick={() => onClearData("settings")}>
            設定を初期状態に戻す
          </button>
          <button className="btn btn-filled btn-danger-filled" onClick={() => onClearData("all")}>
            すべてのデータを消去
          </button>
        </div>
      </section>
    </Dialog>
  );
}

/** ブラウザが報告する、このサイトの保存領域の使用量（分からなければ null） */
function useStorageUsage(): string | null {
  const [usage, setUsage] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    navigator.storage
      ?.estimate?.()
      .then((e) => {
        if (cancelled || typeof e.usage !== "number") return;
        const mb = e.usage / (1024 * 1024);
        setUsage(mb < 0.1 ? "0.1 MB 未満" : `${mb.toFixed(mb < 10 ? 1 : 0)} MB`);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return usage;
}
