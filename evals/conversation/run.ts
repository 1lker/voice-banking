/**
 * Conversation eval CLI. The scenarios and runner live in
 * src/platform/evals/conversation.ts (the server runs the same code after boot).
 *
 *   OPENAI_API_KEY=... bun run eval:conversation
 *   EVAL_ONLY=bogazici.lost_card bun run eval:conversation
 *   EVAL_SAVE=1 ...   also writes evals/results/text.json for the Methodology page
 */
import fs from 'node:fs';
import { runConversationEval } from '@/platform/evals/conversation';

function table(rows: string[][]) {
  const w = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)));
  return rows.map((r) => r.map((x, c) => x.padEnd(w[c])).join('  ')).join('\n');
}

async function main() {
  const key = process.env.OPENAI_API_KEY;
  if (!key) {
    console.log('skipped: OPENAI_API_KEY not set');
    return 0;
  }
  const snap = await runConversationEval({ key, only: process.env.EVAL_ONLY });
  console.log(`conversation eval: ${snap.total} scenarios on ${snap.model}\n`);
  console.log(
    table([
      ['scenario', 'bank', 'result', 'tools', 'first text ms'],
      ...snap.scenarios.map((r) => [
        r.id,
        r.bank,
        r.passed ? 'pass' : 'FAIL',
        r.sequence.join(' > ') || '-',
        r.msToFirstText === undefined ? '-' : String(r.msToFirstText)
      ])
    ])
  );
  for (const f of snap.scenarios.filter((r) => !r.passed))
    console.log(`\nFAIL ${f.id}: ${f.reason}`);
  console.log(`\n${snap.passed}/${snap.total} passed`);
  if (process.env.EVAL_SAVE) {
    fs.mkdirSync('evals/results', { recursive: true });
    fs.writeFileSync('evals/results/text.json', JSON.stringify(snap, null, 2) + '\n');
  }
  return snap.passed === snap.total ? 0 : 1;
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
