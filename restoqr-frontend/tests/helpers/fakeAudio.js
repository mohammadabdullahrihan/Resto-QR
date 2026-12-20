// A stand-in for the Web Audio API that records what would have been played. The sound module keeps ONE AudioContext
// for the whole page, so the recorder is shared state (a module-level list), not per instance.
export const played = []; // one entry per oscillator started: { type, freq, startAt, stopAt }
export const contexts = { created: 0 };

export class FakeAudioContext {
  constructor() {
    contexts.created += 1;
    this.state = 'suspended';
    this.currentTime = 0;
    this.destination = {};
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  createOscillator() {
    const osc = {
      type: '',
      frequency: { value: 0 },
      connect() {},
      start(at) {
        played.push({ type: osc.type, freq: osc.frequency.value, startAt: at, stopAt: null, osc });
      },
      stop(at) {
        const row = played.find((p) => p.osc === osc);
        if (row) row.stopAt = at;
      },
    };
    return osc;
  }
  createGain() {
    return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} };
  }
}

/** Install the fake and forget what was played so far. */
export function installFakeAudio() {
  played.length = 0;
  contexts.created = 0;
  window.AudioContext = FakeAudioContext;
}

/** The frequencies played so far, in order (identifies the tone). */
export const frequencies = () => played.map((p) => p.freq);
