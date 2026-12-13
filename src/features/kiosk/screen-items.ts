/**
 * Turns a tool result into things worth showing on the kiosk screen. When a
 * lookup returns several records (two cards on their way, three transfers), the
 * customer picks by touch instead of saying "the first one".
 */
export interface ScreenItem {
  position: number;
  fields: { label: string; value: string }[];
}

const HIDDEN =
  /^(position|id|.*_id|.*Id|instruction|say|say_mode|summary|then|phase|status_code|.*Spoken)$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

const LABEL_TR: Record<string, string> = {
  card: 'Kart',
  status: 'Durum',
  carrier: 'Kargo',
  expected: 'Tahmini teslim',
  delivered: 'Teslim',
  area: 'Adres',
  amount: 'Tutar',
  date: 'Tarih',
  merchant: 'İşyeri',
  recipient: 'Alıcı',
  reference: 'Referans',
  rail: 'Tür',
  product: 'Ürün'
};

function label(key: string, lang: 'tr' | 'en' = 'en') {
  if (lang === 'tr' && LABEL_TR[key]) return LABEL_TR[key];
  const words = key
    .replace(/([a-z])([A-Z0-9])/g, '$1 $2')
    .replace(/_/g, ' ')
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function show(value: unknown, locale: string): string | null {
  if (typeof value === 'number') return value.toLocaleString(locale);
  if (typeof value !== 'string' || !value.trim() || value.length > 70) return null;
  if (ISO_DATE.test(value)) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime()))
      return d.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      });
  }
  // Enum-like values (out_for_delivery) read as words.
  if (/^[a-z]+(_[a-z]+)+$/.test(value)) return value.replace(/_/g, ' ');
  return value;
}

export function screenItems(result: unknown, lang: 'tr' | 'en'): ScreenItem[] {
  if (!result || typeof result !== 'object') return [];
  const locale = lang === 'tr' ? 'tr-TR' : 'en-US';
  for (const list of Object.values(result as Record<string, unknown>)) {
    if (!Array.isArray(list) || !list.length) continue;
    if (!list.every((x) => x && typeof x === 'object' && !Array.isArray(x))) continue;
    const items = (list as Record<string, unknown>[]).slice(0, 6).map((row, i) => ({
      position: i + 1,
      fields: Object.entries(row)
        .filter(([k]) => !HIDDEN.test(k))
        .map(([k, v]) => ({ label: label(k, lang), value: show(v, locale) }))
        .filter((f): f is { label: string; value: string } => f.value !== null)
        .slice(0, 5)
    }));
    if (items.every((x) => x.fields.length)) return items;
  }
  return [];
}

const ORDINAL_TR = ['Birinci', 'İkinci', 'Üçüncü', 'Dördüncü', 'Beşinci', 'Altıncı'];
const ORDINAL_EN = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth'];

/** What tapping the n-th card tells the agent, in the session language. */
export function pickUtterance(position: number, lang: 'tr' | 'en') {
  return lang === 'tr'
    ? `${ORDINAL_TR[position - 1] ?? `${position}.`} olanı istiyorum.`
    : `The ${ORDINAL_EN[position - 1] ?? `number ${position}`} one, please.`;
}
