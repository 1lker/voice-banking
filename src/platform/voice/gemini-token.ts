import 'server-only';
import type { GeminiSetup } from './gemini-setup';

const API = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * POST /v1beta/auth_tokens. The REST AuthToken resource carries the locked
 * session config as `bidiGenerateContentSetup` (same shape as the WebSocket
 * setup message). The docs' `liveConnectConstraints` is the SDK name; the REST
 * endpoint rejects it ("Unknown name"). First lock the whole setup into the
 * token (a leaked token can't be repurposed); if the API rejects that, fall
 * back to locking only the model.
 */
export async function mintGeminiToken(
  key: string,
  setup: GeminiSetup
): Promise<{ token: string; locked: 'full' | 'model' } | { error: string }> {
  const now = Date.now();
  const base = {
    uses: 1,
    expireTime: new Date(now + 30 * 60_000).toISOString(),
    newSessionExpireTime: new Date(now + 2 * 60_000).toISOString()
  };
  const attempts: { locked: 'full' | 'model'; body: unknown }[] = [
    { locked: 'full', body: { ...base, bidiGenerateContentSetup: setup } },
    {
      locked: 'model',
      body: { ...base, bidiGenerateContentSetup: { model: setup.model } }
    }
  ];
  let lastError = '';
  for (const a of attempts) {
    try {
      const r = await fetch(`${API}/auth_tokens`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(a.body)
      });
      const text = await r.text();
      if (r.ok) {
        const name = (JSON.parse(text) as { name?: string }).name;
        if (name) return { token: name, locked: a.locked };
        lastError = `Gemini token response had no name: ${text.slice(0, 300)}`;
        continue;
      }
      let msg = text.slice(0, 500);
      try {
        msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg;
      } catch {}
      lastError = `Gemini ${r.status}: ${msg}`;
      // Auth / quota errors won't be fixed by a smaller body.
      if (r.status === 401 || r.status === 403 || r.status === 429 || /API key/i.test(msg)) break;
      console.warn('[gemini] token mint failed, trying fallback', lastError);
    } catch (e) {
      lastError = `Gemini token request failed: ${e instanceof Error ? e.message : String(e)}`;
      break;
    }
  }
  return { error: lastError };
}
