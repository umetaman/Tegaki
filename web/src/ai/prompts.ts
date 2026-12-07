import type { SymbolRule } from "../state/symbolRules";

/*
 * 変換用プロンプトはコードに直書きせず、リポジトリの prompts/ の Markdown をビルド時に取り込む。
 * prompts/templates/ に .md を足せば、テンプレートとして選べるようになる（再ビルドで反映）。
 */
const systemFiles = import.meta.glob("../../../prompts/system.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const templateFiles = import.meta.glob("../../../prompts/templates/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** ユーザーがアプリで作ったプロンプト（本文がそのまま生成 AI への指示全体になる） */
export interface CustomPrompt {
  id: string;
  name: string;
  body: string;
}

export interface TemplateInfo {
  id: string;
  name: string;
  /** ユーザーが作ったプロンプト */
  custom?: boolean;
}

interface Template extends TemplateInfo {
  body: string;
  /** true なら本文が指示の全体（system.md に差し込まない）。frontmatter の `mode: standalone` */
  standalone: boolean;
}

export const CUSTOM_PREFIX = "custom-";
export const MAX_PROMPT_LENGTH = 20000;

function normalize(raw: string) {
  const noBom = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  return noBom.replace(/\r\n/g, "\n");
}

/** 先頭の `---` で囲まれた frontmatter から name・mode を取り出し、本文と分ける */
function parseTemplate(id: string, raw: string): Template {
  const text = normalize(raw);
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) return { id, name: id, body: text.trim(), standalone: false };
  const nameLine = /^name:\s*(.+)$/m.exec(m[1]);
  const modeLine = /^mode:\s*(.+)$/m.exec(m[1]);
  return {
    id,
    name: nameLine?.[1].trim() || id,
    body: text.slice(m[0].length).trim(),
    standalone: modeLine?.[1].trim() === "standalone",
  };
}

const TEMPLATES: Template[] = Object.entries(templateFiles)
  .map(([path, raw]) => parseTemplate(path.split("/").pop()!.replace(/\.md$/, ""), raw))
  .sort((a, b) => a.id.localeCompare(b.id));

const SYSTEM = normalize(Object.values(systemFiles)[0] ?? "");

/** 選べるテンプレート（組み込み → ユーザーが作った順） */
export function listTemplates(custom: CustomPrompt[] = []): TemplateInfo[] {
  return [
    ...TEMPLATES.map(({ id, name }) => ({ id, name })),
    ...custom.map(({ id, name }) => ({ id, name, custom: true })),
  ];
}

function formatSymbolRules(rules: SymbolRule[]): string {
  if (rules.length === 0) return "（記号ルールの指定なし）";
  return rules.map((r) => `- 「${r.symbol}」: ${r.meaning}`).join("\n");
}

/**
 * 組み込みテンプレートの指示全体（編集の元にする）。
 * {{symbolRules}} と {{customInstructions}} は変換のときに置き換えるので残す。
 */
export function promptSource(templateId: string): string {
  const t = TEMPLATES.find((e) => e.id === templateId);
  if (!t) return "";
  return t.standalone ? t.body : SYSTEM.replace("{{template}}", () => t.body);
}

/**
 * 変換に使う指示（システムプロンプト）を組み立てる。テンプレートが見つからなければ null。
 * - {{symbolRules}}: 記号ルール
 * - {{customInstructions}}: 「追加の指示」（空なら「（なし）」）。プロンプトに書かれていなければ、指示があるときだけ末尾に足す
 */
export function buildSystemPrompt(
  templateId: string,
  custom: CustomPrompt[],
  rules: SymbolRule[],
  instructions = "",
): { name: string; system: string } | null {
  const c = custom.find((e) => e.id === templateId);
  const name = c?.name ?? TEMPLATES.find((e) => e.id === templateId)?.name;
  const source = c ? normalize(c.body).trim() : promptSource(templateId);
  if (!name || !source) return null;
  const extra = instructions.trim();
  // 置き換え文字列の $ が特別扱いされないよう、関数で置き換える
  let system = source
    .replaceAll("{{symbolRules}}", () => formatSymbolRules(rules))
    .replaceAll("{{template}}", () => "")
    .replaceAll("{{customInstructions}}", () => extra || "（なし）");
  if (!source.includes("{{customInstructions}}") && extra) {
    system += `\n\n## ユーザーからの追加の指示\n\n以下の指示を優先してください。\n\n${extra}`;
  }
  return { name, system };
}
