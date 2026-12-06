import { useCallback, useEffect, useState } from "react";
import { AiError } from "../ai/errors";
import {
  canPersistKeys,
  deleteAllKeys,
  deleteKey,
  getKey,
  hasPassphrase,
  keyInfo,
  lock,
  saveKey,
  unlock,
  type KeyInfo,
  type KeyStorage,
} from "../ai/keyStore";
import { configError, providerLabel, requiresKey, testConnection } from "../ai/providers";
import { DEFAULT_OPENAI_BASE_URL, type AiConfig, type Effort, type ProviderId } from "../ai/types";
import { Dialog } from "./Dialog";
import { Segmented, type Option } from "./SettingsDialog";

interface Props {
  config: AiConfig;
  onChange: (config: AiConfig) => void;
  onClose: () => void;
}

const PROVIDER_OPTIONS: Option<ProviderId>[] = [
  { id: "anthropic", label: "Claude" },
  { id: "gemini", label: "Gemini" },
  { id: "openai", label: "OpenAI 互換" },
];

const EFFORT_OPTIONS: Option<Effort>[] = [
  { id: "low", label: "速さ優先" },
  { id: "medium", label: "標準" },
  { id: "high", label: "丁寧" },
];

const STORAGE_LABELS: Record<KeyStorage, string> = {
  device: "この端末に暗号化して保存",
  passphrase: "パスフレーズで保護して保存",
  session: "保存しない（再読み込みで消える）",
};

const MODEL_PLACEHOLDER: Record<ProviderId, string> = {
  anthropic: "claude-sonnet-5-5",
  gemini: "使う Gemini のモデル名",
  openai: "使うモデル名（画像入力に対応したもの）",
};

/** Claude はよく使うモデルを候補に出す（Gemini / OpenAI は各社のモデル一覧で確認して入力） */
const CLAUDE_MODELS = ["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"];

type Status = { kind: "ok" | "error" | "info"; text: string } | null;

export function AiSettingsDialog({ config, onChange, onClose }: Props) {
  const provider = config.provider;
  const label = providerLabel(config);
  const persistable = canPersistKeys();

  const [info, setInfo] = useState<KeyInfo | null>(null);
  const [passphraseSet, setPassphraseSet] = useState(false);
  const [editing, setEditing] = useState(false);
  const [keyInput, setKeyInput] = useState("");
  const [storage, setStorage] = useState<KeyStorage>(persistable ? "device" : "session");
  const [pass, setPass] = useState("");
  const [pass2, setPass2] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>(null);

  const refresh = useCallback(async () => {
    const [i, p] = await Promise.all([keyInfo(provider), hasPassphrase()]);
    setInfo(i);
    setPassphraseSet(p);
  }, [provider]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([keyInfo(provider), hasPassphrase()]).then(([i, p]) => {
      if (cancelled) return;
      setInfo(i);
      setPassphraseSet(p);
      setEditing(false);
      setStatus(null);
    });
    return () => {
      cancelled = true;
    };
  }, [provider]);

  const update = (patch: Partial<AiConfig>) => onChange({ ...config, ...patch });
  const setModel = (model: string) => update({ models: { ...config.models, [provider]: model } });

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setStatus(null);
    try {
      await fn();
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof AiError ? e.message : "処理に失敗しました。" });
    } finally {
      setBusy(false);
    }
  };

  const onSave = () =>
    run(async () => {
      if (storage === "passphrase") {
        if (pass.length < 8) throw new AiError("config", "パスフレーズは 8 文字以上にしてください。");
        if (!passphraseSet && pass !== pass2) throw new AiError("config", "確認用のパスフレーズが一致しません。");
      }
      await saveKey(provider, keyInput, storage, pass);
      // 入力欄の値はすぐに消す（画面にもメモリにも残さない）
      setKeyInput("");
      setPass("");
      setPass2("");
      setEditing(false);
      await refresh();
      setStatus({ kind: "ok", text: "API キーを保存しました。「接続テスト」で確認できます。" });
    });

  const onUnlock = () =>
    run(async () => {
      const ok = await unlock(pass);
      setPass("");
      if (!ok) throw new AiError("locked", "パスフレーズが違います。");
      await refresh();
      setStatus({ kind: "ok", text: "ロックを解除しました（アプリを閉じるか再読み込みすると、またロックされます）。" });
    });

  const onTest = () =>
    run(async () => {
      const err = configError(config);
      if (err) throw new AiError("config", err);
      const key = await getKey(provider);
      if (!key && requiresKey(config)) throw new AiError("no_key", "先に API キーを保存してください。");
      setStatus({ kind: "info", text: "接続を確認しています…" });
      await testConnection(config, key);
      setStatus({ kind: "ok", text: `${label} に接続できました（キーとモデル名は有効です）。` });
    });

  const onDelete = () =>
    run(async () => {
      await deleteKey(provider);
      await refresh();
      setStatus({ kind: "ok", text: `${label} の API キーを削除しました。` });
    });

  const onDeleteAll = () =>
    run(async () => {
      if (!window.confirm("この端末に保存した、すべての生成 AI の API キーを削除します。よろしいですか？")) return;
      await deleteAllKeys();
      await refresh();
      setStatus({ kind: "ok", text: "すべての API キーを削除しました。" });
    });

  const showForm = editing || !info;
  const needKey = requiresKey(config);

  return (
    <Dialog title="生成 AI の設定" onClose={onClose} footer={<button className="btn btn-text" onClick={onClose}>閉じる</button>}>
      <section className="setting-row">
        <div className="setting-label">使う生成 AI</div>
        <Segmented options={PROVIDER_OPTIONS} value={provider} onChange={(p) => update({ provider: p })} />
      </section>

      <section className="setting-row">
        <label className="setting-label" htmlFor="ai-model">モデル</label>
        <input
          id="ai-model"
          className="text-input"
          value={config.models[provider]}
          placeholder={MODEL_PLACEHOLDER[provider]}
          onChange={(e) => setModel(e.target.value)}
          list={provider === "anthropic" ? "claude-models" : undefined}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        {provider === "anthropic" && (
          <datalist id="claude-models">
            {CLAUDE_MODELS.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
        )}
      </section>

      {provider === "anthropic" && (
        <section className="setting-row">
          <div className="setting-label">読み取りの丁寧さ</div>
          <Segmented options={EFFORT_OPTIONS} value={config.effort} onChange={(effort) => update({ effort })} />
          <p className="setting-help">丁寧にするほど読み取りの精度は上がりますが、時間と料金が増えます。</p>
        </section>
      )}

      {provider === "openai" && (
        <section className="setting-row">
          <label className="setting-label" htmlFor="ai-base-url">接続先 URL</label>
          <input
            id="ai-base-url"
            className="text-input"
            type="url"
            value={config.openaiBaseUrl}
            placeholder={DEFAULT_OPENAI_BASE_URL}
            onChange={(e) => update({ openaiBaseUrl: e.target.value })}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <p className="setting-help">
            OpenAI 以外の互換サービスやローカル LLM も使えます。接続先がブラウザからのアクセス（CORS）を許可している必要があります。
          </p>
        </section>
      )}

      <section className="setting-row">
        <div className="setting-label">API キー{needKey ? "" : "（この接続先では省略可）"}</div>

        {info && !editing && (
          <div className="key-status">
            <div>
              <div className="body-large">
                {info.locked ? "ロック中" : "保存済み"}
                <span className="key-hint">…{info.hint}</span>
              </div>
              <div className="setting-help">{STORAGE_LABELS[info.storage]}</div>
            </div>
          </div>
        )}

        {info?.locked && (
          <form
            className="key-form"
            onSubmit={(e) => {
              e.preventDefault();
              void onUnlock();
            }}
          >
            <input
              className="text-input"
              type="password"
              value={pass}
              placeholder="パスフレーズ"
              onChange={(e) => setPass(e.target.value)}
              autoComplete="current-password"
              aria-label="パスフレーズ"
            />
            <button className="btn btn-filled" type="submit" disabled={busy || !pass}>
              解除
            </button>
          </form>
        )}

        {info && !editing && (
          <div className="key-actions">
            <button className="btn btn-tonal" onClick={onTest} disabled={busy || info.locked}>
              接続テスト
            </button>
            <button className="btn btn-text" onClick={() => setEditing(true)} disabled={busy}>
              変更
            </button>
            {info.storage === "passphrase" && !info.locked && (
              <button
                className="btn btn-text"
                onClick={() => {
                  lock();
                  void refresh();
                }}
                disabled={busy}
              >
                今すぐロック
              </button>
            )}
            <button className="btn btn-text btn-danger" onClick={onDelete} disabled={busy}>
              削除
            </button>
          </div>
        )}

        {showForm && (
          <form
            className="key-form-column"
            onSubmit={(e) => {
              e.preventDefault();
              void onSave();
            }}
          >
            <input
              className="text-input"
              type="password"
              name="api-key"
              value={keyInput}
              placeholder={`${label} の API キー`}
              onChange={(e) => setKeyInput(e.target.value)}
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              aria-label="API キー"
            />
            <div className="setting-label">保存方法</div>
            <div className="radio-list" role="radiogroup" aria-label="保存方法">
              {(["device", "passphrase", "session"] as KeyStorage[]).map((s) => (
                <label key={s} className={`radio-row ${!persistable && s !== "session" ? "disabled" : ""}`}>
                  <input
                    type="radio"
                    name="key-storage"
                    checked={storage === s}
                    disabled={!persistable && s !== "session"}
                    onChange={() => setStorage(s)}
                  />
                  <span>{STORAGE_LABELS[s]}</span>
                </label>
              ))}
            </div>
            {!persistable && (
              <p className="setting-help warn">
                安全な接続（https）で開いていないため、キーは保存できません（このページを閉じるまでメモリ上だけで使います）。
              </p>
            )}
            {storage === "passphrase" && (
              <>
                <input
                  className="text-input"
                  type="password"
                  value={pass}
                  placeholder={passphraseSet ? "設定済みのパスフレーズ" : "パスフレーズ（8 文字以上）"}
                  onChange={(e) => setPass(e.target.value)}
                  autoComplete={passphraseSet ? "current-password" : "new-password"}
                  aria-label="パスフレーズ"
                />
                {!passphraseSet && (
                  <input
                    className="text-input"
                    type="password"
                    value={pass2}
                    placeholder="パスフレーズ（確認）"
                    onChange={(e) => setPass2(e.target.value)}
                    autoComplete="new-password"
                    aria-label="パスフレーズ（確認）"
                  />
                )}
                <p className="setting-help">
                  アプリを開くたびに、最初の変換の前にパスフレーズの入力が必要になります。忘れた場合は、キーを削除して入れ直してください。
                </p>
              </>
            )}
            <div className="key-actions">
              <button className="btn btn-filled" type="submit" disabled={busy || !keyInput.trim()}>
                保存
              </button>
              {editing && (
                <button
                  className="btn btn-text"
                  type="button"
                  onClick={() => {
                    setEditing(false);
                    setKeyInput("");
                  }}
                >
                  キャンセル
                </button>
              )}
            </div>
          </form>
        )}

        {!info && !needKey && (
          <div className="key-actions">
            <button className="btn btn-tonal" onClick={onTest} disabled={busy}>
              接続テスト
            </button>
          </div>
        )}

        {status && (
          <p className={`key-message ${status.kind}`} role={status.kind === "error" ? "alert" : "status"}>
            {status.text}
          </p>
        )}
      </section>

      <section className="setting-row">
        <div className="setting-label">安全に使うために</div>
        <ul className="setting-help key-tips">
          <li>キーはこの端末の中だけに置かれ、選んだ生成 AI の API にだけ直接送られます（このアプリの作者やほかのサーバーには送られません）。</li>
          <li>このアプリ専用のキーを作り、各社の管理画面で利用上限（予算）を設定しておくと安心です。</li>
          <li>共有の端末では「保存しない」を選んでください。使い終わったらキーを削除できます。</li>
        </ul>
        <button className="btn btn-text btn-danger" onClick={onDeleteAll} disabled={busy}>
          すべての API キーを削除
        </button>
      </section>
    </Dialog>
  );
}
