// On what the page is open.

export function kindOf({ userAgent, maxTouchPoints }) {
  if (/iPhone/.test(userAgent)) return 'iphone';
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  if (/iPad/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ipad';
  return /Android|Macintosh|Windows/.exec(userAgent)?.[0].toLowerCase().replace('macintosh', 'mac') ?? 'device';
}
export const isApple = ['iphone', 'ipad'].includes(kindOf(navigator));
// In Safari the page should get an icon of its own first: opened from there it keeps what Safari would clear away.
// Bluefy, a browser for iPhone with Bluetooth, has no such icons and keeps its pages as they are.
const hasIcon = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
export const wantsIcon = () => isApple && !navigator.bluetooth && !hasIcon();

const coarse = globalThis.matchMedia?.('(pointer: coarse)');
export const isTouch = () => coarse?.matches ?? false;
