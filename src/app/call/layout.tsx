import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'Call' }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: 'cover',
  themeColor: '#000000'
};

export default function CallLayout({ children }: { children: React.ReactNode }) {
  return children;
}
