/**
 * Gemini Live streams transcription in chunks that sometimes drop the space at
 * a boundary ("neymiş.Dün", "hanesi9"). Insert one only where it is safe:
 * after sentence punctuation, and between a letter and a digit.
 * A word split across chunks ("kart" + "ınız") is left alone.
 */
export function joinChunk(prev: string, next: string): string {
  if (!prev || !next) return prev + next;
  const a = prev[prev.length - 1];
  const b = next[0];
  if (/\s/.test(a) || /\s/.test(b)) return prev + next;
  const letter = /\p{L}/u;
  const needsSpace =
    (/[.!?;:,]/.test(a) && (letter.test(b) || (/\d/.test(b) && !/\d/.test(prev.at(-2) ?? '')))) ||
    (letter.test(a) && /\d/.test(b)) ||
    (/\d/.test(a) && letter.test(b) && !/^(st|nd|rd|th|\.)/i.test(next));
  return needsSpace ? `${prev} ${next}` : prev + next;
}
