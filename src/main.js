// 시작점: 데이터·이미지 로드, 화면 크기, 고정 60fps 루프, 설정창.
import { createGame, step, FPS } from './game.js';
import { createInput } from './input.js';
import { createRenderer, render, pushEvents, resetFx, tickFx } from './render.js';
import { loadAssets } from './assets.js';
import { createAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const SETTINGS_KEY = 'p3-settings';
const LESSON_KEY = 'p3-lesson-done';
const settings = Object.assign(
  { parryWindow: null, deadzone: 0.2, analog: false, hitbox: false, sound: true, vibrate: true },
  JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}'),
);
const params = new URLSearchParams(location.search);
if (params.has('hitbox')) settings.hitbox = true;

const view = { w: 960, h: 540, scale: 1, dpr: 1 };
function resize() {
  const W = window.innerWidth, H = window.innerHeight;
  view.dpr = Math.min(2, window.devicePixelRatio || 1);
  // 높이 540 기준. 화면이 16:9보다 넓으면 옆이 더 보이고, 좁으면 너비 960에 맞춤
  view.scale = Math.min(H / 540, W / 960);
  view.h = H / view.scale; view.w = W / view.scale;
  canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
  canvas.width = Math.round(W * view.dpr); canvas.height = Math.round(H * view.dpr);
  document.documentElement.style.setProperty('--ui-scale', view.scale);
}
window.addEventListener('resize', resize);
resize();

const input = createInput(canvas, view, settings);
const audio = createAudio(settings);
// 모바일 브라우저는 사용자 입력이 있어야 소리를 낼 수 있다
for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, () => audio.unlock(), { capture: true });
const ui = { settings, input, lastMove: 0, touchUsed: false };
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') {
    ui.touchUsed = true;
    // 첫 터치 때 전체 화면 + 가로 고정 시도 (지원 안 하면 무시)
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().then(() => screen.orientation?.lock?.('landscape')).catch(() => {});
    }
  }
}, { capture: true });

async function loadJson(path) { return (await fetch(path, { cache: 'no-cache' })).json(); }

const [player, boss, arena, anim, assets] = await Promise.all([
  loadJson('data/player.json'), loadJson('data/knight.json'), loadJson('data/arena.json'), loadJson('data/anim.json'), loadAssets(),
]);
const baseData = { player, boss, arena };
const renderer = createRenderer(ctx, assets, anim);
let game;
let seed = Number(params.get('seed')) || (Date.now() % 100000);

function newGame() {
  const data = structuredClone(baseData);
  if (settings.parryWindow) data.player.guard.parryWindow = settings.parryWindow;
  // 첫 수업(느린 시간 + 버튼 안내)은 한 번 성공할 때까지만. ?lesson 으로 다시 볼 수 있다.
  const lesson = params.has('lesson') || !localStorage.getItem(LESSON_KEY);
  game = createGame(data, seed++, { lesson });
  resetFx(renderer);
  window.__game = game;
}
newGame();
window.__assets = assets;
window.__renderer = renderer;
window.__audio = audio;

input.onTap = (x, y, key) => {
  if (game.result && game.resultTimer > 30) { newGame(); return true; }
  return false;
};

// ---- 고정 스텝 루프 ----
let acc = 0, last = performance.now();
const DT = 1000 / FPS;
const speed = Number(params.get('speed')) || 1; // 디버그용 느리게 보기 (?speed=0.2)
window.__debug = { speed };
function frame(now) {
  acc += Math.min(250, now - last) * window.__debug.speed * (game.timeScale || 1); last = now;
  if (!panel.hidden) acc = 0; // 설정창이 열려 있으면 일시정지
  while (acc >= DT) {
    const inp = input.poll();
    ui.lastMove = inp.moveX;
    step(game, inp);
    if (game.events.length) {
      pushEvents(renderer, game, game.events); audio.play(game.events);
      if (game.events.some((e) => e.type === 'lessonDone')) localStorage.setItem(LESSON_KEY, '1');
    }
    tickFx(renderer);
    acc -= DT;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  render(renderer, game, view, ui);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---- 설정창 ----
const panel = document.getElementById('settings');
const pw = document.getElementById('set-parry');
const pwv = document.getElementById('set-parry-v');
const dz = document.getElementById('set-dead');
const dzv = document.getElementById('set-dead-v');
const an = document.getElementById('set-analog');
const hb = document.getElementById('set-hitbox');
const snd = document.getElementById('set-sound');
const vib = document.getElementById('set-vibrate');
function syncPanel() {
  const w = settings.parryWindow || player.guard.parryWindow;
  pw.value = w; pwv.textContent = `${w}프레임 (${Math.round(w * 1000 / FPS)}ms)`;
  dz.value = settings.deadzone; dzv.textContent = `${Math.round(settings.deadzone * 100)}%`;
  an.checked = settings.analog; hb.checked = settings.hitbox;
  snd.checked = settings.sound; vib.checked = settings.vibrate;
}
function save() { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); syncPanel(); }
pw.oninput = () => { settings.parryWindow = Number(pw.value); game.data.player.guard.parryWindow = settings.parryWindow; save(); };
dz.oninput = () => { settings.deadzone = Number(dz.value); save(); };
an.onchange = () => { settings.analog = an.checked; save(); };
hb.onchange = () => { settings.hitbox = hb.checked; save(); };
snd.onchange = () => { settings.sound = snd.checked; save(); };
vib.onchange = () => { settings.vibrate = vib.checked; save(); };
document.getElementById('btn-settings').onclick = () => { panel.hidden = !panel.hidden; syncPanel(); };
document.getElementById('set-close').onclick = () => { panel.hidden = true; };
document.getElementById('set-restart').onclick = () => { panel.hidden = true; newGame(); };
syncPanel();
