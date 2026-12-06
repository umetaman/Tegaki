import { useEffect } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";

const CHECK_INTERVAL = 60 * 60 * 1000;

/**
 * 新しい版が公開されたら知らせ、押したときだけ更新する
 * （書いている途中に勝手に再読み込みしないため。キャンバスは自動保存済み）。
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      // ホーム画面から開きっぱなしでも、ときどき新しい版を確かめる
      setInterval(() => {
        if (document.visibilityState === "visible" && navigator.onLine) void registration.update();
      }, CHECK_INTERVAL);
    },
  });

  // アプリに戻ってきたときにも確かめる
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      void navigator.serviceWorker?.getRegistration().then((r) => r?.update());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  if (!needRefresh) return null;
  return (
    <div className="snackbar update-bar" role="status">
      <span>新しいバージョンがあります</span>
      <button className="btn btn-text" onClick={() => setNeedRefresh(false)}>
        あとで
      </button>
      <button className="btn btn-filled" onClick={() => void updateServiceWorker(true)}>
        更新
      </button>
    </div>
  );
}
