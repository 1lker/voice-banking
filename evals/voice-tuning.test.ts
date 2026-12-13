import { describe, expect, it } from 'vitest';
import { loadBankConfigs } from '@/platform/config/loader';
import { buildInstructions } from '@/platform/agent/build';
import { buildRealtimeSession, resolveTuning } from '@/platform/voice/tuning';

const banks = loadBankConfigs();
const base = { instructions: 'x', tools: [] };

describe('voice tuning', () => {
  it('bank packs parse and use gpt-realtime-2.1', () => {
    for (const b of banks) expect(b.voice.model).toBe('gpt-realtime-2.1');
  });

  it('defaults fill in missing tuning', () => {
    const t = resolveTuning(undefined);
    expect(t.turnDetection.eagerness).toBe('medium');
    expect(t.reasoningEffort).toBe('low');
    expect(t.speed).toBe(1);
  });

  it('builds a hands-free phone session with semantic VAD and far-field noise reduction', () => {
    const bank = banks.find((b) => b.id === 'bogazici')!;
    const s = buildRealtimeSession({
      ...base,
      bank,
      lang: 'tr',
      channel: 'phone',
      mode: 'hands-free'
    });
    expect(s.model).toBe('gpt-realtime-2.1');
    expect(s.reasoning).toEqual({ effort: 'low' });
    expect(s.audio.output).toEqual({ voice: 'marin', speed: 1 });
    expect(s.audio.input.noise_reduction).toEqual({ type: 'far_field', strength: 1 });
    expect(s.audio.input.turn_detection).toMatchObject({
      type: 'semantic_vad',
      eagerness: 'medium',
      interrupt_response: true
    });
    expect(s.audio.input.transcription).toMatchObject({
      model: 'gpt-live-transcribe',
      languages: ['tr', 'en']
    });
  });

  it('push-to-talk has no turn detection; web uses near-field', () => {
    const bank = banks.find((b) => b.id === 'harbor')!;
    const s = buildRealtimeSession({ ...base, bank, lang: 'en', channel: 'web', mode: 'ptt' });
    expect(s.audio.input.turn_detection).toBeNull();
    expect(s.audio.input.noise_reduction?.type).toBe('near_field');
    expect(s.audio.output.voice).toBe('cedar');
  });

  it('server_vad, keywords only for gpt-*-transcribe, env overrides', () => {
    const bank = structuredClone(banks[0]);
    bank.voice.tuning = {
      turnDetection: { type: 'server_vad', silenceMs: 700 },
      transcription: { model: 'gpt-live-transcribe', keywords: ['FAST'] },
      noiseReduction: { type: 'off' }
    };
    const s = buildRealtimeSession({
      ...base,
      bank,
      lang: 'tr',
      channel: 'phone',
      mode: 'hands-free',
      env: { model: 'gpt-realtime-2' }
    });
    expect(s.model).toBe('gpt-realtime-2');
    expect(s.audio.input.turn_detection).toMatchObject({
      type: 'server_vad',
      silence_duration_ms: 700
    });
    expect(s.audio.input.noise_reduction).toBeNull();
    expect(s.audio.input.transcription).toMatchObject({ model: 'gpt-live-transcribe' });
    expect((s.audio.input.transcription as { keywords?: string[] }).keywords).toContain('FAST');
    bank.voice.tuning = { transcription: { model: 'gpt-4o-mini-transcribe' } };
    const mini = buildRealtimeSession({
      ...base,
      bank,
      lang: 'tr',
      channel: 'phone',
      mode: 'ptt'
    });
    expect('keywords' in mini.audio.input.transcription).toBe(false);
  });

  it('instructions carry the speaking guide and no digit-by-digit amount rule', () => {
    const bank = banks.find((b) => b.id === 'bogazici')!;
    const customer = {
      id: '1',
      fullName: 'Ayşe Yılmaz',
      segment: 'retail',
      tenureYears: 3
    } as unknown as Parameters<typeof buildInstructions>[1];
    const tr = buildInstructions(bank, customer, 'tr', 'phone');
    expect(tr).toContain('# Saying numbers aloud (Turkish)');
    expect(tr).toContain('bin sekiz yüz doksan dokuz lira');
    expect(tr).toContain('# Preambles');
    expect(tr).not.toContain('numbers digit by digit');
    bank.voice.tuning = { ...bank.voice.tuning, preambles: false };
    expect(buildInstructions(bank, customer, 'tr', 'phone')).not.toContain('# Preambles');
  });
});
