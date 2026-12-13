'use client';

import { useElevenLabsSession } from './use-elevenlabs-session';
import { useGeminiSession } from './use-gemini-session';
import {
  useVoiceSession,
  type UseVoiceSessionOptions,
  type VoiceSession
} from './use-voice-session';

export type VoiceProvider = 'openai-realtime' | 'gemini-live' | 'elevenlabs';

export const VOICE_PROVIDERS: {
  id: VoiceProvider;
  label: string;
  transport: string;
}[] = [
  { id: 'openai-realtime', label: 'OpenAI Realtime', transport: 'WebRTC' },
  { id: 'gemini-live', label: 'Gemini Live', transport: 'WebSocket' },
  { id: 'elevenlabs', label: 'ElevenLabs', transport: 'WebRTC' }
];

/**
 * Provider-agnostic voice session. Both hooks are always called (rules of
 * hooks), but only the selected one is ever started by the UI; the other stays
 * idle. Default is OpenAI Realtime, whose behaviour is unchanged.
 * Switch providers only while idle (the UI disables the selector while live).
 */
export function useAgentSession(
  opts: UseVoiceSessionOptions & { provider?: VoiceProvider }
): VoiceSession {
  const { provider = 'openai-realtime', ...rest } = opts;
  const openai = useVoiceSession(rest);
  const gemini = useGeminiSession(rest);
  const eleven = useElevenLabsSession(rest);
  return provider === 'gemini-live' ? gemini : provider === 'elevenlabs' ? eleven : openai;
}
