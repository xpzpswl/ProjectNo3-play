// 화면 그리기. 이미지 에셋이 있으면 쓰고, 없으면 도형 실루엣으로 그린다.
import { bossHitPhase, playerInvincible } from './game.js';
import { buttonLayout } from './input.js';

const C = {
  ink: '#0a0e15', rim: '#334155', sky1: '#5d7896', sky2: '#2c3a4d', mist: 'rgba(170,190,215,',
  moon: '#dfe3e6', ivory: '#ece3cf', ember: '#ff7a2f', gold: '#f2b33d', red: '#ff3b3b',
  hp: '#b3262b', posture: '#d08a2c', bone: '#d9d2c3',
};

export function createRenderer(ctx, assets, anim = {}) {
  return { ctx, assets, anim, blockT: 0, tr: { player: {}, boss: {} }, fx: [], shake: 0, vignette: 0, flash: 0, parryGlow: 0, camX: null, time: 0, bossFlash: 0, playerFlash: 0, zoom: 0, zx: 0, zy: 0 };
}

// 장면이 바뀌면(재도전) 렌더 전용 상태도 초기화
export function resetFx(r) {
  r.fx = []; r.shake = 0; r.vignette = 0; r.flash = 0; r.parryGlow = 0; r.camX = null; r.bossFlash = 0; r.playerFlash = 0; r.zoom = 0; r.blockT = 0; r.tr = { player: {}, boss: {} };
}

const rand = (a, b) => a + Math.random() * (b - a);

// 그려진 효과 시트 한 번 재생. size = 한 칸의 화면 너비(논리 px)
function sheetFx(r, sheet, frames, x, y, size, life, flip) {
  if (!r.assets.frames[`${sheet}:${frames[0]}`]) return false;
  r.fx.push({ kind: 'sheet', sheet, frames, x, y, size, life, max: life, flip });
  return true;
}

export function pushEvents(r, s, events) {
  const G = s.data.arena.groundY;
  for (const e of events) {
    const y = G + e.y;
    // 그려진 효과가 있으면 그것만 쓴다 (코드 도형 입자는 그림이 없을 때만)
    if (e.type === 'parry' && sheetFx(r, 'fx_parry', [0, 1, 1, 2, 3, 4, 5], e.x + (e.dir ? -e.dir * 14 : 0), y - 6, 250, 24, e.dir > 0)) {
      r.shake = Math.max(r.shake, 7); r.parryGlow = 20; r.flash = Math.max(r.flash, 0.28);
      r.zoom = 0.07; r.zx = e.x; r.zy = y;
    } else if (e.type === 'block' && sheetFx(r, 'fx_clang', [0, 1, 2], e.x, y, 200, 10, e.dir > 0)) {
      r.shake = Math.max(r.shake, 3); r.blockT = 9;
    } else if (e.type === 'clang' && sheetFx(r, 'fx_clang', [3, 4, 4, 5], e.x, y, 330, 14, e.dir < 0)) {
      r.shake = Math.max(r.shake, 6);
    } else if (e.type === 'hit' && e.weak && sheetFx(r, 'fx_clang', [0, 1, 2], e.x, y, 170, 9, e.dir < 0)) {
      r.shake = Math.max(r.shake, 1.5);
    } else if (e.type === 'hit' && !e.weak && sheetFx(r, 'fx_hit', [0, 1, 2, 3, 4, 5], e.x, y, e.kind === 'counter' ? 380 : e.combo === 2 ? 320 : 250, 15, e.dir < 0)) {
      r.bossFlash = 6;
      if (e.kind === 'counter') { r.shake = Math.max(r.shake, 6); r.zoom = Math.max(r.zoom, 0.05); r.zx = e.x; r.zy = y; r.flash = Math.max(r.flash, 0.15); }
      else r.shake = Math.max(r.shake, e.combo === 2 ? 4 : 2);
    } else if (e.type === 'playerHit' && sheetFx(r, 'fx_hit', [0, 1, 2, 3, 4], e.x, y, 220, 12, e.dir > 0)) {
      r.vignette = 1; r.shake = Math.max(r.shake, 7); r.playerFlash = 10;
    } else if (e.type === 'parry') {
      r.fx.push({ kind: 'burst', x: e.x, y, life: 20, max: 20, size: 110, color: '#fffaf0' });
      r.fx.push({ kind: 'ring', x: e.x, y, life: 16, max: 16, size: 90, color: '#fff3c4' });
      r.fx.push({ kind: 'streak', x: e.x, y, life: 12, max: 12, color: '#ffffff' });
      // 불꽃은 공격이 온 방향(보스 쪽)으로 부채꼴로 튄다
      const back = e.dir ? -e.dir : 1;
      for (let i = 0; i < 26; i++) {
        const a = (back > 0 ? 0 : Math.PI) + rand(-1.1, 1.1) * (back > 0 ? 1 : -1) - 0.4, v = rand(4, 13);
        r.fx.push({ kind: 'shard', x: e.x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 2, life: rand(14, 30), max: 30, color: i % 3 ? C.gold : '#fff' });
      }
      r.shake = Math.max(r.shake, 7); r.parryGlow = 20; r.flash = Math.max(r.flash, 0.28);
      r.zoom = 0.07; r.zx = e.x; r.zy = y;
    } else if (e.type === 'block') {
      for (let i = 0; i < 8; i++) {
        const a = rand(0, Math.PI * 2), v = rand(2, 5);
        r.fx.push({ kind: 'shard', x: e.x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(8, 14), max: 14, color: '#9fb3c8' });
      }
      r.shake = Math.max(r.shake, 3);
    } else if (e.type === 'hit') {
      r.bossFlash = e.weak ? 2 : 6;
      r.fx.push({ kind: 'slash', x: e.x, y, life: 10, max: 10, ang: rand(-0.6, -0.2), color: '#e8e2d6' });
      for (let i = 0; i < 6; i++) r.fx.push({ kind: 'shard', x: e.x, y, vx: rand(-4, 4), vy: rand(-5, 1), life: rand(10, 18), max: 18, color: '#7a1b1f' });
      r.shake = Math.max(r.shake, 2);
    } else if (e.type === 'playerHit') {
      r.vignette = 1; r.shake = Math.max(r.shake, 7); r.playerFlash = 10;
      for (let i = 0; i < 8; i++) r.fx.push({ kind: 'shard', x: e.x, y, vx: rand(-5, 5), vy: rand(-6, 0), life: rand(12, 20), max: 20, color: '#a51d22' });
    } else if (e.type === 'deathblow') {
      r.fx.push({ kind: 'burst', x: e.x, y, life: 30, max: 30, size: 160, color: '#ffe39a' });
      r.fx.push({ kind: 'slash', x: e.x, y, life: 20, max: 20, ang: -0.35, color: C.gold, big: true });
      for (let i = 0; i < 30; i++) {
        const a = rand(0, Math.PI * 2), v = rand(4, 12);
        r.fx.push({ kind: 'shard', x: e.x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(20, 40), max: 40, color: i % 2 ? C.gold : '#fff' });
      }
      r.shake = 12; r.flash = 1; r.zoom = 0.12; r.zx = e.x; r.zy = y; r.bossFlash = 10;
    } else if (e.type === 'stagger') {
      r.fx.push({ kind: 'ring', x: e.x, y, life: 24, max: 24, size: 120, color: C.gold });
      r.shake = Math.max(r.shake, 6);
    } else if (e.type === 'heal') {
      for (let i = 0; i < 14; i++) r.fx.push({ kind: 'mote', x: e.x + rand(-14, 14), y: y + rand(-10, 30), vx: 0, vy: rand(-1.6, -0.6), life: rand(25, 45), max: 45, color: '#ffcf7a' });
    } else if (e.type === 'dodge') {
      // 회피 성공 잔상은 캐릭터 그리기에서 처리
    } else if (e.type === 'shockwave') {
      r.fx.push({ kind: 'wave', x: e.x, y: G, dir: e.dir, reach: e.reach, life: 18, max: 18 });
      for (let i = 0; i < 18; i++) r.fx.push({ kind: 'shard', x: e.x + e.dir * rand(0, e.reach), y: G - 2, vx: e.dir * rand(0, 2), vy: rand(-6, -2), life: rand(14, 24), max: 24, color: '#5b6677' });
      r.shake = Math.max(r.shake, 9);
    } else if (e.type === 'bossDead') {
      r.flash = 0.8; r.shake = 10;
    }
  }
}

// ---------------- 메인 그리기 ----------------
export function render(r, s, view, ui) {
  const g = r.ctx;
  r.time++;
  const { w, h } = view;
  const A = s.data.arena;
  // 카메라: 두 캐릭터의 중간, 경기장 밖은 안 보이게
  const target = (s.player.x * 0.6 + s.boss.x * 0.4) - w / 2;
  const camT = Math.max(0, Math.min(A.width - w, target));
  r.camX = r.camX === null ? camT : r.camX + (camT - r.camX) * 0.12;
  if (A.width <= w) r.camX = (A.width - w) / 2;
  const sx = r.shake > 0.3 ? rand(-r.shake, r.shake) : 0, sy = r.shake > 0.3 ? rand(-r.shake, r.shake) * 0.6 : 0;

  g.save();
  g.setTransform(view.scale * view.dpr, 0, 0, view.scale * view.dpr, 0, 0);
  drawBackground(r, g, w, h, r.camX, A);
  g.save();
  g.translate(-r.camX + sx, sy);
  if (r.zoom > 0.002) { g.translate(r.zx, r.zy); g.scale(1 + r.zoom, 1 + r.zoom); g.translate(-r.zx, -r.zy); }
  drawBridge(r, g, A, h);
  if (ui.settings.hitbox) drawHitboxes(g, s);
  drawBoss(r, g, s);
  drawPlayer(r, g, s);
  drawWarnings(r, g, s);
  drawFx(r, g);
  g.restore();
  drawMist(g, w, h, r.time);
  if (s.timeScale < 1) { // 느린 시간: 주변을 어둡게
    const grd = g.createRadialGradient(w / 2, h / 2, h * 0.25, w / 2, h / 2, h * 0.95);
    grd.addColorStop(0, 'rgba(4,6,12,0)'); grd.addColorStop(1, 'rgba(4,6,12,0.7)');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  }
  drawHud(r, g, s, w);
  drawControls(r, g, s, view, ui);
  if (r.vignette > 0.01) {
    const grd = g.createRadialGradient(w / 2, h / 2, h * 0.3, w / 2, h / 2, h * 0.9);
    grd.addColorStop(0, 'rgba(120,0,0,0)'); grd.addColorStop(1, `rgba(150,0,0,${0.55 * r.vignette})`);
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
  }
  if (r.flash > 0.01) { g.fillStyle = `rgba(255,240,210,${r.flash * 0.6})`; g.fillRect(0, 0, w, h); }
  drawResult(g, s, w, h);
  g.restore();
}

// ---------------- 배경 ----------------
function drawLayerImage(g, layer, w, h, camX, arenaW) {
  const img = layer.img, iw = img.width, ih = img.height;
  const travel = Math.max(0, arenaW - w) * layer.parallax;
  const sc = Math.max(h / ih, (w + travel) / iw);
  const dw = iw * sc, dh = ih * sc;
  const ox = -camX * layer.parallax;
  g.drawImage(img, ox, h - dh, dw, dh);
}

function drawBackground(r, g, w, h, camX, A) {
  const bg = r.assets.bg;
  if (bg.back) drawLayerImage(g, bg.back, w, h, camX, A.width);
  else {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, C.sky2); grd.addColorStop(0.6, C.sky1); grd.addColorStop(1, '#3d4f66');
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const mx = w * 0.42 - camX * 0.05;
    g.fillStyle = C.moon; g.beginPath(); g.arc(mx, 150, 68, 0, Math.PI * 2); g.fill();
    // 먼 성
    g.fillStyle = '#4a5f7a';
    const cx = w * 0.5 - camX * 0.15;
    g.beginPath(); g.moveTo(cx - 260, 330);
    const spires = [[-200, 250], [-150, 200], [-110, 240], [-60, 150], [-30, 120], [0, 175], [40, 110], [80, 190], [130, 230], [190, 260]];
    for (const [dx, y] of spires) { g.lineTo(cx + dx - 10, y + 30); g.lineTo(cx + dx, y); g.lineTo(cx + dx + 10, y + 30); }
    g.lineTo(cx + 260, 330); g.closePath(); g.fill();
    g.fillStyle = 'rgba(80,100,125,0.8)';
    g.fillRect(0, 300, w, 120);
  }
  if (bg.mid) drawLayerImage(g, bg.mid, w, h, camX, A.width);
  else {
    // 고딕 아치 기둥
    g.fillStyle = '#26323f';
    const step = 210, off = -(camX * 0.45) % step;
    for (let x = off - step; x < w + step; x += step) {
      g.fillRect(x, 60, 26, 360);
      g.beginPath(); g.moveTo(x + 26, 120); g.quadraticCurveTo(x + step / 2 + 13, -10, x + step, 120);
      g.lineTo(x + step, 100); g.quadraticCurveTo(x + step / 2 + 13, -40, x + 26, 100); g.fill();
      g.fillRect(x + 70, 200, 70, 8);
    }
  }
}

function drawBridge(r, g, A, h) {
  const G = A.groundY;
  g.fillStyle = '#161d27';
  g.fillRect(-50, G, A.width + 100, h - G + 50);
  g.fillStyle = '#212b38';
  g.fillRect(-50, G, A.width + 100, 6);
  // 다리 아래 아치 구멍
  g.fillStyle = '#2b3a4c';
  for (let x = 40; x < A.width; x += 220) {
    g.beginPath(); g.moveTo(x, h + 10); g.lineTo(x, G + 110);
    g.quadraticCurveTo(x + 80, G + 30, x + 160, G + 110); g.lineTo(x + 160, h + 10); g.fill();
  }
  // 경기장 끝 화로
  for (const bx of [A.wallMargin + 10, A.width - A.wallMargin - 10]) {
    g.fillStyle = C.ink; g.fillRect(bx - 12, G - 60, 24, 60); g.fillRect(bx - 20, G - 66, 40, 8);
    const f = Math.sin(r.time * 0.3 + bx) * 3;
    g.fillStyle = C.ember;
    g.beginPath(); g.moveTo(bx - 12, G - 66); g.quadraticCurveTo(bx - 8, G - 86 - f, bx, G - 100 - f);
    g.quadraticCurveTo(bx + 8, G - 86 + f, bx + 12, G - 66); g.fill();
    g.fillStyle = '#ffd27a';
    g.beginPath(); g.moveTo(bx - 5, G - 66); g.quadraticCurveTo(bx, G - 80 - f, bx + 5, G - 66); g.fill();
  }
}

function drawMist(g, w, h, t) {
  for (let i = 0; i < 2; i++) {
    const y = 330 + i * 40, a = 0.07 + i * 0.03;
    const grd = g.createLinearGradient(0, y - 40, 0, y + 40);
    grd.addColorStop(0, C.mist + '0)'); grd.addColorStop(0.5, C.mist + a + ')'); grd.addColorStop(1, C.mist + '0)');
    g.fillStyle = grd; g.fillRect(0, y - 40 + Math.sin(t * 0.01 + i) * 4, w, 80);
  }
}

// ---------------- 캐릭터 ----------------
function poseName(s, who) {
  if (who === 'player') {
    const st = s.player.state;
    return 'player_' + ({ walk: 'idle', counter: 'attack', deflected: 'hurt' }[st] || st);
  }
  const b = s.boss;
  if (b.state === 'attack') {
    const ph = bossHitPhase(b);
    return `boss_${ph.hit.pose}${ph.phase === 'windup' ? '_windup' : ''}`;
  }
  if (b.state === 'getup' || b.state === 'parried') return 'boss_stagger';
  if (b.state === 'guard') return 'boss_idle';
  if (b.state === 'walk') return 'boss_idle';
  return 'boss_' + b.state;
}

// ---- 프레임 애니메이션 (data/anim.json) ----
// 한 동작 = [프레임 이름, 길이] 목록. 시간 x에서 "지금 프레임 a, 다음 프레임 b, 넘어가는 정도 k(0~1)"를 돌려준다.
// blend를 준 동작만 프레임 끝에서 다음 프레임과 겹친다(k). 기본은 겹침 없음: 길게 겹치면 슬로모션처럼 보인다.
const fid = (e) => (Array.isArray(e) ? e[0] : e);
const fw = (e) => (Array.isArray(e) ? e[1] : 1);
function track(list, x, loop, blend = 0, maxBlend = 0) {
  const n = list.length;
  let total = 0; for (const e of list) total += fw(e);
  if (loop) x = ((x % total) + total) % total; else x = Math.max(0, Math.min(total - 0.001, x));
  let s0 = 0;
  for (let i = 0; i < n; i++) {
    const d = fw(list[i]);
    if (x < s0 + d || i === n - 1) {
      const nxt = i + 1 < n ? list[i + 1] : loop ? list[0] : null;
      if (!nxt || fid(nxt) === fid(list[i])) return { a: fid(list[i]), b: null, k: 0 };
      const bw = Math.min(d * blend, maxBlend);
      const k = bw > 0 ? Math.max(0, (x - (s0 + d - bw)) / bw) : 0;
      return { a: fid(list[i]), b: fid(nxt), k: Math.min(1, k) };
    }
    s0 += d;
  }
}
function animDef(r, who, name) {
  const set = r.anim[who] || {};
  let a = set[name];
  // 시트가 아직 없는 동작은 fallback 동작으로
  for (let i = 0; a && a.fallback && i < 3; i++) {
    const first = fid((a.frames || a.hold || a.windup || a.startup || [])[0]);
    if (r.assets.frames[first]) break;
    a = set[a.fallback];
  }
  return a || null;
}
// 구간(준비/판정/회수)별 프레임 비중을 실제 길이(게임 프레임)로 펼쳐 한 줄로 만든다
function flatten(a, keys, lens) {
  const out = [];
  keys.forEach((key, i) => {
    const list = a[key], total = list.reduce((t, e) => t + fw(e), 0);
    for (const e of list) out.push([fid(e), fw(e) / total * lens[i]]);
  });
  return out;
}
const looped = (a, s) => track(a.frames.map((e) => [fid(e), fw(e)]), s.frame / a.loop * a.frames.reduce((t, e) => t + fw(e), 0), true, a.blend ?? 0, a.maxBlend ?? 0);
// 길이 dur 동안 frames를 비중대로 한 번 재생
const once = (a, t, dur) => { const total = a.frames.reduce((x, e) => x + fw(e), 0); return track(a.frames.map((e) => [fid(e), fw(e) / total * dur]), t - 1, false, a.blend ?? 0, a.maxBlend ?? 0); };

export function playerAnim(r, s) {
  const p = s.player, P = s.data.player;
  const A = (n) => animDef(r, 'player', n);
  let a;
  switch (p.state) {
    case 'idle': a = A('idle'); return a && looped(a, s);
    case 'walk': a = A('walk'); return a && looped(a, s);
    case 'guard':
      if (r.parryGlow > 2 && (a = A('parry'))) return once(a, 21 - r.parryGlow, 18);
      if (r.blockT > 0 && (a = A('blocked'))) return once(a, 10 - r.blockT, 9);
      a = A('guard'); return a && track(a.hold, p.t - 1, false);
    case 'attack': {
      a = A('attack' + p.combo); const d = P.attacks[p.combo];
      return a && track(flatten(a, ['startup', 'active', 'recovery'], [d.startup, d.active + 3, d.recovery - 3]), p.t - 1, false, a.blend ?? 0, a.maxBlend ?? 0);
    }
    case 'counter': {
      a = A('counter'); const d = P.counter;
      return a && track(flatten(a, ['startup', 'active', 'recovery'], [d.startup, d.active + 2, d.recovery - 2]), p.t - 1, false, a.blend ?? 0, a.maxBlend ?? 0);
    }
    case 'deflected': a = A('deflected'); return a && once(a, p.t, P.deflected.duration);
    case 'hurt': a = A('hurt'); return a && once(a, p.t, P.hurt.duration);
    case 'roll': a = A('roll'); return a && once(a, p.t, P.roll.duration);
  }
  return null;
}

export function bossAnim(r, s) {
  const b = s.boss, B = s.data.boss;
  const A = (n) => animDef(r, 'boss', n);
  let a;
  if (b.state === 'attack') {
    const ph = bossHitPhase(b), h = ph.hit;
    a = A(h.anim || h.pose);
    return a && track(flatten(a, ['windup', 'active', 'recover'], [h.windup, h.active, h.recover]), b.t - 1, false, a.blend ?? 0, a.maxBlend ?? 0);
  }
  switch (b.state) {
    case 'idle': a = A('idle'); return a && looped(a, s);
    case 'walk': a = A('walk'); return a && looped(a, s);
    case 'guard': a = A('guard'); return a && track(a.hold, b.t - 1, false);
    case 'parried': a = A('parried'); return a && once(a, b.t, B.recoilDuration);
  }
  return null;
}

// 동작이 바뀌는 순간(예: 공격 끝 → 대기)도 직전 그림에서 짧게 겹쳐 넘긴다.
// 맞거나 튕기는 반응 동작은 충격이 살도록 바로 바뀐다.
const SNAP = new Set(['hurt', 'deflected', 'parried', 'guard', 'stagger', 'dead', 'roll']);
function bridge(r, s, who, key, state, an) {
  const T = r.tr[who];
  if (T.key !== key) { T.from = SNAP.has(state) ? null : T.last; T.t0 = s.frame; T.key = key; }
  T.last = an.b && an.k > 0.5 ? an.b : an.a;
  // 대기·걷기로 돌아올 때만 2프레임 겹친다. 공격·방어의 시작은 입력 즉시 바뀌어야 한다.
  const k = (s.frame - T.t0 + 1) / 3;
  if ((state === 'idle' || state === 'walk') && T.from && k < 1 && T.from !== an.a) return { a: T.from, b: an.a, k };
  return an;
}

// 두 프레임을 겹쳐 넘기며 그린다. 겹치는 부분은 항상 불투명하게 남아 몸이 비쳐 보이지 않는다.
export function drawAnim(r, g, an, x, y, facing, o = {}, outline = false) {
  const F = r.assets.frames, A = F[an.a], Bf = an.b && F[an.b];
  const parts = Bf && an.k > 0.01 ? [[A, Math.min(1, 2 * (1 - an.k))], [Bf, Math.min(1, 2 * an.k)]] : [[A, 1]];
  if (outline) {
    for (const [fr, al] of parts) for (const [ox, oy] of [[-1.6, 0], [1.6, 0], [0, -1.6], [0, 1.6]]) {
      drawSprite(g, { ...fr, canvas: fr.white, white: null }, x + ox, y + oy, facing, { alpha: 0.5 * al });
    }
  }
  for (const [fr, al] of parts) drawSprite(g, fr, x, y, facing, { ...o, alpha: al });
}

// 발 기준으로 회전·늘림·흰빛 깜빡임까지 적용해 스프라이트를 그린다
function drawSprite(g, sp, x, y, facing, o = {}) {
  const flip = facing !== sp.facing;
  g.save();
  g.translate(x + (flip ? -sp.dx : sp.dx), y + sp.dy + (o.dy || 0));
  if (o.spin) { g.translate(0, -sp.h / 2); g.rotate(o.spin); g.translate(0, sp.h / 2); }
  if (o.rot) g.rotate(o.rot);
  g.scale((o.sx || 1) * (flip ? -1 : 1), o.sy || 1);
  if (o.alpha !== undefined) g.globalAlpha = o.alpha;
  g.drawImage(sp.canvas, -sp.ax * sp.w, -sp.h, sp.w, sp.h);
  if (o.flash > 0.02 && sp.white) {
    g.globalAlpha = Math.min(1, o.flash) * (o.alpha ?? 1);
    g.drawImage(o.tint === 'red' ? sp.red : sp.white, -sp.ax * sp.w, -sp.h, sp.w, sp.h);
  }
  g.restore();
}

function drawPlayer(r, g, s) {
  const p = s.player, G = s.data.arena.groundY, P = s.data.player;
  // 그려진 프레임이 있으면 그대로 보여 준다 (코드로 기울이거나 늘리지 않음)
  const an = playerAnim(r, s);
  if (an && r.assets.frames[an.a]) {
    const face = p.state === 'roll' ? p.rollDir : p.facing;
    // 보스의 검은 실루엣과 겹쳐도 보이도록 옅은 테두리 빛을 두른다 (outline = true)
    drawAnim(r, g, bridge(r, s, 'player', p.state + p.combo, p.state, an), p.x, G, face, { flash: r.playerFlash / 10, tint: 'red' }, true);
    return;
  }
  r.tr.player = {};
  const name = poseName(s, 'player');
  const sp = r.assets.sprites[name] || r.assets.sprites.player_idle;
  if (!sp) {
    if (p.state === 'roll') { g.globalAlpha = 0.25; drawPlayerBody(r, g, s, p.x - p.rollDir * 18, G, { ghost: true }); g.globalAlpha = 1; }
    drawPlayerBody(r, g, s, p.x, G, {});
    return;
  }
  const f = p.facing, A = P.attacks[p.combo] || P.attacks[0];
  const o = { alpha: 1, flash: r.playerFlash / 10, tint: 'red' };
  if (p.state === 'idle') { o.sy = 1 + Math.sin(r.time * 0.06) * 0.015; }
  else if (p.state === 'walk') { o.dy = -Math.abs(Math.sin(s.frame * 0.25)) * 3; o.rot = Math.sign(p.moving) * 0.06; }
  else if (p.state === 'attack') {
    const k = p.t / (A.startup + A.active);
    o.rot = f * 0.08 * Math.min(1, k); o.sx = 1 + 0.06 * Math.max(0, 1 - Math.abs(k - 1));
    if (p.t > A.startup && p.t <= A.startup + A.active + 4) drawPlayerSwoosh(g, p, G, (p.t - A.startup) / (A.active + 4));
  } else if (p.state === 'guard') { o.sx = 1.03; o.sy = 0.97; if (r.parryGlow > 0) o.flash = Math.max(o.flash, r.parryGlow / 20); o.tint = r.parryGlow > 0 ? 'white' : 'red'; }
  else if (p.state === 'roll') {
    const k = p.t / P.roll.duration;
    o.spin = p.rollDir * k * Math.PI * 2;
    o.alpha = playerInvincible(s) ? 0.8 : 1;
    for (let i = 1; i <= 2; i++) drawSprite(g, sp, p.x - p.rollDir * 16 * i, G, f, { ...o, spin: o.spin - p.rollDir * 0.5 * i, alpha: 0.18 / i });
  } else if (p.state === 'hurt') { o.rot = -f * 0.18 * (1 - p.t / P.hurt.duration); }
  else if (p.state === 'heal') { o.sy = 1 + Math.sin(p.t * 0.3) * 0.02; }
  drawSprite(g, sp, p.x, G, f, o);
}

function drawPlayerSwoosh(g, p, G, k) {
  if (k > 1) return;
  g.save();
  g.translate(p.x + p.facing * 6, G - 44); g.scale(p.facing, 1);
  const a0 = -1.9, a1 = lerp(a0, 0.5, Math.min(1, k * 1.6));
  g.globalAlpha = 0.85 * (1 - k);
  g.fillStyle = '#f4efe2';
  g.beginPath(); g.arc(0, 0, 66, a0, a1); g.arc(0, 0, 50, a1, a0, true); g.closePath(); g.fill();
  g.restore();
}

// 보스 칼 궤적 (활성 구간 + 회수 초반)
function drawBossTrail(g, s, ph, G) {
  const b = s.boss;
  let k;
  if (ph.phase === 'active') k = ph.p;
  else if (ph.phase === 'recover' && ph.p < 0.25) k = 1 + ph.p * 4;
  else return;
  const grow = Math.min(1, k), fade = k > 1 ? 2 - k : 1;
  g.save();
  g.translate(b.x + b.facing * 10, G - 105); g.scale(b.facing, 1);
  const red = !ph.hit.blockable;
  g.fillStyle = red ? 'rgba(255,80,60,1)' : 'rgba(236,232,222,1)';
  g.shadowColor = red ? '#ff3b3b' : '#ffffff'; g.shadowBlur = 18;
  g.globalAlpha = 0.75 * fade;
  const reach = ph.hit.reach;
  if (ph.hit.pose === 'thrust') {
    const len = reach * grow;
    g.beginPath(); g.moveTo(20, -4); g.lineTo(20 + len, 9); g.lineTo(20, 22); g.closePath(); g.fill();
  } else {
    const [a0, a1] = ph.hit.pose === 'smash' ? [-1.55, 1.0] : [-1.25, 0.5];
    const R = reach * 0.82, ae = lerp(a0, a1, grow);
    g.beginPath(); g.arc(0, 0, R, a0, ae); g.arc(0, 0, R - 38, ae, a0, true); g.closePath(); g.fill();
  }
  g.restore();
}
function lerp(a, b, t) { return a + (b - a) * t; }
function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

function drawPlayerBody(r, g, s, x, y, o) {
  const p = s.player, P = s.data.player, f = p.facing;
  g.save();
  g.translate(x, y);
  if (p.state === 'roll' && !o.ghost) {
    const k = p.t / P.roll.duration;
    g.translate(0, -20); g.rotate(p.rollDir * k * Math.PI * 2);
    g.fillStyle = C.ink; g.beginPath(); g.arc(0, 0, 20, 0, Math.PI * 2); g.fill();
    g.strokeStyle = C.ivory; g.lineWidth = 4; g.beginPath(); g.arc(0, 0, 14, 0.3, 2.2); g.stroke();
    g.restore(); return;
  }
  if (p.state === 'roll') { g.fillStyle = C.ink; g.beginPath(); g.arc(0, -20, 20, 0, Math.PI * 2); g.fill(); g.restore(); return; }
  if (p.state === 'dead') {
    g.scale(f, 1);
    g.fillStyle = C.ink; g.fillRect(-34, -14, 60, 14); g.beginPath(); g.arc(30, -9, 10, 0, Math.PI * 2); g.fill();
    g.fillStyle = C.ivory; g.fillRect(-40, -8, 20, 4);
    g.restore(); return;
  }
  g.scale(f, 1);
  let lean = 0, sword = 0.7, shieldX = 8, shieldY = -40, crouch = 0, handY = -38;
  const A = P.attacks[p.combo] || P.attacks[0];
  if (p.state === 'attack') {
    const k = p.t <= A.startup ? p.t / A.startup : 1;
    sword = lerp(-1.9, 0.05, ease(k)); lean = 0.12 * k; shieldX = 2;
  } else if (p.state === 'guard') {
    shieldX = 18; shieldY = -44; sword = 1.0; lean = -0.04; crouch = 4;
  } else if (p.state === 'hurt') { lean = -0.25; sword = 1.4; }
  else if (p.state === 'heal') { handY = -58; sword = 1.3; }
  g.rotate(lean);
  g.fillStyle = C.ink;
  // 다리
  const step = p.state === 'walk' ? Math.sin(s.frame * 0.25) * 6 : 0;
  g.fillRect(-9 + step, -26 + crouch, 7, 26 - crouch); g.fillRect(3 - step, -26 + crouch, 7, 26 - crouch);
  // 몸통
  g.beginPath(); g.moveTo(-12, -24 + crouch); g.lineTo(-14, -56 + crouch); g.lineTo(13, -58 + crouch); g.lineTo(11, -24 + crouch); g.fill();
  // 투구
  g.beginPath(); g.moveTo(-10, -58 + crouch); g.lineTo(-11, -74 + crouch); g.lineTo(-4, -82 + crouch); g.lineTo(9, -78 + crouch); g.lineTo(11, -58 + crouch); g.fill();
  g.fillStyle = '#fff'; g.fillRect(2, -71 + crouch, 9, 3);
  // 목도리
  g.fillStyle = C.ivory;
  const wv = Math.sin(r.time * 0.15) * 4;
  g.beginPath(); g.moveTo(-8, -60 + crouch); g.lineTo(-30, -62 + wv + crouch); g.lineTo(-44, -54 - wv + crouch); g.lineTo(-28, -56 + crouch); g.lineTo(-8, -54 + crouch); g.fill();
  // 검
  g.save(); g.translate(10, handY + crouch); g.rotate(sword);
  g.fillStyle = '#c9ced6'; g.fillRect(0, -2, 40, 4); g.fillStyle = C.ink; g.fillRect(-6, -3, 8, 6); g.fillRect(-1, -7, 3, 14);
  g.restore();
  // 방패
  g.fillStyle = C.ink; g.strokeStyle = r.parryGlow > 0 ? C.gold : '#8796a8'; g.lineWidth = 2;
  g.beginPath(); g.ellipse(shieldX, shieldY + crouch, 7, 13, 0, 0, Math.PI * 2); g.fill(); g.stroke();
  if (p.state === 'heal') { g.fillStyle = '#ffb347'; g.fillRect(6, handY - 10, 6, 10); }
  g.restore();
}

function drawBoss(r, g, s) {
  const b = s.boss, G = s.data.arena.groundY;
  const an = bossAnim(r, s);
  if (an && r.assets.frames[an.a]) { drawAnim(r, g, bridge(r, s, 'boss', b.state + (b.attack ? b.attack.id : ''), b.state, an), b.x, G, b.facing, { flash: r.bossFlash / 6 }); return; }
  r.tr.boss = {};
  const name = poseName(s, 'boss');
  const sp = r.assets.sprites[name] || r.assets.sprites.boss_idle;
  const ph = bossHitPhase(b);
  if (!sp) {
    let dx = 0;
    if (ph && ph.phase === 'windup' && ph.p > 0.65) dx = Math.sin(r.time * 1.7) * 1.5;
    drawBossBody(r, g, s, b.x + dx, G);
    if (ph) drawBossTrail(g, s, ph, G);
    return;
  }
  const f = b.facing;
  const o = { rot: 0, dx: 0, sx: 1, sy: 1, flash: r.bossFlash / 6, alpha: 1 };
  let ghosts = 0;
  if (b.state === 'idle') o.sy = 1 + Math.sin(r.time * 0.045) * 0.012;
  else if (b.state === 'walk') { o.dy = -Math.abs(Math.sin(s.frame * 0.12)) * 3; o.rot = f * 0.025; }
  else if (ph && ph.phase === 'windup') {
    const k = ease(ph.p);
    o.rot = -f * 0.08 * k;                    // 뒤로 젖힘
    o.sx = 1 + 0.03 * k; o.sy = 1 - 0.035 * k; // 힘 모으기
    if (ph.p > 0.62) o.dx = Math.sin(r.time * 1.9) * 2.2 * (ph.p - 0.62) / 0.38; // 직전 떨림
  } else if (ph && ph.phase === 'active') {
    const k = ph.p;
    o.rot = f * 0.07 * (1 - k); o.dx = f * 16 * (1 - k); o.sx = 1.05; o.sy = 0.97; ghosts = 2;
  } else if (ph && ph.phase === 'recover' && ph.p < 0.2) { ghosts = 1; }
  else if (b.state === 'stagger') { o.rot = f * 0.03 * Math.sin(r.time * 0.08); }
  else if (b.state === 'dead') { o.rot = -f * Math.min(1, b.t / 50) * 0.15; o.alpha = Math.max(0.15, 1 - b.t / 140); }
  if (b.recoil > 0) { const k = b.recoil / 18; o.rot += -f * 0.16 * k; o.flash = Math.max(o.flash, k * 0.9); }
  for (let i = ghosts; i >= 1; i--) drawSprite(g, sp, b.x + o.dx - f * 26 * i, G, f, { ...o, flash: 0, alpha: 0.22 / i });
  drawSprite(g, sp, b.x + o.dx, G, f, o);
  if (ph) drawBossTrail(g, s, ph, G);
}

function swordPose(s) {
  const b = s.boss;
  // [칼 각도(오른쪽 기준, 아래가 +), 손 x, 손 y, 몸 숙임, 몸 낮춤]
  const IDLE = [0.5, 30, -105, 0.05, 0];
  if (b.state === 'stagger' || b.state === 'getup') return [0.02, 60, -18, 0.35, 55];
  if (b.state === 'dead') return [0.02, 60, -12, 0.5, 70];
  if (b.state !== 'attack') return IDLE;
  const ph = bossHitPhase(b), pose = ph.hit.pose;
  const W = { slash: [-2.5, 0, -150, -0.12, 0], thrust: [Math.PI - 0.05, -30, -95, 0.05, 18], smash: [-1.65, 10, -185, -0.15, 0] }[pose];
  const H = { slash: [0.75, 45, -95, 0.18, 6], thrust: [0.0, 70, -95, 0.3, 12], smash: [1.25, 50, -80, 0.35, 16] }[pose];
  const mix = (a, c, t) => a.map((v, i) => lerp(v, c[i], t));
  if (ph.phase === 'windup') return mix(IDLE, W, ease(ph.p * 1.3));
  if (ph.phase === 'active') return mix(W, H, ease(ph.p * 2));
  return mix(H, IDLE, ease((ph.p - 0.5) * 2));
}

function drawBossBody(r, g, s, x, y) {
  const b = s.boss, f = b.facing;
  const [ang, hx, hy, lean, low] = swordPose(s);
  g.save();
  g.translate(x, y);
  g.scale(f, 1);
  if (b.state === 'dead') g.globalAlpha = Math.max(0.15, 1 - b.t / 140);
  g.fillStyle = C.ink;
  // 망토 (뒤쪽)
  const wv = Math.sin(r.time * 0.07) * 8;
  g.beginPath(); g.moveTo(-10, -165 + low); g.lineTo(-70, -120 + low + wv * 0.3); g.lineTo(-110, -40 + wv); g.lineTo(-90, -48 + wv);
  g.lineTo(-100, -10 + wv); g.lineTo(-70, -26); g.lineTo(-60, 0); g.lineTo(-20, -40 + low); g.fill();
  // 다리
  if (low < 40) {
    g.beginPath(); g.moveTo(-30, -70 + low); g.lineTo(-40, 0); g.lineTo(-18, 0); g.lineTo(-8, -70 + low); g.fill();
    g.beginPath(); g.moveTo(8, -70 + low); g.lineTo(30, 0); g.lineTo(52, 0); g.lineTo(26, -70 + low); g.fill();
  } else {
    g.fillRect(-40, -30, 70, 30); g.fillRect(20, -20, 40, 20); // 무릎 꿇음
  }
  g.save(); g.translate(0, -70 + low); g.rotate(lean);
  // 몸통
  g.beginPath(); g.moveTo(-34, 0); g.lineTo(-48, -78); g.lineTo(-30, -96); g.lineTo(34, -98); g.lineTo(52, -80); g.lineTo(34, 0); g.fill();
  // 어깨 갑옷
  g.beginPath(); g.moveTo(14, -100); g.lineTo(58, -92); g.lineTo(62, -70); g.lineTo(30, -74); g.fill();
  // 투구 + 흉벽 돌기 3개
  g.fillRect(-14, -132, 34, 38);
  for (let i = 0; i < 3; i++) g.fillRect(-14 + i * 12, -148, 9, 18);
  g.fillStyle = C.ember; g.fillRect(6, -118, 14, 4);
  g.strokeStyle = C.rim; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(-48, -78); g.lineTo(-30, -96); g.lineTo(34, -98); g.stroke();
  g.restore();
  // 대검
  g.save(); g.translate(hx, hy + low); g.rotate(ang);
  g.fillStyle = '#121822'; g.strokeStyle = '#4b5b70'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(10, -9); g.lineTo(170, -7); g.lineTo(186, 0); g.lineTo(170, 7); g.lineTo(10, 9); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = C.ink; g.fillRect(-22, -4, 32, 8); g.fillRect(4, -18, 8, 36);
  g.restore();
  // 처형 표식: 가슴의 금빛 원형 조준점
  if (b.state === 'stagger') {
    const pulse = 1 + Math.sin(r.time * 0.25) * 0.15;
    g.save(); g.translate(14, -120 + low); g.scale(pulse, pulse);
    g.strokeStyle = C.gold; g.lineWidth = 3; g.shadowColor = C.gold; g.shadowBlur = 16;
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.stroke();
    g.beginPath(); for (const a of [0, 1, 2, 3]) { const c = Math.cos(a * Math.PI / 2), d = Math.sin(a * Math.PI / 2); g.moveTo(c * 9, d * 9); g.lineTo(c * 22, d * 22); } g.stroke();
    g.restore();
  }
  g.restore();
}

function drawWarnings(r, g, s) {
  const b = s.boss, G = s.data.arena.groundY;
  const ph = bossHitPhase(b);
  if (b.state === 'stagger' && r.assets.sprites[poseName(s, 'boss')]) {
    // 이미지 보스에도 처형 표식
    const pulse = 1 + Math.sin(r.time * 0.25) * 0.15;
    g.save(); g.translate(b.x + b.facing * 10, G - 110); g.scale(pulse, pulse);
    g.strokeStyle = C.gold; g.lineWidth = 3; g.shadowColor = C.gold; g.shadowBlur = 16;
    g.beginPath(); g.arc(0, 0, 14, 0, Math.PI * 2); g.stroke();
    g.beginPath(); for (const a of [0, 1, 2, 3]) { const c = Math.cos(a * Math.PI / 2), d = Math.sin(a * Math.PI / 2); g.moveTo(c * 9, d * 9); g.lineTo(c * 22, d * 22); } g.stroke();
    g.restore();
  }
  if (!ph || ph.hit.blockable || ph.phase !== 'windup') return;
  // 가드 불가: 붉은 마름모 + 세 줄 발톱
  const k = Math.min(1, ph.p * 2.5);
  const x = b.x + b.facing * 40, y = G - s.data.boss.height - 40;
  g.save(); g.translate(x, y); g.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
  g.globalAlpha = Math.min(1, ph.p * 4);
  g.shadowColor = C.red; g.shadowBlur = 24;
  g.strokeStyle = C.red; g.lineWidth = 4;
  g.beginPath(); g.moveTo(0, -30); g.lineTo(30, 0); g.lineTo(0, 30); g.lineTo(-30, 0); g.closePath(); g.stroke();
  g.lineWidth = 3;
  for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-10 + i * 8, -12); g.quadraticCurveTo(i * 8, 0, 6 + i * 8, 14); g.stroke(); }
  g.restore();
  // 바닥 붉은 빛
  const grd = g.createRadialGradient(b.x, G, 10, b.x, G, 200);
  grd.addColorStop(0, `rgba(255,40,40,${0.35 * k})`); grd.addColorStop(1, 'rgba(255,40,40,0)');
  g.fillStyle = grd; g.fillRect(b.x - 220, G - 60, 440, 80);
}

function drawFx(r, g) {
  for (const p of r.fx) {
    const k = p.life / p.max;
    g.save();
    if (p.kind === 'sheet') {
      const n = p.frames.length, i = Math.min(n - 1, Math.floor((1 - k) * n));
      const f = r.assets.frames[`${p.sheet}:${p.frames[i]}`];
      const sc = p.size / f.w;
      g.translate(p.x, p.y); g.scale(p.flip ? -sc : sc, sc);
      g.drawImage(f.canvas, -f.w / 2, -f.h / 2, f.w, f.h);
    } else if (p.kind === 'shard') {
      g.strokeStyle = p.color; g.globalAlpha = k; g.lineWidth = 2;
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 2, p.y - p.vy * 2); g.stroke();
    } else if (p.kind === 'burst') {
      const sz = p.size * (1.2 - k * 0.6);
      g.globalAlpha = k; g.fillStyle = p.color; g.shadowColor = C.gold; g.shadowBlur = 30;
      g.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = i / 16 * Math.PI * 2, rr = i % 2 ? sz * 0.18 : sz * (i % 4 ? 0.55 : 1);
        g.lineTo(p.x + Math.cos(a) * rr, p.y + Math.sin(a) * rr);
      }
      g.closePath(); g.fill();
    } else if (p.kind === 'slash') {
      g.globalAlpha = k; g.strokeStyle = p.color; g.lineWidth = p.big ? 6 : 3; g.lineCap = 'round';
      const L = p.big ? 140 : 50;
      g.translate(p.x, p.y); g.rotate(p.ang);
      g.beginPath(); g.moveTo(-L, 0); g.lineTo(L, 0); g.stroke();
    } else if (p.kind === 'streak') {
      g.globalAlpha = k; g.fillStyle = p.color; g.shadowColor = '#fff'; g.shadowBlur = 20;
      const L = 160 * (1.3 - k * 0.3);
      g.beginPath(); g.moveTo(p.x - L, p.y); g.lineTo(p.x, p.y - 3 * k); g.lineTo(p.x + L, p.y); g.lineTo(p.x, p.y + 3 * k); g.closePath(); g.fill();
    } else if (p.kind === 'ring') {
      g.globalAlpha = k; g.strokeStyle = p.color; g.lineWidth = 4;
      g.beginPath(); g.arc(p.x, p.y, p.size * (1 - k) + 10, 0, Math.PI * 2); g.stroke();
    } else if (p.kind === 'wave') {
      const k2 = 1 - k, x1 = p.x + p.dir * p.reach * Math.min(1, k2 * 2.2);
      g.globalAlpha = k; g.fillStyle = '#c9d3df';
      g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(x1, p.y); g.lineTo(x1 - p.dir * 30, p.y - 26 * k); g.lineTo(p.x, p.y - 10); g.closePath(); g.fill();
      g.fillStyle = 'rgba(255,90,60,' + (0.5 * k) + ')'; g.fillRect(Math.min(p.x, x1), p.y - 3, Math.abs(x1 - p.x), 5);
    } else if (p.kind === 'mote') {
      g.globalAlpha = k; g.fillStyle = p.color;
      g.fillRect(p.x, p.y, 3, 3);
    }
    g.restore();
  }
}

// 화면 효과 진행: 화면 갱신률과 무관하게 게임 프레임(60fps)마다 1번 호출
export function tickFx(r) {
  const keep = [];
  for (const p of r.fx) {
    p.life--;
    if (p.life <= 0) continue;
    if (p.kind === 'shard') { p.x += p.vx; p.y += p.vy; p.vy += 0.25; p.vx *= 0.95; }
    else if (p.kind === 'mote') p.y += p.vy;
    keep.push(p);
  }
  r.fx = keep;
  if (r.parryGlow > 0) r.parryGlow--;
  if (r.blockT > 0) r.blockT--;
  r.shake *= 0.85; r.vignette *= 0.9; r.flash *= 0.85; r.zoom *= 0.86;
  if (r.bossFlash > 0) r.bossFlash--;
  if (r.playerFlash > 0) r.playerFlash--;
}

function drawHitboxes(g, s) {
  const b = s.boss, p = s.player, G = s.data.arena.groundY, P = s.data.player;
  const ph = bossHitPhase(b);
  if (ph) {
    const x0 = b.x + b.facing * (ph.hit.reachMin || 0), x1 = b.x + b.facing * ph.hit.reach;
    g.fillStyle = ph.phase === 'active' ? 'rgba(255,0,0,0.35)' : 'rgba(255,220,0,0.12)';
    g.fillRect(Math.min(x0, x1), G - 160, Math.abs(x1 - x0), 160);
  }
  if (p.state === 'attack' || p.state === 'counter') {
    g.fillStyle = 'rgba(0,200,255,0.25)';
    const x1 = p.x + p.facing * (p.state === 'counter' ? P.counter : P.attacks[p.combo]).range;
    g.fillRect(Math.min(p.x, x1), G - 70, Math.abs(x1 - p.x), 70);
  }
}

// ---------------- HUD ----------------
function bar(g, x, y, w, h, k, color, glow) {
  g.fillStyle = 'rgba(10,14,21,0.75)';
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w + h / 2, y + h / 2); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.fill();
  g.save();
  if (glow) { g.shadowColor = color; g.shadowBlur = 14; }
  g.fillStyle = color; g.fillRect(x + 2, y + 2, Math.max(0, (w - 4) * k), h - 4);
  g.restore();
  g.strokeStyle = C.bone; g.lineWidth = 1.2; g.globalAlpha = 0.8;
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.lineTo(x + w + h / 2, y + h / 2); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.closePath(); g.stroke();
  g.globalAlpha = 1;
}

function medallion(g, x, y, kind) {
  g.fillStyle = 'rgba(10,14,21,0.85)'; g.strokeStyle = C.bone; g.lineWidth = 1.5;
  g.beginPath(); g.arc(x, y, 20, 0, Math.PI * 2); g.fill(); g.stroke();
  g.fillStyle = C.bone;
  if (kind === 'helm') {
    g.beginPath(); g.moveTo(x - 9, y + 10); g.lineTo(x - 10, y - 4); g.lineTo(x - 3, y - 11); g.lineTo(x + 8, y - 8); g.lineTo(x + 9, y + 10); g.fill();
    g.fillStyle = '#10151d'; g.fillRect(x - 6, y - 2, 13, 3);
  } else {
    g.beginPath(); g.moveTo(x - 11, y + 7); g.lineTo(x - 11, y - 6); g.lineTo(x - 5, y + 1); g.lineTo(x, y - 9); g.lineTo(x + 5, y + 1); g.lineTo(x + 11, y - 6); g.lineTo(x + 11, y + 7); g.fill();
  }
}

function drawHud(r, g, s, w) {
  const p = s.player, b = s.boss;
  medallion(g, 36, 34, 'helm');
  bar(g, 62, 26, 190, 14, p.hp / p.maxHp, C.hp);
  // 회복약 개수
  for (let i = 0; i < s.data.player.heal.flasks; i++) {
    const x = 66 + i * 18, y = 48;
    g.fillStyle = i < p.flasks ? '#e89b3c' : 'rgba(217,210,195,0.2)';
    g.fillRect(x, y + 4, 10, 10); g.fillRect(x + 3, y, 4, 5);
  }
  const bw = Math.min(420, w * 0.42), bx = w - bw - 40;
  medallion(g, bx - 30, 38, 'crown');
  g.fillStyle = C.bone; g.font = '600 13px system-ui, sans-serif'; g.textBaseline = 'alphabetic';
  g.fillText(s.data.boss.name, bx, 20);
  bar(g, bx, 26, bw, 14, b.hp / b.maxHp, C.hp);
  const full = b.state === 'stagger';
  bar(g, bx, 45, bw, 9, full ? 1 : b.posture / b.postureMax, full ? C.gold : C.posture, full || b.posture / b.postureMax > 0.8);
}

// ---------------- 조작 UI ----------------
function icon(g, id, x, y, s) {
  g.save(); g.translate(x, y); g.scale(s, s);
  g.fillStyle = '#eae4d8'; g.strokeStyle = '#eae4d8'; g.lineWidth = 3; g.lineCap = 'round';
  if (id === 'attack') {
    g.rotate(-Math.PI / 4);
    g.fillRect(-2, -16, 4, 22); g.fillRect(-8, 6, 16, 3); g.fillRect(-1.5, 9, 3, 7);
    g.beginPath(); g.moveTo(-2, -16); g.lineTo(0, -20); g.lineTo(2, -16); g.fill();
  } else if (id === 'guard') {
    g.beginPath(); g.moveTo(0, -15); g.lineTo(12, -10); g.quadraticCurveTo(12, 8, 0, 16); g.quadraticCurveTo(-12, 8, -12, -10); g.closePath(); g.fill();
  } else if (id === 'heal') {
    g.beginPath(); g.arc(0, 5, 9, 0, Math.PI * 2); g.fill(); g.fillRect(-3, -12, 6, 10); g.fillRect(-5, -14, 10, 3);
  } else if (id === 'roll') {
    g.beginPath(); g.arc(0, 2, 11, Math.PI * 1.1, Math.PI * 0.15); g.stroke();
    g.beginPath(); g.moveTo(12, 10); g.lineTo(14, -1); g.lineTo(3, 3); g.closePath(); g.fill();
  }
  g.restore();
}

function drawControls(r, g, s, view, ui) {
  const st = ui.input.st;
  // 조이스틱
  const R = ui.input.stickRadius();
  if (st.stick) {
    const k = st.stick;
    g.fillStyle = 'rgba(234,228,216,0.08)'; g.strokeStyle = 'rgba(234,228,216,0.45)'; g.lineWidth = 2;
    g.beginPath(); g.arc(k.baseX, k.baseY, R, 0, Math.PI * 2); g.fill(); g.stroke();
    let dx = k.x - k.baseX, dy = k.y - k.baseY; const d = Math.hypot(dx, dy);
    if (d > R) { dx = dx / d * R; dy = dy / d * R; }
    g.fillStyle = 'rgba(234,228,216,0.55)';
    g.beginPath(); g.arc(k.baseX + dx, k.baseY + dy, 24, 0, Math.PI * 2); g.fill();
    // 실제 이동 방향(좌우) 표시
    const mx = ui.lastMove;
    if (mx) { g.fillStyle = C.bone; const ax = k.baseX + Math.sign(mx) * (R + 14); g.beginPath(); g.moveTo(ax + Math.sign(mx) * 8, k.baseY); g.lineTo(ax - Math.sign(mx) * 4, k.baseY - 8); g.lineTo(ax - Math.sign(mx) * 4, k.baseY + 8); g.fill(); }
  } else if (ui.touchUsed) {
    g.strokeStyle = 'rgba(234,228,216,0.18)'; g.lineWidth = 2; g.setLineDash([5, 6]);
    g.beginPath(); g.arc(120, view.h - 110, R, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
  }
  // 버튼
  for (const bt of buttonLayout(view)) {
    const down = st.held[bt.id];
    let ring = 'rgba(234,228,216,0.7)', glow = null;
    const hinted = s.hint === bt.id;
    if (hinted) { ring = C.gold; glow = C.gold; }
    if (bt.id === 'guard' && r.parryGlow > 0) { ring = C.gold; glow = C.gold; }
    if (hinted && s.timeScale < 1) {
      // 첫 수업: 눌러야 할 버튼으로 금빛 고리가 모여든다
      const k = (r.time % 40) / 40;
      g.save(); g.strokeStyle = C.gold; g.lineWidth = 3; g.globalAlpha = k;
      g.beginPath(); g.arc(bt.x, bt.y, bt.r * (2.1 - 1.0 * k), 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(242,179,61,0.22)'; g.globalAlpha = 1;
      g.beginPath(); g.arc(bt.x, bt.y, bt.r, 0, Math.PI * 2); g.fill();
      g.restore();
    }
    if (bt.id === 'heal' && s.player.flasks <= 0) ring = 'rgba(234,228,216,0.25)';
    g.save();
    if (glow) { g.shadowColor = glow; g.shadowBlur = 18; }
    g.fillStyle = down ? 'rgba(234,228,216,0.28)' : 'rgba(10,14,21,0.45)';
    g.strokeStyle = ring; g.lineWidth = 2.5;
    g.beginPath(); g.arc(bt.x, bt.y, bt.r, 0, Math.PI * 2); g.fill(); g.stroke();
    g.restore();
    g.globalAlpha = bt.id === 'heal' && s.player.flasks <= 0 ? 0.35 : 1;
    icon(g, bt.id, bt.x, bt.y, bt.r / 40);
    g.globalAlpha = 1;
    if (bt.id === 'heal') {
      g.fillStyle = C.bone; g.font = '700 12px system-ui, sans-serif'; g.textAlign = 'center';
      g.fillText(String(s.player.flasks), bt.x + bt.r * 0.72, bt.y + bt.r * 0.9); g.textAlign = 'left';
    }
  }
}

function drawResult(g, s, w, h) {
  if (!s.result && !(s.player.state === 'dead' || s.boss.state === 'dead')) return;
  const t = s.result ? Math.min(1, s.resultTimer / 40) : 0;
  const pre = s.player.state === 'dead' ? Math.min(1, s.player.t / 90) : Math.min(1, s.boss.t / 120);
  const k = Math.max(t, pre * 0.6);
  g.fillStyle = `rgba(5,7,10,${0.78 * k})`; g.fillRect(0, h * 0.36, w, h * 0.28);
  g.shadowColor = '#000'; g.shadowBlur = 10;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  const lose = s.player.state === 'dead';
  g.globalAlpha = k;
  g.fillStyle = lose ? '#e0443f' : C.gold;
  g.font = '700 46px "Times New Roman", serif';
  g.fillText(lose ? '쓰러졌다' : '성벽의 기사를 쓰러뜨렸다', w / 2, h / 2 - 8);
  if (s.result) {
    g.globalAlpha = Math.min(1, s.resultTimer / 60) * (0.6 + 0.4 * Math.sin(s.resultTimer * 0.08));
    g.fillStyle = C.bone; g.font = '500 16px system-ui, sans-serif';
    g.fillText('화면을 눌러 다시 도전', w / 2, h / 2 + 36);
  }
  g.globalAlpha = 1; g.shadowBlur = 0; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
}
