// The clock of a regular cube under a finger: hold the screen, let go, solve, touch it again.

const DRIFT = 12; // px; a finger that moves further wants to scroll

// `mayStart` tells whether a touch in this place begins a solve.
export function timeByTouch({ watch, mayStart }) {
  let from = null;
  const listen = (type, act) => window.addEventListener(type, act, { passive: false });

  listen('touchstart', (event) => {
    if (watch.phase === 'running') {
      event.preventDefault(); // a button under the finger is not meant
      watch.press();
      return;
    }
    // The hands that have stopped the clock must be off the screen before they can start it again.
    if (event.touches.length !== event.changedTouches.length || !mayStart(event.target)) return;
    const [{ clientX, clientY }] = event.touches;
    from = { clientX, clientY };
    watch.press();
  });
  listen('touchmove', (event) => {
    if (!from) return;
    const [{ clientX, clientY }] = event.touches;
    if (watch.phase === 'set') event.preventDefault(); // by now the page stays where it is
    else if (Math.hypot(clientX - from.clientX, clientY - from.clientY) > DRIFT) drop();
  });
  listen('touchend', (event) => {
    if (!from) return;
    from = null;
    if (watch.phase === 'set') event.preventDefault();
    watch.release();
  });
  const drop = () => {
    if (!from) return;
    from = null;
    watch.reset();
  };
  listen('touchcancel', drop); // the browser took the finger for scrolling
}
