'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import type { ResolvedTuning, VoiceTuning } from '@/platform/voice/tuning';
import { useCallback, useEffect, useState } from 'react';

interface VoiceView {
  model: string;
  voice: string;
  provider: string;
  resolved: ResolvedTuning;
}

const OPENAI_VOICES = ['marin', 'cedar', 'coral', 'sage', 'shimmer', 'verse', 'ash', 'ballad'];
const GEMINI_VOICES = [
  'Sulafat',
  'Achird',
  'Kore',
  'Aoede',
  'Puck',
  'Charon',
  'Vindemiatrix',
  'Zephyr'
];
const MODELS = ['gpt-realtime-2.1', 'gpt-realtime-2', 'gpt-realtime-2.1-mini'];
const SPEEDS = [0.85, 0.9, 0.95, 1, 1.05, 1.1, 1.15, 1.2];
const TRANSCRIBE = ['gpt-4o-mini-transcribe', 'gpt-live-transcribe', 'gpt-4o-transcribe'];

/**
 * Live voice knobs for the active bank. Writes to the in-memory bank pack via
 * /api/banks/[id]/voice; the next call (web or /call) uses them. Restart = YAML.
 */
export function VoiceTuningCard({
  bankId,
  disabled,
  provider
}: {
  bankId?: string;
  disabled?: boolean;
  /** The provider picked in the Voice model card: only its knobs are shown. */
  provider: string;
}) {
  const [v, setV] = useState<VoiceView>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  const url = bankId ? `/api/banks/${bankId}/voice` : undefined;
  useEffect(() => {
    if (!url) return;
    void fetch(url)
      .then((r) => r.json())
      .then(setV);
  }, [url]);

  const save = useCallback(
    async (patch: {
      model?: string;
      voice?: string;
      provider?: string;
      tuning?: VoiceTuning;
      reset?: boolean;
    }) => {
      if (!url) return;
      setSaving(true);
      setError(undefined);
      const r = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch)
      });
      const j = await r.json();
      setSaving(false);
      if (!r.ok) setError(j.error ?? `HTTP ${r.status}`);
      else setV(j);
    },
    [url]
  );

  if (!v) return null;
  const t = v.resolved;
  const td = t.turnDetection;
  const off = disabled || saving;

  return (
    <Card>
      <CardHeader>
        <CardTitle className='text-base'>Voice tuning</CardTitle>
        <CardDescription>
          Settings for the selected voice model. Applies to the next call; turn taking only matters
          hands-free.
        </CardDescription>
      </CardHeader>
      <CardContent className='flex flex-col gap-3 text-sm'>
        {provider === 'openai-realtime' && (
          <>
            <Row label='OpenAI model'>
              <Select
                value={v.model}
                options={MODELS}
                disabled={off}
                onChange={(model) => void save({ model })}
              />
            </Row>
            <Row label='Voice (TR)'>
              <Select
                value={t.voiceByLang.tr || v.voice}
                options={OPENAI_VOICES}
                disabled={off}
                onChange={(tr) => void save({ tuning: { voiceByLang: { ...t.voiceByLang, tr } } })}
              />
            </Row>
            <Row label='Voice (EN)'>
              <Select
                value={t.voiceByLang.en || v.voice}
                options={OPENAI_VOICES}
                disabled={off}
                onChange={(en) => void save({ tuning: { voiceByLang: { ...t.voiceByLang, en } } })}
              />
            </Row>
            <Row label='Speed'>
              <Select
                value={String(t.speed)}
                options={SPEEDS.map(String)}
                disabled={off}
                onChange={(s) => void save({ tuning: { speed: Number(s) } })}
              />
            </Row>
            <Row label='Reasoning'>
              <Select
                value={t.reasoningEffort}
                options={['minimal', 'low', 'medium', 'high']}
                disabled={off}
                onChange={(e) =>
                  void save({ tuning: { reasoningEffort: e as ResolvedTuning['reasoningEffort'] } })
                }
              />
            </Row>
            <Row label='Turn taking'>
              <Select
                value={
                  td.type === 'server_vad'
                    ? `server_vad:${td.silenceMs}`
                    : `semantic:${td.eagerness}`
                }
                options={[
                  'semantic:low',
                  'semantic:medium',
                  'semantic:high',
                  'server_vad:400',
                  'server_vad:550',
                  'server_vad:800'
                ]}
                disabled={off}
                onChange={(o) => {
                  const [kind, val] = o.split(':');
                  void save({
                    tuning: {
                      turnDetection:
                        kind === 'semantic'
                          ? {
                              type: 'semantic_vad',
                              eagerness: val as ResolvedTuning['turnDetection']['eagerness']
                            }
                          : { type: 'server_vad', silenceMs: Number(val) }
                    }
                  });
                }}
              />
            </Row>
            <Row label='Noise filter'>
              <Select
                value={t.noiseReduction.type}
                options={['auto', 'near_field', 'far_field', 'off']}
                disabled={off}
                onChange={(type) =>
                  void save({
                    tuning: {
                      noiseReduction: { type: type as ResolvedTuning['noiseReduction']['type'] }
                    }
                  })
                }
              />
            </Row>
            <Row label='Transcript'>
              <Select
                value={t.transcription.model}
                options={TRANSCRIBE}
                disabled={off}
                onChange={(model) => void save({ tuning: { transcription: { model } } })}
              />
            </Row>
          </>
        )}
        {provider === 'gemini-live' && (
          <>
            <Row label='Gemini model'>
              <Select
                value={t.gemini.model ?? 'gemini-3.8-live'}
                options={['gemini-4-live', 'gemini-3.8-live']}
                disabled={off}
                onChange={(model) => void save({ tuning: { gemini: { model } } })}
              />
            </Row>
            <Row label='Gemini voice'>
              <Select
                value={t.gemini.voice ?? 'Kore'}
                options={GEMINI_VOICES}
                disabled={off}
                onChange={(voice) => void save({ tuning: { gemini: { voice } } })}
              />
            </Row>
          </>
        )}
        {provider === 'elevenlabs' && (
          <>
            <Row label='TTS model'>
              <Select
                value={t.elevenlabs.ttsModel}
                options={['eleven_v4_turbo', 'eleven_v4', 'eleven_v3_conversational']}
                disabled={off}
                onChange={(ttsModel) => void save({ tuning: { elevenlabs: { ttsModel } } })}
              />
            </Row>
            <Row label='Turn taking'>
              <Select
                value={t.elevenlabs.turnEagerness}
                options={['patient', 'normal', 'eager']}
                disabled={off}
                onChange={(e) =>
                  void save({
                    tuning: {
                      elevenlabs: {
                        turnEagerness: e as ResolvedTuning['elevenlabs']['turnEagerness']
                      }
                    }
                  })
                }
              />
            </Row>
          </>
        )}
        <Row label='Naturalness'>
          <Select
            value={t.naturalness}
            options={['clean', 'light', 'natural']}
            disabled={off}
            onChange={(n) =>
              void save({ tuning: { naturalness: n as ResolvedTuning['naturalness'] } })
            }
          />
        </Row>
        <Row label='Barge-in'>
          <Switch
            checked={td.interruptResponse}
            disabled={off}
            onCheckedChange={(c) =>
              void save({ tuning: { turnDetection: { interruptResponse: c } } })
            }
          />
        </Row>
        <Row label='“Let me check” lines'>
          <Switch
            checked={t.preambles}
            disabled={off}
            onCheckedChange={(c) => void save({ tuning: { preambles: c } })}
          />
        </Row>
        {error && <p className='text-destructive text-xs'>{error}</p>}
        <Button
          size='sm'
          variant='outline'
          disabled={off}
          onClick={() => void save({ reset: true })}
        >
          Reset to bank pack
        </Button>
      </CardContent>
    </Card>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className='flex items-center justify-between gap-2'>
      <span className='text-muted-foreground shrink-0 text-xs'>{label}</span>
      {children}
    </div>
  );
}

function Select({
  value,
  options,
  onChange,
  disabled
}: {
  value: string;
  options: string[];
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const all = options.includes(value) ? options : [value, ...options];
  return (
    <NativeSelect
      size='sm'
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className='w-40'
    >
      {all.map((o) => (
        <NativeSelectOption key={o} value={o}>
          {o}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
