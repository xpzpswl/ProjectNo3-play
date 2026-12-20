// 터치(플로팅 조이스틱 + 버튼)와 키보드 입력. 좌표는 논리 화면 좌표(높이 540).
// 매 프레임 poll()로 game.step에 넣을 입력을 만든다.

export const BUTTONS = ['attack', 'guard', 'heal', 'roll'];

export function createInput(canvas, view, settings) {
  const st = {
    stick: null,              // { id, baseX, baseY, x, y }
    btnTouch: new Map(),      // pointerId -> button
    held: { attack: false, guard: false, heal: false, roll: false },
    pressed: { attack: false, guard: false, heal: false, roll: false },
    keys: new Set(),
    onTap: null,              // 결과 화면 등에서 탭 처리
  };

  const toLogical = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) / view.scale, y: (e.clientY - r.top) / view.scale };
  };

  function buttonAt(x, y) {
    let best = null, bestD = Infinity;
    for (const b of buttonLayout(view)) {
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < b.r * 1.45 && d < bestD) { best = b.id; bestD = d; }
    }
    return best;
  }

  function press(id) { if (!st.held[id]) st.pressed[id] = true; st.held[id] = true; }
  function release(id) { st.held[id] = false; }

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 캡처 실패해도 입력은 계속 */ }
    const { x, y } = toLogical(e);
    if (st.onTap && st.onTap(x, y)) return;
    const btn = buttonAt(x, y);
    if (btn) { st.btnTouch.set(e.pointerId, btn); press(btn); return; }
    if (x < view.w * 0.5 && !st.stick) {
      st.stick = { id: e.pointerId, baseX: x, baseY: y, x, y };
    }
  }, { passive: false });

  canvas.addEventListener('pointermove', (e) => {
    if (st.stick && e.pointerId === st.stick.id) {
      const { x, y } = toLogical(e);
      const s = st.stick, R = stickRadius();
      s.x = x; s.y = y;
      const dx = x - s.baseX, dy = y - s.baseY, d = Math.hypot(dx, dy);
      if (d > R) { s.baseX = x - dx / d * R; s.baseY = y - dy / d * R; } // 받침이 따라옴
    }
  });

  const end = (e) => {
    if (st.stick && e.pointerId === st.stick.id) st.stick = null;
    const btn = st.btnTouch.get(e.pointerId);
    if (btn) { st.btnTouch.delete(e.pointerId); if (![...st.btnTouch.values()].includes(btn)) release(btn); }
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  const KEYMAP = { KeyJ: 'attack', KeyK: 'guard', KeyL: 'roll', Space: 'roll', KeyH: 'heal', KeyQ: 'heal' };
  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    st.keys.add(e.code);
    if (KEYMAP[e.code]) { press(KEYMAP[e.code]); e.preventDefault(); }
    if (st.onTap && (e.code === 'Enter' || e.code === 'KeyR')) st.onTap(-1, -1, true);
  });
  window.addEventListener('keyup', (e) => {
    st.keys.delete(e.code);
    if (KEYMAP[e.code]) release(KEYMAP[e.code]);
  });
  window.addEventListener('blur', () => { st.keys.clear(); for (const k of BUTTONS) st.held[k] = false; st.stick = null; });

  function stickRadius() { return 56; }

  function stickX() {
    if (!st.stick) return 0;
    const raw = (st.stick.x - st.stick.baseX) / stickRadius();
    const dz = settings.deadzone;
    const a = Math.abs(raw);
    if (a < dz) return 0;
    if (settings.analog) {
      const k = Math.min(1, (a - dz) / (1 - dz));
      return Math.sign(raw) * (0.35 + 0.65 * k);
    }
    return Math.sign(raw);
  }

  function poll() {
    let mx = stickX();
    const k = st.keys;
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (kx) mx = kx;
    const out = {
      moveX: mx,
      guard: st.held.guard,
      guardPressed: st.pressed.guard,
      attack: st.pressed.attack,
      roll: st.pressed.roll,
      heal: st.pressed.heal,
    };
    for (const id of BUTTONS) st.pressed[id] = false;
    return out;
  }

  return { st, poll, stickRadius, set onTap(f) { st.onTap = f; } };
}

// 오른쪽 아래 다이아몬드 배치: 왼쪽 가드, 오른쪽 공격, 위 회복, 아래 구르기
export function buttonLayout(view) {
  const r = 40, gap = 64;
  const cx = view.w - 128, cy = view.h - 118;
  return [
    { id: 'attack', x: cx + gap, y: cy, r },
    { id: 'guard', x: cx - gap, y: cy, r },
    { id: 'heal', x: cx, y: cy - gap, r: r * 0.85 },
    { id: 'roll', x: cx, y: cy + gap, r: r * 0.95 },
  ];
}
