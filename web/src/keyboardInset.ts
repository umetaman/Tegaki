/**
 * 画面のキーボードを避けるため、実際に見えている範囲（visualViewport）を CSS 変数にする。
 * iPad の Safari・ホーム画面のアプリは、キーボードが出てもページの高さを変えず上に重ねるだけなので、
 * ダイアログをこの範囲に収めて、入力欄が隠れないようにする。
 *
 * - --vv-top: 見えている範囲の上端（ページの上端から）
 * - --vv-height: 見えている範囲の高さ（キーボードの分だけ小さくなる）
 */
export function trackVisualViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  let frame = 0;

  const update = () => {
    frame = 0;
    root.style.setProperty("--vv-top", `${Math.max(0, vv.offsetTop)}px`);
    root.style.setProperty("--vv-height", `${vv.height}px`);
    // ダイアログが縮んだら、入力中の欄が見える位置までダイアログの中をスクロールする
    const el = document.activeElement;
    if (el instanceof HTMLElement && el.matches("input, textarea") && el.closest(".dialog")) {
      el.scrollIntoView({ block: "nearest" });
    }
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(update);
  };

  vv.addEventListener("resize", schedule);
  vv.addEventListener("scroll", schedule);
  update();
}
