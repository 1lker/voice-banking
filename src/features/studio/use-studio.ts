'use client';

import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { apiClient } from '@/lib/api-client';
import type {
  CompileEvent,
  CompileStep,
  EvalReport,
  IntentKey,
  Decision,
  RolloutMode,
  ScenarioReview,
  Signoff,
  StudioState
} from '@/platform/studio/types';
import type { FlywheelView } from '@/platform/studio/flywheel-types';

export const STUDIO_KEY = ['studio'] as const;
const COMPILE_RUN_KEY = ['studio-compile-run'] as const;

export const studioQueries = {
  state: () =>
    queryOptions({
      queryKey: STUDIO_KEY,
      queryFn: () => apiClient<StudioState>('/studio')
    })
};

/** Under the ['studio'] key so every Studio mutation refreshes it too. */
export function useFlywheel() {
  return useQuery({
    queryKey: [...STUDIO_KEY, 'flywheel'] as const,
    queryFn: () => apiClient<FlywheelView>('/studio/flywheel')
  });
}

export function useStudioState() {
  return useQuery(studioQueries.state());
}

/** Live state of the last compile run (kept outside ['studio'] so invalidation does not wipe it). */
export interface CompileRun {
  running: boolean;
  steps: CompileStep[];
  error: string | null;
  engine: string | null;
  ms: number | null;
}

const EMPTY_RUN: CompileRun = {
  running: false,
  steps: [],
  error: null,
  engine: null,
  ms: null
};

export function useCompileRun() {
  const { data } = useQuery({
    queryKey: COMPILE_RUN_KEY,
    queryFn: () => EMPTY_RUN,
    initialData: EMPTY_RUN,
    staleTime: Infinity,
    gcTime: Infinity
  });
  return data;
}

/** POST to /api/<endpoint>; surfaces the route's `{ error }` message when it fails. */
async function postJson<T>(endpoint: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`/api${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? `API error: ${res.status} ${res.statusText}`);
  return json as T;
}

function upsertStep(steps: CompileStep[], step: CompileStep): CompileStep[] {
  const i = steps.findIndex((s) => s.id === step.id);
  if (i === -1) return [...steps, step];
  const next = steps.slice();
  next[i] = step;
  return next;
}

export function useCompile() {
  const qc = useQueryClient();
  const patch = (fn: (r: CompileRun) => CompileRun) =>
    qc.setQueryData<CompileRun>(COMPILE_RUN_KEY, (r) => fn(r ?? EMPTY_RUN));

  return useMutation({
    mutationFn: async () => {
      patch(() => ({ ...EMPTY_RUN, running: true }));
      const res = await fetch('/api/studio/compile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      if (!res.ok || !res.body) throw new Error(`Compile failed: ${res.status} ${res.statusText}`);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finished = false;

      const handle = (line: string) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const ev = JSON.parse(trimmed) as CompileEvent;
        if (ev.type === 'step') {
          patch((r) => ({ ...r, steps: upsertStep(r.steps, ev.step) }));
        } else if (ev.type === 'done') {
          finished = true;
          patch((r) => ({
            ...r,
            running: false,
            engine: ev.engine,
            ms: ev.ms
          }));
          qc.setQueryData<StudioState>(STUDIO_KEY, (st) =>
            st ? { ...st, pack: ev.pack, compileEngine: ev.engine } : st
          );
        } else if (ev.type === 'error') {
          throw new Error(ev.message);
        }
      };

      for (;;) {
        const { value, done } = await reader.read();
        if (value) buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const line of lines) handle(line);
        if (done) break;
      }
      buffer += decoder.decode();
      handle(buffer);
      if (!finished) throw new Error('Compile stream ended before completion');
    },
    onError: (err) => {
      patch((r) => ({
        ...r,
        running: false,
        error: err.message,
        steps: r.steps.map((s) => (s.status === 'running' ? { ...s, status: 'error' } : s))
      }));
      toast.error('Compile failed', { description: err.message });
    },
    onSuccess: () => toast.success('Bank pack compiled'),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

export function useEvaluate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<EvalReport>('/studio/evaluate'),
    onSuccess: (report) => {
      qc.setQueryData<StudioState>(STUDIO_KEY, (s) => (s ? { ...s, report } : s));
      toast.success('Evals and shadow replay finished', {
        description: `${report.suite.passed}/${report.suite.total} scenarios passed in ${report.ms} ms`
      });
    },
    onError: (err) => toast.error('Evaluation failed', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

export interface DeployResult {
  ok: true;
  bankId: string;
  callLink: string;
}

export function useDeploy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<DeployResult>('/studio/deploy'),
    onSuccess: (r) => {
      const name = qc.getQueryData<StudioState>(STUDIO_KEY)?.pack?.config.name ?? r.bankId;
      qc.setQueryData<StudioState>(STUDIO_KEY, (s) =>
        s ? { ...s, deployed: true, callLink: r.callLink } : s
      );
      toast.success(`${name} is live`, {
        description: 'New bank pack loaded into the running platform. Zero code changes.'
      });
    },
    onError: (err) => toast.error('Deploy failed', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

interface RolloutVars {
  intent: IntentKey;
  mode: RolloutMode;
}

export function useRollout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: RolloutVars) =>
      postJson<{ ok: true; rollout: Record<string, RolloutMode> }>('/studio/rollout', v),
    onMutate: async (v) => {
      await qc.cancelQueries({ queryKey: STUDIO_KEY });
      const prev = qc.getQueryData<StudioState>(STUDIO_KEY);
      qc.setQueryData<StudioState>(STUDIO_KEY, (s) =>
        s ? { ...s, rollout: { ...s.rollout, [v.intent]: v.mode } } : s
      );
      return { prev };
    },
    onError: (err, _v, ctx) => {
      if (ctx?.prev) qc.setQueryData(STUDIO_KEY, ctx.prev);
      toast.error('Rollout change failed', { description: err.message });
    },
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

export function useResetStudio() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<{ ok: true }>('/studio/reset'),
    onSuccess: () => {
      qc.setQueryData(COMPILE_RUN_KEY, EMPTY_RUN);
      toast.success('Demo reset', {
        description: 'Pack, report and deployment cleared.'
      });
    },
    onError: (err) => toast.error('Reset failed', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

/** Upload another bank's raw materials (multipart). */
export function useUploadMaterials() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { bankName: string; files: File[] } | { sample: string }) => {
      if ('sample' in v) {
        const r = await fetch(`/api/studio/materials?sample=${v.sample}`, {
          method: 'POST'
        });
        const j = await r.json();
        if (!r.ok) throw new Error(j.error ?? `Load failed (${r.status})`);
        return j as StudioState;
      }
      const fd = new FormData();
      fd.set('bankName', v.bankName);
      for (const f of v.files) fd.append('files', f, f.webkitRelativePath || f.name);
      const r = await fetch('/api/studio/materials', {
        method: 'POST',
        body: fd
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Upload failed (${r.status})`);
      return j as StudioState;
    },
    onSuccess: (s) => {
      qc.setQueryData(COMPILE_RUN_KEY, EMPTY_RUN);
      qc.setQueryData(STUDIO_KEY, s);
      toast.success('Materials loaded', {
        description: `${s.materials.files.length} files for ${s.materials.bankName}. Compile when ready.`
      });
    },
    onError: (err) => toast.error('Upload failed', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

/** Load one of the shipped bank bundles (Yapı Kredi, İş Bankası, ...). */
export function useLoadSample() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sample: string) =>
      postJson<StudioState>(`/studio/materials?sample=${encodeURIComponent(sample)}`),
    onSuccess: (s) => {
      qc.setQueryData(COMPILE_RUN_KEY, EMPTY_RUN);
      qc.setQueryData(STUDIO_KEY, s);
      toast.success(`${s.materials.bankName} loaded`, {
        description: `${s.materials.files.length} files. Compile when ready.`
      });
    },
    onError: (err) => toast.error('Could not load bank', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

export type SignoffVars = Omit<Signoff, 'at'>;

/** The bank test team approves an intent (or requests changes, which drops a live intent to shadow). */
export function useSignoff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: SignoffVars) => postJson<StudioState>('/studio/signoff', v),
    onSuccess: (s, v) => {
      qc.setQueryData(STUDIO_KEY, s);
      if (v.status === 'approved') toast.success(`Signed off by ${v.reviewer}`);
      else
        toast.warning('Changes requested', {
          description: 'The intent stays out of live.'
        });
    },
    onError: (err) => toast.error('Sign-off failed', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

/** Build test scenarios from the bank's sources (replaces earlier generated ones, clears the report). */
export function useGenerateScenarios() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => postJson<StudioState>('/studio/scenarios', { action: 'generate' }),
    onSuccess: (s) => {
      qc.setQueryData(STUDIO_KEY, s);
      const n = s.scenarios.filter((x) => x.origin === 'generated').length;
      const inherited = s.scenarios.filter((x) => x.inherited);
      toast.success(`${n} scenarios generated`, {
        description: inherited.length
          ? `${inherited.length} arrived approved by ${inherited[0].inherited!.bankName}'s test team; ${n - inherited.length} wait for this bank's review.`
          : 'Waiting for the bank test team to review them.'
      });
    },
    onError: (err) => toast.error('Could not generate scenarios', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}

export interface ReviewScenarioVars {
  /** One scenario; omit to approve every pending scenario (of `intent`, when given). */
  id?: string;
  intent?: string;
  status: Exclude<ScenarioReview, 'edited'>;
  expected?: Decision;
  says?: string;
  reviewer?: string;
  comment?: string;
}

/** The bank test team reviews a scenario: approve, edit (approve with changes), reject or reopen. */
export function useReviewScenario() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: ReviewScenarioVars) =>
      postJson<StudioState>('/studio/scenarios', { action: 'review', ...v }),
    onSuccess: (s) => qc.setQueryData(STUDIO_KEY, s),
    onError: (err) => toast.error('Review failed', { description: err.message }),
    onSettled: () => qc.invalidateQueries({ queryKey: STUDIO_KEY })
  });
}
