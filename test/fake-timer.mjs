// A GAN Smart Timer made of software: the same service and the same packets.

function checksum(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return crc & 0xffff;
}

export function packet(state, time = 0) {
  const body = [0x01, state];
  if (state === 4) body.push(Math.floor(time / 60000), Math.floor((time % 60000) / 1000), (time % 1000) & 0xff, (time % 1000) >> 8);
  const crc = checksum(body);
  const bytes = Uint8Array.from([0xfe, body.length + 2, ...body, crc & 0xff, crc >> 8]);
  return new DataView(bytes.buffer);
}

export class FakeTimer extends EventTarget {
  name = 'GAN Timer Test';

  constructor() {
    super();
    this.state = Object.assign(new EventTarget(), { startNotifications: async () => this.state });
    this.gatt = {
      connected: false,
      connect: async () => ((this.gatt.connected = true), this.gatt),
      disconnect: () => {
        this.gatt.connected = false;
        this.dispatchEvent(new Event('gattserverdisconnected'));
      },
      getPrimaryService: async (uuid) => {
        if (!uuid.startsWith('0000fff0')) throw new Error('No such service');
        return { getCharacteristic: async () => this.state };
      },
    };
  }

  get bluetooth() {
    return { requestDevice: async () => this };
  }

  send(state, time) {
    this.state.value = packet(state, time);
    this.state.dispatchEvent(new Event('characteristicvaluechanged'));
  }

  async solve(time) {
    for (const state of [6, 1, 3]) this.send(state);
    await Promise.resolve();
    this.send(4, time);
    this.send(7);
  }
}
