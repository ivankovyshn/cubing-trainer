// Keeps a copy of the page on the device, so that it opens at once and without a connection. A new version takes its
// place right after the page was opened or came back to the screen, and only while nobody has touched it.

const PAUSE = 1000; // ms; Chrome waits long to replace a copy that is still busy giving out the files of this page

// `isFresh` tells whether nothing was done here yet that a reload would lose.
export async function keepCopy(isFresh) {
  const workers = navigator.serviceWorker;
  if (!workers) return;
  let hasCopy = Boolean(workers.controller);
  let isUntouched = true;
  for (const type of ['pointerdown', 'touchstart', 'keydown', 'wheel']) {
    window.addEventListener(type, () => (isUntouched = false), { capture: true, passive: true });
  }
  const mayReload = () => isUntouched && isFresh();
  let isOld = false; // the new copy is in its place, but this page still comes from the one before
  const renew = () => isOld && mayReload() && location.reload();
  workers.addEventListener('controllerchange', () => {
    isOld ||= hasCopy; // the first copy is of this very page
    hasCopy = true;
    renew();
  });

  const registration = await workers.register('sw.js').catch(() => null);
  if (!registration) return;
  const take = () => mayReload() && registration.waiting?.postMessage('take over');
  registration.addEventListener('updatefound', () => registration.installing.addEventListener('statechange', take));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    isUntouched = true;
    renew();
    registration.update().catch(() => {});
    take();
  });
  setTimeout(take, PAUSE);
}
