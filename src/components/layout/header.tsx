import Link from 'next/link';
import { BrandMark } from '../brand/logo';
import { Separator } from '../ui/separator';
import { Breadcrumbs } from '../breadcrumbs';
import SearchInput from '../search-input';
import { ThemeModeToggle } from '../themes/theme-mode-toggle';
import { SidebarToggle } from './sidebar-toggle';

export default function Header() {
  return (
    <header className='flex h-14 shrink-0 items-center gap-3 border-b px-3 md:px-4'>
      <div className='flex min-w-0 flex-1 items-center'>
        <SidebarToggle />
        {/* The sidebar (and its logo) is off-canvas on phones, so the mark rides in the header */}
        <Link
          href='/dashboard/overview'
          aria-label='ElevenLabs Voice Banking home'
          className='bg-foreground text-background ml-1 flex size-6 shrink-0 items-center justify-center rounded-md md:hidden'
        >
          <BrandMark className='ml-px h-3' />
        </Link>
        <Separator
          orientation='vertical'
          className='mr-3 ml-1.5 data-vertical:h-4 data-vertical:self-center'
        />
        <Breadcrumbs />
      </div>

      <div className='flex shrink-0 items-center gap-1'>
        <Link
          href='/dashboard/banks'
          title='Core banking (accounts, cards, ledger, disputes, collections cases) is a simulated sandbox standing in for each bank’s core. Calls, evals, compile and shadow runs are real.'
          className='text-muted-foreground hover:text-foreground mr-1 hidden rounded-md border border-dashed px-2 py-0.5 font-mono text-[10px] tracking-wider uppercase sm:inline-block'
        >
          Sandbox core
        </Link>
        <SearchInput />
        <ThemeModeToggle />
      </div>
    </header>
  );
}
