/** "1 gap", "18 gaps": English count + noun for UI copy. */
export const plural = (n: number, word: string, many = `${word}s`) =>
  `${n} ${n === 1 ? word : many}`;
