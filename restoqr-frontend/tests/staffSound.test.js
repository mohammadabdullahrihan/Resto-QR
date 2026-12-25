import { contexts, frequencies, installFakeAudio, played } from './helpers/fakeAudio.js';

// The sound module keeps its AudioContext and the remembered flags at module level, so every test loads a fresh copy.
async function load() {
  vi.resetModules();
  return import('../src/lib/staffSound.js');
}

beforeEach(() => {
  localStorage.clear();
  installFakeAudio();
});
afterEach(() => {
  delete window.AudioContext;
});

const NONE = { waiter: false, kitchen: false, cashier: false };
const span = (tone) => Math.max(...tone.notes.map((n) => n.at + n.len));

describe('tones', () => {
  test('each role has its own named tone, and the three can be told apart', async () => {
    const { TONES, ROLE_TONE, SOUND_ROLES } = await load();
    expect(SOUND_ROLES).toEqual(['waiter', 'kitchen', 'cashier']);
    expect(ROLE_TONE).toEqual({ waiter: 'waiterNew', kitchen: 'kitchenNew', cashier: 'cashierBill' });
    expect(Object.keys(TONES).sort()).toEqual(['cashierBill', 'kitchenNew', 'waiterNew']);
    const shapes = Object.values(TONES).map((t) => JSON.stringify([t.type, t.notes.map((n) => n.freq)]));
    expect(new Set(shapes).size).toBe(3);
  });

  test('the kitchen tone is shorter than the waiter chime; the waiter chime rises, the cashier\'s falls', async () => {
    const { TONES } = await load();
    expect(span(TONES.kitchenNew)).toBeLessThan(span(TONES.waiterNew));
    expect(TONES.waiterNew.notes.map((n) => n.freq)).toEqual([880, 1175, 880, 1175]);
    expect(TONES.waiterNew.notes[0].freq).toBeLessThan(TONES.waiterNew.notes[1].freq);
    expect(TONES.cashierBill.notes[0].freq).toBeGreaterThan(TONES.cashierBill.notes[1].freq);
  });

  test('every tone can be heard on a small speaker: near full level, no note under 700 Hz, over half a second, no overlapping notes', async () => {
    const { TONES } = await load();
    for (const [name, tone] of Object.entries(TONES)) {
      expect(tone.peak, name).toBeGreaterThanOrEqual(0.7);
      expect(tone.peak, name).toBeLessThanOrEqual(1);
      expect(span(tone), name).toBeGreaterThan(0.5);
      expect(Math.min(...tone.notes.map((n) => n.freq)), name).toBeGreaterThanOrEqual(700);
      tone.notes.forEach((n, i) => {
        if (i) expect(n.at, name).toBeGreaterThanOrEqual(tone.notes[i - 1].at + tone.notes[i - 1].len);
      });
    }
  });

  test('playTone plays exactly the notes of that tone; unknown names and a locked context play nothing', async () => {
    const { playTone, useStaffSound } = await load();
    expect(playTone('kitchenNew')).toBe(false); // no audio context yet
    await useStaffSound.getState().enable('kitchen');
    played.length = 0;
    expect(playTone('nope')).toBe(false);
    expect(played).toHaveLength(0);
    expect(playTone('cashierBill')).toBe(true);
    expect(frequencies()).toEqual([1047, 784, 1047, 784]);
    expect(played.every((p) => p.stopAt > p.startAt)).toBe(true);
  });
});

describe('per-role flag and unlock', () => {
  test('enable() remembers only that role, unlocks audio and plays that role\'s tone as feedback', async () => {
    const { useStaffSound } = await load();
    await expect(useStaffSound.getState().enable('kitchen')).resolves.toBe(true);
    expect(localStorage.getItem('kitchen.sound')).toBe('1');
    expect(localStorage.getItem('waiter.sound')).toBeNull();
    expect(localStorage.getItem('cashier.sound')).toBeNull();
    expect(useStaffSound.getState().prefs).toEqual({ ...NONE, kitchen: true });
    expect(useStaffSound.getState().unlocked).toBe(true);
    expect(frequencies()).toEqual([784, 784, 784]);
  });

  test('flags are read from localStorage at load, including the waiter key the app already used', async () => {
    localStorage.setItem('waiter.sound', '1');
    localStorage.setItem('cashier.sound', '1');
    const { useStaffSound } = await load();
    expect(useStaffSound.getState().prefs).toEqual({ waiter: true, kitchen: false, cashier: true });
    expect(useStaffSound.getState().unlocked).toBe(false); // remembered is not unlocked: that needs a gesture
  });

  test('notify plays the role\'s own tone only when that role is on and audio is unlocked', async () => {
    const { useStaffSound } = await load();
    const { enable, notify } = useStaffSound.getState();
    notify('kitchen');
    expect(played).toHaveLength(0); // off

    await enable('kitchen');
    played.length = 0;
    notify('waiter');
    notify('cashier');
    expect(played).toHaveLength(0); // other roles stay off even though audio is unlocked
    notify('kitchen');
    expect(frequencies()).toEqual([784, 784, 784]);
  });

  test('disable() is remembered and silences that role at once', async () => {
    const { useStaffSound } = await load();
    await useStaffSound.getState().enable('waiter');
    useStaffSound.getState().disable('waiter');
    expect(localStorage.getItem('waiter.sound')).toBe('0');
    played.length = 0;
    useStaffSound.getState().notify('waiter');
    expect(played).toHaveLength(0);
  });

  test('a remembered choice stays silent after a reload until the first gesture unlocks audio', async () => {
    localStorage.setItem('cashier.sound', '1');
    const { useStaffSound } = await load();
    useStaffSound.getState().notify('cashier');
    expect(played).toHaveLength(0);
    expect(contexts.created).toBe(0); // nothing touches audio before a gesture
    await useStaffSound.getState().unlockOnGesture();
    expect(useStaffSound.getState().unlocked).toBe(true);
    useStaffSound.getState().notify('cashier');
    expect(frequencies()).toEqual([1047, 784, 1047, 784]);
  });

  test('unlockOnGesture does nothing when no role asked for sound', async () => {
    const { useStaffSound } = await load();
    await useStaffSound.getState().unlockOnGesture();
    expect(contexts.created).toBe(0);
    expect(useStaffSound.getState().unlocked).toBe(false);
  });

  test('all roles share one AudioContext', async () => {
    const { useStaffSound } = await load();
    await useStaffSound.getState().enable('waiter');
    await useStaffSound.getState().enable('kitchen');
    await useStaffSound.getState().enable('cashier');
    expect(contexts.created).toBe(1);
  });

  test('no Web Audio support: enable() resolves false, nothing throws, notify stays silent', async () => {
    delete window.AudioContext;
    const { useStaffSound } = await load();
    await expect(useStaffSound.getState().enable('waiter')).resolves.toBe(false);
    expect(useStaffSound.getState().unlocked).toBe(false);
    expect(() => useStaffSound.getState().notify('waiter')).not.toThrow();
  });

  test('when localStorage is unavailable the choice just is not remembered', async () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    try {
      const { useStaffSound } = await load();
      await expect(useStaffSound.getState().enable('kitchen')).resolves.toBe(true);
      expect(useStaffSound.getState().prefs.kitchen).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
