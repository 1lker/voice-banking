'use client';

/**
 * Whole-call recorder used by both voice hooks (OpenAI WebRTC and Gemini Live).
 *
 * Mixes the customer's mic and the agent's audio into ONE stereo stream with a
 * WebAudio ChannelMerger (left = customer, right = agent) and records it with
 * MediaRecorder. On stop the blob is uploaded to POST /api/calls/:id/recording.
 *
 * Recording must never break a call: every entry point swallows its errors.
 */

const MIME_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/ogg;codecs=opus',
  'audio/mp4'
];

export interface CallRecorder {
  /** Attach the agent's audio (can arrive after the recorder started). */
  setAgentStream(stream: MediaStream): void;
  /** Stop and upload. Resolves when the upload finished or failed; never rejects. */
  stop(callId: string | undefined): Promise<void>;
}

function pickMime(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  for (const m of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {}
  }
  return undefined;
}

/** Mono, explicit-channel gain so a stereo source is downmixed before it lands on one side. */
function monoBus(ctx: AudioContext) {
  const g = ctx.createGain();
  g.channelCount = 1;
  g.channelCountMode = 'explicit';
  g.channelInterpretation = 'speakers';
  return g;
}

export function startCallRecorder(mic: MediaStream): CallRecorder | null {
  try {
    if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;
    const ctx = new AudioContext();
    void ctx.resume().catch(() => {});
    const merger = ctx.createChannelMerger(2);
    const dest = ctx.createMediaStreamDestination();
    dest.channelCount = 2;
    merger.connect(dest);

    const left = monoBus(ctx);
    left.connect(merger, 0, 0);
    const right = monoBus(ctx);
    right.connect(merger, 0, 1);

    const micSrc = ctx.createMediaStreamSource(mic);
    micSrc.connect(left);
    let agentSrc: MediaStreamAudioSourceNode | null = null;

    const mimeType = pickMime();
    const rec = new MediaRecorder(dest.stream, mimeType ? { mimeType } : undefined);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunks.push(e.data);
    };
    rec.start(1000);
    let stopped = false;

    const teardown = () => {
      try {
        micSrc.disconnect();
        agentSrc?.disconnect();
      } catch {}
      void ctx.close().catch(() => {});
    };

    return {
      setAgentStream(stream) {
        try {
          if (stopped || !stream.getAudioTracks().length) return;
          agentSrc?.disconnect();
          agentSrc = ctx.createMediaStreamSource(stream);
          agentSrc.connect(right);
        } catch (e) {
          console.warn('[recorder] agent stream not attached', e);
        }
      },
      stop(callId) {
        if (stopped) return Promise.resolve();
        stopped = true;
        return new Promise<void>((resolve) => {
          const upload = async () => {
            try {
              teardown();
              const type = rec.mimeType || mimeType || 'audio/webm';
              const blob = new Blob(chunks, { type });
              if (!callId || blob.size === 0) return;
              const r = await fetch(`/api/calls/${callId}/recording`, {
                method: 'POST',
                headers: { 'Content-Type': type },
                body: blob
              });
              if (!r.ok) console.warn('[recorder] upload failed', r.status);
            } catch (e) {
              console.warn('[recorder] upload failed', e);
            } finally {
              resolve();
            }
          };
          try {
            if (rec.state === 'inactive') void upload();
            else {
              rec.onstop = () => void upload();
              rec.stop();
            }
          } catch {
            void upload();
          }
        });
      }
    };
  } catch (e) {
    console.warn('[recorder] recording disabled for this call', e);
    return null;
  }
}
