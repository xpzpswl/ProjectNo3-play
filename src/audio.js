// 효과음(Web Audio로 합성, 파일 없음) + 진동.
// 모바일 브라우저는 첫 터치 전까지 소리를 막으므로 unlock()을 터치/키 입력에서 호출한다.

export function createAudio(settings) {
  let ctx = null, master = null, noiseBuf = null;

  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.7;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp); comp.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  function unlock() { init(); if (ctx && ctx.state !== 'running') ctx.resume(); }

  // ---- 기본 소리 조각 ----
  function tone(freq, dur, { type = 'sine', vol = 0.3, at = 0, to = null, attack = 0.002 } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, { vol = 0.3, at = 0, type = 'bandpass', freq = 1000, to = null, q = 1, attack = 0.002 } = {}) {
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  const SFX = {
    // 패링: 날카로운 금속 '챙' + 긴 울림
    parry() {
      noise(0.06, { vol: 0.9, type: 'highpass', freq: 3000 });
      for (const [f, v, d] of [[1320, 0.32, 0.9], [1975, 0.22, 0.7], [2793, 0.16, 0.5], [3960, 0.1, 0.35], [5230, 0.06, 0.25]]) tone(f, d, { type: 'sine', vol: v });
      tone(2640, 0.4, { type: 'triangle', vol: 0.08, at: 0.012 });
      tone(160, 0.18, { type: 'sine', vol: 0.5, to: 70 });
    },
    block() {
      noise(0.12, { vol: 0.6, freq: 900, q: 2 });
      tone(420, 0.2, { type: 'triangle', vol: 0.15 });
      tone(110, 0.15, { vol: 0.5, to: 60 });
    },
    hit({ weak, kind, combo } = {}) {
      if (weak) { // 갑옷에 막힌 얕은 타격
        noise(0.07, { vol: 0.3, freq: 1800, q: 3 });
        tone(520, 0.08, { type: 'triangle', vol: 0.1 });
        return;
      }
      const big = kind === 'counter' || combo === 2;
      noise(big ? 0.2 : 0.14, { vol: big ? 0.7 : 0.5, type: 'lowpass', freq: 5000, to: 600 });
      tone(big ? 110 : 140, big ? 0.2 : 0.12, { vol: big ? 0.6 : 0.45, to: 50 });
      if (kind === 'counter') for (const [f, v] of [[1760, 0.14], [2640, 0.08]]) tone(f, 0.5, { vol: v });
    },
    // 보스가 내 공격을 튕겨냄: 무겁고 둔한 쇳소리
    clang() {
      noise(0.1, { vol: 0.8, type: 'highpass', freq: 1500 });
      for (const [f, v, d] of [[620, 0.3, 0.5], [932, 0.2, 0.4], [1480, 0.12, 0.3]]) tone(f, d, { type: 'triangle', vol: v });
      tone(120, 0.2, { vol: 0.6, to: 55 });
    },
    pcounter() { noise(0.16, { vol: 0.35, freq: 1500, to: 5000, q: 2, attack: 0.02 }); },
    lessonDone() { for (const [f, at] of [[880, 0], [1320, 0.1]]) tone(f, 0.6, { vol: 0.1, at }); },
    playerHit() {
      noise(0.2, { vol: 0.7, type: 'lowpass', freq: 2000, to: 200 });
      tone(90, 0.25, { vol: 0.6, to: 40, type: 'triangle' });
    },
    deathblow() {
      noise(0.5, { vol: 0.8, type: 'lowpass', freq: 6000, to: 200 });
      tone(55, 0.9, { vol: 0.8, to: 30 });
      for (const [f, v] of [[880, 0.2], [1320, 0.15], [1760, 0.1]]) tone(f, 1.2, { vol: v, at: 0.03 });
    },
    stagger() {
      tone(220, 0.6, { type: 'triangle', vol: 0.25, to: 110 });
      noise(0.3, { vol: 0.3, freq: 400, q: 1 });
    },
    warn() {
      tone(98, 0.9, { type: 'sawtooth', vol: 0.12, attack: 0.05 });
      tone(103, 0.9, { type: 'sawtooth', vol: 0.12, attack: 0.05 });
      tone(196, 0.5, { type: 'sine', vol: 0.15, attack: 0.02 });
    },
    swing({ pose }) {
      const heavy = pose === 'smash';
      noise(heavy ? 0.35 : 0.25, { vol: heavy ? 0.5 : 0.35, freq: 300, to: 1800, q: 1.5, attack: 0.08 });
    },
    shockwave() {
      tone(48, 0.7, { vol: 0.9, to: 28 });
      noise(0.6, { vol: 0.7, type: 'lowpass', freq: 900, to: 80 });
    },
    pswing() { noise(0.12, { vol: 0.22, freq: 900, to: 3000, q: 2, attack: 0.03 }); },
    roll() { noise(0.22, { vol: 0.15, type: 'lowpass', freq: 600, to: 200, attack: 0.04 }); },
    heal() { for (const [f, at] of [[660, 0], [990, 0.08], [1320, 0.16]]) tone(f, 0.5, { vol: 0.12, at }); },
    noFlask() { tone(180, 0.12, { type: 'square', vol: 0.06 }); },
    playerDead() { tone(220, 1.4, { type: 'triangle', vol: 0.2, to: 55 }); },
    bossDead() { tone(70, 2, { vol: 0.6, to: 30 }); noise(1.2, { vol: 0.4, type: 'lowpass', freq: 400, to: 60 }); },
  };

  const VIBE = { parry: 35, clang: 30, block: 15, playerHit: 70, deathblow: [50, 40, 120], stagger: 40, shockwave: 50 };

  function play(events) {
    for (const e of events) {
      if (settings.sound && ctx && ctx.state === 'running' && SFX[e.type]) SFX[e.type](e);
      if (settings.vibrate && VIBE[e.type] && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(VIBE[e.type]);
    }
  }
  return { unlock, play, get state() { return ctx ? ctx.state : 'none'; }, names: Object.keys(SFX) };
}
