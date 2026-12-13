import 'server-only';
import { db } from '../audit/persist';
import { newId } from '../runtime/state';

/**
 * Ops requests the agent could not turn into a pack change (no whitelisted
 * knob covers them). They are not dropped: each one lands in the platform
 * backlog next to the handoff gaps, with the speaker's exact words, so the
 * platform team sees which knob or capability banks keep asking for.
 */

export interface PlatformRequest {
  id: string;
  bankId: string;
  at: string;
  utterance: string;
  speaker: string;
  channel: 'voice' | 'text';
  why: { tr: string; en: string };
  need: { tr: string; en: string };
}

const g = globalThis as unknown as {
  __vbOpsRequests?: PlatformRequest[];
  __vbOpsReqTable?: Promise<boolean>;
  __vbOpsReqHydrated?: Promise<void>;
};
const list = () => (g.__vbOpsRequests ??= []);

async function table(): Promise<any | null> {
  const sql = await db().catch(() => null);
  if (!sql) return null;
  g.__vbOpsReqTable ??= sql`create table if not exists ops_requests (
      id text primary key,
      bank_id text not null,
      created_at timestamptz not null,
      data jsonb not null
    )`
    .then(() => true)
    .catch(() => {
      g.__vbOpsReqTable = undefined;
      return false;
    });
  return (await g.__vbOpsReqTable) ? sql : null;
}

function hydrate(): Promise<void> {
  g.__vbOpsReqHydrated ??= (async () => {
    try {
      const sql = await table();
      if (!sql) return;
      const rows =
        (await sql`select data from ops_requests order by created_at desc limit 200`) as {
          data: PlatformRequest;
        }[];
      for (const { data } of rows) if (!list().some((r) => r.id === data.id)) list().push(data);
    } catch {
      g.__vbOpsReqHydrated = undefined;
    }
  })();
  return g.__vbOpsReqHydrated;
}

const WHY = {
  tr: 'Bu cümle, değiştirebildiğim politika ayarlarından hiçbirine karşılık gelmiyor. Asistanın kurallarını yalnızca beyaz listedeki ayarlarla değiştirebilirim.',
  en: 'This sentence does not match any of the policy knobs I am allowed to change. I only change the agent through whitelisted knobs.'
};
const NEED = {
  tr: 'Platform ekibinin bunun için yeni bir ayar (ya da yeni bir yetenek) eklemesi gerekiyor. Talebinizi aynen platform backlog’una ekledim; Eksikler sekmesinde görünüyor.',
  en: 'The platform team needs to add a knob (or a new capability) for this. I added your request, word for word, to the platform backlog; it shows in the Gaps tab.'
};

export function recordRequest(input: {
  bankId: string;
  utterance: string;
  speaker: string;
  channel: 'voice' | 'text';
  why?: { tr: string; en: string };
}): PlatformRequest {
  const said = input.utterance.trim();
  // The same sentence twice is one request (a retry), not two.
  const dup = list().find(
    (r) =>
      r.bankId === input.bankId &&
      r.utterance.toLocaleLowerCase('tr') === said.toLocaleLowerCase('tr')
  );
  if (dup) return dup;
  const r: PlatformRequest = {
    id: newId('req'),
    bankId: input.bankId,
    at: new Date().toISOString(),
    utterance: said,
    speaker: input.speaker,
    channel: input.channel,
    why: input.why ?? WHY,
    need: NEED
  };
  list().push(r);
  void (async () => {
    try {
      const sql = await table();
      if (sql)
        await sql`insert into ops_requests (id, bank_id, created_at, data)
          values (${r.id}, ${r.bankId}, ${r.at}, ${sql.json(JSON.parse(JSON.stringify(r)))})
          on conflict (id) do nothing`;
    } catch (e) {
      console.warn('[ops] request persist failed', e instanceof Error ? e.message : e);
    }
  })();
  return r;
}

export async function listRequests(bankId: string): Promise<PlatformRequest[]> {
  await hydrate();
  return list()
    .filter((r) => r.bankId === bankId)
    .sort((a, b) => b.at.localeCompare(a.at));
}
