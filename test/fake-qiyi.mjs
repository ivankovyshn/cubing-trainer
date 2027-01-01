// A QiYi smart cube made of software, written from the public description of its protocol:
// https://codeberg.org/Flying-Toast/qiyi_smartcube_protocol
// Its Bluetooth side behaves like Chrome on a Mac: after the page disconnects, the old connection
// takes a moment to die, and whatever the page starts in that moment dies with it.

import { SOLVED, parseMoves, turn } from '../public/cube.js';

const KEY = [0x57, 0xb1, 0xf9, 0xab, 0xcd, 0x5a, 0xe8, 0xa7, 0x9c, 0xb9, 0x8c, 0xe7, 0x57, 0x8c, 0x51, 0x08];
const FACES = 'LRDUFB'; // the cube's numbers for orange, red, yellow, white, green and blue
const TICKS = 1.6; // of the cube's clock in a millisecond
const CLOSING = 200; // ms
const BATTERY = 64;

// The cube encrypts every 16 bytes on their own. Web Crypto only offers CBC, which does the same
// for a single block with an empty IV; to decrypt, a valid padding block has to follow it.
const key = await crypto.subtle.importKey('raw', Uint8Array.from(KEY), 'AES-CBC', false, ['encrypt', 'decrypt']);
const mode = { name: 'AES-CBC', iv: new Uint8Array(16) };
const encryptBlock = async (block) => new Uint8Array(await crypto.subtle.encrypt(mode, key, block)).slice(0, 16);
const decryptBlock = async (block) => {
  const padding = await encryptBlock(block.map((byte) => byte ^ 16));
  return new Uint8Array(await crypto.subtle.decrypt(mode, key, Uint8Array.from([...block, ...padding])));
};
async function eachBlock(bytes, change) {
  const out = [];
  for (let at = 0; at < bytes.length; at += 16) out.push(...(await change(bytes.slice(at, at + 16))));
  return Uint8Array.from(out);
}

function checksum(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
  }
  return [crc & 0xff, crc >> 8];
}

function wrap(body) {
  const bytes = [0xfe, body.length + 4, ...body];
  bytes.push(...checksum(bytes));
  while (bytes.length % 16) bytes.push(0);
  return Uint8Array.from(bytes);
}

function unwrap(bytes) {
  const length = bytes[1];
  const valid = bytes[0] === 0xfe && String(checksum(bytes.slice(0, length - 2))) === String([...bytes.slice(length - 2, length)]);
  return valid ? [...bytes.slice(2, length - 2)] : null;
}

const stickers = (state) =>
  Array.from({ length: 27 }, (_, i) => FACES.indexOf(state[2 * i]) | (FACES.indexOf(state[2 * i + 1]) << 4));
const time = (ticks) => [24, 16, 8, 0].map((shift) => (Math.round(ticks) >>> shift) & 0xff);

export class FakeQiyi extends EventTarget {
  state = SOLVED;
  acknowledged = 0;
  #clock = 5000;
  #past = []; // the last turns, oldest first
  #greeted = false;
  #dying = null; // while the connection closes: how to fail the requests made meanwhile
  #sending = Promise.resolve();

  constructor({ mac = 'CC:A3:00:01:4D:2F' } = {}) {
    super();
    this.id = mac;
    this.name = `QY-QYSC-S-${mac.slice(-5).replace(':', '')}       `;
    this.mac = mac.split(':').map((byte) => parseInt(byte, 16));
    this.channel = Object.assign(new EventTarget(), {
      properties: { read: true, writeWithoutResponse: true, notify: true },
      startNotifications: async () => this.channel,
      writeValueWithoutResponse: async (buffer) => {
        if (this.#dying) await new Promise((_, reject) => this.#dying.push(reject));
        this.#receive(new Uint8Array(buffer));
      },
    });
    this.gatt = {
      connected: false,
      connect: async () => {
        this.gatt.connected = true;
        return this.gatt;
      },
      disconnect: () => this.#close(),
      getPrimaryService: async (uuid) => {
        if (uuid !== 0xfff0) throw new Error('No such service');
        return { getCharacteristic: async () => this.channel };
      },
    };
  }

  // What the browser's device chooser would return.
  get bluetooth() {
    return { requestDevice: async () => this };
  }

  // Turns a face for real; `after` is the cube's own milliseconds since the previous turn.
  // A dropped turn changes the cube but its packet never arrives.
  // Joined turns, [[move, after], …], are made before the packet leaves, as in a fast slice turn. They get
  // no packets of their own: this one lists them among the past turns and knows if they solved the cube,
  // but its stickers are still those before them.
  async turn(move, { after = 100, dropped = false, joined = [] } = {}) {
    const own = this.#make(move, after);
    for (const [next, gap] of joined) this.#make(next, gap);
    if (dropped) return;
    const others = this.#past.filter((made) => made !== own).slice(-11);
    const history = others.flatMap(({ at, code }) => [...at, code]);
    const padding = Array(55 - history.length).fill(0xff);
    const solved = this.state === SOLVED ? 1 : 0;
    await this.#send([3, ...own.at, ...stickers(own.state), own.code, BATTERY, ...padding, ...history, solved]);
  }

  #make(move, after) {
    const [{ face, n }] = parseMoves(move);
    this.state = turn(this.state, face, n);
    this.#clock += after * TICKS;
    const made = { at: time(this.#clock), code: 2 * FACES.indexOf(face) + (n === 3 ? 1 : 2), state: this.state };
    this.#past = [...this.#past, made].slice(-12);
    return made;
  }

  #report(opcode) {
    return this.#send([opcode, ...time(this.#clock + 1), ...stickers(this.state), 0, BATTERY]);
  }

  #send(body) {
    return (this.#sending = this.#sending.then(async () => {
      const bytes = await eachBlock(wrap(body), encryptBlock);
      if (!this.gatt.connected || !this.#greeted) return;
      this.channel.value = new DataView(bytes.buffer);
      this.channel.dispatchEvent(new Event('characteristicvaluechanged'));
    }));
  }

  async #receive(encrypted) {
    const body = unwrap(await eachBlock(encrypted, decryptBlock));
    if (!body) return;
    if (body.length === 17) {
      if (String(body.slice(11).reverse()) !== String(this.mac)) return; // a greeting for another cube
      this.#greeted = true;
      await this.#report(2);
    } else if (!this.#greeted) {
      return;
    } else if (String(body) === '5,5,5,5,5') {
      await this.#report(5);
    } else if (body[0] === 4) {
      this.state = SOLVED;
      await this.#report(4);
    } else {
      this.acknowledged++;
    }
  }

  #drop() {
    if (!this.gatt.connected) return;
    this.gatt.connected = false;
    this.#greeted = false;
    this.dispatchEvent(new Event('gattserverdisconnected'));
  }

  #close() {
    if (!this.gatt.connected) return;
    this.#drop();
    this.#dying = [];
    setTimeout(() => {
      for (const fail of this.#dying) fail(new DOMException('GATT operation failed for unknown reason.', 'NotSupportedError'));
      this.#dying = null;
      setTimeout(() => this.#drop());
    }, CLOSING);
  }
}
