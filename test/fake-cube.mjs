// A GAN smart cube made of software: same Bluetooth services, same encrypted 20-byte packets.
// It lets the whole chain run without hardware, starting from navigator.bluetooth.

import { SOLVED, parseMoves, turn } from '../public/cube.js';

const SERVICE = '6e400001-b5a3-f393-e0a9-e50e24dc4179';
const COMMAND = '28be4a4a-cd67-11e9-a32f-2a2ae2dbcce4';
const NOTIFY = '28be4cb6-cd67-11e9-a32f-2a2ae2dbcce4';
const KEY = [0x01, 0x02, 0x42, 0x28, 0x31, 0x91, 0x16, 0x07, 0x20, 0x05, 0x18, 0x54, 0x42, 0x11, 0x12, 0x53];
const IV = [0x11, 0x03, 0x32, 0x28, 0x21, 0x01, 0x76, 0x27, 0x20, 0x95, 0x78, 0x14, 0x32, 0x12, 0x02, 0x43];

const CORNERS = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
const EDGES = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];

function cubies(state) {
  const read = (places) => (_, i) => {
    for (let twist = 0; twist < places[0].length; twist++) {
      const colours = places[i].map((_, k) => state[places[i][(k + twist) % places[i].length]]).join('');
      const piece = places.findIndex((place) => place.map((p) => SOLVED[p]).join('') === colours);
      if (piece >= 0) return [piece, twist];
    }
    throw new Error('impossible cube');
  };
  const corners = Array.from({ length: 8 }, read(CORNERS));
  const edges = Array.from({ length: 12 }, read(EDGES));
  return { cp: corners.map((c) => c[0]), co: corners.map((c) => c[1]), ep: edges.map((e) => e[0]), eo: edges.map((e) => e[1]) };
}

function pack(...fields) {
  const bits = fields.map(([value, width]) => value.toString(2).padStart(width, '0')).join('').padEnd(160, '0');
  return Uint8Array.from({ length: 20 }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8), 2));
}

class Characteristic extends EventTarget {
  properties = { write: true, writeWithoutResponse: true, notify: true };
  constructor(uuid, onWrite) {
    super();
    this.uuid = uuid;
    this.writeValueWithResponse = this.writeValueWithoutResponse = this.writeValue = onWrite;
  }
  async startNotifications() {
    return this;
  }
}

export class FakeCube extends EventTarget {
  state = SOLVED;
  #serial = 0;
  #history = [];
  #sending = Promise.resolve();

  constructor({ name = 'GAN12uiTEST', mac = 'AB:12:34:CD:56:EF', advertises = true } = {}) {
    super();
    this.name = name;
    this.id = name;
    this.mac = mac.split(':').map((byte) => parseInt(byte, 16));
    this.notify = new Characteristic(NOTIFY);
    this.command = new Characteristic(COMMAND, (bytes) => this.#receive(new Uint8Array(bytes)));
    const service = {
      uuid: SERVICE,
      getCharacteristic: async (uuid) => [this.notify, this.command].find((c) => c.uuid === uuid),
    };
    this.gatt = {
      connected: false,
      connect: async () => {
        this.gatt.connected = true;
        return this.gatt;
      },
      disconnect: () => {
        if (!this.gatt.connected) return;
        this.gatt.connected = false;
        this.dispatchEvent(new Event('gattserverdisconnected'));
      },
      getPrimaryServices: async () => [service],
      getPrimaryService: async (uuid) => {
        if (uuid !== SERVICE) throw new Error('No such service');
        return service;
      },
    };
    if (advertises) this.watchAdvertisements = async () => setTimeout(() => this.#advertise(), 5);
  }

  // What the browser's device chooser would return.
  get bluetooth() {
    return { requestDevice: async () => this };
  }

  // Turns a face for real; `after` is the cube's own milliseconds since the previous turn.
  // A dropped turn changes the cube but its packet never arrives.
  async turn(move, { after = 100, dropped = false } = {}) {
    const [{ face, n }] = parseMoves(move);
    this.state = turn(this.state, face, n);
    this.#serial = (this.#serial + 1) & 0xff;
    this.#history = [{ code: ('URFDLB'.indexOf(face) << 1) | (n === 3 ? 1 : 0), after }, ...this.#history].slice(0, 7);
    if (dropped) return;
    const recent = Array.from({ length: 7 }, (_, i) => this.#history[i] ?? { code: 0, after: 0 });
    await this.#send(pack([2, 4], [this.#serial, 8], ...recent.map((m) => [m.code, 5]), ...recent.map((m) => [m.after, 16])));
  }

  async #cipher(bytes) {
    const salt = (source) => Uint8Array.from(source, (v, i) => (i < 6 ? (v + this.mac[5 - i]) % 255 : v));
    const key = await crypto.subtle.importKey('raw', salt(KEY), 'AES-CBC', false, ['encrypt']);
    const out = bytes.slice();
    for (const at of [0, out.length - 16]) {
      const block = await crypto.subtle.encrypt({ name: 'AES-CBC', iv: salt(IV) }, key, out.slice(at, at + 16));
      out.set(new Uint8Array(block).subarray(0, 16), at);
    }
    return out;
  }

  #send(packet) {
    return (this.#sending = this.#sending.then(async () => {
      const bytes = await this.#cipher(packet);
      if (!this.gatt.connected) return;
      this.notify.value = new DataView(bytes.buffer);
      this.notify.dispatchEvent(new Event('characteristicvaluechanged'));
    }));
  }

  async #receive(encrypted) {
    const is = async (packet) => String(await this.#cipher(packet)) === String(encrypted);
    const reset = [[0x0a, 8], ...Array.from({ length: 8 }, (_, i) => [i, 3]), [0, 16], ...Array.from({ length: 12 }, (_, i) => [i, 4])];
    if (await is(pack(...reset))) this.state = SOLVED;
    else if (await is(pack([4, 8]))) await this.#sendState();
    else if (await is(pack([9, 8]))) await this.#send(pack([9, 4], [0, 4], [85, 8]));
  }

  #sendState() {
    const { cp, co, ep, eo } = cubies(this.state);
    const fields = [cp.slice(0, 7).map((v) => [v, 3]), co.slice(0, 7).map((v) => [v, 2])];
    fields.push(ep.slice(0, 11).map((v) => [v, 4]), eo.slice(0, 11).map((v) => [v, 1]));
    return this.#send(pack([4, 4], [this.#serial, 8], ...fields.flat()));
  }

  #advertise() {
    const payload = Uint8Array.from([0, 0, 0, ...this.mac.toReversed()]);
    const event = new Event('advertisementreceived');
    event.manufacturerData = new Map([[0x0001, new DataView(payload.buffer)]]);
    this.dispatchEvent(event);
  }
}
