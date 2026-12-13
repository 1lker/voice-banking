/**
 * Wording for the shadow replay, from what it actually replayed. Banks rarely
 * share call transcripts, so pre-go-live shadow usually replays the bank's own
 * test scenarios against the outcome the bank expects; shadow on live calls
 * runs inside the bank. Only when a bank did share past calls do we speak of
 * "past calls" and "the human agent".
 */
export function shadowWords(s: { calls: number; fromScenarios: number }) {
  const scenarios = s.fromScenarios > 0 && s.fromScenarios === s.calls;
  const mixed = s.fromScenarios > 0 && !scenarios;
  return {
    scenarios,
    unit: scenarios
      ? 'bank test scenarios'
      : mixed
        ? 'bank test scenarios and shared past calls'
        : 'shared past calls',
    ref: scenarios ? 'the outcome the bank expects' : 'what the human agent did',
    refShort: scenarios ? 'expected' : 'human',
    deviation: scenarios
      ? 'the bank’s expected outcome conflicts with its own written rule, and the agent followed the rule'
      : 'the human broke the written procedure and the agent did not'
  };
}
