import { describe, expect, it } from 'vitest';
import { checkEntities, extractEntities, parseNumeral } from '@/platform/evals/voice/numbers';
import { mixNoise, phoneLine, silence, stereoWav } from '@/platform/evals/voice/audio';

describe('voice eval: critical-entity extraction', () => {
  it('parses numerals in both locales', () => {
    expect(parseNumeral('1.899,00')).toBe(1899);
    expect(parseNumeral('1,899.00')).toBe(1899);
    expect(parseNumeral('₺1.250,50')).toBe(1250.5);
    expect(parseNumeral('4821')).toBe(4821);
  });
  it('Turkish compound amounts and digit-by-digit reads', () => {
    expect(extractEntities('bin sekiz yüz doksan dokuz lira', 'tr').numbers).toContain(1899);
    expect(extractEntities('son dört hanesi dört sekiz iki bir olan kart', 'tr').digits).toContain(
      '4821'
    );
    expect(extractEntities('kırk sekiz yirmi bir', 'tr').digits).toBe('4821');
    expect(extractEntities('iki bin yirmi altı', 'tr').numbers).toEqual([2026]);
    expect(extractEntities('bin iki yüz elli lira kırk kuruş tutarında', 'tr').numbers).toContain(
      1250.4
    );
    expect(extractEntities('bin iki yüz elli virgül beş', 'tr').numbers).toContain(1250.5);
  });
  it('English amounts and digits', () => {
    expect(
      extractEntities('one thousand eight hundred and ninety-nine dollars', 'en').numbers
    ).toContain(1899);
    expect(extractEntities('card ending four eight two one', 'en').digits).toContain('4821');
    expect(extractEntities('ending in oh four two one.', 'en').digits).toContain('0421');
    expect(extractEntities('the $1,899.00 charge', 'en').numbers).toContain(1899);
  });
  it('flags a misheard entity', () => {
    const r = checkEntities('dört sekiz iki yedi', 'tr', [
      { kind: 'digits', value: '4821', label: 'card last 4' }
    ]);
    expect(r[0].ok).toBe(false);
    const ok = checkEntities('TR 33 0006 1005 1978 6457 8413 26', 'tr', [
      { kind: 'digits', value: 'TR330006100519786457841326', label: 'IBAN' }
    ]);
    expect(ok[0].ok).toBe(true);
  });
});

describe('voice eval: audio', () => {
  it('noise mixing, phone line and wav are well-formed', () => {
    const tone = new Int16Array(24000).map((_, i) => Math.round(8000 * Math.sin(i / 10)));
    expect(mixNoise(tone, 'cafe', 10).length).toBe(tone.length);
    expect(phoneLine(tone).length).toBe(tone.length);
    const wav = stereoWav(tone, silence(500));
    expect(wav.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wav.length).toBe(44 + 24000 * 4);
  });
});

describe('voice eval: alternatives', () => {
  it('accepts an available balance as an alternative to the ledger balance', () => {
    const r = checkEntities('available balance is $3,325.18', 'en', [
      { kind: 'amount', value: 3425.18, alt: [3325.18], label: 'balance' }
    ]);
    expect(r[0].ok).toBe(true);
  });
});
