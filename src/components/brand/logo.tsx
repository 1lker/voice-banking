import type { SVGProps } from 'react';

/**
 * Brand mark (SVG) and wordmark. Both inherit `currentColor`, so they follow the theme:
 * set colour with a text-* class.
 */
export const BRAND_MARK_VIEWBOX = '0 0 224.5 242';
export const BRAND_MARK_PATH =
  'M0.1 241.7C-0 241.5 0.8 239.5 2 237.2C2.2 236.8 3.1 234.5 4 232.1C5.5 228.1 6.8 222.9 7.8 217.5C9 210.4 9 210.8 9 123.2C9 34.6 8.9 38.2 10.3 33.2C11.2 30.2 11.6 29.2 13.2 26.1C16.6 19.1 21.4 13.6 27.5 9.4C29.8 7.9 35.4 5 36 5C36.1 5 36.7 4.8 37.3 4.5C40.4 3.2 47.6 1.4 52.1 1C53.5 0.8 55.7 0.6 57 0.5C58.6 0.3 84.8 0.1 141.8 0.1C215.3 -0 224.3 0 224.4 0.3C224.5 0.7 224.3 1.8 222.8 6.8C221.7 10.4 220.5 14.1 219.9 15.4C219.7 15.8 219.5 16.3 219.5 16.4C219.5 16.6 216.2 23.2 215.7 24.1C214.6 26 214 26.9 212.5 28.9C209 33.6 204.3 37.5 199.7 39.7C196.1 41.4 192.7 42.2 187 42.8C185.3 43 164.5 43.1 127.5 43.1C63.7 43.3 67.8 43.1 63.9 45C60 46.9 57.5 49.8 56 54.2L55.4 55.9L55.3 78.4C55.2 99.9 55.2 101 55.7 101.2C56 101.3 78.3 101.4 114.2 101.4L172.4 101.4L172.5 102C172.5 102.6 172 104.2 169.9 109.2C167.8 114.3 164.6 119.8 161 124.8C157.9 129 151.9 134.4 148.8 135.7C148.4 135.9 147.9 136.1 147.7 136.3C147.2 136.5 145.1 137.3 143.2 137.8C142.7 138 129.3 138.1 104 138.2C62.7 138.4 63.4 138.4 60.8 139.8C58.3 141 56.1 143.7 55.5 146.2C55.3 146.7 55.2 155.6 55.2 166C55.3 183.4 55.2 185.2 54.8 188.9C54.2 193.5 53.5 196.6 52.3 200.2C49.5 208.9 45.3 215.7 38.9 222.1C34.8 226.2 31.4 228.8 25.6 232.2C23.9 233.2 16.8 236.6 15.5 237C15.2 237.1 14.1 237.5 13.1 237.9C10.4 238.9 6 240.3 2.6 241.2C2.1 241.4 1.3 241.6 0.9 241.8C0.5 241.9 0.2 241.9 0.1 241.7Z';

export function BrandMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox={BRAND_MARK_VIEWBOX} fill='currentColor' aria-hidden='true' {...props}>
      <path d={BRAND_MARK_PATH} />
    </svg>
  );
}

/** Text wordmark next to the mark; inherits colour and size from the parent. */
export function BrandWordmark({ className = '' }: { className?: string }) {
  return <span className={`font-semibold tracking-tight ${className}`}>ElevenLabs</span>;
}
