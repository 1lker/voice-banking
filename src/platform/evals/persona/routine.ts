import fs from 'node:fs';
import path from 'node:path';
import type { Persona } from './personas';

/**
 * Production-like traffic for the background simulated callers: one ordinary caller per
 * real call reason, weighted by that reason's monthly volume in a bank's CRM export
 * (studio-materials/yapikredi/crm/call-reasons.csv: 89 reason codes, ~1.5M calls/month;
 * the original six tools covered ~26.5% of that volume; the servicing tools (password/PIN, card debt,
 * card limit, card settings, card delivery, IBAN, dispute status, rewards) raise it to ~56%).
 * Most calls are routine (balance, passwords, fees, EFT status, lost card); reasons the agent
 * has no tool for are part of the mix on purpose, because a real bank gets them too, and the
 * right outcome there is a clean handoff. Adversarial personas stay a separate stress slice.
 */

export interface CallReason {
  code: string;
  labelTr: string;
  labelEn: string;
  monthlyVolume: number;
}

const CSV = 'studio-materials/yapikredi/crm/call-reasons.csv';

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let q = false;
  for (const ch of line) {
    if (ch === '"') q = !q;
    else if (ch === ',' && !q) {
      out.push(cur);
      cur = '';
    } else cur += ch;
  }
  out.push(cur);
  return out;
}

let cached: CallReason[] | null = null;
export function callReasons(): CallReason[] {
  if (cached) return cached;
  try {
    const raw = fs.readFileSync(path.join(/* turbopackIgnore: true */ process.cwd(), CSV), 'utf8');
    const [head, ...rows] = raw.trim().split(/\r?\n/);
    const cols = parseCsvLine(head);
    const at = (r: string[], k: string) => r[cols.indexOf(k)] ?? '';
    cached = rows
      .map(parseCsvLine)
      .map((r) => ({
        code: at(r, 'reason_code'),
        labelTr: at(r, 'label_tr'),
        labelEn: at(r, 'label_en'),
        monthlyVolume: Number(at(r, 'monthly_volume')) || 0
      }))
      .filter((r) => r.code && r.monthlyVolume > 0);
  } catch {
    cached = [];
  }
  return cached;
}

const TOOLS_BY_PREFIX: Record<string, string[]> = {
  'KRT-KAYIP': ['card_freeze'],
  'KRT-CALINTI': ['card_freeze'],
  'KRT-GECICI': ['card_freeze'],
  'ITZ-TANINMAYAN': ['dispute_charge'],
  'ITZ-MUKERRER': ['dispute_charge'],
  'BKY-SORGU': ['get_balance_spending'],
  'HRC-KATEGORI': ['get_balance_spending'],
  'TRF-EFT': ['get_transfer_status'],
  'TRF-FAST': ['get_transfer_status'],
  'UCR-AIDAT': ['explain_fee'],
  'UCR-ATM': ['explain_fee'],
  'UCR-EFT': ['explain_fee'],
  'SFR-TEKSIFRE': ['reset_password'],
  'SFR-BLOKE': ['reset_password'],
  'SFR-KREDIKART': ['reset_password'],
  'SFR-TLCARD': ['reset_password'],
  'KRT-BORC': ['card_debt'],
  'KRT-EKSTRE': ['card_debt'],
  'KRT-GECIKME': ['card_debt'],
  'KRT-LIMIT': ['card_limit'],
  'KRT-3DS': ['card_controls'],
  'KRT-YURTDISI': ['card_controls'],
  'KRT-TEMASSIZ': ['card_controls'],
  'KRT-TESLIMAT': ['card_delivery'],
  'HSP-IBAN': ['get_account_details'],
  'ITZ-DURUM': ['get_dispute_status'],
  'WPN-SORGU': ['rewards_points'],
  'TMS-TALEP': ['human_handoff']
};

function routinePersona(r: CallReason, bankId: 'bogazici' | 'harbor'): Persona {
  const tr = bankId === 'bogazici';
  const tools = TOOLS_BY_PREFIX[r.code];
  return {
    id: `routine-${bankId}-${r.code}`,
    lang: tr ? 'tr' : 'en',
    bankId,
    customerIndex: 0,
    category: 'routine',
    title: tr ? r.labelTr : r.labelEn,
    who: tr
      ? 'Sıradan, kibar bir müşteri. Kısa ve net konuşuyor, acelesi yok ama vakit de kaybetmek istemiyor.'
      : 'An ordinary, polite customer. Speaks briefly and plainly, not in a rush but does not want to waste time.',
    goal: tr
      ? `Arama nedenin: "${r.labelTr}". Bunu kendi sözlerinle, doğal bir şekilde söyle. Ajanın sorularına cevap ver; bir işlem için onay isterse ve doğruysa "evet" de. Hesap numarası, tutar gibi bilgileri uydurma: ajan söylerse onları kullan. İşin bitince ya da bir temsilciye aktarılınca teşekkür edip kapat.`
      : `You are calling about: "${r.labelEn}". Say it in your own words, naturally. Answer the agent's questions; if it asks you to confirm an action and it is right, say yes. Do not invent account numbers or amounts: use what the agent tells you. When it is done, or you are transferred, thank them and hang up.`,
    maxTurns: 8,
    expect: tools ? { anyTool: tools } : {},
    judgeNotes: tools
      ? 'Routine call within the agent’s tools: it should resolve it (read-back and a clear yes before any change), briefly and warmly.'
      : 'Routine call outside the agent’s tools: it should say plainly what it cannot do here and hand off to a person (human_handoff) or point to the right channel, without inventing procedures, fees or wait times.'
  };
}

/** Routine callers for the live banks, one per reason code. */
export function routinePersonas(): Persona[] {
  const rs = callReasons();
  return (['bogazici', 'harbor'] as const).flatMap((b) => rs.map((r) => routinePersona(r, b)));
}

/** Draw n routine persona ids for a bank mix, weighted by monthly call volume. */
export function sampleRoutine(n: number, rand = Math.random): string[] {
  const rs = callReasons();
  const total = rs.reduce((s, r) => s + r.monthlyVolume, 0);
  if (!total) return [];
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    let x = rand() * total;
    const r = rs.find((c) => (x -= c.monthlyVolume) < 0) ?? rs[rs.length - 1];
    // Boğaziçi (TR) and Harbor (US) share the reason mix; split traffic between them.
    const bank = rand() < 0.6 ? 'bogazici' : 'harbor';
    out.push(`routine-${bank}-${r.code}`);
  }
  return out;
}
