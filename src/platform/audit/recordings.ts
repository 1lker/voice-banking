import 'server-only';

/**
 * Call recording storage.
 * - GCS_BUCKET set: Google Cloud Storage (application default credentials),
 *   object path recordings/<bankId>/<callId>.<ext>.
 * - otherwise: in memory, last MAX_MEMORY recordings, so the demo still works.
 */

export interface StoredRecording {
  bytes: Buffer;
  contentType: string;
}

const MAX_MEMORY = 50;
export const MAX_RECORDING_BYTES = 200 * 1024 * 1024;

const g = globalThis as unknown as {
  __vbRecordings?: Map<string, StoredRecording & { bankId: string }>;
  __vbGcs?: Promise<any>;
};
const memory = () => (g.__vbRecordings ??= new Map());

export function storageKind(): 'gcs' | 'memory' {
  return process.env.GCS_BUCKET ? 'gcs' : 'memory';
}

export function extFor(contentType: string) {
  const t = contentType.toLowerCase();
  if (t.includes('ogg')) return 'ogg';
  if (t.includes('mp4') || t.includes('aac') || t.includes('m4a')) return 'm4a';
  if (t.includes('wav')) return 'wav';
  return 'webm';
}

export function objectPath(bankId: string, callId: string, contentType: string) {
  const safe = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `recordings/${safe(bankId)}/${safe(callId)}.${extFor(contentType)}`;
}

async function bucket() {
  g.__vbGcs ??= import('@google-cloud/storage').then(({ Storage }) =>
    new Storage().bucket(process.env.GCS_BUCKET!)
  );
  return g.__vbGcs;
}

/** Saves a recording. Falls back to memory if GCS fails, so the upload is never lost silently. */
export async function saveRecording(
  bankId: string,
  callId: string,
  bytes: Buffer,
  contentType: string
): Promise<{ storage: 'gcs' | 'memory'; path: string; warning?: string }> {
  if (storageKind() === 'gcs') {
    const path = objectPath(bankId, callId, contentType);
    try {
      const b = await bucket();
      await b.file(path).save(bytes, {
        contentType,
        resumable: false,
        metadata: { metadata: { bankId, callId } }
      });
      return { storage: 'gcs', path: `gs://${process.env.GCS_BUCKET}/${path}` };
    } catch (e) {
      const warning = `GCS upload failed, kept in memory: ${e instanceof Error ? e.message : e}`;
      console.warn('[recording]', warning);
      putMemory(bankId, callId, bytes, contentType);
      return { storage: 'memory', path: `memory:${callId}`, warning };
    }
  }
  putMemory(bankId, callId, bytes, contentType);
  return { storage: 'memory', path: `memory:${callId}` };
}

function putMemory(bankId: string, callId: string, bytes: Buffer, contentType: string) {
  const m = memory();
  m.delete(callId);
  m.set(callId, { bankId, bytes, contentType });
  while (m.size > MAX_MEMORY) m.delete(m.keys().next().value!);
}

export async function loadRecording(
  bankId: string,
  callId: string,
  contentTypeHint = 'audio/webm'
): Promise<StoredRecording | null> {
  const mem = memory().get(callId);
  if (mem) return { bytes: mem.bytes, contentType: mem.contentType };
  if (storageKind() !== 'gcs') return null;
  try {
    const b = await bucket();
    // Try the hinted extension first, then the others.
    const exts = [extFor(contentTypeHint), 'webm', 'ogg', 'm4a', 'wav'];
    for (const ext of new Set(exts)) {
      const path = objectPath(bankId, callId, `audio/${ext}`);
      const f = b.file(path);
      const [exists] = await f.exists();
      if (!exists) continue;
      const [[data], [meta]] = await Promise.all([f.download(), f.getMetadata()]);
      return { bytes: data, contentType: meta.contentType ?? `audio/${ext}` };
    }
    return null;
  } catch (e) {
    console.warn('[recording] GCS read failed', e instanceof Error ? e.message : e);
    return null;
  }
}
