import Link from 'next/link';
import { FreyaMark } from '../brand/freya';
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
          aria-label='Freya Voice Banking home'
          className='bg-foreground text-background ml-1 flex size-6 shrink-0 items-center justify-center rounded-md md:hidden'
        >
          <FreyaMark className='ml-px h-3' />
        </Link>
        <Separator
          orientation='vertical'
          className='mr-3 ml-1.5 data-vertical:h-4 data-vertical:self-center'
        />
        <Breadcrumbs />
      </div>

      <div className='flex shrink-0 items-center gap-1'>
        <SearchInput />
        <ThemeModeToggle />
      </div>
    </header>
  );
}
