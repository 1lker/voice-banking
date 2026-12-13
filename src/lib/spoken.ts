/**
 * Removes voice-delivery audio tags such as "[warmly]" or "[short pause]" from agent text
 * before it is shown. The voice uses them for delivery; a reader should not see them.
 */
export function spoken(text: string): string {
  return text
    .replace(/\[[a-z][a-z ]{1,30}\]\s*/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}
