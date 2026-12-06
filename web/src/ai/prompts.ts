import type { SymbolRule } from "../state/symbolRules";

/*
 * 変換用プロンプトはコードに直書きせず、リポジトリの prompts/ の Markdown をビルド時に取り込む。
 * prompts/templates/ に .md を足せば、テンプレートとして選べるようになる（再ビルドで反映）。
 */
const systemFiles = import.meta.glob("../../../prompts/system.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
const templateFiles = import.meta.glob("../../../prompts/templates/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

export interface TemplateInfo {
  id: string;
  name: string;
}

interface Template extends TemplateInfo {
  body: string;
}

function normalize(raw: string) {
  const noBom = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  return noBom.replace(/\r\n/g, "\n");
}

/** 先頭の `---` で囲まれた frontmatter から name を取り出し、本文と分ける */
function parseTemplate(id: string, raw: string): Template {
  const text = normalize(raw);
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) return { id, name: id, body: text.trim() };
  const nameLine = /^name:\s*(.+)$/m.exec(m[1]);
  return { id, name: nameLine?.[1].trim() || id, body: text.slice(m[0].length).trim() };
}

const TEMPLATES: Template[] = Object.entries(templateFiles)
  .map(([path, raw]) => parseTemplate(path.split("/").pop()!.replace(/\.md$/, ""), raw))
  .sort((a, b) => a.id.localeCompare(b.id));

export function listTemplates(): TemplateInfo[] {
  return TEMPLATES.map(({ id, name }) => ({ id, name }));
}

export function findTemplate(id: string): Template | null {
  return TEMPLATES.find((t) => t.id === id) ?? null;
}

function formatSymbolRules(rules: SymbolRule[]): string {
  if (rules.length === 0) return "（記号ルールの指定なし）";
  return rules.map((r) => `- 「${r.symbol}」: ${r.meaning}`).join("\n");
}

/** instructions: ユーザーがアプリで書いた「追加の指示」（空なら「（なし）」） */
export function buildSystemPrompt(templateBody: string, rules: SymbolRule[], instructions = ""): string {
  const system = normalize(Object.values(systemFiles)[0] ?? "");
  // 置き換え文字列の $ が特別扱いされないよう、関数で置き換える
  return system
    .replace("{{symbolRules}}", () => formatSymbolRules(rules))
    .replace("{{template}}", () => templateBody)
    .replace("{{customInstructions}}", () => instructions.trim() || "（なし）");
}
