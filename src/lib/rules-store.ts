import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { defaultRules, sanitizeRules, type RuleProfile } from "./rules";

const FILE = path.join(process.cwd(), "config", "rules.json");

export async function loadRules(): Promise<RuleProfile> {
  try {
    const raw = await readFile(FILE, "utf8");
    return sanitizeRules(JSON.parse(raw) as unknown);
  } catch {
    const rules = defaultRules();
    await saveRules(rules);
    return rules;
  }
}

export async function saveRules(input: unknown): Promise<RuleProfile> {
  const rules = sanitizeRules(input);
  await mkdir(path.dirname(FILE), { recursive: true });
  await writeFile(FILE, `${JSON.stringify(rules, null, 2)}\n`);
  return rules;
}

export const RULES_PATH = FILE;
