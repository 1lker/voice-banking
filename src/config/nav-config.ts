import { NavGroup } from '@/types';

/**
 * The product is a deployment compiler: bank materials in, a tested bank pack
 * out, gated by evals and shadow mode, then live per intent and operated.
 */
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
    label: 'Deploy a bank',
    items: [
      {
        title: '1 · Sources',
        url: '/dashboard/studio#sources',
        icon: 'sources',
        items: []
      },
      {
        title: '2 · Compile',
        url: '/dashboard/studio#compile',
        icon: 'cpu',
        items: []
      },
      {
        title: '3 · Bank pack',
        url: '/dashboard/banks',
        icon: 'bank',
        shortcut: ['b', 'b'],
        items: []
      },
      {
        title: 'Intent catalog',
        url: '/dashboard/catalog',
        icon: 'route',
        items: []
      },
      {
        title: '4 · Evals',
        url: '/dashboard/evals',
        icon: 'shield',
        shortcut: ['e', 'e'],
        items: []
      },
      {
        title: '5 · Shadow',
        url: '/dashboard/studio#shadow',
        icon: 'eye',
        items: []
      },
      {
        title: '6 · Live rollout',
        url: '/dashboard/studio#live',
        icon: 'rocket',
        items: []
      },
      {
        title: '7 · Change by talking',
        url: '/dashboard/talk',
        icon: 'chat',
        items: []
      }
    ]
  },
  {
    label: 'Live bank',
    items: [
      {
        title: 'Voice agent',
        url: '/dashboard/agent',
        icon: 'mic',
        shortcut: ['v', 'v'],
        items: []
      },
      {
        title: 'Phone call',
        url: '/call',
        icon: 'phoneCall',
        shortcut: ['c', 'c'],
        items: []
      },
      { title: 'Branch kiosk', url: '/kiosk', icon: 'headset', items: [] },
      {
        title: 'Voice lab',
        url: '/dashboard/voice-lab',
        icon: 'adjustments',
        items: []
      },
      {
        title: 'Operations console',
        url: '/dashboard/console',
        icon: 'activity',
        shortcut: ['o', 'o'],
        items: []
      },
      {
        title: 'Call recordings',
        url: '/dashboard/calls',
        icon: 'headset',
        shortcut: ['r', 'r'],
        items: []
      },
      {
        title: 'Collections calls',
        url: '/dashboard/collections',
        icon: 'phoneCall',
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
    label: 'Under the hood',
    items: [
      {
        title: 'Architecture',
        url: '/dashboard/architecture',
        icon: 'layers',
        shortcut: ['a', 'a'],
        items: []
      },
      {
        title: 'Methodology',
        url: '/dashboard/methodology',
        icon: 'checks',
        shortcut: ['m', 'm'],
        items: []
      },
      {
        title: 'Voice vs text: context',
        url: '/dashboard/context',
        icon: 'chat',
        shortcut: ['x', 'x'],
        items: []
      },
      {
        title: 'Peak capacity plan',
        url: '/dashboard/capacity',
        icon: 'trendingUp',
        shortcut: ['p', 'p'],
        items: []
      },
      {
        title: 'Watch the film',
        url: '?film=1',
        icon: 'video',
        shortcut: ['f', 'f'],
        items: []
      },
      {
        title: 'Page guide',
        url: '/dashboard/guide',
        icon: 'book',
        shortcut: ['g', 'g'],
        items: []
      }
    ]
  }
];
