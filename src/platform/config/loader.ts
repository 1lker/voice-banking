import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { BankConfigSchema, type BankConfig } from './schema';

const BANKS_DIR = process.env.BANKS_DIR ?? path.join(process.cwd(), 'banks');

/** Loads and validates every banks/*.yaml. A bad file fails loudly at startup. */
export function loadBankConfigs(): BankConfig[] {
  return fs
    .readdirSync(BANKS_DIR)
    .filter((f) => f.endsWith('.yaml') || f.endsWith('.yml'))
    .sort()
    .map((f) => {
      const raw = YAML.parse(fs.readFileSync(path.join(BANKS_DIR, f), 'utf8'));
      const parsed = BankConfigSchema.safeParse(raw);
      if (!parsed.success) throw new Error(`Invalid bank config ${f}: ${parsed.error.message}`);
      return parsed.data;
    });
}

export function readBankConfigSource(id: string): string | null {
  for (const f of fs.readdirSync(BANKS_DIR)) {
    const src = fs.readFileSync(path.join(BANKS_DIR, f), 'utf8');
    if (YAML.parse(src)?.id === id) return src;
  }
  return null;
}
