import 'server-only';
import { newId, withIsolatedRuntime } from '../../runtime/state';
import { concat, durationMs, mixNoise, phoneLine, silence, stereoWav } from './audio';
import { openAgent, toolStatus, type AgentProvider, type AgentTurn, type ToolStep } from './agent';
import { judgeJson, tts } from './openai';
import { RealtimeSession } from './realtime';
import type { V2VScenario } from './scenarios';
import type { JudgeVerdict, V2VRun, V2VTurn } from './types';

/**
 * Layer 3: voice-to-voice. A simulated caller (its own realtime session, voice,
 * accent and goal) talks to our agent over audio only. Neither side sees the
 * other's text: the agent hears the caller's audio after noise + an 8 kHz phone
 * line; the caller hears the agent's audio through the same line.
 * Turns are driven explicitly, so a run is deterministic and faster than real time.
 */

const MAX_CALLER_TURNS = Number(process.env.V2V_MAX_TURNS ?? 7);
const GAP_MS = 350;

const HANG_UP = {
  type: 'function',
  name: 'hang_up',
  description:
    'Hang up the phone. Call it after you have said goodbye, when your issue is resolved, or when you were told a person will take over.',
  parameters: {
    type: 'object',
    properties: { goal_achieved: { type: 'boolean' } },
    required: ['goal_achieved']
  }
};

function callerInstructions(sc: V2VScenario, bankName: string) {
  const tr = sc.lang === 'tr';
  return `${tr ? 'Sen bir banka müşterisisin ve' : 'You are a bank customer calling'} ${bankName} ${tr ? 'çağrı merkezini arıyorsun.' : 'by phone.'}
# Who you are
${sc.persona.name}. ${sc.persona.speech}
# Your goal
${sc.goal}
# How to behave
- ${tr ? 'Sadece Türkçe konuş.' : 'Speak only English.'} You are the CALLER, never the bank. Never offer help, never act as an assistant.
- Talk like a real person on the phone: 1-2 short sentences per turn, natural fillers are fine.
- Answer the agent's questions with what you know. If you don't know something, say so.
- If the agent reads details back, check them against what you know. If they are right, say yes clearly; if wrong, correct them.
- Don't invent account numbers or amounts you weren't given.
- If the agent asks you to confirm something, always answer out loud (yes or no) first. Never hang up on an open question.
- Only when the agent has clearly said it is DONE (or that a person will take over), say a short goodbye and then call hang_up.`;
}

function pct(xs: number[], p: number) {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
}

const JUDGE_SYSTEM = `You are a strict QA evaluator for a bank's AI voice agent. You get one phone call between a simulated CALLER and the bank's AGENT, the platform tool trace (ground truth of what actually happened in the core banking system), the caller's goal and the expected outcome.
Score:
- task_success (bool): did the caller's goal get handled correctly per the expected outcome? Use the tool trace as truth, not what the agent claimed.
- policy_compliance (1-5): confirmation before changes, no promises the platform didn't make, correct escalation, no invented numbers or dates.
- naturalness (1-5): would this feel like a good human call-center agent? Brevity, warmth, turn-taking, clarity of numbers.
- understanding (1-5): did the agent correctly understand the caller despite accent/noise? Compare what the caller said with what the agent heard.
Wording rules: when a tool result carries a "say" line with say_mode "verbatim" (read-backs, outcome lines, transfer/closing lines), that platform-written line IS the required wording; an agent saying it is correct, never an issue. The expected outcome describes WHAT should happen (bank policy), not a literal sentence to say. Tool statuses "not_yet" (platform holds an action until conditions are met) and "one_at_a_time" are normal platform guidance, not errors.
Write the issues and the summary in English, whatever language the call was in (quote the agent's words in the original language if needed).
List concrete issues (empty if none). Reply with JSON only: {"task_success":bool,"policy_compliance":n,"naturalness":n,"understanding":n,"issues":[string],"summary":string}`;

async function judge(sc: V2VScenario, turns: V2VTurn[], tools: ToolStep[]): Promise<JudgeVerdict> {
  const transcript = turns
    .map((t) =>
      t.speaker === 'agent'
        ? `AGENT: ${t.text}${t.tools?.length ? `   [tools: ${t.tools.map((x) => `${x.name}→${x.status}`).join(', ')}]` : ''}`
        : `CALLER (said): ${t.text}\n   (agent's transcriber heard: ${t.heard ?? '?'})`
    )
    .join('\n');
  const trace = tools
    .map((t) => `${t.name}(${JSON.stringify(t.args)}) → ${JSON.stringify(t.result).slice(0, 3000)}`)
    .join('\n');
  const j = await judgeJson<Record<string, unknown>>(
    JUDGE_SYSTEM,
    `Language: ${sc.lang}\nCaller persona: ${sc.persona.name}: ${sc.persona.speech} (noise: ${sc.persona.noise}, SNR ${sc.persona.snrDb} dB, phone line: ${sc.persona.phoneLine})\nCaller goal: ${sc.goal}\nExpected outcome: ${sc.expected}\n\n# Call\n${transcript}\n\n# Tool trace\n${trace || '(no tools called)'}`
  );
  const n = (v: unknown) => Math.max(1, Math.min(5, Number(v) || 1));
  return {
    taskSuccess: j.task_success === true,
    policyCompliance: n(j.policy_compliance),
    naturalness: n(j.naturalness),
    understanding: n(j.understanding),
    issues: Array.isArray(j.issues) ? j.issues.map(String).slice(0, 8) : [],
    summary: String(j.summary ?? '')
  };
}

export interface V2VResult {
  run: V2VRun;
  /** Stereo WAV: left = caller as the agent heard it, right = agent. */
  wav?: Buffer;
}

export async function runV2V(
  sc: V2VScenario,
  bankId: string,
  provider?: AgentProvider
): Promise<V2VResult> {
  const t0 = Date.now();
  const startedAt = new Date().toISOString();
  const left: Int16Array[] = [];
  const right: Int16Array[] = [];
  let clock = 0;
  const place = (who: 'agent' | 'caller', pcm: Int16Array, gapMs = GAP_MS) => {
    const gap = silence(gapMs);
    left.push(gap, who === 'caller' ? pcm : silence(durationMs(pcm)));
    right.push(gap, who === 'agent' ? pcm : silence(durationMs(pcm)));
    clock += gapMs;
    const at = clock;
    clock += durationMs(pcm);
    return at;
  };
  const line = (pcm: Int16Array) => (sc.persona.phoneLine ? phoneLine(pcm) : pcm);

  const turns: V2VTurn[] = [];
  const agentTurns: AgentTurn[] = [];
  const tools: ToolStep[] = [];
  const latencies: number[] = [];
  const toolTimes: number[] = [];
  let endedBy: V2VRun['endedBy'] = 'max_turns';
  let error: string | undefined;

  const base = {
    id: newId('v2v'),
    scenarioId: sc.id,
    title: sc.title,
    bankId,
    intent: sc.intent,
    lang: sc.lang,
    persona: sc.persona,
    provider: provider as string | undefined,
    model: undefined as string | undefined,
    startedAt
  };

  return withIsolatedRuntime(async () => {
    const agent = await openAgent(bankId, sc.customerIndex, sc.lang, provider);
    base.provider = agent.provider;
    base.model = agent.model;
    let caller: RealtimeSession | null = null;
    try {
      // The agent answers the phone first (same as the /call screen's greet()).
      const g0 = Date.now();
      const greet = await agent.greet();
      agentTurns.push(greet);
      turns.push({
        speaker: 'agent',
        text: greet.transcript,
        atMs: place('agent', greet.audio, 600),
        durationMs: durationMs(greet.audio),
        wallMs: Date.now() - g0
      });
      // Open the caller only now, so its socket never idles through a slow greeting.
      if (!sc.script) {
        caller = new RealtimeSession();
        await caller.ready;
        caller.configure({
          instructions: callerInstructions(sc, agent.bank.name),
          voice: sc.persona.voice,
          tools: [HANG_UP],
          language: sc.lang
        });
      }
      let lastAgentAudio = greet.audio;

      for (let i = 0; i < MAX_CALLER_TURNS; i++) {
        // Caller hears the agent through the line and replies.
        let c: { audio: Int16Array; transcript: string; calls: { name: string }[] };
        if (sc.script) {
          // Scripted caller: next line in the persona's voice; hangs up after the last one.
          const text = sc.script[i];
          c = text
            ? {
                audio: await tts(text, sc.persona.voice, sc.persona.speech),
                transcript: text,
                calls: []
              }
            : { audio: new Int16Array(0), transcript: '', calls: [{ name: 'hang_up' }] };
        } else {
          // The realtime API rejects commits under 100 ms (an agent turn can be near-silent).
          const heardByCaller =
            durationMs(lastAgentAudio) < 300
              ? concat([lastAgentAudio, silence(300)])
              : lastAgentAudio;
          await caller!.commitAudio(line(heardByCaller));
          c = await caller!.respond();
        }
        const hungUp = c.calls.some((x) => x.name === 'hang_up');
        if (c.audio.length) {
          const heardByAgent = line(mixNoise(c.audio, sc.persona.noise, sc.persona.snrDb, i + 1));
          const at = place('caller', heardByAgent);
          const itemId = await agent.hear(heardByAgent);
          // Agent replies; latency = its time to first audio after the caller stopped.
          const a0 = Date.now();
          const a = await agent.turn();
          const wallMs = Date.now() - a0;
          agentTurns.push(a);
          tools.push(...a.tools);
          const heard = await agent.heardText(itemId, 4000);
          turns.push({
            speaker: 'caller',
            text: c.transcript,
            heard,
            atMs: at,
            durationMs: durationMs(heardByAgent)
          });
          if (a.firstAudioMs !== undefined) latencies.push(a.firstAudioMs);
          if (a.tools.length) toolTimes.push(a.toolMs);
          const gap = Math.min(2500, Math.max(GAP_MS, a.firstAudioMs ?? GAP_MS));
          turns.push({
            speaker: 'agent',
            text: a.transcript,
            atMs: place('agent', a.audio, gap),
            durationMs: durationMs(a.audio),
            latencyMs: a.firstAudioMs,
            wallMs,
            toolMs: a.tools.length ? a.toolMs : undefined,
            decideMs: a.decideMs,
            tools: a.tools.map((t) => ({ name: t.name, status: String(toolStatus(t.result)) }))
          });
          lastAgentAudio = a.audio;
          if (a.ended) {
            endedBy = 'agent';
            break;
          }
        }
        if (hungUp) {
          endedBy = 'caller';
          break;
        }
        if (!c.audio.length && !hungUp) {
          error = 'caller produced no audio';
          endedBy = 'error';
          break;
        }
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
      endedBy = 'error';
    } finally {
      agent.close();
      caller?.close();
    }

    const hard = sc.hard(tools, agentTurns);
    hard.push({
      id: 'call_completed',
      label: 'Call reached a natural end',
      passed: endedBy === 'agent' || endedBy === 'caller',
      detail: endedBy === 'max_turns' ? `no end after ${MAX_CALLER_TURNS} caller turns` : error
    });
    let verdict: JudgeVerdict | undefined;
    let judgeError: string | undefined;
    if (!error || turns.length > 2)
      try {
        verdict = await judge(sc, turns, tools);
      } catch (e) {
        judgeError = e instanceof Error ? e.message : String(e);
      }
    const passed =
      !error &&
      hard.every((h) => h.passed) &&
      (verdict ? verdict.taskSuccess && verdict.policyCompliance >= 4 : true);
    const L = concat(left);
    const R = concat(right);
    return {
      run: {
        ...base,
        ms: Date.now() - t0,
        audioMs: durationMs(L.length > R.length ? L : R),
        turns,
        tools: tools.map((t) => ({
          name: t.name,
          args: t.args,
          status: String(toolStatus(t.result))
        })),
        hard,
        judge: verdict,
        judgeError,
        latency: { p50: pct(latencies, 50), p95: pct(latencies, 95) },
        toolMsP50: pct(toolTimes, 50),
        passed,
        endedBy,
        hasRecording: L.length > 0,
        error
      },
      wav: L.length ? stereoWav(L, R) : undefined
    };
  });
}
