import type { Background } from "../canvas/types";
import type { Settings } from "../state/settings";
import { Dialog } from "./Dialog";

interface Props {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onClose: () => void;
}

const BACKGROUNDS: { id: Background; label: string }[] = [
  { id: "plain", label: "無地" },
  { id: "grid", label: "方眼" },
  { id: "dots", label: "ドット" },
];

export function SettingsDialog({ settings, onChange, onClose }: Props) {
  return (
    <Dialog title="設定" onClose={onClose} footer={<button className="btn" onClick={onClose}>閉じる</button>}>
      <section className="setting-row">
        <label className="switch-label">
          <input
            type="checkbox"
            checked={settings.fingerDraws}
            onChange={(e) => onChange({ fingerDraws: e.target.checked })}
          />
          <span>指でも描く</span>
        </label>
        <p className="setting-help">
          オフ: 指は描かず、1本指でページを移動します（手のひらが触れても描かれません）。
          <br />
          オン: 指でも描けます。ページの移動は2本指で行います。
        </p>
      </section>
      <section className="setting-row">
        <div className="setting-label">背景</div>
        <div className="segmented">
          {BACKGROUNDS.map((b) => (
            <button
              key={b.id}
              className={settings.background === b.id ? "active" : ""}
              onClick={() => onChange({ background: b.id })}
            >
              {b.label}
            </button>
          ))}
        </div>
      </section>
    </Dialog>
  );
}
