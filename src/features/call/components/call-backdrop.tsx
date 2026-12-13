/**
 * Full-bleed "contact poster" background: two slow-drifting blurred glows in
 * the bank's colours over near-black, like a native call screen wallpaper.
 */
export function CallBackdrop({ tint, accent }: { tint: [string, string]; accent: string }) {
  return (
    <div className='pointer-events-none absolute inset-0 overflow-hidden' aria-hidden>
      <div className='absolute inset-0' style={{ background: tint[1] }} />
      <div
        className='call-drift-a absolute -top-[20%] -left-[30%] size-[130vmax] rounded-full opacity-90 blur-[90px]'
        style={{ background: `radial-gradient(circle, ${tint[0]} 0%, transparent 62%)` }}
      />
      <div
        className='call-drift-b absolute -right-[40%] -bottom-[35%] size-[110vmax] rounded-full opacity-35 blur-[100px]'
        style={{ background: `radial-gradient(circle, ${accent} 0%, transparent 60%)` }}
      />
      {/* Bottom scrim keeps buttons legible. */}
      <div className='absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/55 to-transparent' />
    </div>
  );
}
