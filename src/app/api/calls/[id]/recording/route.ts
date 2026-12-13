import { getCallDetail } from '@/platform/audit/call-detail';
import { persistCall } from '@/platform/audit/persist';
import { MAX_RECORDING_BYTES, loadRecording, saveRecording } from '@/platform/audit/recordings';
import { appendAudit } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** Upload the call recording (raw body; content-type preserved). Stereo: left = customer, right = agent. */
export async function POST(req: Request, { params }: Ctx) {
  const { id } = await params;
  const detail = await getCallDetail(id);
  if (!detail) return Response.json({ error: 'unknown call' }, { status: 404 });
  const len = Number(req.headers.get('content-length') ?? 0);
  if (len > MAX_RECORDING_BYTES)
    return Response.json({ error: 'recording too large' }, { status: 413 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (!bytes.length) return Response.json({ error: 'empty body' }, { status: 400 });
  if (bytes.length > MAX_RECORDING_BYTES)
    return Response.json({ error: 'recording too large' }, { status: 413 });
  const contentType = (req.headers.get('content-type') || 'audio/webm').split(',')[0].trim();
  const { call } = detail;
  const saved = await saveRecording(call.bankId, call.id, bytes, contentType);
  call.hasRecording = true;
  call.recordingUrl = `/api/calls/${call.id}/recording`;
  call.recordingBytes = bytes.length;
  call.recordingStorage = saved.storage;
  appendAudit({
    callId: call.id,
    bankId: call.bankId,
    source: 'storage',
    type: 'recording.saved',
    data: {
      storage: saved.storage,
      path: saved.path,
      bytes: bytes.length,
      contentType,
      channels: { left: 'customer', right: 'agent' },
      warning: saved.warning
    }
  });
  persistCall(call);
  return Response.json({
    ok: true,
    storage: saved.storage,
    bytes: bytes.length,
    url: call.recordingUrl
  });
}

/** Stream the recording back (GCS or memory), with Range support so the player can seek. */
export async function GET(req: Request, { params }: Ctx) {
  const { id } = await params;
  const detail = await getCallDetail(id);
  const rec = await loadRecording(detail?.call.bankId ?? '', id);
  if (!rec) return Response.json({ error: 'no recording' }, { status: 404 });
  const total = rec.bytes.length;
  const headers: Record<string, string> = {
    'Content-Type': rec.contentType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store'
  };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') ?? '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, total - Number(range[2]));
    let end = range[1] && range[2] ? Number(range[2]) : total - 1;
    end = Math.min(end, total - 1);
    if (start > end || start >= total)
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
    start = Math.max(0, start);
    const chunk = rec.bytes.subarray(start, end + 1);
    return new Response(new Uint8Array(chunk), {
      status: 206,
      headers: {
        ...headers,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': String(chunk.length)
      }
    });
  }
  return new Response(new Uint8Array(rec.bytes), {
    headers: { ...headers, 'Content-Length': String(total) }
  });
}
