import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./index.css";
import { trackVisualViewport } from "./keyboardInset";

// iOS Safari のピンチズーム・ダブルタップズームを抑止
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("dblclick", (e) => e.preventDefault());

// 画面のキーボードが出たら、ダイアログを見えている範囲に収める
trackVisualViewport();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
