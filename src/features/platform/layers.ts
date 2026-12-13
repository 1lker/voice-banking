import type { Layer } from '@/platform/runtime/types';

export const LAYERS: { id: Layer; name: string; what: string; perBank: string }[] = [
  {
    id: 'channel',
    name: 'Channel',
    what: 'Web push-to-talk, phone (SIP later), app',
    perBank: 'Which channels are on'
  },
  {
    id: 'voice',
    name: 'Voice model',
    what: 'Speech-to-speech over WebRTC, swappable provider',
    perBank: 'Model, voice, language'
  },
  {
    id: 'agent',
    name: 'Agent',
    what: 'Persona + tools generated from config',
    perBank: 'Persona, greeting, tone'
  },
  {
    id: 'policy',
    name: 'Policy engine',
    what: 'Model proposes, code decides',
    perBank: 'Limits, rules, escalation'
  },
  {
    id: 'actions',
    name: 'Actions',
    what: '6 bank-agnostic actions on a canonical model',
    perBank: 'Which actions are enabled'
  },
  {
    id: 'adapter',
    name: 'Core adapter',
    what: 'Maps the bank core to the canonical model',
    perBank: 'The only code an FDE writes'
  },
  {
    id: 'ops',
    name: 'Back office & ops',
    what: 'Dispute agent, exception queue, scoreboard',
    perBank: 'Queues, SLAs'
  }
];
