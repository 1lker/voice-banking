'use client';

const KEYS: [string, string][] = [
  ['1', ''],
  ['2', 'ABC'],
  ['3', 'DEF'],
  ['4', 'GHI'],
  ['5', 'JKL'],
  ['6', 'MNO'],
  ['7', 'PQRS'],
  ['8', 'TUV'],
  ['9', 'WXYZ'],
  ['*', ''],
  ['0', '+'],
  ['#', '']
];

export function Keypad({ onKey }: { onKey: (k: string) => void }) {
  return (
    <div className='grid grid-cols-3 gap-x-6 gap-y-4'>
      {KEYS.map(([k, sub]) => (
        <button
          key={k}
          type='button'
          onPointerDown={(e) => {
            e.preventDefault();
            onKey(k);
          }}
          className='grid size-[78px] place-items-center rounded-full bg-white/15 text-white backdrop-blur-xl transition-colors active:bg-white/40'
        >
          <span className='flex flex-col items-center leading-none'>
            <span className={k === '*' ? 'mt-2 text-[40px]' : 'text-[34px] font-light'}>{k}</span>
            {sub && (
              <span className='mt-0.5 text-[10px] font-semibold tracking-[0.18em]'>{sub}</span>
            )}
          </span>
        </button>
      ))}
    </div>
  );
}
