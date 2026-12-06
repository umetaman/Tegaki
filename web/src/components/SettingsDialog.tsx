import type { Background, GridSize, PressureCurve, Smoothing } from "../canvas/types";
import type { Settings } from "../state/settings";
import { Dialog } from "./Dialog";
import { CheckIcon } from "./icons";

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
  onOpenAi: () => void;
}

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

export function SettingsDialog({ settings, onChange, onClose, onOpenAi }: Props) {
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
          オフ: 指は描かず、1本指でページを移動します（手のひらが触れても描かれません）。
          <br />
          オン: 指でも描けます。ページの移動は2本指で行います。
        </p>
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
    </Dialog>
  );
}
