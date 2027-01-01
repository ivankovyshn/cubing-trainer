// Connects a physical smart cube to the recorder.

import { connectSmartCube } from './vendor/btcube-web.js';

// Lost moves are replayed by the library within a second, and only then is the cube's own
// report of its state worth comparing with the tracked one.
const SETTLE = 1200;

// A QiYi cube stays silent until it is greeted by its own address. Its name ends with the last
// two bytes of that address, and the fourth byte is one of these.
const QIYI_FOURTH = ['01', '00'];
// A Mac needs up to a quarter of a second to really close a connection. A new one started before
// that dies together with the old one.
const CLOSING = 1000;

// Bluefy is the browser that has Bluetooth on an iPhone and an iPad. It finds nothing when a search names services
// besides names, and the search of the library does: https://github.com/cs0x7f/cstimer/commit/c70eca2
// So there the page looks for a QiYi cube itself.
const inBluefy = () => /Bluefy/i.test(navigator.userAgent);
const findQiyi = () => navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'QY-QYSC' }], optionalServices: [0xfff0] });

function qiyiAddresses(name) {
  const [, fifth, sixth] = /^QY-QYSC-S-([0-9A-F]{2})([0-9A-F]{2})\s*$/i.exec(name) ?? [];
  return fifth ? QIYI_FOURTH.map((fourth) => `CC:A3:00:${fourth}:${fifth}:${sixth}`) : [];
}

export async function linkCube(recorder, { device, savedAddress, askAddress, onChange, onInfo, onLost, onLog }) {
  let untried = [];
  const cube = await connectSmartCube({
    device: device ?? (inBluefy() ? await findQiyi() : undefined),
    getSavedMacAddress: async (chosen) => {
      untried = qiyiAddresses(chosen.name ?? '');
      const address = (await savedAddress(chosen)) ?? untried.shift();
      onLog(`${chosen.name}: address ${address ?? 'unknown'}`);
      return address;
    },
    // The library comes here right after a failed attempt, or when it has found no address at all.
    requestMacAddress: async (chosen) => {
      if (!untried.length) return askAddress(chosen);
      await new Promise((resolve) => setTimeout(resolve, CLOSING));
      const address = untried.shift();
      onLog(`no answer, address ${address}`);
      return address;
    },
    onProgress: onLog,
  });

  let started = false;
  let trustNext = false;
  let latest; // last state reported by the library
  let adopted; // number of the turn whose state was taken from the cube; late turns up to it are already in
  let settle = null; // runs only while the tracked state and the reported one disagree

  // Turns made almost at once share one packet from a QiYi cube. The stickers in it are those before
  // the later turns, and the library reads these turns once more from the next packet.
  const qiyi = cube.protocol === 'qiyi';
  const recent = []; // cube times of its last turns

  const agree = () => {
    clearTimeout(settle);
    settle = null;
  };
  const takeCubeState = () => {
    agree();
    if (!recorder.check(latest.facelets)) return;
    adopted = latest.step;
    onChange();
  };
  // Turn numbers go round from 255 to 0.
  const alreadyCounted = (step) => adopted !== undefined && step !== undefined && (adopted - step + 256) % 256 < 128;

  cube.events.state.subscribe((event) => {
    // The library asks a QiYi cube for a fresh report in every pause, and only that one is up to date.
    if (qiyi && started && event.type === 'state') return;
    latest = event;
    if (!started) {
      started = true;
      recorder.connect(event.facelets);
      onChange();
    } else if (trustNext) {
      trustNext = false;
      takeCubeState();
    } else if (event.facelets === recorder.state) {
      agree();
    } else {
      settle ??= setTimeout(takeCubeState, SETTLE);
    }
  });
  cube.events.moves.subscribe(({ move, step, cubeTimestamp, localTimestamp, recovered }) => {
    if (recovered && alreadyCounted(step)) return;
    if (qiyi) {
      if (recent.includes(cubeTimestamp)) return;
      recent.push(cubeTimestamp);
      if (recent.length > 20) recent.shift();
      agree(); // a report from before this turn no longer matters
    }
    if (!recovered) adopted = undefined; // late turns always come before the next live one
    recorder.turn({ move, cube: cubeTimestamp, local: localTimestamp, recovered });
    if (latest.facelets === recorder.state) agree();
    onChange();
  });
  cube.events.info.subscribe(onInfo);
  cube.events.diagnostics?.subscribe((event) => onLog(event.message));
  cube.events.connection.subscribe(({ type }) => {
    if (type !== 'disconnected') return;
    agree();
    onLost(recorder.disconnect());
  });

  return {
    device: cube.device,
    name: cube.device.name,
    address: cube.macAddress,
    protocol: cube.protocol,
    refresh: () => cube.commands.freshState(),
    // Tells the cube that it is physically solved right now.
    markSolved: () => {
      trustNext = true;
      return cube.commands.sync();
    },
  };
}
