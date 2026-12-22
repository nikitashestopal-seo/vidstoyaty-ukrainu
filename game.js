(() => {
'use strict';

// ====================================================================
//  ВІКІНГ: бій проти орди
//  Тексты — в texts.js, спрайты — в assets/, музыка — в music/
// ====================================================================

const W = 1280, H = 720, WORLD = 1697, GROUND = 628;
const T = window.TEXTS, SP = window.SPRITES;
const SERIF = 'Georgia, "Times New Roman", serif';
const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
document.getElementById('rotate').textContent = T.rotate;

// фигуры чуть крупнее, чем в исходной разметке
for (const k in SP) if (k !== 'raven') SP[k].dh = Math.round(SP[k].dh * 1.12);
// герой крупнее рядовых орков (побратим подрастает следом, чтобы не казаться мелким рядом)
const HERO_SCALE = 1.2, ALLY_SCALE = 1.1;
for (const k in SP) {
  if (k.indexOf('hero_') === 0) SP[k].dh = Math.round(SP[k].dh * HERO_SCALE);
  else if (k === 'ally') SP[k].dh = Math.round(SP[k].dh * ALLY_SCALE);
}

// кадры шагов: спрайты с именами вида hero_walk1, orc_grunt_walk2 собираются в циклы
const WALK = {};
for (const k in SP) { const m = k.match(/^(.+)_walk(\d)$/); if (m) (WALK[m[1]] = WALK[m[1]] || [])[m[2] - 1] = k; }
// у кого кадров три (шаг, середина, шаг), середина повторяется на обратном ходу
for (const b in WALK) if (WALK[b].length === 3) WALK[b] = [WALK[b][0], WALK[b][1], WALK[b][2], WALK[b][1]];
const walkFrame = (base, t, fps) => { const f = WALK[base]; return f ? f[Math.floor(t * fps) % f.length] : null; };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a);
const sign = v => (v < 0 ? -1 : 1);

// ---------- размер холста
let R = 1, fitW = 0, fitH = 0;
function fit() {
  fitW = innerWidth; fitH = innerHeight;
  if (!fitW || !fitH) return;
  const s = Math.min(innerWidth / W, innerHeight / H);
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
  R = clamp(s * (window.devicePixelRatio || 1), 1, 1.5);
  cv.width = Math.round(W * R);
  cv.height = Math.round(H * R);
}
addEventListener('resize', fit);
addEventListener('load', fit);
addEventListener('orientationchange', () => setTimeout(fit, 250));
fit();

// ---------- картинки
const IMG = {}, FLASH = {}, FADE = {};
const files = { bg_arena: 'bg_arena.jpg', bg_camp: 'bg_camp.jpg', portrait_a: 'portrait_a.jpg', portrait_b: 'portrait_b.jpg', face: 'face.jpg' };
for (const k in SP) files[k] = SP[k].file;
let loaded = 0;
const total = Object.keys(files).length;

function loadAll() {
  return Promise.all(Object.entries(files).map(([k, f]) => new Promise(res => {
    const im = new Image();
    im.onload = () => { IMG[k] = im; loaded++; res(); };
    im.onerror = () => { loaded++; res(); };
    im.src = 'assets/' + f;
  })));
}
function makeFlash(k) {
  const im = IMG[k]; if (!im) return;
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const x = c.getContext('2d');
  x.drawImage(im, 0, 0);
  x.globalCompositeOperation = 'source-in';
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  FLASH[k] = c;
}
function makeFade(k, edge) {
  const im = IMG[k]; if (!im) return;
  const w = 810, h = 1080;
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.drawImage(im, 0, 0, w, h);
  x.globalCompositeOperation = 'destination-in';
  const g = edge === 'left' ? x.createLinearGradient(0, 0, w * 0.5, 0) : x.createLinearGradient(w, 0, w * 0.5, 0);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,1)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  FADE[k] = c;
}

// ---------- звук (эффекты синтезируются, музыка — файлы из music/)
let AC = null, master = null, muted = false;
function audioInit() {
  if (AC) { if (AC.state === 'suspended') AC.resume(); return; }
  try {
    AC = new (window.AudioContext || window.webkitAudioContext)();
    master = AC.createGain(); master.gain.value = 0.55; master.connect(AC.destination);
  } catch (e) { AC = null; }
}
function tone(freq, dur, vol, type, sweepTo, lp) {
  if (!AC || muted) return;
  const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t);
  if (sweepTo) o.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (lp) { const f = AC.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f); node = f; }
  node.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, freq, q, vol, type, sweepTo) {
  if (!AC || muted) return;
  const t = AC.currentTime, n = Math.floor(AC.sampleRate * dur);
  const buf = AC.createBuffer(1, n, AC.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const s = AC.createBufferSource(); s.buffer = buf;
  const f = AC.createBiquadFilter(); f.type = type || 'bandpass'; f.Q.value = q || 1;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const g = AC.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start(t);
}
const SFX = {
  swing() { noise(0.15, 700, 1.4, 0.4, 'bandpass', 2600); },
  hit()   { tone(160, 0.13, 0.7, 'sine', 48); noise(0.07, 1700, 0.8, 0.35); },
  heavy() { tone(120, 0.22, 0.8, 'sine', 36); noise(0.12, 1100, 0.7, 0.45); },
  clang() { tone(1240, 0.22, 0.22, 'triangle'); tone(1865, 0.18, 0.12, 'square', 0, 5000); noise(0.05, 4200, 1, 0.2, 'highpass'); },
  parry() { tone(1660, 0.45, 0.3, 'triangle'); tone(2490, 0.4, 0.18, 'sine'); noise(0.06, 5200, 1, 0.25, 'highpass'); },
  hurt()  { tone(115, 0.24, 0.5, 'sawtooth', 58, 900); },
  arrow() { noise(0.13, 3200, 2, 0.22, 'bandpass', 1100); },
  horn()  { tone(98, 1.2, 0.5, 'sawtooth', 131, 700); tone(147, 1.2, 0.3, 'sawtooth', 196, 900); noise(0.5, 300, 0.6, 0.3, 'lowpass'); },
  ui()    { tone(620, 0.08, 0.22, 'sine', 900); },
  die()   { tone(170, 0.32, 0.4, 'sawtooth', 46, 800); },
  roar()  { tone(70, 0.8, 0.6, 'sawtooth', 52, 500); noise(0.7, 220, 0.5, 0.35, 'lowpass'); },
  win()   { [392, 494, 587, 784].forEach((f, i) => setTimeout(() => tone(f, 0.6, 0.28, 'triangle'), i * 140)); }
};

const MUSIC = {};
const MUSIC_ALT = { title: ['camp', 'battle'], boss: ['battle'], final: ['camp'], camp: [], battle: [] };
let curMusic = null, wantMusic = null;
['title', 'camp', 'battle', 'boss', 'final'].forEach(n => {
  const a = new Audio(); a.loop = true; a.preload = 'none'; a.volume = 0.6; a.src = 'music/' + n + '.mp3';
  MUSIC[n] = a;
});
// Боевая песня: первый раз стартует не с тихого вступления, а за секунду до вступления хора (MUSIC_START),
// а в следующих боях продолжается с места, где оборвалась, — так за игру слышно всю песню, а не одно начало.
const MUSIC_START = { battle: 16.4 };
const MUSIC_RESUME = { battle: true };
function seekMusic(a, t) {
  try { a.currentTime = t; } catch (e) {}
  if (a.readyState < 1) a.addEventListener('loadedmetadata', () => { if (Math.abs(a.currentTime - t) > 1.5) { try { a.currentTime = t; } catch (e) {} } }, { once: true });
}
function rewindMusic(name) { if (MUSIC[name]) MUSIC[name]._played = false; }
function playMusic(name) {
  wantMusic = name;
  const list = [name].concat(MUSIC_ALT[name] || []);
  const tryAt = i => {
    if (i >= list.length || wantMusic !== name) return;
    const a = MUSIC[list[i]];
    if (a._bad) return tryAt(i + 1);
    if (curMusic === a) { if (!muted) a.play().catch(() => {}); return; }
    if (curMusic) curMusic.pause();
    curMusic = a;
    const key = list[i];
    if (MUSIC_RESUME[key] && a._played) { if (a.currentTime > 2) seekMusic(a, a.currentTime - 1.2); }   // продолжаем, чуть отмотав
    else seekMusic(a, MUSIC_START[key] || 0);
    a._played = true;
    if (muted) return;
    const p = a.play();
    if (p && p.catch) p.catch(err => {
      if (err && err.name === 'NotAllowedError') return;    // ждём первого касания
      a._bad = true; if (curMusic === a) curMusic = null; tryAt(i + 1);
    });
  };
  tryAt(0);
}
function setMuted(m) {
  muted = m;
  if (curMusic) { if (m) curMusic.pause(); else curMusic.play().catch(() => {}); }
}

// ---------- управление
const keys = {};
const input = { strikeP: false, cryP: false, kickP: false, jumpP: false };
const pointers = new Map();
let touchUsed = false;
const COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const BTN = {
  left:   { x: 105,  y: 612, r: 64 },
  right:  { x: 262,  y: 612, r: 64 },
  block:  { x: 985,  y: 634, r: 66 },
  strike: { x: 1160, y: 590, r: 84 },
  cry:    { x: 1172, y: 410, r: 54 },
  kick:   { x: 1018, y: 486, r: 56 },
  jump:   { x: 183,  y: 474, r: 54 }
};
const MUTE = { x: 1212, y: 14, w: 52, h: 52 };

function held(n) {
  if (n === 'left' && (keys.KeyA || keys.ArrowLeft)) return true;
  if (n === 'right' && (keys.KeyD || keys.ArrowRight)) return true;
  if (n === 'block' && (keys.KeyK || keys.ShiftLeft || keys.ShiftRight || keys.ArrowDown || keys.KeyS)) return true;
  for (const v of pointers.values()) if (v === n) return true;
  return false;
}
function toLogical(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H };
}
function btnAt(p) {
  let best = null, bd = 1e9;
  for (const k in BTN) {
    const b = BTN[k], d = Math.hypot(p.x - b.x, p.y - b.y);
    if (d <= b.r * 1.3 && d < bd) { best = k; bd = d; }
  }
  return best;
}
const inRect = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

addEventListener('keydown', e => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true;
  audioInit();
  if (curMusic && !muted && curMusic.paused) curMusic.play().catch(() => {});
  if (e.code === 'KeyJ' || e.code === 'Space') input.strikeP = true;
  if (e.code === 'KeyL' || e.code === 'KeyE') input.cryP = true;
  if (e.code === 'KeyI' || e.code === 'KeyU') input.kickP = true;
  if (e.code === 'KeyW' || e.code === 'ArrowUp') input.jumpP = true;
  if (e.code === 'KeyM') setMuted(!muted);
  if (e.code === 'Enter' || e.code === 'Space') uiConfirm();
  if (scene === 'camp' && /^Digit[123]$/.test(e.code)) chooseCard(+e.code.slice(5) - 1);
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; pointers.clear(); });

cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  audioInit();
  if (e.pointerType !== 'mouse') touchUsed = true;
  if (curMusic && !muted && curMusic.paused) curMusic.play().catch(() => {});
  const p = toLogical(e);
  if (handleTap(p)) return;
  if (scene === 'fight') {
    const b = btnAt(p);
    pointers.set(e.pointerId, b);
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    if (b === 'strike') input.strikeP = true;
    if (b === 'cry') input.cryP = true;
    if (b === 'kick') input.kickP = true;
    if (b === 'jump') input.jumpP = true;
  }
});
cv.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  const prev = pointers.get(e.pointerId);
  if (prev === 'strike' || prev === 'cry' || prev === 'block' || prev === 'kick' || prev === 'jump') return;
  const b = btnAt(toLogical(e));
  pointers.set(e.pointerId, (b === 'left' || b === 'right') ? b : null);
});
const pUp = e => { pointers.delete(e.pointerId); };
cv.addEventListener('pointerup', pUp);
cv.addEventListener('pointercancel', pUp);
cv.addEventListener('contextmenu', e => e.preventDefault());

// ---------- состояние игры
let scene = 'loading', sceneT = 0, time = 0;
let stageIdx = 0;
const up = { axe: 0, rune: 0, raven: 0, ally: 0, bread: 0, sweep: 0, fury: 0 };
const UP_MAX = { axe: 3, rune: 1, raven: 2, ally: 2, bread: 3, sweep: 1, fury: 1 };
const RAGE_MAX = 8, HERO_SPEED = 310;

const hero = { x: 500, face: 1, hp: 100, maxHp: 100, state: 'idle', t: 0, kb: 0, inv: 0, rage: 0,
               combo: 0, comboT: 0, hitDone: false, queued: false, blockT: 0, parryLock: 0, walkT: 0, flash: 0, deadT: 0, cryT: 0,
               y: 0, vy: 0, airAtk: false, bashT: 0, sprK: '', sprPrev: '', sprT: 0 };
let enemies = [], arrows = [], parts = [], floats = [], rings = [];
let camX = 0, shake = 0, hitstop = 0, slowmo = 0;
let groupIdx = 0, spawnQ = [], groupT = 0, banner = 0, cleared = false, clearT = 0, tutStep = 0;
const ally = { x: 0, face: 1, cd: 0, lunge: 0 };
const raven = { x: 0, y: 150, state: 'orbit', t: 0, cd: 3, target: null, sx: 0, sy: 0, face: 1 };
let cards = [], letterShown = 0, campPicked = -1, campOut = 0;

const ED = {
  grunt:  { spr: 'orc_grunt',  hp: 3,  speed: 95, range: 125, wind: 0.55, dmg: 10, cd: 1.2, kbRes: 1,    rad: 45 },
  archer: { spr: 'orc_archer', hp: 2,  speed: 80, range: 600, wind: 0.65, dmg: 8,  cd: 2.3, kbRes: 1,    rad: 40 },
  brute:  { spr: 'orc_brute',  hp: 9,  speed: 55, range: 150, wind: 0.95, dmg: 24, cd: 1.6, kbRes: 0.25, rad: 62, armor: true },
  boss:   { spr: 'orc_boss',   hp: 60, speed: 72, range: 185, wind: 0.85, dmg: 22, cd: 1.5, kbRes: 0.1,  rad: 78, armor: true }
};

// каждый бой — несколько групп; запись: [тип, сторона, задержка]
const STAGES = [
  [ [['grunt', 'R', 0.6]],
    [['grunt', 'R', 0], ['grunt', 'L', 1.4]],
    [['grunt', 'R', 0], ['grunt', 'R', 1.1], ['grunt', 'L', 1.9]],
    [['grunt', 'L', 0], ['grunt', 'R', 0.8], ['grunt', 'L', 1.8], ['grunt', 'R', 2.6]] ],
  [ [['grunt', 'R', 0.4], ['archer', 'R', 1.2]],
    [['archer', 'L', 0], ['grunt', 'R', 0.5], ['grunt', 'L', 1.7]],
    [['archer', 'R', 0], ['archer', 'L', 0.5], ['grunt', 'R', 1.3], ['grunt', 'L', 2.3]],
    [['grunt', 'R', 0], ['grunt', 'L', 0.6], ['archer', 'R', 1.4], ['grunt', 'R', 2.4]] ],
  [ [['brute', 'R', 0.5]],
    [['brute', 'L', 0], ['grunt', 'R', 0.9], ['archer', 'R', 1.7]],
    [['brute', 'R', 0], ['grunt', 'L', 0.6], ['grunt', 'L', 1.6], ['archer', 'L', 2.5]],
    [['brute', 'L', 0], ['grunt', 'R', 0.7], ['grunt', 'R', 1.6], ['archer', 'L', 2.4]] ],
  [ [['grunt', 'R', 0.4], ['grunt', 'L', 0.7], ['archer', 'R', 1.4], ['archer', 'L', 1.8]],
    [['brute', 'R', 0], ['brute', 'L', 1.0], ['grunt', 'R', 2.2]],
    [['grunt', 'R', 0], ['grunt', 'L', 0.4], ['grunt', 'R', 1.3], ['grunt', 'L', 1.7], ['archer', 'R', 2.4], ['brute', 'L', 3.2]],
    [['grunt', 'R', 0], ['grunt', 'L', 0.5], ['archer', 'R', 1.3], ['brute', 'L', 2.2]] ],
  [ [['boss', 'R', 1.4]] ]
];

function setScene(s) { scene = s; sceneT = 0; pointers.clear(); }

function newGame() {
  rewindMusic('battle');
  for (const k in up) up[k] = 0;
  hero.maxHp = 100; hero.hp = 100; hero.rage = 0;
  startStage(0, true);
}

function startStage(i, fullHeal) {
  stageIdx = i;
  enemies = []; arrows = []; parts = []; floats = []; rings = [];
  hero.x = WORLD / 2; hero.face = 1; hero.state = 'idle'; hero.kb = 0; hero.inv = 0; hero.combo = 0; hero.deadT = 0; hero.flash = 0; hero.cryT = 0; hero.y = 0; hero.vy = 0; hero.airAtk = false; hero.bashT = 0;
  if (fullHeal) { hero.hp = hero.maxHp; }
  ally.x = hero.x - 120; ally.cd = 1;
  raven.state = 'orbit'; raven.cd = 2.5; raven.x = hero.x; raven.y = 150;
  camX = clamp(hero.x - W / 2, 0, WORLD - W);
  groupIdx = 0; groupT = 0; cleared = false; clearT = 0; shake = 0; hitstop = 0; slowmo = 0;
  tutStep = (i === 0) ? 0 : 9;
  queueGroup();
  banner = 2.6;
  setScene('fight');
  playMusic(i === STAGES.length - 1 ? 'boss' : 'battle');
  if (i === STAGES.length - 1) setTimeout(() => SFX.roar(), 900);
}
function queueGroup() {
  spawnQ = STAGES[stageIdx][groupIdx].map(g => ({ type: g[0], side: g[1], t: g[2] + (groupIdx === 0 ? 1.6 : 0.3) }));
  groupT = 0;
}
function spawn(type, side) {
  const d = ED[type];
  const e = { type, def: d, x: side === 'R' ? WORLD + 120 : -120, face: side === 'R' ? -1 : 1,
              hp: d.hp, maxHp: d.hp, state: 'move', t: 0, cd: rnd(0.3, 0.9), kb: 0, flash: 0,
              walkT: rnd(0, 6), dead: false, deadT: 0, slot: 0, moving: false, lunge: 0, s1: false, s2: false, travel: 0, hitOnce: false };
  if (type === 'boss') { e.x = side === 'R' ? WORLD + 160 : -160; floatBig(T.bossIntro); }
  enemies.push(e);
  return e;
}

// ---------- эффекты
function sparks(x, y, n, color, spd) {
  for (let i = 0; i < n; i++) {
    const a = rnd(0, Math.PI * 2), v = rnd(0.3, 1) * (spd || 420);
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120, life: rnd(0.2, 0.5), max: 0.5, color: color || '#ffd98a', size: rnd(2, 4), g: 900, type: 'spark' });
  }
}
function dust(x, y, n) {
  for (let i = 0; i < n; i++)
    parts.push({ x: x + rnd(-20, 20), y, vx: rnd(-70, 70), vy: rnd(-90, -20), life: rnd(0.4, 0.8), max: 0.8, color: 'rgba(120,100,80,', size: rnd(8, 18), g: 60, type: 'dust' });
}
function floatText(x, y, s, color, size) { floats.push({ x, y, s, color: color || '#fff', size: size || 26, life: 0.9, max: 0.9 }); }
let bigText = null;
function floatBig(s) { bigText = { s, t: 0 }; }
function addRage(v) { hero.rage = Math.min(RAGE_MAX, hero.rage + v * (1 + up.fury)); }

// ---------- бой: герой
function startAttack() {
  const h = hero;
  const mv = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
  if (mv) h.face = mv;
  h.state = 'attack'; h.t = 0; h.hitDone = false; h.queued = false;
  h.combo = h.comboT > 0 ? (h.combo % 3) + 1 : 1;
  h.comboT = 0.75;
  SFX.swing();
}
function heroHit() {
  const h = hero;
  const reach = 168 + up.sweep * 60;
  const maxT = up.sweep ? 99 : 2;
  const heavy = h.combo === 3;
  const dmg = 1 + up.axe + (heavy ? 1 : 0);
  const list = enemies.filter(e => !e.dead).map(e => ({ e, d: (e.x - h.x) * h.face }))
    .filter(o => o.d > -35 && o.d < reach + o.e.def.rad).sort((a, b) => a.d - b.d).slice(0, maxT);
  if (!list.length) return;
  for (const o of list) damageEnemy(o.e, dmg, h.face, heavy ? 480 : 270);
  hitstop = heavy ? 0.085 : 0.05;
  shake = Math.max(shake, heavy ? 11 : 6);
  if (heavy) SFX.heavy(); else SFX.hit();
  if (tutStep === 0) tutStep = 1;
}
// удар ногой: слабый, но далеко отбрасывает и оглушает тех, кто без тяжёлой брони
function startKick() {
  const h = hero;
  const mv = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
  if (mv) h.face = mv;
  h.state = 'kick'; h.t = 0; h.hitDone = false; h.combo = 0;
  SFX.swing();
}
function heroKick() {
  const h = hero;
  const o = enemies.filter(e => !e.dead).map(e => ({ e, d: (e.x - h.x) * h.face }))
    .filter(o => o.d > -20 && o.d < 150 + o.e.def.rad).sort((a, b) => a.d - b.d)[0];
  if (!o) return;
  damageEnemy(o.e, 1, h.face, 640);
  if (!o.e.dead && !o.e.def.armor) { o.e.state = 'stun'; o.e.t = 0.9; }
  hitstop = 0.06; shake = Math.max(shake, 8); SFX.hit(); dust(o.e.x, GROUND, 4);
}
// прыжок; удар в воздухе превращает приземление в рубящий удар по всем рядом
const JUMP_V = 960, GRAVITY = 2700;
function startJump() {
  const h = hero;
  h.state = 'jump'; h.vy = JUMP_V; h.y = 0.01; h.airAtk = false; h.combo = 0;
  dust(h.x, GROUND, 4);
}
function heroLand() {
  const h = hero;
  dust(h.x, GROUND, h.airAtk ? 10 : 4);
  if (h.state !== 'jump') return;
  if (h.airAtk) {
    let hit = false;
    for (const e of enemies) {
      if (e.dead) continue;
      const d = (e.x - h.x) * h.face;
      if (d > -80 && d < 185 + e.def.rad) { damageEnemy(e, 2 + up.axe, sign(e.x - h.x) || h.face, 520); hit = true; }
    }
    shake = Math.max(shake, hit ? 13 : 7);
    if (hit) { hitstop = 0.09; SFX.heavy(); }
  }
  h.state = 'land'; h.t = h.airAtk ? 0.28 : 0.11; h.airAtk = false;
}
function damageEnemy(e, dmg, dir, kb) {
  if (e.dead) return;
  e.hp -= dmg; e.flash = 0.14;
  e.kb = dir * kb * e.def.kbRes;
  const hy = GROUND - SP[e.def.spr].dh * 0.6;
  sparks(e.x, hy, 9, '#ffe2a0');
  floatText(e.x + rnd(-12, 12), hy - 40, String(dmg), '#ffe9b8', 24 + dmg * 3);
  if (!e.def.armor && e.state !== 'stun') { e.t = e.state === 'wind' ? 0.4 : 0.26; e.state = 'stun'; }
  if (e.hp <= 0) {
    e.dead = true; e.deadT = 0; e.kb = dir * Math.max(260, kb) * Math.max(0.5, e.def.kbRes);
    addRage(e.type === 'grunt' || e.type === 'archer' ? 1 : 2);
    SFX.die(); dust(e.x, GROUND, 6);
    if (e.type === 'boss') { slowmo = 1.6; shake = 18; SFX.heavy(); }
  } else if (e.type === 'boss') {
    if (!e.s1 && e.hp <= e.maxHp * 0.66) { e.s1 = true; bossSummon(); }
    if (!e.s2 && e.hp <= e.maxHp * 0.33) { e.s2 = true; bossSummon(); }
  }
}
function bossSummon() {
  floatBig(T.bossHelp); SFX.roar();
  spawnQ.push({ type: 'grunt', side: 'L', t: 0.6 }, { type: 'grunt', side: 'R', t: 1.2 });
}
function warCry() {
  const h = hero;
  h.rage = 0; h.cryT = 0.62; SFX.horn(); shake = 16; hitstop = 0.06;
  rings.push({ x: h.x, y: GROUND - 150 * HERO_SCALE, t: 0 });
  floatText(h.x, GROUND - 340 * HERO_SCALE, T.cry + '!', '#ffd46b', 44);
  for (const e of enemies) {
    if (e.dead || Math.abs(e.x - h.x) > 580) continue;
    damageEnemy(e, 3 + up.axe, sign(e.x - h.x), 640);
    if (!e.dead) { e.state = 'stun'; e.t = e.def.armor ? 0.9 : 1.4; }
  }
  arrows = [];
  h.hp = Math.min(h.maxHp, h.hp + 12);
}
function heroHurt(dmg, fromDir, kb) {
  const h = hero;
  h.hp -= dmg; h.state = 'hurt'; h.t = 0.26; h.kb = -fromDir * kb; h.inv = 0.6; h.flash = 0.18; h.combo = 0;
  SFX.hurt(); shake = Math.max(shake, 10);
  floatText(h.x, GROUND - 320 * HERO_SCALE, '-' + dmg, '#ff6b5a', 30);
  if (h.hp <= 0) { h.hp = 0; h.state = 'dead'; h.deadT = 0; slowmo = 0.8; }
}
// враг бьёт героя; возвращает true, если удар прошёл или был принят на щит
function enemyHitHero(e, dmg, isCharge) {
  const h = hero;
  if (h.state === 'dead' || h.y > 70) return;
  const fromDir = sign(e.x - h.x);
  const blocking = h.state === 'block' && h.face === fromDir;
  const hy = GROUND - 180 * HERO_SCALE;
  if (blocking) {
    const pw = 0.22 * (up.rune ? 1.9 : 1);
    if (h.blockT <= pw) {
      e.state = 'stun'; e.t = e.type === 'boss' ? 1.6 : 1.2; e.kb = fromDir * 220 * Math.max(0.4, e.def.kbRes);
      addRage(0.6); h.bashT = 0.3; SFX.parry(); sparks(h.x + fromDir * 60, hy, 18, '#fff3c0', 560);
      floatText(e.x, GROUND - SP[e.def.spr].dh - 30, T.parry, '#fff3c0', 30);
      hitstop = 0.09; shake = Math.max(shake, 9);
      if (up.rune) damageEnemy(e, 1, fromDir, 200);
      if (tutStep < 9) tutStep = 9;
    } else {
      const d = up.rune ? 0 : Math.ceil(dmg * 0.15);
      h.hp -= d; h.kb = -fromDir * (isCharge ? 330 : 150);
      SFX.clang(); sparks(h.x + fromDir * 60, hy, 8, '#ffe2a0'); shake = Math.max(shake, 5);
      if (tutStep === 1) tutStep = 2;
      if (h.hp <= 0) { h.hp = 0; h.state = 'dead'; h.deadT = 0; slowmo = 0.8; }
    }
  } else {
    if (h.inv > 0) return;
    heroHurt(dmg, fromDir, isCharge ? 560 : 300);
  }
}

function updHero(dt) {
  const h = hero;
  h.inv = Math.max(0, h.inv - dt); h.cryT = Math.max(0, h.cryT - dt); h.bashT = Math.max(0, h.bashT - dt); h.comboT -= dt; h.flash = Math.max(0, h.flash - dt); h.parryLock = Math.max(0, h.parryLock - dt);
  h.x += h.kb * dt; h.kb *= Math.pow(0.002, dt);
  if (h.y > 0) {
    h.vy -= GRAVITY * dt; h.y += h.vy * dt;
    if (h.y <= 0) { h.y = 0; h.vy = 0; heroLand(); }
  }
  if (h.state === 'dead') { h.deadT += dt; h.x = clamp(h.x, 70, WORLD - 70); return; }
  const mv = (held('right') ? 1 : 0) - (held('left') ? 1 : 0);
  if (h.state === 'hurt') {
    h.t -= dt; if (h.t <= 0) h.state = h.y > 0 ? 'jump' : 'idle';
  } else if (h.state === 'jump') {
    if (mv) { h.face = mv; h.x += mv * HERO_SPEED * 0.92 * dt; }
    if (input.strikeP && !h.airAtk) { h.airAtk = true; SFX.swing(); }
  } else if (h.state === 'land') {
    h.t -= dt; if (h.t <= 0) h.state = 'idle';
  } else if (h.state === 'kick') {
    h.t += dt;
    if (h.t < 0.1) h.x += h.face * 90 * dt;
    if (!h.hitDone && h.t >= 0.11) { h.hitDone = true; heroKick(); }
    if (h.t >= 0.34) h.state = 'idle';
  } else if (h.state === 'attack') {
    h.t += dt;
    if (h.t < 0.16) h.x += h.face * 130 * dt;
    if (!h.hitDone && h.t >= 0.11) { h.hitDone = true; heroHit(); }
    if (input.strikeP) h.queued = true;
    if (h.t >= 0.32) { h.state = 'idle'; if (h.queued) startAttack(); }
  } else {
    if (input.cryP && h.rage >= RAGE_MAX) warCry();
    if (held('block')) {
      if (h.state !== 'block') { h.state = 'block'; h.blockT = h.parryLock > 0 ? 1 : 0; }
      else h.blockT += dt;
      if (mv) h.face = mv;
    } else {
      if (h.state === 'block') { h.parryLock = 0.3; h.state = 'idle'; }
      if (input.strikeP) startAttack();
      else if (input.kickP) startKick();
      else if (input.jumpP) startJump();
      else if (mv && h.cryT <= 0) { h.face = mv; h.x += mv * HERO_SPEED * dt; h.state = 'walk'; h.walkT += dt; }
      else h.state = 'idle';
    }
  }
  h.x = clamp(h.x, 70, WORLD - 70);
}

// ---------- бой: враги
function updEnemy(e, dt) {
  const d = e.def;
  e.flash = Math.max(0, e.flash - dt); e.lunge = Math.max(0, e.lunge - dt * 4);
  e.x += e.kb * dt; e.kb *= Math.pow(0.002, dt);
  if (e.dead) { e.deadT += dt; return; }
  const dx = hero.x - e.x, dist = Math.abs(dx), dir = sign(dx);
  const alive = hero.state !== 'dead';
  e.moving = false;
  const walk = (dirn, spd) => { e.x += dirn * spd * dt; e.walkT += dt; e.moving = true; };

  switch (e.state) {
    case 'stun':
      e.t -= dt; if (e.t <= 0) { e.state = 'move'; e.cd = Math.max(e.cd, 0.45); }
      break;
    case 'wind':
      e.t -= dt;
      if (e.t <= 0) {
        e.state = 'strike'; e.t = 0.3; e.lunge = 1;
        if (e.type === 'archer') {
          arrows.push({ x: e.x + e.face * 70, y: GROUND - 196, vx: e.face * 650, reflected: false, dead: false });
          SFX.arrow();
        } else if (alive && Math.abs(hero.x - e.x) <= d.range + 40 && (sign(hero.x - e.x) === e.face || dist < 35)) {
          enemyHitHero(e, d.dmg, false);
        } else SFX.swing();
      }
      break;
    case 'strike':
      e.t -= dt; if (e.t <= 0) { e.state = 'move'; e.cd = d.cd * rnd(0.8, 1.25); }
      break;
    case 'cwind':
      e.t -= dt; if (e.t <= 0) { e.state = 'charge'; e.travel = 0; e.hitOnce = false; SFX.swing(); }
      break;
    case 'charge': {
      const step = 780 * dt; e.x += e.face * step; e.travel += step;
      if (Math.random() < 0.5) dust(e.x, GROUND, 1);
      if (!e.hitOnce && alive && Math.abs(hero.x - e.x) < 100) { e.hitOnce = true; enemyHitHero(e, 18, true); }
      if (e.travel > 660 || e.x < 90 || e.x > WORLD - 90 || e.state !== 'charge') {
        if (e.state === 'charge') { e.state = 'tired'; e.t = 1.0; }
      }
      break;
    }
    case 'tired':
      e.t -= dt; if (e.t <= 0) { e.state = 'move'; e.cd = 0.5; }
      break;
    default: // move
      e.face = dir; e.cd -= dt;
      if (!alive) break;
      if (e.type === 'archer') {
        const inside = e.x > 60 && e.x < WORLD - 60;
        if (dist > 520 || !inside) walk(dir, d.speed);
        else if (dist < 270 && e.x > 90 && e.x < WORLD - 90) walk(-dir, d.speed * 0.85);
        if (e.cd <= 0 && dist <= d.range && inside) { e.state = 'wind'; e.t = d.wind; }
      } else {
        const stop = d.range * 0.78 + e.slot * 88;
        if (e.type === 'boss' && e.cd <= 0 && dist > 330 && e.x > 0 && e.x < WORLD && Math.random() < 0.035) {
          e.state = 'cwind'; e.t = 0.95; SFX.roar(); break;
        }
        if (dist > stop + 6) walk(dir, d.speed);
        if (e.cd <= 0 && dist <= d.range && e.slot < 2) { e.state = 'wind'; e.t = d.wind; }
      }
  }
}
function updEnemies(dt) {
  for (const side of [-1, 1]) {
    const m = enemies.filter(e => !e.dead && e.type !== 'archer' && sign(e.x - hero.x) === side)
      .sort((a, b) => Math.abs(a.x - hero.x) - Math.abs(b.x - hero.x));
    m.forEach((e, i) => { e.slot = i; });
  }
  for (const e of enemies) updEnemy(e, dt);
  enemies = enemies.filter(e => !(e.dead && e.deadT > 1.6));
}
function updArrows(dt) {
  const h = hero;
  for (const a of arrows) {
    a.x += a.vx * dt;
    if (a.x < -300 || a.x > WORLD + 300) { a.dead = true; continue; }
    if (a.reflected) {
      for (const e of enemies) {
        if (!e.dead && Math.abs(a.x - e.x) < e.def.rad) { damageEnemy(e, 2 + up.rune, sign(a.vx), 220); SFX.hit(); a.dead = true; break; }
      }
    } else if (!a.passed && h.state !== 'dead' && h.y < 100 && Math.abs(a.x - h.x) < 36) {
      const fromDir = -sign(a.vx);
      if (h.state === 'block' && h.face === fromDir) {
        const pw = 0.22 * (up.rune ? 1.9 : 1);
        if (h.blockT <= pw) {
          a.vx = -a.vx * 1.35; a.reflected = true; h.bashT = 0.3; SFX.parry(); addRage(0.3);
          sparks(a.x, a.y, 12, '#fff3c0', 500);
          if (tutStep < 9 && tutStep >= 1) tutStep = 9;
        } else {
          a.dead = true; SFX.clang(); sparks(a.x, a.y, 6, '#ffe2a0');
          if (tutStep === 1) tutStep = 2;
        }
      } else if (h.inv <= 0) { a.dead = true; heroHurt(8, fromDir, 160); }
      else a.passed = true;
    }
  }
  arrows = arrows.filter(a => !a.dead);
}

// ---------- помощники: побратим и ворон
function updHelpers(dt) {
  if (up.ally) {
    const tx = clamp(hero.x - hero.face * 118, 50, WORLD - 50);
    ally.x += clamp(tx - ally.x, -330 * dt, 330 * dt);
    ally.cd -= dt; ally.lunge = Math.max(0, ally.lunge - dt * 4);
    let best = null, bd = 215;
    for (const e of enemies) { const d = Math.abs(e.x - ally.x); if (!e.dead && d < bd) { best = e; bd = d; } }
    if (best) {
      ally.face = sign(best.x - ally.x);
      if (ally.cd <= 0) { damageEnemy(best, 1, ally.face, 190); SFX.hit(); ally.cd = up.ally >= 2 ? 0.95 : 1.5; ally.lunge = 1; }
    } else if (Math.abs(tx - ally.x) > 4) ally.face = sign(tx - ally.x); else ally.face = hero.face;
  }
  if (up.raven) {
    const r = raven;
    const ox = hero.x + Math.cos(time * 1.3) * 170, oy = 150 + Math.sin(time * 2.1) * 28;
    if (r.state === 'orbit') {
      r.face = -Math.sin(time * 1.3) >= 0 ? 1 : -1;
      r.x = lerp(r.x, ox, Math.min(1, dt * 6)); r.y = lerp(r.y, oy, Math.min(1, dt * 6));
      r.cd -= dt;
      if (r.cd <= 0) {
        const live = enemies.filter(e => !e.dead && e.x > -40 && e.x < WORLD + 40);
        const pick = live.filter(e => e.type === 'archer')[0] || live[Math.floor(Math.random() * live.length)];
        if (pick) { r.state = 'dive'; r.t = 0; r.target = pick; r.sx = r.x; r.sy = r.y; r.face = sign(pick.x - r.x); }
        else r.cd = 0.5;
      }
    } else if (r.state === 'dive') {
      r.t += dt / 0.42;
      const e = r.target, k = r.t * r.t;
      const ty = GROUND - SP[e.def.spr].dh * 0.72;
      r.x = lerp(r.sx, e.x, k); r.y = lerp(r.sy, ty, k);
      if (r.t >= 1) {
        if (!e.dead) { damageEnemy(e, 2, r.face, 160); SFX.hit(); }
        r.state = 'back'; r.t = 0; r.sx = r.x; r.sy = r.y;
      }
    } else {
      r.t += dt / 0.6;
      const k = 1 - (1 - r.t) * (1 - r.t);
      r.x = lerp(r.sx, ox, k); r.y = lerp(r.sy, oy, k);
      if (r.t >= 1) { r.state = 'orbit'; r.cd = up.raven >= 2 ? 2.8 : 4.8; }
    }
  }
}

// ---------- ход боя
function updFight(dt0) {
  if (hitstop > 0) { hitstop -= dt0; updParts(dt0 * 0.2); return; }
  let dt = dt0;
  if (slowmo > 0) { slowmo -= dt0; dt *= 0.35; }
  banner = Math.max(0, banner - dt0);
  shake = Math.max(0, shake - dt0 * 40);
  if (bigText) { bigText.t += dt0; if (bigText.t > 2.4) bigText = null; }

  updHero(dt);
  updEnemies(dt);
  updArrows(dt);
  updHelpers(dt);
  updParts(dt);

  const tgt = clamp(hero.x - W / 2 + hero.face * 70, 0, WORLD - W);
  camX += (tgt - camX) * Math.min(1, dt * 4.5);

  // появление врагов и смена групп
  groupT += dt;
  for (const q of spawnQ) { q.t -= dt; if (q.t <= 0) { spawn(q.type, q.side); q.done = true; } }
  spawnQ = spawnQ.filter(q => !q.done);
  const live = enemies.filter(e => !e.dead).length;
  if (!cleared && !spawnQ.length && live === 0 && hero.state !== 'dead') {
    if (groupIdx < STAGES[stageIdx].length - 1) { groupIdx++; queueGroup(); }
    else { cleared = true; clearT = 0; SFX.win(); }
  }
  if (cleared) {
    clearT += dt0;
    if (clearT > 2.4) {
      if (stageIdx >= STAGES.length - 1) { setScene('final'); letterShown = 0; playMusic('final'); }
      else enterCamp();
    }
  }
  if (hero.state === 'dead' && hero.deadT > 1.3) setScene('dead');

  // тлеющие угольки в воздухе
  if (Math.random() < dt * 14)
    parts.push({ x: camX + rnd(0, W), y: rnd(380, H), vx: rnd(-25, 25), vy: rnd(-70, -25), life: rnd(1.5, 3.5), max: 3.5, color: '#ffb35a', size: rnd(1.2, 2.6), g: 0, type: 'ember' });
}
function updParts(dt) {
  for (const p of parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; }
  parts = parts.filter(p => p.life > 0);
  if (parts.length > 260) parts.splice(0, parts.length - 260);
  for (const f of floats) { f.life -= dt; f.y -= 60 * dt; }
  floats = floats.filter(f => f.life > 0);
  for (const r of rings) r.t += dt;
  rings = rings.filter(r => r.t < 0.6);
}

// ---------- лагерь
function enterCamp() {
  hero.hp = Math.min(hero.maxHp, hero.hp + Math.round(hero.maxHp * 0.5));
  const pool = Object.keys(up).filter(k => up[k] < UP_MAX[k]);
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  cards = pool.slice(0, 3);
  letterShown = 0; campPicked = -1; campOut = 0;
  setScene('camp');
  playMusic('camp');
}
const cardRect = i => ({ x: 470 + i * 262, y: 352, w: 246, h: 300 });
function chooseCard(i) {
  if (scene !== 'camp' || campPicked >= 0 || sceneT < 0.5 || i >= cards.length) return;
  const k = cards[i];
  up[k]++; campPicked = i; SFX.ui(); SFX.clang();
  if (k === 'bread') { hero.maxHp += 30; hero.hp = hero.maxHp; }
}

// ---------- нажатия в меню
const START_BTN = { x: 72, y: 404, w: 300, h: 80 };
const DEAD_BTN = { x: W / 2 - 190, y: 430, w: 380, h: 88 };
const FINAL_BTN = { x: 700, y: 570, w: 420, h: 84 };
function handleTap(p) {
  if (inRect(p, MUTE)) { setMuted(!muted); return true; }
  if (scene === 'title') { if (sceneT > 0.3) { SFX.ui(); newGame(); } return true; }
  if (scene === 'camp') {
    if (campPicked < 0) {
      for (let i = 0; i < cards.length; i++) if (inRect(p, cardRect(i))) { chooseCard(i); return true; }
      letterShown = 9999;
    }
    return true;
  }
  if (scene === 'dead') { if (sceneT > 0.6) { SFX.ui(); startStage(stageIdx, true); } return true; }
  if (scene === 'final') {
    if (letterShown < T.finalText.length) letterShown = 9999;
    else if (inRect(p, FINAL_BTN)) { SFX.ui(); setScene('title'); playMusic('title'); }
    return true;
  }
  return false;
}
function uiConfirm() {
  if (scene === 'title' && sceneT > 0.3) { SFX.ui(); newGame(); }
  else if (scene === 'dead' && sceneT > 0.6) { SFX.ui(); startStage(stageIdx, true); }
  else if (scene === 'final') { if (letterShown < T.finalText.length) letterShown = 9999; else { setScene('title'); playMusic('title'); } }
  else if (scene === 'camp' && campPicked < 0) letterShown = 9999;
}

function update(dt) {
  sceneT += dt; time += dt;
  if (scene === 'fight') updFight(dt);
  else if (scene === 'dead') { updParts(dt * 0.3); }
  else if (scene === 'camp') {
    letterShown += dt * 42;
    if (campPicked >= 0) { campOut += dt; if (campOut > 0.9) startStage(stageIdx + 1, false); }
    ambientEmbers(dt, 300, 520, 8);
    updParts(dt);
  } else if (scene === 'final') { letterShown += dt * 30; ambientEmbers(dt, 0, W, 10); updParts(dt); }
  else if (scene === 'title') { ambientEmbers(dt, 0, W, 12); updParts(dt); }
}
function ambientEmbers(dt, x0, x1, rate) {
  if (Math.random() < dt * rate)
    parts.push({ x: rnd(x0, x1), y: rnd(420, H), vx: rnd(-20, 20), vy: rnd(-80, -30), life: rnd(1.5, 3.5), max: 3.5, color: '#ffb35a', size: rnd(1.2, 2.8), g: 0, type: 'ember' });
}

// ====================================================================
//  ОТРИСОВКА
// ====================================================================
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r); ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y); ctx.closePath();
}
function font(size, weight, italic) { ctx.font = (italic ? 'italic ' : '') + (weight || 700) + ' ' + size + 'px ' + SERIF; }
function text(s, x, y, size, color, align, weight, shadow) {
  font(size, weight); ctx.textAlign = align || 'left'; ctx.textBaseline = 'alphabetic';
  if (shadow !== false) { ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillText(s, x + 2, y + 2); }
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
function gold(y, size) {
  const g = ctx.createLinearGradient(0, y - size, 0, y + size * 0.15);
  g.addColorStop(0, '#fff3c4'); g.addColorStop(0.5, '#e7b653'); g.addColorStop(1, '#8f5d18');
  return g;
}
function wrapLines(s, maxW) {
  const words = s.split(' '), lines = []; let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}
function paragraph(s, x, y, maxW, size, lh, color, italic, shownChars) {
  font(size, 400, italic); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const lines = wrapLines(s, maxW);
  let left = shownChars == null ? 1e9 : shownChars;
  for (let i = 0; i < lines.length && left > 0; i++) {
    const part = lines[i].slice(0, Math.max(0, Math.floor(left)));
    ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillText(part, x + 1.5, y + i * lh + 1.5);
    ctx.fillStyle = color; ctx.fillText(part, x, y + i * lh);
    left -= lines[i].length + 1;
  }
  return lines.length * lh;
}
function button(r, label, pulse) {
  const k = pulse ? 0.5 + 0.5 * Math.sin(time * 4) : 0;
  rr(r.x, r.y, r.w, r.h, 14);
  const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
  g.addColorStop(0, 'rgba(92,58,18,0.95)'); g.addColorStop(1, 'rgba(38,22,8,0.95)');
  ctx.fillStyle = g; ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(240,200,110,' + (0.75 + k * 0.25) + ')'; ctx.stroke();
  text(label, r.x + r.w / 2, r.y + r.h / 2 + 12, 34, '#ffe9b0', 'center', 700);
}

// спрайт: (x, y) — точка под ногами, face — куда смотрит (1 вправо, -1 влево)
function drawSprite(k, x, y, face, o) {
  const s = SP[k], im = IMG[k]; if (!im) return;
  o = o || {};
  const dh = s.dh * (o.scale || 1), dw = dh * s.w / s.h;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(face, 1);                 // дальше +x — это «вперёд»
  if (o.ox) ctx.translate(o.ox, 0);
  if (o.rot) ctx.rotate(o.rot);
  if (o.sx || o.sy) ctx.scale(o.sx || 1, o.sy || 1);
  ctx.scale(s.faces, 1);              // родное направление картинки
  if (o.alpha != null) ctx.globalAlpha = o.alpha;
  ctx.drawImage(im, -s.ax * dw, -dh, dw, dh);
  if (o.flash > 0 && FLASH[k]) { ctx.globalAlpha = (o.alpha == null ? 1 : o.alpha) * Math.min(1, o.flash); ctx.drawImage(FLASH[k], -s.ax * dw, -dh, dw, dh); }
  ctx.restore();
}
function shadow(x, w, a) {
  ctx.fillStyle = 'rgba(0,0,0,' + (a == null ? 0.38 : a) + ')';
  ctx.beginPath(); ctx.ellipse(x, GROUND + 3, w, 11, 0, 0, Math.PI * 2); ctx.fill();
}

function drawHero() {
  const h = hero;
  let k = 'hero_guard', o = { flash: h.flash * 5 };
  if (h.state === 'attack') {
    // три кадра удара: замах -> удар -> добивание
    if (h.t < 0.085) { k = 'hero_windup'; o.ox = -10 * (1 - h.t / 0.085); }
    else if (h.t < 0.21) { k = 'hero_strike'; const p = (h.t - 0.085) / 0.125; o.ox = 26 * Math.sin(p * Math.PI); o.rot = 0.06 * Math.sin(p * Math.PI); }
    else { k = 'hero_follow'; o.ox = 16 * (1 - clamp((h.t - 0.21) / 0.11, 0, 1)); }
  } else if (h.state === 'kick') {
    if (h.t < 0.09 || h.t > 0.28) k = 'hero_kick1';
    else { k = 'hero_kick2'; o.ox = 14 * Math.sin((h.t - 0.09) / 0.19 * Math.PI); }
  } else if (h.state === 'jump') {
    k = h.airAtk ? 'hero_airchop' : 'hero_jump';
    o.rot = h.airAtk ? clamp(-h.vy / 5200, -0.05, 0.22) : clamp(-h.vy / 7000, -0.1, 0.1);
  } else if (h.state === 'land') { k = 'hero_land'; o.sy = 1 - 0.05 * Math.max(0, h.t - 0.05) / 0.23; }
  else if (h.state === 'block') {
    if (h.bashT > 0) { k = 'hero_bash'; o.ox = 22 * Math.sin(h.bashT / 0.3 * Math.PI); }
    else { k = 'hero_block'; o.ox = h.blockT < 0.1 ? 8 : 0; }
  }
  else if (h.state === 'walk') { const wk = walkFrame('hero', h.walkT, 7.5); if (wk) k = wk; else o.rot = Math.sin(h.walkT * 12) * 0.03; }
  else if (h.state === 'hurt') { k = 'hero_hurt'; o.rot = -0.05; }
  else if (h.state === 'dead') {
    // сначала отшатывается, потом опускается на колено, опершись на сокиру
    if (h.deadT < 0.2) { k = 'hero_hurt'; o.rot = -0.1 * (h.deadT / 0.2); }
    else { k = 'hero_kneel'; o.sy = 1 + 0.08 * Math.max(0, 1 - (h.deadT - 0.2) / 0.25); }
  }
  else if (h.cryT > 0) { k = 'hero_cry'; o.sy = 1 + 0.025 * Math.sin((0.62 - h.cryT) * 30) * (h.cryT / 0.62); }
  else if (cleared && clearT > 0.3 && h.state === 'idle') { k = 'hero_win'; o.sy = 1 + Math.sin(time * 3) * 0.01; }
  else { o.sy = 1 + Math.sin(time * 2.3) * 0.012; }
  const bob = h.state === 'walk' && !WALK.hero ? -Math.abs(Math.sin(h.walkT * 12)) * 7 : 0;
  if (h.inv > 0 && h.state !== 'dead' && Math.floor(time * 24) % 2 === 0) o.alpha = 0.55;
  if (!SP[k]) k = 'hero_guard';
  const lift = clamp(h.y / 260, 0, 1);
  shadow(h.x, 70 * HERO_SCALE * (1 - 0.45 * lift), 0.38 * (1 - 0.5 * lift));
  // при смене позы прежний кадр на мгновение остаётся полупрозрачным — движение выглядит мягче
  if (k !== h.sprK) { h.sprPrev = h.sprK; h.sprK = k; h.sprT = time; }
  const fade = 1 - (time - h.sprT) / 0.06;
  if (fade > 0 && h.sprPrev && SP[h.sprPrev] && h.state !== 'dead') drawSprite(h.sprPrev, h.x, GROUND - h.y, h.face, { alpha: 0.45 * fade });
  drawSprite(k, h.x, GROUND - h.y + bob, h.face, o);
  // дуга удара
  if (h.state === 'attack' && h.t > 0.06 && h.t < 0.26) {
    const p = (h.t - 0.06) / 0.2, heavy = h.combo === 3;
    const reach = 150 + up.sweep * 55 + (heavy ? 20 : 0);
    ctx.save();
    ctx.translate(h.x, GROUND - 185 * HERO_SCALE); ctx.scale(h.face, 1);
    ctx.globalAlpha = (1 - p) * 0.85;
    ctx.lineCap = 'round';
    ctx.strokeStyle = heavy ? '#ffd27a' : '#fff1cf'; ctx.lineWidth = heavy ? 24 : 16;
    ctx.beginPath(); ctx.arc(20, 0, reach, -1.25 + p * 0.5, 0.2 + p * 0.9); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(20, 0, reach + 4, -1.0 + p * 0.6, 0.35 + p * 0.9); ctx.stroke();
    ctx.restore();
  }
}

function drawEnemy(e) {
  const d = e.def, s = SP[d.spr], o = { flash: e.flash * 7 };
  let bob = 0, spr = d.spr;
  if (e.dead) {
    o.rot = -Math.min(1, e.deadT / 0.45) * 1.5;
    o.alpha = 1 - clamp((e.deadT - 0.9) / 0.7, 0, 1);
  } else if (e.state === 'wind') {
    const p = 1 - e.t / d.wind;
    if (SP[d.spr + '_wind']) { spr = d.spr + '_wind'; o.ox = -12 * Math.min(1, p * 2); o.sy = 1 + 0.02 * Math.sin(p * Math.PI); }
    else o.rot = -0.17 * Math.min(1, p * 2);
  } else if (e.state === 'strike') {
    if (SP[d.spr + '_hit']) { spr = d.spr + '_hit'; o.ox = 30 * e.lunge; }
    else { o.ox = 38 * e.lunge; o.rot = 0.2 * e.lunge; }
  } else if (e.state === 'stun') {
    if (SP[d.spr + '_hurt']) { spr = d.spr + '_hurt'; o.rot = Math.sin(time * 20) * 0.015; }
    else o.rot = -0.1 + Math.sin(time * 20) * 0.015;
  } else if (e.state === 'cwind') {
    o.rot = -0.2; o.ox = Math.sin(time * 60) * 4;
  } else if (e.state === 'charge') {
    const cs = SP[d.spr + '_charge'] ? d.spr + '_charge' : d.spr, cr = cs === d.spr ? 0.24 : 0;
    spr = cs; o.rot = cr;
    drawSprite(cs, e.x - e.face * 70, GROUND, e.face, { rot: cr, alpha: 0.25 });
    drawSprite(cs, e.x - e.face * 140, GROUND, e.face, { rot: cr, alpha: 0.12 });
  } else if (e.state === 'tired') {
    o.rot = 0.12; o.sy = 0.97 + Math.sin(time * 7) * 0.02;
  } else if (e.moving) {
    const wk = walkFrame(d.spr, e.walkT, clamp(d.speed / 18, 3.2, 6));
    if (wk) spr = wk;
    else { bob = -Math.abs(Math.sin(e.walkT * 8)) * 5; o.rot = Math.sin(e.walkT * 8) * 0.03; }
  } else { o.sy = 1 + Math.sin(time * 2 + e.walkT) * 0.012; }
  // свежий удар по тяжёлому орку: на мгновение кадр «получил»
  if (!e.dead && e.flash > 0.05 && (e.state === 'move' || e.state === 'tired') && SP[d.spr + '_hurt']) { spr = d.spr + '_hurt'; o.rot = 0; }
  if (e.dead && SP[d.spr + '_hurt']) spr = d.spr + '_hurt';

  if (!e.dead) shadow(e.x, d.rad * 1.25);
  // красная метка — сейчас ударит
  if (!e.dead && (e.state === 'wind' || e.state === 'cwind')) {
    const total = e.state === 'wind' ? d.wind : 0.95, p = 1 - e.t / total;
    ctx.fillStyle = 'rgba(255,40,20,' + (0.18 + 0.3 * p) + ')';
    ctx.beginPath(); ctx.ellipse(e.x, GROUND + 3, d.rad * 1.5 + 20, 15, 0, 0, Math.PI * 2); ctx.fill();
  }
  // мягкая смена позы, как у героя
  if (spr !== e.sprK) { e.sprPrev = e.sprK; e.sprK = spr; e.sprT = time; }
  const fade = 1 - (time - e.sprT) / 0.07;
  if (fade > 0 && e.sprPrev && SP[e.sprPrev] && !e.dead && e.state !== 'charge') drawSprite(e.sprPrev, e.x, GROUND, e.face, { alpha: 0.4 * fade });
  drawSprite(spr, e.x, GROUND + bob, e.face, o);
  if (e.dead) return;
  const top = GROUND - s.dh - 14;
  if (e.state === 'wind' || e.state === 'cwind') {
    const pulse = 1 + Math.sin(time * 26) * 0.14;
    const sz = (e.def.armor ? 62 : 48) * pulse;
    text(e.state === 'cwind' ? '!!' : '!', e.x, top - 6, sz, '#ff3b22', 'center', 900);
  } else if (e.state === 'stun') {
    for (let i = 0; i < 3; i++) {
      const a = time * 6 + i * 2.1;
      ctx.fillStyle = '#ffe07a';
      ctx.beginPath(); ctx.arc(e.x + Math.cos(a) * 30, top + 6 + Math.sin(a) * 8, 5, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (e.type !== 'boss' && e.maxHp > 3 && e.hp < e.maxHp) {
    const w = 90;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(e.x - w / 2 - 2, top - 34, w + 4, 11);
    ctx.fillStyle = '#c63a2a'; ctx.fillRect(e.x - w / 2, top - 32, w * clamp(e.hp / e.maxHp, 0, 1), 7);
  }
}

function drawWorld() {
  const sx = shake > 0 ? rnd(-shake, shake) : 0, sy = shake > 0 ? rnd(-shake, shake) * 0.6 : 0;
  ctx.save();
  ctx.translate(Math.round(-camX + sx), Math.round(sy));
  if (IMG.bg_arena) ctx.drawImage(IMG.bg_arena, 0, 0, WORLD, H);
  // затемнение у земли, чтобы фигуры читались
  const g = ctx.createLinearGradient(0, GROUND - 60, 0, H);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
  ctx.fillStyle = g; ctx.fillRect(0, GROUND - 60, WORLD, H - GROUND + 60);

  for (const e of enemies) if (e.dead) drawEnemy(e);
  if (up.ally) {
    shadow(ally.x, 60 * ALLY_SCALE, 0.3);
    drawSprite('ally', ally.x, GROUND, ally.face, { ox: 30 * ally.lunge, rot: 0.08 * ally.lunge, sy: 1 + Math.sin(time * 2.1 + 1) * 0.012 });
  }
  const live = enemies.filter(e => !e.dead).sort((a, b) => Math.abs(b.x - hero.x) - Math.abs(a.x - hero.x));
  for (const e of live) drawEnemy(e);
  drawHero();

  for (const a of arrows) {
    const d = sign(a.vx);
    ctx.strokeStyle = a.reflected ? '#ffe9a8' : '#2a2018'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(a.x - d * 46, a.y); ctx.lineTo(a.x, a.y); ctx.stroke();
    ctx.fillStyle = a.reflected ? '#fff' : '#9aa0a6';
    ctx.beginPath(); ctx.moveTo(a.x + d * 10, a.y); ctx.lineTo(a.x - d * 4, a.y - 5); ctx.lineTo(a.x - d * 4, a.y + 5); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a.x - d * 50, a.y); ctx.lineTo(a.x - d * 110, a.y); ctx.stroke();
  }
  if (up.raven) {
    const flap = 1 + Math.sin(time * 16) * 0.16;
    drawSprite('raven', raven.x, raven.y + 40, raven.face, { sy: flap, rot: raven.state === 'dive' ? 0.5 : 0 });
  }
  for (const r of rings) {
    const p = r.t / 0.6;
    ctx.strokeStyle = 'rgba(255,214,120,' + (1 - p) + ')'; ctx.lineWidth = 14 * (1 - p) + 2;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, 60 + p * 560, 30 + p * 240, 0, 0, Math.PI * 2); ctx.stroke();
  }
  drawParts();
  for (const f of floats) {
    ctx.globalAlpha = clamp(f.life / f.max * 1.6, 0, 1);
    text(f.s, f.x, f.y, f.size, f.color, 'center', 900);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}
function drawParts() {
  for (const p of parts) {
    const a = clamp(p.life / p.max * 1.5, 0, 1);
    if (p.type === 'dust') {
      ctx.fillStyle = p.color + (a * 0.35) + ')';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2); ctx.fill();
    } else if (p.type === 'spark') {
      ctx.strokeStyle = p.color; ctx.globalAlpha = a; ctx.lineWidth = p.size;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
    } else {
      ctx.globalAlpha = a * (0.6 + 0.4 * Math.sin(time * 9 + p.x));
      ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawHUD() {
  const h = hero;
  // портрет
  ctx.save();
  ctx.beginPath(); ctx.arc(62, 62, 40, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
  if (IMG.face) ctx.drawImage(IMG.face, 22, 22, 80, 80);
  ctx.restore();
  ctx.lineWidth = 4; ctx.strokeStyle = '#e7b653'; ctx.beginPath(); ctx.arc(62, 62, 40, 0, Math.PI * 2); ctx.stroke();
  text(T.heroName, 116, 40, 24, '#ffe9b0', 'left', 700);
  // здоровье
  const bw = 300;
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; rr(114, 50, bw + 4, 24, 6); ctx.fill();
  const hp = clamp(h.hp / h.maxHp, 0, 1);
  const hg = ctx.createLinearGradient(0, 52, 0, 72); hg.addColorStop(0, '#e2553f'); hg.addColorStop(1, '#8e1f16');
  ctx.fillStyle = hg; if (hp > 0) { rr(116, 52, bw * hp, 20, 5); ctx.fill(); }
  text(Math.ceil(h.hp) + ' / ' + h.maxHp, 116 + bw / 2, 68, 16, '#fff', 'center', 700);
  // ярость
  const rg = clamp(h.rage / RAGE_MAX, 0, 1), full = rg >= 1;
  ctx.fillStyle = 'rgba(0,0,0,0.6)'; rr(114, 80, 204, 14, 5); ctx.fill();
  ctx.fillStyle = full ? (Math.sin(time * 9) > 0 ? '#fff0b0' : '#ffc94d') : '#d9a03a';
  if (rg > 0) { rr(116, 82, 200 * rg, 10, 4); ctx.fill(); }
  // бой
  text((stageIdx + 1) + ' / ' + STAGES.length + ' · ' + T.stages[stageIdx], W / 2, 36, 22, '#e9d9b0', 'center', 700);
  // вожак
  const boss = enemies.find(e => e.type === 'boss' && !e.dead);
  if (boss) {
    const w = 520, x = W / 2 - w / 2;
    ctx.fillStyle = 'rgba(0,0,0,0.65)'; rr(x - 3, 96, w + 6, 22, 6); ctx.fill();
    if (boss.hp > 0) { ctx.fillStyle = '#a01c2a'; rr(x, 99, w * clamp(boss.hp / boss.maxHp, 0, 1), 16, 4); ctx.fill(); }
  }
  drawMute();
  drawButtons();

  if (banner > 0) {
    const a = clamp(Math.min(banner, 2.6 - banner) * 2.2, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(0,0,0,0.45)'; ctx.fillRect(0, 250, W, 150);
    font(64, 700); ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillText(T.stages[stageIdx], W / 2 + 3, 348);
    ctx.fillStyle = gold(345, 64); ctx.fillText(T.stages[stageIdx], W / 2, 345);
    text(T.fightLabel + ' ' + (stageIdx + 1), W / 2, 288, 24, '#e9d9b0', 'center', 400);
    ctx.globalAlpha = 1;
  }
  if (bigText && banner <= 0) {
    ctx.globalAlpha = clamp(Math.min(bigText.t, 2.4 - bigText.t) * 3, 0, 1);
    text(bigText.s, W / 2, 200, 40, '#ff8a6a', 'center', 700);
    ctx.globalAlpha = 1;
  }
  if (cleared) {
    ctx.globalAlpha = clamp(clearT * 2, 0, 1);
    font(96, 700); ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillText(T.win, W / 2 + 4, 344);
    ctx.fillStyle = gold(340, 96); ctx.fillText(T.win, W / 2, 340);
    ctx.globalAlpha = 1;
  }
  if (tutStep < 3 && banner <= 0 && !cleared && hero.state !== 'dead') {
    const s = T.tutorial[tutStep];
    font(24, 700); const w = ctx.measureText(s).width + 48;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; rr(W / 2 - w / 2, 108, w, 46, 12); ctx.fill();
    text(s, W / 2, 140, 24, '#fff3d0', 'center', 700, false);
  }
}
function drawMute() {
  const m = MUTE;
  ctx.fillStyle = 'rgba(0,0,0,0.45)'; rr(m.x, m.y, m.w, m.h, 10); ctx.fill();
  ctx.fillStyle = '#e9d9b0'; ctx.strokeStyle = '#e9d9b0'; ctx.lineWidth = 3;
  const cx = m.x + 20, cy = m.y + m.h / 2;
  ctx.beginPath(); ctx.moveTo(cx - 8, cy - 6); ctx.lineTo(cx - 1, cy - 6); ctx.lineTo(cx + 8, cy - 13); ctx.lineTo(cx + 8, cy + 13); ctx.lineTo(cx - 1, cy + 6); ctx.lineTo(cx - 8, cy + 6); ctx.closePath(); ctx.fill();
  if (muted) { ctx.beginPath(); ctx.moveTo(cx + 14, cy - 8); ctx.lineTo(cx + 26, cy + 8); ctx.moveTo(cx + 26, cy - 8); ctx.lineTo(cx + 14, cy + 8); ctx.stroke(); }
  else { ctx.beginPath(); ctx.arc(cx + 8, cy, 10, -0.8, 0.8); ctx.stroke(); ctx.beginPath(); ctx.arc(cx + 8, cy, 17, -0.8, 0.8); ctx.stroke(); }
}
function drawButtons() {
  const draw = (k, label, key) => {
    const b = BTN[k], on = held(k) || (k === 'strike' && hero.state === 'attack') || (k === 'kick' && hero.state === 'kick') || (k === 'jump' && hero.y > 0);
    ctx.fillStyle = on ? 'rgba(231,182,83,0.45)' : 'rgba(10,8,6,0.42)';
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(240,205,125,' + (on ? 0.95 : 0.6) + ')'; ctx.stroke();
    if (k === 'left' || k === 'right') {
      const d = k === 'left' ? -1 : 1;
      ctx.fillStyle = 'rgba(255,236,190,0.9)';
      ctx.beginPath(); ctx.moveTo(b.x + d * 24, b.y); ctx.lineTo(b.x - d * 14, b.y - 24); ctx.lineTo(b.x - d * 14, b.y + 24); ctx.closePath(); ctx.fill();
    } else text(label, b.x, b.y + 9, k === 'strike' ? 28 : 22, 'rgba(255,236,190,0.95)', 'center', 700);
    if (!touchUsed && key) text(key, b.x, b.y + b.r - 12, 14, 'rgba(255,236,190,0.6)', 'center', 400, false);
  };
  draw('left', '', 'A'); draw('right', '', 'D');
  draw('block', T.shield, 'K'); draw('strike', T.strike, 'J');
  draw('kick', T.kick, 'I');
  draw('jump', '', 'W');
  { const b = BTN.jump; ctx.fillStyle = 'rgba(255,236,190,0.9)';
    ctx.beginPath(); ctx.moveTo(b.x, b.y - 24); ctx.lineTo(b.x - 24, b.y + 12); ctx.lineTo(b.x + 24, b.y + 12); ctx.closePath(); ctx.fill(); }
  // клич — круг заполняется яростью
  const b = BTN.cry, rg = clamp(hero.rage / RAGE_MAX, 0, 1), full = rg >= 1;
  const pul = full ? 1 + Math.sin(time * 8) * 0.06 : 1;
  ctx.fillStyle = full ? 'rgba(231,150,40,0.7)' : 'rgba(10,8,6,0.42)';
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r * pul, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,0.15)'; ctx.stroke();
  ctx.strokeStyle = full ? '#fff0b0' : '#e7b653';
  ctx.beginPath(); ctx.arc(b.x, b.y, b.r * pul, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rg); ctx.stroke();
  text(T.cry, b.x, b.y + 8, 20, full ? '#fff' : 'rgba(255,236,190,0.55)', 'center', 700);
  if (!touchUsed) text('L', b.x, b.y + b.r - 10, 14, 'rgba(255,236,190,0.6)', 'center', 400, false);
}

// Заставка. Одна левая кромка (x = 72) для всего текста, три группы сверху вниз:
// название с подзаголовком -> кнопка -> управление у нижнего поля. Герой занимает правую часть.
const TITLE_X = 72;
function drawKeycap(label, x, y) {
  rr(x, y, 32, 32, 7);
  ctx.fillStyle = 'rgba(24,16,9,0.78)'; ctx.fill();
  ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(240,200,110,0.65)'; ctx.stroke();
  text(label, x + 16, y + 23, 19, '#ffe9b0', 'center', 700, false);
}
function drawTitle() {
  // появление по очереди: название, подзаголовок, кнопка, управление
  const ease = t => { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); };
  const A = d => ease((sceneT - d) / 0.45);
  if (IMG.bg_arena) ctx.drawImage(IMG.bg_arena, -80, 0, WORLD, H);
  ctx.fillStyle = 'rgba(8,6,5,0.26)'; ctx.fillRect(0, 0, W, H);
  if (FADE.portrait_a) ctx.drawImage(FADE.portrait_a, W - 624, -44, 624, 832);
  // затемнение только там, где текст: слева и узкая полоса снизу
  let g = ctx.createLinearGradient(0, 0, 860, 0);
  g.addColorStop(0, 'rgba(8,6,5,0.9)'); g.addColorStop(0.55, 'rgba(8,6,5,0.62)'); g.addColorStop(1, 'rgba(8,6,5,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 860, H);
  g = ctx.createLinearGradient(0, H - 200, 0, H);
  g.addColorStop(0, 'rgba(8,6,5,0)'); g.addColorStop(1, 'rgba(8,6,5,0.7)');
  ctx.fillStyle = g; ctx.fillRect(0, H - 200, W, 200);
  drawParts();

  // 1. название (перенос в тексте — \n), ширина подгоняется под левую колонку
  const tl = T.title.split('\n');
  let ts = tl.length > 1 ? 112 : 150;
  font(ts, 700); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const tw = Math.max.apply(null, tl.map(s => ctx.measureText(s).width));
  if (tw > 600) { ts = Math.floor(ts * 600 / tw); font(ts, 700); }
  const base = 296;                       // базовая линия последней строки названия
  let a = A(0);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(0, 14 * (1 - a));
  ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 22; ctx.shadowOffsetY = 5;
  tl.forEach((s, i) => {
    const y = base - (tl.length - 1 - i) * ts;
    ctx.fillStyle = gold(y, ts); ctx.fillText(s, TITLE_X - 3, y);   // -3: оптическая компенсация засечек
  });
  ctx.restore();

  // 2. подзаголовок с золотой чертой
  a = A(0.12);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(0, 12 * (1 - a));
  ctx.fillStyle = '#e7b653'; ctx.fillRect(TITLE_X, base + 43, 48, 3);
  text(T.subtitle, TITLE_X + 64, base + 56, 32, '#e9d9b0', 'left', 400);
  ctx.restore();

  // 3. главная кнопка
  a = A(0.24);
  ctx.save(); ctx.globalAlpha = a; ctx.translate(0, 12 * (1 - a));
  button(START_BTN, T.start, true);
  ctx.restore();

  // 4. управление: подпись, тонкая линия и сетка 3 x 2
  a = A(0.38);
  ctx.save(); ctx.globalAlpha = a;
  const ly = 560;
  font(15, 700); ctx.textAlign = 'left';
  const cap = T.controls.toUpperCase().split('').join('\u200A\u200A');
  ctx.fillStyle = 'rgba(231,182,83,0.9)'; ctx.fillText(cap, TITLE_X, ly);
  const cw = ctx.measureText(cap).width;
  ctx.fillStyle = 'rgba(231,182,83,0.3)'; ctx.fillRect(TITLE_X + cw + 16, ly - 6, 584 - cw - 16, 1);
  if (touchUsed || COARSE) {
    T.hintTouch.forEach((s, i) => text(s, TITLE_X, ly + 44 + i * 36, 24, 'rgba(233,217,176,0.92)', 'left', 400));
  } else {
    T.keys.forEach((k, i) => {
      let x = TITLE_X + (i % 3) * 200; const y = ly + 20 + Math.floor(i / 3) * 44;
      k[0].forEach(c => { drawKeycap(c, x, y); x += 38; });
      text(k[1], x + 6, y + 23, 21, 'rgba(233,217,176,0.95)', 'left', 400);
    });
  }
  ctx.restore();
  drawMute();
}

function upIcon(k, cx, cy) {
  ctx.save(); ctx.translate(cx, cy);
  ctx.strokeStyle = '#f0cd7d'; ctx.fillStyle = '#f0cd7d'; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  if (k === 'axe') { ctx.moveTo(-14, 26); ctx.lineTo(10, -22); ctx.stroke(); ctx.beginPath(); ctx.moveTo(6, -26); ctx.quadraticCurveTo(34, -24, 30, 4); ctx.lineTo(12, -8); ctx.closePath(); ctx.fill(); }
  else if (k === 'rune') { ctx.arc(0, 0, 27, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, -16); ctx.lineTo(0, 16); ctx.moveTo(0, -16); ctx.lineTo(12, -4); ctx.lineTo(0, 6); ctx.stroke(); }
  else if (k === 'raven') { ctx.moveTo(-30, -6); ctx.quadraticCurveTo(-14, -22, 0, 2); ctx.quadraticCurveTo(14, -22, 30, -6); ctx.stroke(); ctx.beginPath(); ctx.arc(0, 8, 5, 0, Math.PI * 2); ctx.fill(); }
  else if (k === 'ally') { ctx.arc(-12, -12, 9, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(14, -12, 9, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.moveTo(-26, 24); ctx.quadraticCurveTo(-12, -4, 1, 24); ctx.moveTo(1, 24); ctx.quadraticCurveTo(14, -4, 28, 24); ctx.stroke(); }
  else if (k === 'bread') { ctx.ellipse(0, 4, 30, 18, 0, 0, Math.PI * 2); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-12, -4); ctx.lineTo(-6, 10); ctx.moveTo(0, -6); ctx.lineTo(6, 10); ctx.moveTo(12, -4); ctx.lineTo(18, 8); ctx.stroke(); }
  else if (k === 'sweep') { ctx.arc(-6, 6, 30, -1.5, 0.6); ctx.stroke(); ctx.beginPath(); ctx.arc(-6, 6, 17, -1.3, 0.4); ctx.stroke(); }
  else { ctx.moveTo(0, -28); ctx.quadraticCurveTo(24, -4, 12, 18); ctx.quadraticCurveTo(0, 32, -12, 18); ctx.quadraticCurveTo(-24, -2, -4, -10); ctx.quadraticCurveTo(-2, -20, 0, -28); ctx.fill(); }
  ctx.restore();
}

function drawCamp() {
  if (IMG.bg_camp) ctx.drawImage(IMG.bg_camp, 0, 0, W, H);
  const g = ctx.createLinearGradient(400, 0, 640, 0);
  g.addColorStop(0, 'rgba(8,6,5,0)'); g.addColorStop(1, 'rgba(8,6,5,0.9)');
  ctx.fillStyle = g; ctx.fillRect(400, 0, 240, H);
  ctx.fillStyle = 'rgba(8,6,5,0.9)'; ctx.fillRect(640, 0, W - 640, H);
  drawParts();
  // портрет
  const px = 48, py = 28, pw = 300, ph = 400;
  ctx.save(); rr(px, py, pw, ph, 14); ctx.clip();
  if (IMG.portrait_b) ctx.drawImage(IMG.portrait_b, px, py, pw, ph);
  ctx.restore();
  rr(px, py, pw, ph, 14); ctx.lineWidth = 4; ctx.strokeStyle = '#e7b653'; ctx.stroke();
  text(T.heroName, px + pw / 2, py + ph + 34, 26, '#ffe9b0', 'center', 700);
  // письмо
  font(30, 700); ctx.textAlign = 'left'; ctx.fillStyle = gold(74, 30); ctx.fillText(T.lettersTitle, 470, 74);
  ctx.fillStyle = '#e7b653'; ctx.fillRect(470, 88, 150, 2);
  const letter = T.letters[stageIdx] || '';
  paragraph(letter, 470, 130, 760, 25, 36, '#f1e6c8', true, letterShown);
  text(T.campChoose, 470, 332, 20, 'rgba(233,217,176,0.8)', 'left', 400);
  // карточки
  for (let i = 0; i < cards.length; i++) {
    const r = cardRect(i), k = cards[i], u = T.upgrades[k];
    const picked = campPicked === i, other = campPicked >= 0 && !picked;
    ctx.globalAlpha = other ? 0.3 : 1;
    rr(r.x, r.y, r.w, r.h, 14);
    const cg = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
    cg.addColorStop(0, picked ? 'rgba(120,80,24,0.96)' : 'rgba(52,36,18,0.94)'); cg.addColorStop(1, 'rgba(20,14,8,0.96)');
    ctx.fillStyle = cg; ctx.fill();
    ctx.lineWidth = picked ? 5 : 3; ctx.strokeStyle = picked ? '#fff0b0' : 'rgba(231,182,83,0.85)'; ctx.stroke();
    upIcon(k, r.x + r.w / 2, r.y + 62);
    font(23, 700); ctx.textAlign = 'center';
    const nl = wrapLines(u.name, r.w - 28);
    nl.forEach((ln, j) => { ctx.fillStyle = '#ffe9b0'; ctx.fillText(ln, r.x + r.w / 2, r.y + 130 + j * 28); });
    font(18, 400);
    const dl = wrapLines(u.desc, r.w - 34);
    dl.forEach((ln, j) => { ctx.fillStyle = '#d9ccaa'; ctx.fillText(ln, r.x + r.w / 2, r.y + 138 + nl.length * 28 + j * 24); });
    for (let j = 0; j < UP_MAX[k]; j++) {
      ctx.fillStyle = j < up[k] ? '#e7b653' : 'rgba(231,182,83,0.25)';
      ctx.beginPath(); ctx.arc(r.x + r.w / 2 + (j - (UP_MAX[k] - 1) / 2) * 20, r.y + r.h - 22, 6, 0, Math.PI * 2); ctx.fill();
    }
    if (!touchUsed) text(String(i + 1), r.x + 18, r.y + 30, 18, 'rgba(233,217,176,0.5)', 'left', 400, false);
    ctx.globalAlpha = 1;
  }
  drawMute();
  if (campPicked >= 0) { ctx.fillStyle = 'rgba(0,0,0,' + clamp((campOut - 0.4) * 2, 0, 1) + ')'; ctx.fillRect(0, 0, W, H); }
}

function drawDead() {
  drawWorld();
  ctx.fillStyle = 'rgba(10,4,4,' + clamp(sceneT * 1.5, 0, 0.72) + ')'; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = clamp(sceneT * 2, 0, 1);
  font(60, 700); ctx.textAlign = 'center'; ctx.fillStyle = gold(300, 60); ctx.fillText(T.deadTitle, W / 2, 300);
  text(T.deadText, W / 2, 360, 26, '#e9d9b0', 'center', 400);
  button(DEAD_BTN, T.deadBtn, true);
  ctx.globalAlpha = 1;
}

function drawFinal() {
  if (IMG.bg_arena) ctx.drawImage(IMG.bg_arena, 0, 0, WORLD, H);
  ctx.fillStyle = 'rgba(40,22,6,0.35)'; ctx.fillRect(0, 0, W, H);
  if (FADE.portrait_b) ctx.drawImage(FADE.portrait_b, 0, -40, 600, 800);
  const g = ctx.createLinearGradient(520, 0, W, 0);
  g.addColorStop(0, 'rgba(8,6,5,0)'); g.addColorStop(0.35, 'rgba(8,6,5,0.78)'); g.addColorStop(1, 'rgba(8,6,5,0.86)');
  ctx.fillStyle = g; ctx.fillRect(520, 0, W - 520, H);
  drawParts();
  font(72, 700); ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(0,0,0,0.8)'; ctx.fillText(T.finalTitle, 703, 183);
  ctx.fillStyle = gold(180, 72); ctx.fillText(T.finalTitle, 700, 180);
  ctx.fillStyle = '#e7b653'; ctx.fillRect(700, 206, 200, 3);
  paragraph(T.finalText, 700, 266, 500, 28, 42, '#f1e6c8', true, letterShown);
  if (letterShown >= T.finalText.length) button(FINAL_BTN, T.finalBtn, true);
  drawMute();
}

function draw() {
  ctx.setTransform(R, 0, 0, R, 0, 0);
  ctx.fillStyle = '#0b0a09'; ctx.fillRect(0, 0, W, H);
  if (scene === 'loading') {
    text(T.loading, W / 2, H / 2 - 10, 30, '#e9d9b0', 'center', 400);
    ctx.fillStyle = '#3a2b14'; ctx.fillRect(W / 2 - 160, H / 2 + 20, 320, 8);
    ctx.fillStyle = '#e7b653'; ctx.fillRect(W / 2 - 160, H / 2 + 20, 320 * loaded / total, 8);
    return;
  }
  if (scene === 'title') drawTitle();
  else if (scene === 'fight') { drawWorld(); drawHUD(); }
  else if (scene === 'camp') drawCamp();
  else if (scene === 'dead') drawDead();
  else if (scene === 'final') drawFinal();
  if (sceneT < 0.5) { ctx.fillStyle = 'rgba(0,0,0,' + (1 - sceneT / 0.5) + ')'; ctx.fillRect(0, 0, W, H); }
  // проверка звука: адрес страницы с #soundcheck показывает, какой трек играет
  if (location.hash === '#soundcheck') {
    const m = window.__g.music;
    ctx.fillStyle = 'rgba(0,0,0,0.75)'; ctx.fillRect(0, H - 44, W, 44);
    text('music: ' + m.playing + ' · ' + (m.paused ? 'paused' : 'playing') + ' · ' + m.t + ' / ' + m.dur + ' s', W / 2, H - 14, 22, '#e9d9b0', 'center', 400);
  }
}

// ---------- главный цикл
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, Math.max(0, (now - last) / 1000)); last = now;
  if (innerWidth !== fitW || innerHeight !== fitH) fit();
  if (!document.hidden && !window.__dbgFreeze) { update(dt); draw(); }
  input.strikeP = false; input.cryP = false; input.kickP = false; input.jumpP = false;
  requestAnimationFrame(frame);
}

// для отладки из консоли
window.__g = {
  hero, up, ED, STAGES,
  get scene() { return scene; }, get stage() { return stageIdx; }, get enemies() { return enemies; },
  get arrows() { return arrows; }, get cards() { return cards; }, get cleared() { return cleared; }, get group() { return groupIdx; },
  step(n, dt) { for (let i = 0; i < (n || 1); i++) { update(dt || 1 / 60); input.strikeP = false; input.cryP = false; input.kickP = false; input.jumpP = false; } draw(); },
  press(k) { if (k === 'strike') input.strikeP = true; else if (k === 'cry') input.cryP = true; else if (k === 'kick') input.kickP = true; else if (k === 'jump') input.jumpP = true; else keys[k] = true; },
  release(k) { keys[k] = false; },
  newGame, startStage, enterCamp, chooseCard, spawn,
  get music() {
    const n = Object.keys(MUSIC).find(k => MUSIC[k] === curMusic) || null;
    return { want: wantMusic, playing: n, paused: curMusic ? curMusic.paused : null, t: curMusic ? +curMusic.currentTime.toFixed(2) : null, dur: curMusic ? Math.round(curMusic.duration) : null };
  },
  toFinal() { setScene('final'); letterShown = 0; playMusic('final'); }
};

draw();
loadAll().then(() => {
  for (const k in SP) makeFlash(k);
  makeFade('portrait_a', 'left'); makeFade('portrait_b', 'right');
  setScene('title');
  playMusic('title');
  // отладка: ?dbg=fight|camp|dead|final сразу открывает нужный экран
  const dbg = new URLSearchParams(location.search).get('dbg');
  if (dbg) {
    newGame(); up.ally = 1; up.raven = 1;
    if (dbg === 'fight') {
      startStage(3, true); window.__g.step(230);
      keys.KeyD = true; window.__g.step(40); keys.KeyD = false;
      for (let i = 0; i < 9; i++) { input.strikeP = true; window.__g.step(6); }
      input.strikeP = true; window.__g.step(11);
    }
    if (dbg === 'boss') { startStage(4, true); window.__g.step(330); }
    if (dbg === 'camp') { stageIdx = 1; enterCamp(); letterShown = 9999; sceneT = 1; }
    if (dbg === 'dead') { startStage(2, true); window.__g.step(200); heroHurt(999, 1, 300); window.__g.step(150); sceneT = 2; }
    if (dbg === 'final') { setScene('final'); letterShown = 9999; sceneT = 1; }
    window.__dbgFreeze = true; fit(); draw(); setInterval(() => { if (innerWidth !== fitW || innerHeight !== fitH) fit(); draw(); }, 200);
  }
});
requestAnimationFrame(frame);
})();
