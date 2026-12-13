import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  // Added to the iPhone home screen, /call opens full screen like a native app.
  appleWebApp: { capable: true, statusBarStyle: 'black-translucent', title: 'Call' },
  manifest: '/call.webmanifest',
  icons: { apple: '/call-icon-180.png' },
  formatDetection: { telephone: false }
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
