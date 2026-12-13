/**
 * Microphone access with a typed fallback: when the mic is blocked or missing the
 * session still starts (text only) and the UI shows how to allow it.
 */
export async function getMic(
  constraints: MediaTrackConstraints
): Promise<{ stream: MediaStream | null; notice?: string }> {
  try {
    if (!navigator.mediaDevices?.getUserMedia)
      return { stream: null, notice: micNotice('unsupported') };
    return { stream: await navigator.mediaDevices.getUserMedia({ audio: constraints }) };
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    return {
      stream: null,
      notice: micNotice(
        name === 'NotFoundError' || name === 'OverconstrainedError'
          ? 'missing'
          : name === 'NotReadableError'
            ? 'busy'
            : 'blocked'
      )
    };
  }
}

export function micNotice(kind: 'blocked' | 'missing' | 'busy' | 'unsupported') {
  const lead =
    kind === 'missing'
      ? 'No microphone found.'
      : kind === 'busy'
        ? 'The microphone is in use by another app.'
        : kind === 'unsupported'
          ? 'This browser does not allow microphone access here.'
          : 'Microphone access is blocked.';
  const how =
    kind === 'blocked'
      ? ' To talk, click the lock or mic icon in the address bar, set Microphone to Allow, then start the session again.'
      : '';
  return `${lead}${how} You can keep going by typing below: the agent hears your text and still answers out loud.`;
}
