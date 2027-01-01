// Times a regular cube, with the space bar or with a GAN timer.
//
// Phases: idle → holding → set → running → idle

const HOLD = 300; // ms the space bar is held before the start counts

export class Stopwatch {
  phase = 'idle';
  begunAt = 0;
  #waiting = null;

  constructor({ onChange, onStop, now = () => performance.now() }) {
    Object.assign(this, { onChange, onStop, now });
  }

  // The space bar. Any key stops the clock.
  press() {
    if (this.phase === 'running') return this.#stop(Math.round(this.now() - this.begunAt));
    if (this.phase !== 'idle') return;
    this.#enter('holding');
    this.#waiting = setTimeout(() => this.#enter('set'), HOLD);
  }

  release() {
    clearTimeout(this.#waiting);
    if (this.phase === 'set') this.#start();
    else if (this.phase === 'holding') this.#enter('idle');
  }

  // A GAN timer decides itself when the hands were there long enough, and measures the time.
  follow({ event, time }) {
    if (event === 'on') this.#enter('holding');
    else if (event === 'set') this.#enter('set');
    else if (event === 'running') this.#start();
    else if (event === 'stopped' && this.phase === 'running') this.#stop(time);
    else if (event === 'off' || event === 'reset') this.reset();
  }

  reset() {
    clearTimeout(this.#waiting);
    if (this.phase !== 'idle') this.#enter('idle');
  }

  #start() {
    this.begunAt = this.now();
    this.#enter('running');
  }

  #stop(time) {
    this.#enter('idle');
    this.onStop(time);
  }

  #enter(phase) {
    this.phase = phase;
    this.onChange();
  }
}
