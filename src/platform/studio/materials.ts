import 'server-only';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Decision, IntentKey, MaterialFile, Materials, Transcript } from './types';

const ROOT = path.join(process.cwd(), 'studio-materials');
export const DEFAULT_MATERIALS = 'kapadokya';

const TURN =
  /^\s*(TEMSILCI|TEMSİLCİ|AGENT|MUSTERI|MÜŞTERİ|CUSTOMER|Temsilci|Agent|Müşteri|Musteri|Customer)\s*:\s*(.*)$/;

function kindOf(rel: string, text = ''): MaterialFile['kind'] {
  const name = path.basename(rel).toLowerCase();
  if (rel.startsWith('transcripts/')) return 'transcript';
  if (rel.startsWith('procedures/')) return 'procedure';
  if (name.startsWith('readme')) return 'readme';
  if (/\.(ya?ml|json)$/.test(name) && /["']?(openapi|swagger)["']?\s*:/.test(text.slice(0, 400)))
    return 'api_spec';
  if (name.endsWith('.json')) return 'sandbox';
  if (name.endsWith('.yaml') || name.endsWith('.yml')) return 'api_spec';
  if (text.split('\n').filter((l) => TURN.test(l)).length >= 3) return 'transcript';
  return 'procedure';
}

function walk(dir: string, base = dir): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((d) =>
      d.isDirectory()
        ? d.name.startsWith('.')
          ? []
          : walk(path.join(dir, d.name), base)
        : [path.relative(base, path.join(dir, d.name))]
    )
    .sort();
}

/** Parses one transcript file: "# key: value" headers, blank line, then speaker turns. */
export function parseTranscript(file: string, src: string): Transcript {
  const h: Record<string, string> = {};
  const turns: Transcript['turns'] = [];
  for (const line of src.split('\n')) {
    const m = line.match(/^#\s*([\w.]+):\s*(.*)$/);
    if (m) {
      h[m[1]] = m[2].trim();
      continue;
    }
    const t = line.match(TURN);
    if (t) turns.push({ role: /^(t|a)/i.test(t[1]) ? 'agent' : 'customer', text: t[2] });
  }
  const num = (k: string) => (h[k] ? Number(h[k].replace(/\./g, '').replace(',', '.')) : undefined);
  return {
    file,
    callId: h.call_id ?? file,
    date: h.date ?? '',
    language: h.language === 'en' ? 'en' : 'tr',
    customerId: h.customer_id ?? '',
    labelled: !!h['outcome.intent'] && !!h['outcome.decision'],
    outcome: {
      intent: (h['outcome.intent'] ?? 'out_of_scope') as IntentKey | 'out_of_scope',
      decision: (h['outcome.decision'] ?? 'info') as Decision,
      amount: num('outcome.amount_try'),
      ageDays: num('outcome.age_days'),
      feeCode: h['outcome.fee_code'],
      note: h['outcome.note'] ?? ''
    },
    turns
  };
}

export function loadMaterials(id = DEFAULT_MATERIALS): Materials {
  const dir = path.join(ROOT, id);
  const files = walk(dir).map((rel) => ({
    rel,
    text: fs.readFileSync(path.join(dir, rel), 'utf8')
  }));
  const sandboxRel = files.find((f) => kindOf(f.rel, f.text) === 'sandbox')?.rel;
  return buildMaterials(id, files, sandboxRel ? path.join('studio-materials', id, sandboxRel) : '');
}

/** Materials uploaded from the Studio UI (any bank). The sandbox is written to a temp dir. */
export function materialsFromUpload(bankName: string, uploads: { name: string; text: string }[]) {
  const id =
    bankName
      .toLocaleLowerCase('tr-TR')
      .normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .split('-')
      .slice(0, 2)
      .join('-') || 'newbank';
  const files = uploads.map((u) => ({ rel: u.name, text: u.text }));
  const sandbox = files.find((f) => kindOf(f.rel, f.text) === 'sandbox');
  let sandboxPath = '';
  if (sandbox) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `studio-${id}-`));
    sandboxPath = path.join(dir, 'sandbox.json');
    fs.writeFileSync(sandboxPath, sandbox.text);
  }
  const m = buildMaterials(id, files, sandboxPath);
  return { ...m, bankName: bankName.trim() || m.bankName, uploaded: true };
}

function buildMaterials(
  id: string,
  files: { rel: string; text: string }[],
  sandboxPath: string
): Materials {
  const kinds = files.map((f) => ({ ...f, kind: kindOf(f.rel, f.text) }));
  const of = (k: MaterialFile['kind']) => kinds.filter((f) => f.kind === k);
  const readme = of('readme')[0];
  const title = readme?.text.match(/^#\s+(.+)$/m)?.[1];
  const sandbox = of('sandbox')[0];
  if (!sandbox) throw new Error('A sandbox export (JSON with the core data) is required');
  if (!of('api_spec').length) throw new Error('An API spec (OpenAPI YAML/JSON) is required');
  return {
    id,
    bankName: title?.replace(/\s*[—-].*$/, '').trim() || id,
    files: kinds.map((f) => ({
      path: f.rel,
      kind: f.kind,
      bytes: Buffer.byteLength(f.text),
      preview: f.text.length > 6000 ? `${f.text.slice(0, 6000)}\n…` : f.text
    })),
    transcripts: of('transcript').map((f) => parseTranscript(f.rel, f.text)),
    procedures: of('procedure').map((f) => ({ name: path.basename(f.rel), text: f.text })),
    apiSpec: of('api_spec')[0].text,
    sandbox: JSON.parse(sandbox.text),
    sandboxPath
  };
}
