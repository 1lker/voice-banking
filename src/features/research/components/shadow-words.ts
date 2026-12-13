/**
 * Wording for the shadow replay, from what it actually replayed. Banks rarely
 * share call transcripts, so pre-go-live shadow usually replays the bank's own
 * test scenarios against the outcome the bank expects; shadow on live calls
 * runs inside the bank. Only when a bank did share past calls do we speak of
 * "past calls" and "the human agent".
 */
export function shadowWords(s: { calls: number; fromScenarios: number }, lang: 'en' | 'tr' = 'en') {
  const scenarios = s.fromScenarios > 0 && s.fromScenarios === s.calls;
  const mixed = s.fromScenarios > 0 && !scenarios;
  if (lang === 'tr')
    return {
      scenarios,
      unit: scenarios
        ? 'banka test senaryosu'
        : mixed
          ? 'banka test senaryosu ve paylaşılan geçmiş çağrı'
          : 'paylaşılan geçmiş çağrı',
      ref: scenarios ? 'bankanın beklediği sonuca' : 'insan temsilcinin kararına',
      refShort: scenarios ? 'beklenen' : 'insan',
      deviation: scenarios
        ? 'bankanın beklediği sonuç kendi yazılı kuralıyla çelişiyor ve agent kurala uydu'
        : 'insan yazılı prosedürü bozdu, agent bozmadı'
    };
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
