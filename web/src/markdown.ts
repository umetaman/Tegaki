import DOMPurify from "dompurify";
import { marked } from "marked";

/** 〔判読不能〕／〔判読不能: 推測した語〕 */
export const ILLEGIBLE_PATTERN = /〔判読不能(?:[:：][^〕<>]*)?〕/g;

export function countIllegible(markdown: string): number {
  return markdown.match(ILLEGIBLE_PATTERN)?.length ?? 0;
}

/** Markdown を安全な HTML にし、判読不能箇所を <mark> で強調する */
export function renderMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false, gfm: true, breaks: true });
  const safe = DOMPurify.sanitize(html);
  // 判読不能表記は < > を含まないので、サニタイズ後に置換しても安全
  return safe.replace(ILLEGIBLE_PATTERN, (m) => `<mark class="illegible">${m}</mark>`);
}
