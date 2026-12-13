/**
 * Voice stack comparison: what we run, what we considered, and why.
 * Pure data for the Architecture page (no UI here). Public numbers were read
 * on 2026-12-13; each figure names its source in SOURCES. Our own blind A/B
 * results come from the Voice lab (/dashboard/agent/voice-lab) and are kept
 * separately at runtime.
 */

export type VoiceArch = 'speech-to-speech' | 'cascade';
export type StackStatus = 'live-default' | 'selectable' | 'considered';

export interface VoiceOption {
  id: string;
  name: string;
  vendor: string;
  arch: VoiceArch;
  /** Artificial Analysis Speech Agent Arena, overall preference Elo (GPT-Realtime-1.5 = 1000). */
  arenaElo?: number;
  /** Same arena: share of scripted customer-service tasks completed. */
  arenaTaskSuccess?: number;
  /** Sierra τ-Voice task success (tool use on realistic service tasks), where published. */
  tauVoiceSuccess?: number;
  /** Time to first audio, seconds, where published (τ-Voice run). */
  firstAudioS?: number;
  turkish: 'native' | 'supported' | 'unverified';
  toolCalling: 'native' | 'via platform';
  priceNote: string;
  status: StackStatus;
  why: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'gemini-4-live',
    name: 'Gemini 4 Live',
    vendor: 'Google',
    arch: 'speech-to-speech',
    // Arena lists only the thinking ("High") variant so far; we run the fast default mode.
    arenaElo: 1023,
    arenaTaskSuccess: 0.907,
    turkish: 'supported',
    toolCalling: 'native',
    priceNote: '~$0.005/min in + ~$0.018/min out (same as 3.8)',
    status: 'live-default',
    why: 'Newest stable Live model (Dec 2026): ~3x faster first audio than 3.8 per Google, upgraded telephony VAD, 2,000+ voices. In our lab: 100% Turkish intelligibility, ~0.5–0.9 s first audio, and a full tool-calling call (card freeze) worked end to end.'
  },
  {
    id: 'gemini-3.8-live',
    name: 'Gemini 3.8 Live',
    vendor: 'Google',
    arch: 'speech-to-speech',
    arenaElo: 1063,
    arenaTaskSuccess: 0.949,
    tauVoiceSuccess: 0.301,
    firstAudioS: 1.18,
    turkish: 'supported',
    toolCalling: 'native',
    priceNote: '~$0.005/min in + ~$0.018/min out',
    status: 'selectable',
    why: 'Highest-rated speech-to-speech model we can call directly (+100 Elo over gpt-realtime-2.1, about 64% head-to-head preference) and ~4x cheaper. Already wired behind our provider interface.'
  },
  {
    id: 'gpt-realtime-2.1',
    name: 'OpenAI gpt-realtime-2.1',
    vendor: 'OpenAI',
    arch: 'speech-to-speech',
    arenaElo: 961,
    arenaTaskSuccess: 0.88,
    tauVoiceSuccess: 0.457,
    firstAudioS: 1.21,
    turkish: 'supported',
    toolCalling: 'native',
    priceNote: '$32 in / $64 out per 1M audio tokens (~$0.06/min)',
    status: 'selectable',
    why: 'Most mature WebRTC path, best turn-taking score on Cekura Turn Bench (84–85), better alphanumerics than v2. Ranks below Gemini Live on human preference, and in our lab it misspoke Turkish words ("Trendyol" heard as "tren yoldan" / "Çanakkale").'
  },
  {
    id: 'cartesia-agents',
    name: 'Cartesia Managed Agents (Sonic TTS)',
    vendor: 'Cartesia',
    arch: 'cascade',
    arenaElo: 1120,
    arenaTaskSuccess: 0.931,
    turkish: 'supported',
    toolCalling: 'via platform',
    priceNote: 'Platform pricing; Sonic 3.6 TTS ~$39/1M chars',
    status: 'considered',
    why: 'Top of the arena overall, but it is a hosted agent platform: our policy engine, tools and audit would move behind their runtime. Not a safe swap on demo day.'
  },
  {
    id: 'elevenlabs-agents',
    name: 'ElevenLabs Agents (Eleven v4 TTS)',
    vendor: 'ElevenLabs',
    arch: 'cascade',
    arenaElo: 1085,
    arenaTaskSuccess: 0.897,
    turkish: 'supported',
    toolCalling: 'via platform',
    priceNote: 'Eleven v4 ~$80/1M chars, v4 Turbo ~$40',
    status: 'considered',
    why: 'Best-in-class TTS voices (Eleven v4 is #2–3 on the TTS arena) with strong Turkish. Same platform trade-off as Cartesia; the right next step for a production phone line.'
  },
  {
    id: 'grok-voice-3',
    name: 'Grok Voice 3.0',
    vendor: 'xAI',
    arch: 'speech-to-speech',
    arenaElo: 1068,
    arenaTaskSuccess: 0.948,
    tauVoiceSuccess: 0.716,
    firstAudioS: 0.81,
    turkish: 'unverified',
    toolCalling: 'native',
    priceNote: '$0.08/min',
    status: 'considered',
    why: 'Strong and fast, but turn-taking drops to 60/100 in heavy noise and Turkish quality is unverified.'
  },
  {
    id: 'phonic-1.1',
    name: 'Phonic 1.1',
    vendor: 'Phonic',
    arch: 'speech-to-speech',
    arenaElo: 1047,
    arenaTaskSuccess: 0.932,
    tauVoiceSuccess: 0.799,
    firstAudioS: 0.61,
    turkish: 'unverified',
    toolCalling: 'native',
    priceNote: '$0.065–0.07/min',
    status: 'considered',
    why: 'Best tool-use score (τ-Voice) and fastest first audio; English-first, Turkish unverified.'
  },
  {
    id: 'nova-2-sonic',
    name: 'Amazon Nova 2.0 Sonic',
    vendor: 'AWS',
    arch: 'speech-to-speech',
    arenaElo: 977,
    arenaTaskSuccess: 0.647,
    turkish: 'unverified',
    toolCalling: 'native',
    priceNote: 'Bedrock pricing',
    status: 'considered',
    why: 'Below OpenAI on both preference and task success.'
  }
];

/** Our own measurements: Voice lab, live deployment, 2026-12-13 (5 TR/EN banking lines per voice). */
export const VOICE_LAB_RESULTS = [
  {
    id: 'gemini-4-live',
    label: 'Gemini 4 Live (Sulafat, Achird, Kore)',
    firstAudioMs: [491, 885],
    intelligibility: 1.0
  },
  {
    id: 'gemini-3.8-live',
    label: 'Gemini 3.8 Live (Sulafat, Achird, Kore, Aoede)',
    firstAudioMs: [340, 780],
    intelligibility: 1.0
  },
  {
    id: 'gpt-realtime-2.1',
    label: 'OpenAI gpt-realtime-2.1 (marin, cedar)',
    firstAudioMs: [536, 1052],
    intelligibility: 0.83
  }
];

export const VOICE_DECISION = {
  chosen:
    'Speech-to-speech, provider-agnostic: Gemini 4 Live as the default voice, OpenAI gpt-realtime-2.1 and Gemini 3.8 Live selectable per bank and per call.',
  why: [
    'Speech-to-speech keeps prosody, interruptions and emotion end to end and avoids the extra STT → LLM → TTS hops that add latency.',
    'The bank keeps the brain: tools, policy engine, confirmations and audit run on our server for every provider, so the voice vendor is swappable in config.',
    'On blind human preference Gemini Live leads gpt-realtime-2.1 by ~60–100 Elo, and in our own Turkish tests Gemini was fully intelligible while OpenAI misspoke merchant names. Gemini 4 Live is the newest stable model with faster first audio, so it is the default; the bank pack switches provider in one line.'
  ],
  wouldChange: [
    'A production phone line: a cascade with a premium TTS (ElevenLabs v4 / Cartesia Sonic) and a Turkish-tuned STT, accepting ~200–400 ms extra latency for the best voices and pronunciation control.',
    'If a speech-to-speech model leads on both Turkish preference and tool use, make it the default; it is one line in the bank pack.'
  ]
};

export const VOICE_SOURCES = [
  {
    label: 'Artificial Analysis — Speech Agent Arena (Elo, task success)',
    url: 'https://artificialanalysis.ai/speech-to-speech/arena'
  },
  {
    label: 'Artificial Analysis — TTS leaderboard (provider voices)',
    url: 'https://artificialanalysis.ai/text-to-speech/leaderboard/provider-voice'
  },
  {
    label: 'Unibound — Voice AI models compared, Nov 2026 (τ-Voice, Cekura turn-taking, prices)',
    url: 'https://unibound.ai/resources/voice-ai-models-compared/'
  },
  { label: 'Sierra — τ-Voice benchmark', url: 'https://arxiv.org/abs/2603.13686' },
  {
    label: 'OpenAI — gpt-realtime-2.1 model page',
    url: 'https://developers.openai.com/api/docs/models/gpt-realtime-2.1'
  },
  { label: 'OpenAI — deprecations', url: 'https://developers.openai.com/api/docs/deprecations' },
  {
    label: 'Google — Gemini 3.8 Live model page',
    url: 'https://ai.google.dev/gemini-api/docs/models/gemini-3.8-live'
  },
  {
    label: 'Google — Gemini 4 Live model page',
    url: 'https://aistudio.google.com/docs/models/gemini-4-live'
  }
];
