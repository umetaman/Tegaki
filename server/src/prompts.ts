import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

// 変換用プロンプトはコードに直書きせず prompts/ の Markdown から毎回読み込む（編集が再起動なしで反映される）
const here = path.dirname(fileURLToPath(import.meta.url));
const PROMPTS_DIR = process.env.PROMPTS_DIR ?? path.resolve(here, "../../prompts");
const TEMPLATES_DIR = path.join(PROMPTS_DIR, "templates");

export interface TemplateInfo {
  id: string;
  name: string;
}

export interface SymbolRule {
  symbol: string;
  meaning: string;
}

const TEMPLATE_ID = /^[a-z0-9_-]+$/i;

/** 先頭の `---` で囲まれた frontmatter から name を取り出し、本文と分ける */
function parseTemplate(id: string, raw: string): TemplateInfo & { body: string } {
  const noBom = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw;
  const text = noBom.replace(/\r\n/g, "\n");
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) return { id, name: id, body: text.trim() };
  const nameLine = /^name:\s*(.+)$/m.exec(m[1]);
  return { id, name: nameLine?.[1].trim() || id, body: text.slice(m[0].length).trim() };
}

export async function listTemplates(): Promise<TemplateInfo[]> {
  const files = (await readdir(TEMPLATES_DIR)).filter((f) => f.endsWith(".md")).sort();
  const result: TemplateInfo[] = [];
  for (const f of files) {
    const id = f.slice(0, -3);
    if (!TEMPLATE_ID.test(id)) continue;
    const { name } = parseTemplate(id, await readFile(path.join(TEMPLATES_DIR, f), "utf8"));
    result.push({ id, name });
  }
  return result;
}

/** テンプレートが存在しなければ null */
export async function loadTemplate(id: string): Promise<(TemplateInfo & { body: string }) | null> {
  if (!TEMPLATE_ID.test(id)) return null;
  try {
    return parseTemplate(id, await readFile(path.join(TEMPLATES_DIR, `${id}.md`), "utf8"));
  } catch {
    return null;
  }
}

function formatSymbolRules(rules: SymbolRule[]): string {
  if (rules.length === 0) return "（記号ルールの指定なし）";
  return rules.map((r) => `- 「${r.symbol}」: ${r.meaning}`).join("\n");
}

export async function buildSystemPrompt(templateBody: string, rules: SymbolRule[]): Promise<string> {
  const system = await readFile(path.join(PROMPTS_DIR, "system.md"), "utf8");
  return system
    .replace(/\r\n/g, "\n")
    .replace("{{symbolRules}}", formatSymbolRules(rules))
    .replace("{{template}}", templateBody);
}
