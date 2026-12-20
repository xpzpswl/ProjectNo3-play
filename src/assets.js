// 이미지 에셋 로더. assets/manifest.json에 적힌 파일 중 있는 것만 쓴다 (없으면 도형으로 그림).
// key: "magenta" 이면 #FF00FF 배경을 투명하게 바꾸고, 캐릭터 영역만 잘라낸다.

export async function loadAssets(base = 'assets/') {
  const out = { bg: {}, sprites: {}, info: [] };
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
