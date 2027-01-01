// Beats for even turning, and a low sound for hands that stand still.

const AHEAD = 0.1; // seconds of beats handed over to the sound card in advance

export class Metronome {
  #context = null;
  #timer = null;
  #next = 0;
  #pace = 0;

  // Browsers allow sound only after a click on the page; connecting the cube is one.
  #sound(at, frequency, length, volume) {
    const oscillator = this.#context.createOscillator();
    const gain = this.#context.createGain();
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + length);
    oscillator.connect(gain).connect(this.#context.destination);
    oscillator.start(at);
    oscillator.stop(at + length);
  }

  wake() {
    this.#context ??= new AudioContext();
    this.#context.resume();
  }

  get running() {
    return this.#timer !== null;
  }

  // `pace` is in beats per second and may change while the beats go on.
  start(pace) {
    this.#pace = pace;
    if (this.running) return;
    this.wake();
    this.#next = this.#context.currentTime + 0.05;
    this.#timer = setInterval(() => {
      while (this.#next < this.#context.currentTime + AHEAD) {
        this.#sound(this.#next, 1100, 0.04, 0.35);
        this.#next += 1 / this.#pace;
      }
    }, 25);
  }

  stop() {
    clearInterval(this.#timer);
    this.#timer = null;
  }

  low() {
    this.wake();
    this.#sound(this.#context.currentTime, 190, 0.22, 0.5);
  }
}
