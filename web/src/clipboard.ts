/**
 * クリップボードにコピーする。
 * LAN の http:// で開いた場合（iPad から PC の開発サーバーなど）は Clipboard API が使えないので、
 * 古い execCommand 方式にフォールバックする。
 */
export async function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // フォールバックへ
    }
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.top = "-1000px";
  ta.style.fontSize = "16px"; // iOS のズームを防ぐ
  document.body.appendChild(ta);
  ta.select();
  ta.setSelectionRange(0, text.length);
  let ok: boolean;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

export function downloadMarkdown(markdown: string, baseName: string) {
  const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 1行目の見出しからファイル名を作る（なければ日時） */
export function fileBaseName(markdown: string, date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  const heading = /^#\s+(.+)$/m.exec(markdown)?.[1] ?? "";
  const title = heading
    .replace(/[\\/:*?"<>|〔〕（）()]/g, "")
    .trim()
    .slice(0, 40);
  return title ? `${title}-${stamp}` : `tegaki-${stamp}`;
}

/** 共有シート（Web Share API）が使えるか。iPad の Safari・PC の Chrome / Edge / Safari などで使える */
export function canShare(): boolean {
  return typeof navigator.share === "function" && window.isSecureContext;
}

/**
 * 共有シートで Markdown を送る（AirDrop・メッセージ・メール・ファイルに保存・LocalSend などのアプリ）。
 * .md ファイルとして送れる環境ではファイルで、だめならテキストで送る。
 * 戻り値: 送った / キャンセルした / 失敗した
 */
export async function shareMarkdown(markdown: string, baseName: string): Promise<"shared" | "cancelled" | "failed"> {
  const name = `${baseName}.md`;
  try {
    // text/markdown は受け付けない共有先が多いので text/plain にする（拡張子は .md）
    const file = new File([markdown], name, { type: "text/plain" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: name });
    } else {
      await navigator.share({ title: name, text: markdown });
    }
    return "shared";
  } catch (e) {
    return e instanceof DOMException && e.name === "AbortError" ? "cancelled" : "failed";
  }
}
