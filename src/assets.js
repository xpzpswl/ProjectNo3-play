// 이미지 에셋 로더. assets/manifest.json에 적힌 파일 중 있는 것만 쓴다 (없으면 도형으로 그림).
// key: "magenta" 이면 #FF00FF 배경을 투명하게 바꾸고, 캐릭터 영역만 잘라낸다.

export async function loadAssets(base = 'assets/') {
  const out = { bg: {}, sprites: {}, frames: {}, info: [] };
  let manifest;
  try {
    const r = await fetch(base + 'manifest.json', { cache: 'no-cache' });
    if (!r.ok) return out;
    manifest = await r.json();
  } catch { return out; }

  const jobs = [];
  for (const [id, m] of Object.entries(manifest.bg || {})) {
    jobs.push(loadImage(base + m.file).then((img) => {
      if (!img) return;
      out.bg[id] = { ...m, img: m.key === 'magenta' ? keyMagenta(img, false).canvas : img };
      out.info.push(`bg:${id}`);
    }));
  }
  const raw = {};
  for (const [id, m] of Object.entries(manifest.sprites || {})) {
    jobs.push(loadImage(base + m.file).then((img) => { if (img) raw[id] = { m, img }; }));
  }
  // 시트는 받는 대로 잘라서 보관하고 원본은 바로 놓아 준다 (폰 메모리 절약)
  for (const [id, m] of Object.entries(manifest.sheets || {})) {
    jobs.push(loadImage(base + m.file).then((img) => {
      if (!img) return;
      try { addSheet(out, id, m, img, manifest.characters || {}); out.info.push(`sheet:${id}`); }
      catch (e) { console.warn('시트 처리 실패', id, e); }
    }));
  }
  await Promise.all(jobs);

  // 캐릭터별 기준 크기: <캐릭터>_idle 의 잘라낸 높이를 manifest.characters[ch].height 에 맞춤
  const chars = manifest.characters || {};
  const keyed = {};
  for (const [id, { m, img }] of Object.entries(raw)) keyed[id] = { m, ...keyMagenta(img, true) };
  for (const [id, k] of Object.entries(keyed)) {
    const ch = id.split('_')[0];
    const conf = chars[ch] || {};
    const ref = keyed[`${ch}_idle`];
    const refH = ref ? ref.h : k.h;
    const scale = (conf.height || 100) / refH * (k.m.scale || 1);
    // 메모리 절약: 화면 표시 크기의 약 2.5배 해상도로 줄여 보관 (고해상도 폰 대비)
    const keep = Math.min(1, scale * 2.5);
    const cv = keep < 1 ? resample(k.canvas, Math.round(k.w * keep), Math.round(k.h * keep)) : k.canvas;
    out.sprites[id] = {
      canvas: cv, white: tinted(cv, '#ffffff'), red: tinted(cv, '#ff5a4a'), w: k.w * scale, h: k.h * scale,
      ax: (k.footX / k.w), // 발 위치 (0~1)
      facing: conf.facing || 1,
      dx: k.m.dx || 0, dy: k.m.dy || 0,
    };
    out.info.push(`sprite:${id}`);
  }
  return out;
}

// ---- 프레임 시트: 한 장에 여러 포즈가 격자로 그려진 이미지 ----
// 캐릭터 시트(마젠타 배경): 포즈가 칸 경계를 넘어도 되도록, 이어진 덩어리를 찾아 중심이 속한 칸의 프레임으로 묶는다.
// 효과 시트(검정 배경): 칸 그대로 자르고 밝기를 투명도로 바꾼다. 기준점은 칸 가운데.
// 프레임 이름: "<시트>:<번호>" (왼쪽→오른쪽, 위→아래, 0부터)
function addSheet(out, id, m, img, chars) {
  const W = img.naturalWidth, H = img.naturalHeight, cols = m.cols, rows = m.rows;
  const cw = W / cols, chh = H / rows;
  if (m.key === 'black') {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, W, H), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const mx = Math.max(px[i], px[i + 1], px[i + 2]);
      const a = mx < 14 ? 0 : Math.min(255, (mx - 14) * 1.35);
      if (a > 0) { const k = 255 / Math.max(mx, 1); px[i] = Math.min(255, px[i] * k); px[i + 1] = Math.min(255, px[i + 1] * k); px[i + 2] = Math.min(255, px[i + 2] * k); }
      px[i + 3] = a;
    }
    g.putImageData(d, 0, 0);
    const keep = Math.min(1, (m.keep || 0.6));
    for (let n = 0; n < cols * rows; n++) {
      const cx = (n % cols) * cw, cy = Math.floor(n / cols) * chh;
      const cv = document.createElement('canvas');
      cv.width = Math.round(cw * keep); cv.height = Math.round(chh * keep);
      cv.getContext('2d').drawImage(c, cx, cy, cw, chh, 0, 0, cv.width, cv.height);
      out.frames[`${id}:${n}`] = { canvas: cv, w: cw, h: chh, fx: true };
    }
    return;
  }
  const k = keyMagenta(img, false);
  const g = k.canvas.getContext('2d', { willReadFrequently: true });
  const d = g.getImageData(0, 0, W, H), px = d.data;
  // 연결 덩어리 찾기 (4방향)
  const label = new Int32Array(W * H);
  const stack = new Int32Array(W * H);
  const comps = [];
  for (let start = 0; start < W * H; start++) {
    if (label[start] || px[start * 4 + 3] <= 40) continue;
    const idn = comps.length + 1;
    let sp = 0, area = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = H, y1 = 0;
    stack[sp++] = start; label[start] = idn;
    while (sp) {
      const q = stack[--sp], x = q % W, y = (q / W) | 0;
      area++; sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && !label[q - 1] && px[(q - 1) * 4 + 3] > 40) { label[q - 1] = idn; stack[sp++] = q - 1; }
      if (x < W - 1 && !label[q + 1] && px[(q + 1) * 4 + 3] > 40) { label[q + 1] = idn; stack[sp++] = q + 1; }
      if (y > 0 && !label[q - W] && px[(q - W) * 4 + 3] > 40) { label[q - W] = idn; stack[sp++] = q - W; }
      if (y < H - 1 && !label[q + W] && px[(q + W) * 4 + 3] > 40) { label[q + W] = idn; stack[sp++] = q + W; }
    }
    comps.push({ area, cx: sx / area, cy: sy / area, x0, x1, y0, y1, cell: -1 });
  }
  // 큰 덩어리(몸)는 중심이 속한 칸으로. 작은 조각(반짝임, 떨어진 천 조각)은 가장 가까운 몸의 칸으로.
  const big = comps.filter((c) => c.area >= 1500);
  for (const c of big) c.cell = Math.min(rows - 1, Math.floor(c.cy / chh)) * cols + Math.min(cols - 1, Math.floor(c.cx / cw));
  for (const c of comps) {
    if (c.cell >= 0 || c.area < 40) continue;
    let best = null, bd = Infinity;
    for (const b of big) {
      const dx = Math.max(b.x0 - c.cx, 0, c.cx - b.x1), dy = Math.max(b.y0 - c.cy, 0, c.cy - b.y1);
      const dd = dx * dx + dy * dy;
      if (dd < bd) { bd = dd; best = b; }
    }
    if (best) c.cell = best.cell;
  }
  const ch = m.char || id.split('_')[0];
  const conf = chars[ch] || {};
  const cells = [];
  for (let n = 0; n < cols * rows; n++) {
    const mine = comps.filter((c) => c.cell === n);
    if (!mine.length) { cells.push(null); continue; }
    const x0 = Math.min(...mine.map((c) => c.x0)), x1 = Math.max(...mine.map((c) => c.x1));
    const y0 = Math.min(...mine.map((c) => c.y0)), y1 = Math.max(...mine.map((c) => c.y1));
    const ids = new Set(mine.map((c) => comps.indexOf(c) + 1));
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cg = cv.getContext('2d');
    const od = cg.createImageData(w, h), op = od.data;
    // 발 위치: 맨 아래 줄들의 어두운(실루엣) 픽셀 평균 x. 밝은 칼날·궤적은 제외.
    let fs = 0, fc = 0;
    const fy = y1 - Math.max(3, Math.round(h * 0.05));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const q = y * W + x;
      if (!ids.has(label[q])) continue;
      const si = q * 4, di = ((y - y0) * w + (x - x0)) * 4;
      op[di] = px[si]; op[di + 1] = px[si + 1]; op[di + 2] = px[si + 2]; op[di + 3] = px[si + 3];
      if (y >= fy && px[si + 3] > 128 && px[si] + px[si + 1] + px[si + 2] < 200) { fs += x; fc++; }
    }
    cg.putImageData(od, 0, 0);
    cells.push({ cv, w, h, footX: (fc ? fs / fc : (x0 + x1) / 2) - x0 });
  }
  // 크기: ref = { frame, height } 로 지정한 프레임의 높이를 논리 px에 맞춘다. 없으면 가장 작은 프레임 = 캐릭터 기본 높이.
  const valid = cells.filter(Boolean);
  if (!valid.length) return;
  let scale;
  if (m.ref && cells[m.ref.frame]) scale = m.ref.height / cells[m.ref.frame].h;
  else scale = (conf.height || 100) / Math.min(...valid.map((c) => c.h));
  const keep = Math.min(1, scale * 2.5);
  cells.forEach((c, n) => {
    if (!c) return;
    const cv = keep < 1 ? resample(c.cv, Math.round(c.w * keep), Math.round(c.h * keep)) : c.cv;
    const adj = (m.adjust || {})[n] || {};
    out.frames[`${id}:${n}`] = {
      canvas: cv, white: tinted(cv, '#ffffff'), red: tinted(cv, '#ff5a4a'),
      w: c.w * scale, h: c.h * scale, ax: c.footX / c.w,
      facing: conf.facing || 1, dx: adj.dx || 0, dy: adj.dy || 0,
    };
  });
}

// 일시적인 서버 오류(503 등)에 대비해 두 번까지 다시 시도
function loadImage(src, tries = 3) {
  return new Promise((res) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => {
      if (tries <= 1) return res(null);
      setTimeout(() => loadImage(src + (src.includes('?') ? '&' : '?') + 'r=' + tries, tries - 1).then(res), 600);
    };
    img.src = src;
  });
}

// 마젠타 배경 제거. crop=true면 불투명 영역만 잘라내고 발 위치를 찾는다.
function keyMagenta(img, crop) {
  const W = img.naturalWidth, H = img.naturalHeight;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, W, H);
  const px = d.data;
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let i = 0, n = 0; i < px.length; i += 4, n++) {
    const r = px[i], gg = px[i + 1], b = px[i + 2];
    const m = Math.min(r, b) - gg; // 마젠타 정도
    let a = 255;
    if (m > 150) a = 0;
    else if (m > 50) a = Math.round(255 * (150 - m) / 100);
    if (a < 255) {
      // 가장자리 분홍빛 제거: 마젠타 성분을 빼고 어둡게
      const keep = Math.max(gg, 0);
      px[i] = Math.min(r, keep + 20); px[i + 2] = Math.min(b, keep + 20);
    }
    px[i + 3] = a;
    if (a > 24) {
      const x = n % W, y = (n / W) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  g.putImageData(d, 0, 0);
  if (!crop || maxX < 0) return { canvas: c, w: W, h: H, footX: W / 2 };
  const w = maxX - minX + 1, h = maxY - minY + 1;
  // 발 위치: 아래 6% 줄의 불투명 픽셀 평균 x
  let sum = 0, cnt = 0;
  const y0 = Math.max(minY, maxY - Math.max(2, Math.round(h * 0.06)));
  for (let y = y0; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    if (px[(y * W + x) * 4 + 3] > 128) { sum += x; cnt++; }
  }
  const footX = (cnt ? sum / cnt : (minX + maxX) / 2) - minX;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  out.getContext('2d').drawImage(c, minX, minY, w, h, 0, 0, w, h);
  return { canvas: out, w, h, footX };
}

// 같은 모양의 단색 실루엣 (맞을 때·패링 때 깜빡임용)
function tinted(src, color) {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const g = c.getContext('2d');
  g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'source-in';
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}

function resample(src, w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
