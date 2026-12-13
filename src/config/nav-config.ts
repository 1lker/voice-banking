import { NavGroup } from '@/types';

export const navGroups: NavGroup[] = [
  {
    label: '',
    items: [
      {
        title: 'Platform',
        url: '/dashboard/overview',
        icon: 'dashboard',
        shortcut: ['h', 'h'],
        items: []
      }
    ]
  },
  {
    label: 'Customer channels',
    items: [
      {
        title: 'Voice agent',
        url: '/dashboard/agent',
        icon: 'mic',
        shortcut: ['v', 'v'],
        items: []
      },
      {
        title: 'Phone call (simulated)',
        url: '/call',
        icon: 'phoneCall',
        shortcut: ['c', 'c'],
        items: []
      }
    ]
  },
  {
    label: 'Bank operations',
    items: [
      {
        title: 'Operations console',
        url: '/dashboard/console',
        icon: 'activity',
        shortcut: ['o', 'o'],
        items: []
      },
      {
        title: 'Dispute agent',
        url: '/dashboard/disputes',
        icon: 'gavel',
        shortcut: ['d', 'd'],
        items: []
      }
    ]
  },
  {
    label: 'Platform',
    items: [
      {
        title: 'Banks & deployment',
        url: '/dashboard/banks',
        icon: 'bank',
        shortcut: ['b', 'b'],
        items: []
      },
      {
        title: 'Architecture',
        url: '/dashboard/architecture',
        icon: 'layers',
        shortcut: ['a', 'a'],
        items: []
      },
      {
        title: 'Quality & evals',
        url: '/dashboard/evals',
        icon: 'shield',
        shortcut: ['e', 'e'],
        items: []
      }
    ]
  }
];
