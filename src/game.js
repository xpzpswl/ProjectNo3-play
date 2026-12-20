// 전투 규칙. DOM 없음 → Node에서 테스트 가능. 60fps 고정 스텝.
// data = { player, boss, arena } (data/*.json)

export const FPS = 60;

function rng(s) {
  // mulberry32, 상태는 s.rngState에 저장
  s.rngState = (s.rngState + 0x6d2b79f5) | 0;
  let t = s.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function emptyInput() {
  return { moveX: 0, guard: false, guardPressed: false, attack: false, roll: false, heal: false };
}

export function createGame(data, seed = 1) {
  const P = data.player, B = data.boss, A = data.arena;
  return {
    data, frame: 0, hitstop: 0, result: null, resultTimer: 0,
    rngState: seed | 0, events: [],
    player: {
      x: A.playerStart, facing: 1, hp: P.maxHp, maxHp: P.maxHp,
      state: 'idle', t: 0, flasks: P.heal.flasks,
      guardStart: -9999, lastGuardPress: -9999, parryEligible: false,
      hitDone: false, buffer: null, kb: 0, rollDir: 1, moving: 0,
    },
    boss: {
      x: A.bossStart, facing: -1, hp: B.maxHp, maxHp: B.maxHp,
      posture: 0, postureMax: B.postureMax, lastPostureGain: -9999,
      state: 'idle', t: 0, attack: null, hitIndex: 0, hitDone: false,
      cooldown: B.startCooldown, history: [], recoil: 0, kbx: 0,
    },
  };
}

// ---- 공용 헬퍼 ----
function emit(s, type, x, y, extra) { s.events.push({ type, x, y, ...extra }); }
function setP(p, state) { p.state = state; p.t = 0; }
function setB(b, state) { b.state = state; b.t = 0; }

export function bossHitPhase(b) {
  if (b.state !== 'attack') return null;
  const hit = b.attack.hits[b.hitIndex];
  if (b.t <= hit.windup) return { phase: 'windup', hit, p: b.t / hit.windup };
  if (b.t <= hit.windup + hit.active) return { phase: 'active', hit, p: (b.t - hit.windup) / hit.active };
  return { phase: 'recover', hit, p: (b.t - hit.windup - hit.active) / hit.recover };
}

export function playerInvincible(s) {
  const p = s.player, R = s.data.player.roll;
  return p.state === 'roll' && p.t >= R.iframeStart && p.t <= R.iframeEnd;
}

// ---- 한 프레임 진행 ----
export function step(s, input) {
  s.events = [];
  if (s.result) { s.resultTimer++; return s; }
  bufferInput(s, input);
  if (s.hitstop > 0) { s.hitstop--; return s; }
  s.frame++;
  updatePlayer(s, input);
  updateBoss(s);
  resolveBodies(s);
  checkEnd(s);
  return s;
}

function bufferInput(s, input) {
  const p = s.player;
  // 나중 입력이 앞 입력을 덮음 (가장 최근 의도를 따른다)
  if (input.guardPressed) p.buffer = { action: 'guard', frame: s.frame };
  if (input.attack) p.buffer = { action: 'attack', frame: s.frame };
  if (input.roll) p.buffer = { action: 'roll', frame: s.frame };
  if (input.heal) p.buffer = { action: 'heal', frame: s.frame };
}

function takeBuffer(s, allowed) {
  const p = s.player, P = s.data.player;
  if (!p.buffer) return null;
  if (s.frame - p.buffer.frame > P.inputBuffer) { p.buffer = null; return null; }
  if (!allowed.includes(p.buffer.action)) return null;
  const a = p.buffer.action;
  p.buffer = null;
  return a;
}

function faceBoss(s) {
  const p = s.player, b = s.boss;
  if (b.x !== p.x) p.facing = b.x > p.x ? 1 : -1;
}

function startAction(s, action, input) {
  const p = s.player, P = s.data.player;
  if (action === 'attack') { faceBoss(s); setP(p, 'attack'); p.hitDone = false; return true; }
  if (action === 'roll') {
    const mx = input.moveX;
    p.rollDir = Math.abs(mx) > 0.01 ? Math.sign(mx) : -p.facing; // 중립이면 뒤로 물러남
    setP(p, 'roll'); emit(s, 'roll', p.x, 0); return true;
  }
  if (action === 'heal') {
    if (p.flasks <= 0) { emit(s, 'noFlask', p.x, 0); return false; }
    setP(p, 'heal'); return true;
  }
  if (action === 'guard') {
    faceBoss(s);
    setP(p, 'guard');
    p.guardStart = s.frame;
    p.parryEligible = s.frame - p.lastGuardPress >= P.guard.spamLockout;
    p.lastGuardPress = s.frame;
    return true;
  }
  return false;
}

function updatePlayer(s, input) {
  const p = s.player, P = s.data.player;
  p.t++;
  p.moving = 0;
  switch (p.state) {
    case 'dead': return;
    case 'hurt':
      p.x += p.kb; p.kb *= 0.82;
      if (p.t >= P.hurt.duration) setP(p, 'idle');
      return;
    case 'attack': {
      const a = P.attack, endActive = a.startup + a.active;
      if (p.t <= a.startup) p.x += p.facing * a.lunge;
      if (p.t === a.startup + 1) emit(s, 'pswing', p.x, -P.height * 0.5);
      if (p.t > a.startup && p.t <= endActive && !p.hitDone) tryHitBoss(s);
      if (p.t > endActive) {
        const act = takeBuffer(s, p.t > endActive + a.comboCancel ? ['roll', 'guard', 'attack'] : ['roll', 'guard']);
        if (act && startAction(s, act, input)) return;
      }
      if (p.t >= endActive + a.recovery) setP(p, 'idle');
      return;
    }
    case 'roll': {
      const R = P.roll;
      // 앞쪽이 빠르고 끝이 느린 이동
      const k = 1 - p.t / R.duration;
      p.x += p.rollDir * (R.distance * 2 / R.duration) * Math.max(0, k);
      if (p.t >= R.duration) {
        setP(p, 'idle');
        const act = takeBuffer(s, ['attack', 'roll', 'guard', 'heal']);
        if (act) startAction(s, act, input);
      }
      return;
    }
    case 'heal': {
      const H = P.heal;
      if (p.t === H.healAt) {
        p.flasks--; p.hp = Math.min(p.maxHp, p.hp + H.amount);
        emit(s, 'heal', p.x, -P.height * 0.6);
      }
      if (p.t >= H.duration) setP(p, 'idle');
      return;
    }
    case 'guard': {
      faceBoss(s);
      const act = takeBuffer(s, ['attack', 'roll', 'guard']);
      if (act === 'guard') { startAction(s, 'guard', input); return; }
      if (act && p.t >= 4 && startAction(s, act, input)) return;
      if (!input.guard && p.t >= P.guard.minHold) { setP(p, 'idle'); return; }
      const mx = input.moveX;
      p.x += mx * P.walkSpeed * P.guard.walkRatio;
      p.moving = mx;
      return;
    }
    default: { // idle, walk
      faceBoss(s);
      const act = takeBuffer(s, ['attack', 'roll', 'heal', 'guard']);
      if (act && startAction(s, act, input)) return;
      if (input.guard) { startAction(s, 'guard', input); p.parryEligible = false; return; } // 누르고 있던 가드는 패링 아님
      const mx = input.moveX;
      if (Math.abs(mx) > 0.01) {
        p.x += mx * P.walkSpeed;
        p.moving = mx;
        if (p.state !== 'walk') { p.state = 'walk'; }
      } else if (p.state !== 'idle') { p.state = 'idle'; }
    }
  }
}

function tryHitBoss(s) {
  const p = s.player, b = s.boss, P = s.data.player, B = s.data.boss;
  if (b.state === 'dead') return;
  const rel = (b.x - p.x) * p.facing; // 보스 중심까지 앞쪽 거리
  if (rel < -B.halfWidth || rel - B.halfWidth > P.attack.range) return;
  p.hitDone = true;
  const hx = b.x - p.facing * B.halfWidth * 0.6, hy = -B.height * 0.5;
  if (b.state === 'stagger') {
    b.hp = Math.max(0, b.hp - Math.round(b.maxHp * B.deathblowRatio));
    b.posture = 0;
    s.hitstop = P.hitstop.deathblow;
    emit(s, 'deathblow', hx, hy);
    if (b.hp <= 0) { setB(b, 'dead'); emit(s, 'bossDead', b.x, hy); }
    else setB(b, 'getup');
    return;
  }
  b.hp = Math.max(0, b.hp - P.attack.damage);
  addPosture(s, P.attack.posture);
  s.hitstop = P.hitstop.hit;
  emit(s, 'hit', hx, hy);
  if (b.hp <= 0) { setB(b, 'dead'); emit(s, 'bossDead', b.x, hy); }
}

function addPosture(s, amount) {
  const b = s.boss;
  if (amount <= 0 || b.state === 'stagger' || b.state === 'dead' || b.state === 'getup') return;
  b.posture = Math.min(b.postureMax, b.posture + amount);
  b.lastPostureGain = s.frame;
  if (b.posture >= b.postureMax) {
    setB(b, 'stagger'); b.attack = null;
    emit(s, 'stagger', b.x, -s.data.boss.height * 0.5);
  }
}

function updateBoss(s) {
  const b = s.boss, B = s.data.boss, p = s.player;
  b.t++;
  if (b.recoil > 0) { b.recoil--; b.x += b.kbx; b.kbx *= 0.8; } // 패링·막기에 튕겨남
  // 체간 자연 회복 (체력이 낮을수록 느림)
  if (b.state !== 'stagger' && b.state !== 'dead' && s.frame - b.lastPostureGain > B.postureDecayDelay) {
    b.posture = Math.max(0, b.posture - B.postureDecay * (0.35 + 0.65 * b.hp / b.maxHp));
  }
  const toward = p.x > b.x ? 1 : -1;
  const d = Math.abs(p.x - b.x);
  switch (b.state) {
    case 'dead': return;
    case 'stagger':
      if (b.t >= B.staggerDuration) {
        b.posture = b.postureMax * B.staggerRecoverPosture;
        b.lastPostureGain = s.frame;
        setB(b, 'idle'); b.cooldown = 20;
      }
      return;
    case 'getup':
      if (b.t >= B.getupDuration) { setB(b, 'idle'); b.cooldown = 30; }
      return;
    case 'attack': {
      const ph = bossHitPhase(b);
      const hit = ph.hit;
      if (ph.phase === 'windup') {
        if (b.t === 1) {
          b.facing = toward;
          if (!hit.blockable) emit(s, 'warn', b.x, -B.height - 30);
        } else if (b.t < hit.windup * 0.6) b.facing = toward; // 예비동작 전반까지 방향 추적
        b.x += b.facing * (hit.windupMove || 0);
      } else if (ph.phase === 'active') {
        if (b.t === hit.windup + 1) emit(s, 'swing', b.x, -B.height * 0.5, { pose: hit.pose });
        if (b.t === hit.windup + 1 && !hit.blockable) emit(s, 'shockwave', b.x + b.facing * (hit.reachMin || 0), 0, { dir: b.facing, reach: hit.reach - (hit.reachMin || 0) });
        if (!b.deflected) b.x += b.facing * hit.lunge; // 막히면 돌진 멈춤
        if (!b.hitDone) tryHitPlayer(s, hit);
      }
      if (b.t >= hit.windup + hit.active + hit.recover) {
        if (b.hitIndex + 1 < b.attack.hits.length) { b.hitIndex++; b.t = 0; b.hitDone = false; b.deflected = false; }
        else { b.cooldown = b.attack.cooldown; b.attack = null; setB(b, 'idle'); }
      }
      return;
    }
    default: { // idle, walk
      b.facing = toward;
      if (p.state === 'dead') { b.state = 'idle'; return; }
      if (b.cooldown > 0) b.cooldown--;
      if (b.cooldown <= 0) {
        const id = chooseAttack(s, d);
        if (id) { startBossAttack(s, id); return; }
      }
      if (d > B.preferDist) {
        b.x += toward * B.walkSpeed;
        if (b.state !== 'walk') b.state = 'walk';
      } else if (b.state !== 'idle') b.state = 'idle';
    }
  }
}

function chooseAttack(s, d) {
  const b = s.boss, atks = s.data.boss.attacks;
  const cands = [];
  for (const [id, a] of Object.entries(atks)) {
    if (d < a.minDist || d > a.maxDist) continue;
    let w = a.weight;
    const h = b.history;
    if (h[h.length - 1] === id) w *= 0.4;
    if (h[h.length - 1] === id && h[h.length - 2] === id) w = 0;
    if (w > 0) cands.push([id, w]);
  }
  if (!cands.length) return null;
  let r = rng(s) * cands.reduce((t, c) => t + c[1], 0);
  for (const [id, w] of cands) { r -= w; if (r <= 0) return id; }
  return cands[cands.length - 1][0];
}

function startBossAttack(s, id) {
  const b = s.boss;
  b.attack = { id, ...s.data.boss.attacks[id] };
  b.hitIndex = 0; b.hitDone = false; b.deflected = false;
  b.history.push(id); if (b.history.length > 4) b.history.shift();
  setB(b, 'attack');
}

function tryHitPlayer(s, hit) {
  const p = s.player, b = s.boss, P = s.data.player;
  if (p.state === 'dead') return;
  const rel = (p.x - b.x) * b.facing;
  if (rel < (hit.reachMin || 0) - P.halfWidth || rel > hit.reach + P.halfWidth) return;
  const cy = -P.height * 0.55;
  if (playerInvincible(s)) { emit(s, 'dodge', p.x, cy); return; } // 이번 판정은 계속 열려 있음
  const facingBoss = p.facing === -b.facing;
  b.hitDone = true;
  if (p.state === 'guard' && facingBoss && hit.blockable) {
    const parry = p.parryEligible && s.frame - p.guardStart <= P.guard.parryWindow;
    if (parry) {
      s.hitstop = P.hitstop.parry;
      p.kb = -p.facing * P.guard.parryKnockback; p.x += p.kb * 4;
      b.deflected = true; b.recoil = 18; b.kbx = -b.facing * 5;
      emit(s, 'parry', p.x + p.facing * 18, cy, { dir: b.facing });
      addPosture(s, hit.parryPosture);
    } else {
      p.hp = Math.max(0, p.hp - Math.round(hit.damage * P.guard.chipRatio));
      s.hitstop = P.hitstop.block;
      p.x -= p.facing * P.guard.blockKnockback * 4;
      b.deflected = true; b.recoil = 8; b.kbx = -b.facing * 2;
      emit(s, 'block', p.x + p.facing * 18, cy, { dir: b.facing });
      addPosture(s, Math.round(hit.parryPosture * 0.25));
    }
  } else {
    p.hp = Math.max(0, p.hp - hit.damage);
    s.hitstop = P.hitstop.playerHit;
    emit(s, 'playerHit', p.x, cy, { blocked: false, unblockable: !hit.blockable && p.state === 'guard' });
    p.kb = b.facing * P.hurt.knockback;
    setP(p, 'hurt');
  }
  if (p.hp <= 0) { setP(p, 'dead'); emit(s, 'playerDead', p.x, cy); }
}

function resolveBodies(s) {
  const p = s.player, b = s.boss, P = s.data.player, B = s.data.boss, A = s.data.arena;
  const lo = A.wallMargin, hi = A.width - A.wallMargin;
  b.x = Math.min(hi - B.halfWidth, Math.max(lo + B.halfWidth, b.x));
  const minSep = P.halfWidth + B.halfWidth;
  const passThrough = p.state === 'roll' || p.state === 'dead' || b.state === 'dead' || b.state === 'stagger';
  if (!passThrough && Math.abs(p.x - b.x) < minSep) {
    let side = Math.sign(p.x - b.x) || -b.facing;
    p.x = b.x + side * minSep;
    // 벽에 끼면 보스를 민다
    if (p.x < lo + P.halfWidth || p.x > hi - P.halfWidth) {
      p.x = Math.min(hi - P.halfWidth, Math.max(lo + P.halfWidth, p.x));
      b.x = p.x - side * minSep;
    }
  }
  p.x = Math.min(hi - P.halfWidth, Math.max(lo + P.halfWidth, p.x));
}

function checkEnd(s) {
  if (s.player.state === 'dead' && s.player.t >= 90) s.result = 'lose';
  else if (s.boss.state === 'dead' && s.boss.t >= 120) s.result = 'win';
}
