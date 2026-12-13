import 'server-only';
import fs from 'node:fs';
import path from 'node:path';
import type { Decision, IntentKey, MaterialFile, Materials, Transcript } from './types';

const ROOT = path.join(process.cwd(), 'studio-materials');
export const DEFAULT_MATERIALS = 'kapadokya';

function kindOf(rel: string): MaterialFile['kind'] {
  if (rel.startsWith('transcripts/')) return 'transcript';
  if (rel.startsWith('procedures/')) return 'procedure';
  if (rel.endsWith('.json')) return 'sandbox';
  if (rel.endsWith('.yaml') || rel.endsWith('.yml')) return 'api_spec';
  return 'readme';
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
    const t = line.match(/^(TEMSILCI|AGENT|MUSTERI|CUSTOMER):\s*(.*)$/);
    if (t) turns.push({ role: /TEMSILCI|AGENT/.test(t[1]) ? 'agent' : 'customer', text: t[2] });
  }
  const num = (k: string) => (h[k] ? Number(h[k].replace(/\./g, '').replace(',', '.')) : undefined);
  return {
    file,
    callId: h.call_id ?? file,
    date: h.date ?? '',
    language: h.language === 'en' ? 'en' : 'tr',
    customerId: h.customer_id ?? '',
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
  const rels = walk(dir);
  const read = (r: string) => fs.readFileSync(path.join(dir, r), 'utf8');
  const files: MaterialFile[] = rels.map((r) => {
    const src = read(r);
    return {
      path: r,
      kind: kindOf(r),
      bytes: Buffer.byteLength(src),
      preview: src.length > 6000 ? `${src.slice(0, 6000)}\n…` : src
    };
  });
  const sandboxRel = rels.find((r) => kindOf(r) === 'sandbox')!;
  const readme = rels.find((r) => kindOf(r) === 'readme');
  const title = readme ? read(readme).match(/^#\s+(.+)$/m)?.[1] : undefined;
  return {
    id,
    bankName: title?.replace(/\s*[—-].*$/, '').trim() || id,
    files,
    transcripts: rels
      .filter((r) => kindOf(r) === 'transcript')
      .map((r) => parseTranscript(r, read(r))),
    procedures: rels
      .filter((r) => kindOf(r) === 'procedure')
      .map((r) => ({ name: path.basename(r), text: read(r) })),
    apiSpec: read(rels.find((r) => kindOf(r) === 'api_spec')!),
    sandbox: JSON.parse(read(sandboxRel)),
    sandboxPath: path.join('studio-materials', id, sandboxRel)
  };
}
