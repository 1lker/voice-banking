'use client';

import Image from 'next/image';
import { Icons } from '@/components/icons';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { toast } from 'sonner';
import { useBanks } from './use-platform';

const FLAG: Record<string, string> = { TR: '🇹🇷', US: '🇺🇸' };

/** One click = a different bank: new config, new core adapter, same code. */
export function BankSwitcher() {
  const { data, active, switchBank } = useBanks();
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={<SidebarMenuButton size='lg' className='data-popup-open:bg-sidebar-accent' />}
          >
            {active?.logo ? (
              <div className='flex h-8 w-14 shrink-0 items-center justify-center rounded-md border bg-white px-1'>
                <Image
                  src={active.logo}
                  alt={active.name}
                  width={52}
                  height={24}
                  unoptimized
                  className='max-h-6 w-auto object-contain'
                />
              </div>
            ) : (
              <div
                className='flex size-8 shrink-0 items-center justify-center rounded-md text-white'
                style={{ background: active?.theme.primary ?? '#2A017B' }}
              >
                <Icons.bank className='size-4' />
              </div>
            )}
            <div className='grid flex-1 text-left text-sm leading-tight'>
              <span className='truncate font-medium'>
                {active ? `${FLAG[active.country]} ${active.name}` : 'Loading…'}
              </span>
              <span className='text-muted-foreground truncate text-xs'>
                {active ? `${active.adapter} · ${active.currency}` : ''}
              </span>
            </div>
            <Icons.chevronsUpDown className='ml-auto size-4' />
          </DropdownMenuTrigger>
          <DropdownMenuContent className='min-w-64' side='top' align='start'>
            <DropdownMenuGroup>
              <DropdownMenuLabel>Deploy target (bank)</DropdownMenuLabel>
              {data?.banks.map((b) => (
                <DropdownMenuItem
                  key={b.id}
                  onClick={async () => {
                    const t0 = performance.now();
                    await switchBank(b.id);
                    toast.success(`Switched to ${b.name}`, {
                      description: `Config + ${b.adapter} adapter loaded in ${Math.round(performance.now() - t0)} ms. Zero code changes.`
                    });
                  }}
                >
                  <span className='mr-2'>{FLAG[b.country]}</span>
                  <span className='flex-1'>{b.name}</span>
                  {b.id === data.activeId && <Icons.check className='size-4' />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
