import { getCallDetail } from '@/platform/audit/call-detail';
import { persistCall } from '@/platform/audit/persist';
import { saveRecording } from '@/platform/audit/recordings';
import { appendAudit } from '@/platform/runtime/state';
import { conversationAudio } from '@/platform/voice/elevenlabs';
export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * ElevenLabs runs the audio on its side, so the browser can't tap the agent's voice.
 * After hang-up we fetch the conversation audio from ElevenLabs and store it as the
 * call recording (mixed mono, not the stereo split the other providers upload).
 */
export async function POST(req: Request) {
  const { callId, conversationId } = (await req.json().catch(() => ({}))) as {
    callId?: string;
    conversationId?: string;
  };
  if (!callId || !conversationId || !/^[\w-]+$/.test(conversationId))
    return Response.json({ error: 'callId and conversationId required' }, { status: 400 });
  const detail = await getCallDetail(callId);
  if (!detail) return Response.json({ error: 'unknown call' }, { status: 404 });
  const audio = await conversationAudio(conversationId);
  if (!audio) return Response.json({ error: 'audio not available yet' }, { status: 504 });
  const { call } = detail;
  const saved = await saveRecording(call.bankId, call.id, audio.bytes, audio.contentType);
  call.hasRecording = true;
  call.recordingUrl = `/api/calls/${call.id}/recording`;
  call.recordingBytes = audio.bytes.length;
  call.recordingStorage = saved.storage;
  appendAudit({
    callId: call.id,
    bankId: call.bankId,
    source: 'storage',
    type: 'recording.saved',
    data: {
      storage: saved.storage,
      path: saved.path,
      bytes: audio.bytes.length,
      contentType: audio.contentType,
      channels: 'mixed (ElevenLabs conversation audio)',
      conversationId,
      warning: saved.warning
    }
  });
  persistCall(call);
  return Response.json({ ok: true, bytes: audio.bytes.length, url: call.recordingUrl });
}
