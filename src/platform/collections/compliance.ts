import type { BankConfig } from '../config/schema';
import type { Delinquency, Lang } from '../domain/types';
import type { OutboundJob, PreDialCheck } from '../runtime/types';

/** Wall-clock time and ISO weekday in a time zone. */
export function localClock(at: Date, timeZone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hourCycle: 'h23'
    })
      .formatToParts(at)
      .map((p) => [p.type, p.value])
  );
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday) + 1;
  return {
    hhmm: `${parts.hour}:${parts.minute}`,
    weekday,
    date: `${parts.year}-${parts.month}-${parts.day}`
  };
}

/** yyyy-mm-dd plus n days (calendar arithmetic, no time zone drift). */
export function addDays(isoDate: string, n: number) {
  const d = new Date(`${isoDate}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const L = (x: { tr?: string; en?: string }, lang: Lang) => x[lang] ?? x.en ?? x.tr ?? '';
const WEEKDAY = {
  tr: ['', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'],
  en: ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
};

/**
 * Pre-dial compliance: runs in code before the phone ever rings. Every check
 * names its rulebook (bank policy or FDCPA/Reg F) so the console can show why.
 */
export function preDialChecks(
  bank: BankConfig,
  c: Delinquency,
  opts: { at?: Date; lang?: Lang; jobs?: OutboundJob[] } = {}
): PreDialCheck[] {
  const lang = opts.lang ?? bank.defaultLanguage;
  const at = opts.at ?? new Date();
  const cfg = bank.collections;
  const tr = lang === 'tr';
  if (!cfg?.enabled)
    return [
      {
        id: 'collections.enabled',
        passed: false,
        detail: tr ? 'Bu bankada tahsilat modu kapalı' : 'Collections mode is off for this bank'
      }
    ];
  const clock = localClock(at, c.timezone);
  const w = cfg.callWindow;
  const inHours = clock.hhmm >= w.start && clock.hhmm < w.end;
  const dayOk = w.days.includes(clock.weekday);
  const weekAgo = at.getTime() - 7 * 86400000;
  const recent = c.attempts.filter((a) => Date.parse(a) > weekAgo).length;
  const today = clock.date;
  const activeArrangement =
    c.arrangement &&
    addDays(
      c.arrangement.firstPaymentDate,
      c.arrangement.type === 'installment_plan' ? 31 * (c.arrangement.installments - 1) : 0
    ) >= today;
  const busy = (opts.jobs ?? []).some(
    (j) => j.caseId === c.caseId && (j.status === 'ringing' || j.status === 'answered')
  );
  return [
    {
      id: 'contact.call_window',
      passed: inHours && dayOk,
      detail: tr
        ? `Müşterinin yerel saati ${WEEKDAY.tr[clock.weekday]} ${clock.hhmm} (${c.timezone}); izin verilen ${w.start}-${w.end}`
        : `Customer local time ${WEEKDAY.en[clock.weekday]} ${clock.hhmm} (${c.timezone}); allowed ${w.start}-${w.end}`,
      basis: L(w.basis, lang)
    },
    {
      id: 'contact.do_not_call',
      passed: !c.doNotCall,
      detail: c.doNotCall
        ? tr
          ? `Aranmama talebi var${c.doNotCallReason ? ` (core notu: "${c.doNotCallReason}")` : ''}`
          : `Do-not-call request on file${c.doNotCallReason ? ` (core note: "${c.doNotCallReason}")` : ''}`
        : tr
          ? 'Kayıtlı talep yok'
          : 'No request on file',
      basis:
        bank.collections?.regime === 'us-fdcpa-regf'
          ? tr
            ? 'FDCPA §805(c), iletişimi durdurma'
            : 'FDCPA §805(c), cease communication'
          : tr
            ? 'Bankanın aranmama listesi'
            : "Bank's do-not-call list"
    },
    {
      id: 'contact.frequency',
      passed: recent < cfg.maxAttemptsPer7Days,
      detail: tr
        ? `Son 7 günde ${recent} arama; sınır ${cfg.maxAttemptsPer7Days}`
        : `${recent} attempts in the last 7 days; limit ${cfg.maxAttemptsPer7Days}`,
      basis: L(cfg.attemptsBasis, lang)
    },
    {
      id: 'case.no_open_dispute',
      passed: !c.openDispute,
      detail: c.openDispute
        ? tr
          ? 'Borca itiraz açık; yazılı yanıt verilene kadar aranmaz'
          : 'Debt disputed; no calls until it is answered in writing'
        : tr
          ? 'Açık itiraz yok'
          : 'No open dispute',
      basis:
        bank.collections?.regime === 'us-fdcpa-regf'
          ? 'FDCPA §809(b)'
          : tr
            ? 'Banka politikası'
            : 'Bank policy'
    },
    {
      id: 'case.no_active_arrangement',
      passed: !activeArrangement,
      detail: activeArrangement
        ? tr
          ? `Aktif ödeme taahhüdü var (${c.arrangement!.firstPaymentDate})`
          : `Active payment arrangement (${c.arrangement!.firstPaymentDate})`
        : tr
          ? 'Aktif taahhüt yok'
          : 'No active arrangement',
      basis: tr ? 'Banka politikası' : 'Bank policy'
    },
    {
      id: 'line.not_busy',
      passed: !busy,
      detail: busy
        ? tr
          ? 'Bu müşteriyle süren bir arama var'
          : 'A call to this customer is already in progress'
        : tr
          ? 'Hat boş'
          : 'Line free',
      basis: tr ? 'Platform' : 'Platform'
    }
  ];
}

/** Offer bounds the agent may propose; computed in code from the pack. */
export function offerBounds(bank: BankConfig, c: Delinquency, at = new Date()) {
  const p = bank.collections!.policy;
  const today = localClock(at, c.timezone).date;
  const minPromise = p.promiseMinimum === 'overdue' ? c.overdue.amount : c.minimumDue.amount;
  const plansAllowed = p.installments.enabled && c.overdue.amount <= p.installments.maxOverdue;
  return {
    today,
    promise: {
      minAmount: minPromise,
      latestDate: addDays(today, p.promiseToPayMaxDays)
    },
    installments: plansAllowed
      ? {
          latestFirstDate: addDays(today, p.installments.firstPaymentMaxDays),
          options: p.installments.options.map((n) => ({
            count: n,
            each: Math.ceil((c.overdue.amount / n) * 100) / 100
          }))
        }
      : null
  };
}

/** "Now, but with the customer's local clock showing hh:mm" (console demo clock). */
export function atLocalTime(hhmm: string, timeZone: string, now = new Date()) {
  const cur = localClock(now, timeZone).hhmm;
  const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  return new Date(now.getTime() + (mins(hhmm) - mins(cur)) * 60000);
}
