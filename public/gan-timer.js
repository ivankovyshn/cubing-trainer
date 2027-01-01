// Connects a GAN Smart Timer. Protocol: https://github.com/afedotov/gan-web-bluetooth (MIT).

const SERVICE = '0000fff0-0000-1000-8000-00805f9b34fb';
const STATE = '0000fff5-0000-1000-8000-00805f9b34fb';
const EVENTS = { 1: 'set', 2: 'off', 3: 'running', 4: 'stopped', 5: 'reset', 6: 'on' };

// CRC-16/CCIT-FALSE
function checksum(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1;
  }
  return crc & 0xffff;
}

// { event, time } from a packet, time in milliseconds and only when the timer has stopped.
export function readPacket(data) {
  const { byteLength: length } = data;
  if (length < 6 || data.getUint8(0) !== 0xfe) return null;
  const bytes = new Uint8Array(data.buffer, data.byteOffset + 2, length - 4);
  if (data.getUint16(length - 2, true) !== checksum(bytes)) return null;
  const event = EVENTS[data.getUint8(3)];
  if (event !== 'stopped') return { event };
  return { event, time: 60000 * data.getUint8(4) + 1000 * data.getUint8(5) + data.getUint16(6, true) };
}

export async function linkTimer({ device, onEvent, onLost }) {
  device ??= await navigator.bluetooth.requestDevice({
    filters: ['GAN', 'Gan', 'gan'].map((namePrefix) => ({ namePrefix })),
    optionalServices: [SERVICE],
  });
  const server = await device.gatt.connect();
  const service = await server.getPrimaryService(SERVICE);
  const state = await service.getCharacteristic(STATE);
  state.addEventListener('characteristicvaluechanged', () => {
    const packet = readPacket(state.value);
    if (packet?.event) onEvent(packet);
  });
  device.addEventListener('gattserverdisconnected', onLost, { once: true });
  await state.startNotifications();
  return { device, name: device.name };
}
