import 'server-only';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type {
  Decision,
  Disposition,
  IntentKey,
  MaterialFile,
  Materials,
  Transcript
} from './types';

const ROOT = path.join(process.cwd(), 'studio-materials');
export const DEFAULT_MATERIALS = 'samples/isbank';

const TURN =
  /^\s*(TEMSILCI|TEMSİLCİ|AGENT|MUSTERI|MÜŞTERİ|CUSTOMER|Temsilci|Agent|Müşteri|Musteri|Customer)\s*:\s*(.*)$/;

function kindOf(rel: string, text = ''): MaterialFile['kind'] {
  const name = path.basename(rel).toLowerCase();
  const head = text.slice(0, 400);
  if (rel.startsWith('transcripts/')) return 'transcript';
  if (rel.startsWith('procedures/')) return 'procedure';
  if (rel.startsWith('kb/')) return 'kb';
  if (name.startsWith('readme')) return 'readme';
  if (name.endsWith('.csv') && /(^|,)scenario_id(,|$)/m.test(head)) return 'scenarios';
  if (name.endsWith('.csv') && /(^|,)reason_code(,|$)/m.test(head)) return 'dispositions';
  if (/\.ya?ml$/.test(name) && (rel.startsWith('ivr/') || /^menu:/m.test(text))) return 'ivr';
  if (/(^|\/)(sss|faq)[^/]*\.md$/.test(name)) return 'kb';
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

/** Minimal RFC 4180 CSV parser (quoted fields, embedded commas and quotes). */
export function parseCsv(src: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      cell = '';
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  const [header, ...body] = rows;
  if (!header) return [];
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const num = (v?: string) => (v ? Number(v.replace(',', '.')) : undefined);

/** The bank test team's scenarios become labelled synthetic calls (source: bank_scenario). */
export function parseScenarios(file: string, src: string): Transcript[] {
  return parseCsv(src).map((r) => ({
    file,
    callId: r.scenario_id,
    date: '',
    language: r.language === 'en' ? 'en' : 'tr',
    customerId: r.customer_id,
    labelled: !!r.intent && !!r.expected_decision,
    source: 'bank_scenario' as const,
    outcome: {
      intent: r.intent as IntentKey | 'out_of_scope',
      decision: r.expected_decision as Decision,
      amount: num(r.amount_try),
      ageDays: num(r.age_days),
      feeCode: r.fee_code || undefined,
      priorWaivers: num(r.prior_waivers_this_year),
      note: r.note ?? ''
    },
    // The first customer turn of a call is the greeting/verification; scenarios start at the need.
    turns: [
      { role: 'customer' as const, text: '' },
      { role: 'customer' as const, text: r.customer_says }
    ]
  }));
}

export function parseDispositions(src: string): Disposition[] {
  return parseCsv(src)
    .filter((r) => r.reason_code)
    .map((r) => ({
      code: r.reason_code,
      label: { tr: r.label_tr ?? r.reason_code, en: r.label_en ?? r.label_tr ?? r.reason_code },
      monthlyVolume: Number(r.monthly_volume) || 0,
      avgHandleSec: Number(r.avg_handle_sec) || 0,
      ivrPath: r.ivr_path ?? ''
    }));
}

/** Items under a "Bulunamayanlar" / "Not found" / "Missing" heading: the ask-the-bank list. */
export function askBankItems(text: string): string[] {
  const m = text.match(
    /^#{2,3}\s*(Bulunamayanlar|Bulunamayan[^\n]*|Not found|Missing|Open questions)[^\n]*\n([\s\S]*?)(?=^#{1,3}\s|$(?![\s\S]))/im
  );
  if (!m) return [];
  return m[2]
    .split('\n')
    .map((l) => l.match(/^\s*(?:\d+\.|[-*])\s+(.*)$/)?.[1])
    .filter((l): l is string => !!l)
    .map((l) => l.replace(/\*\*/g, '').trim());
}

export function loadMaterials(id = DEFAULT_MATERIALS): Materials {
  const dir = path.join(ROOT, id);
  const files = walk(dir).map((rel) => ({
    rel,
    text: fs.readFileSync(path.join(dir, rel), 'utf8')
  }));
  const sandboxRel = files.find((f) => kindOf(f.rel, f.text) === 'sandbox')?.rel;
  const m = buildMaterials(
    path.basename(id),
    files,
    sandboxRel ? path.join('studio-materials', id, sandboxRel) : ''
  );
  const bank = path.basename(id);
  for (const ext of ['svg', 'png'])
    if (fs.existsSync(path.join(process.cwd(), 'public', 'banks', bank, `logo.${ext}`)))
      return { ...m, logo: `/banks/${bank}/logo.${ext}` };
  return m;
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
      preview: f.text.length > 40000 ? `${f.text.slice(0, 40000)}\n…` : f.text
    })),
    transcripts: [
      ...of('transcript').map((f) => ({
        ...parseTranscript(f.rel, f.text),
        source: 'call' as const
      })),
      ...of('scenarios').flatMap((f) => parseScenarios(f.rel, f.text))
    ],
    procedures: of('procedure').map((f) => ({ name: path.basename(f.rel), text: f.text })),
    kb: of('kb').map((f) => ({ name: path.basename(f.rel), text: f.text })),
    dispositions: of('dispositions').flatMap((f) => parseDispositions(f.text)),
    ivr: of('ivr')[0]?.text,
    askBank: readme
      ? askBankItems(readme.text)
      : [...of('procedure'), ...of('kb')].flatMap((f) => askBankItems(f.text)).slice(0, 12),
    apiSpec: of('api_spec')[0].text,
    sandbox: JSON.parse(sandbox.text),
    sandboxPath
  };
}
