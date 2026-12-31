/** All sound is synthesised, so there are no files to load or license. */
export function createSound(isOn) {
  let ctx = null;
  let noise = null;
  const wake = () => {
    if (!isOn()) return null;
    try {
      ctx ??= new AudioContext();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {}); // sound is optional; the game is not
    } catch {
      return null;
    }
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return ctx;
  };
  const tone = (freq, { at = 0, len = 0.12, gain = 0.15, pan = 0, type = 'triangle', to = freq } = {}) => {
    const c = wake();
    if (!c) return;
    const t = c.currentTime + at;
    const o = c.createOscillator();
    const g = c.createGain();
    const p = c.createStereoPanner();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    p.pan.value = pan;
    o.connect(g).connect(p).connect(c.destination);
    o.start(t);
    o.stop(t + len + 0.02);
  };
  const scratch = (freq, { at = 0, len = 0.1, gain = 0.1, pan = 0, q = 6 } = {}) => {
    const c = wake();
    if (!c) return;
    const t = c.currentTime + at;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    const p = c.createStereoPanner();
    s.buffer = noise;
    f.type = 'bandpass';
    f.frequency.value = freq;
    f.Q.value = q;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    p.pan.value = pan;
    s.connect(f).connect(g).connect(p).connect(c.destination);
    s.start(t, Math.random() * 0.5, len + 0.02);
  };
  const PAN = [-0.8, 0, 0.8];
  const VOICE = [262, 330, 392]; // A, B and C each have a note and a side, so you can play by ear
  return {
    wake,
    callout(site, kind) {
      const pan = PAN[site];
      const f = VOICE[site];
      if (kind === 'see') {
        tone(f * 2, { len: 0.11, gain: 0.2, pan, type: 'square' });
        tone(f * 2, { at: 0.12, len: 0.16, gain: 0.2, pan, type: 'square' });
      } else if (kind === 'hear') tone(f * 1.5, { len: 0.12, gain: 0.13, pan });
      else tone(f, { len: 0.16, gain: 0.07, pan, type: 'sine', to: f * 1.2 });
      scratch(2600, { len: 0.09, gain: 0.05, pan });
    },
    call: () => scratch(1800, { len: 0.16, gain: 0.3, q: 2 }),
    wipe: () => scratch(700, { len: 0.34, gain: 0.22, q: 0.8 }),
    good(points) {
      const lift = 1 + (points - 400) / 1800;
      [392, 494, 587].forEach((f, i) => tone(f * lift, { at: 0.1 + i * 0.075, len: 0.22, gain: 0.15 }));
    },
    bad: () => tone(196, { at: 0.08, len: 0.4, gain: 0.2, type: 'sawtooth', to: 92 }),
    heart: () => {
      tone(72, { len: 0.14, gain: 0.4, type: 'sine', to: 48 });
      tone(66, { at: 0.17, len: 0.16, gain: 0.3, type: 'sine', to: 44 });
    },
    over: () => [330, 392, 494, 659].forEach((f, i) => tone(f, { at: i * 0.11, len: 0.35, gain: 0.14 })),
    key: () => scratch(3200, { len: 0.05, gain: 0.09 }),
  };
}
