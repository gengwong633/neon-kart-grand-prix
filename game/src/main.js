// main.js — race flow and glue. Loads straight onto the starting grid:
// 8 karts, LAP 1/3, 8th place, countdown. No title screen, no menus.
// Also holds the seeded demo states (#shot1..#shot4) used to photograph
// the game with its own renderer.

import {
  buildTrack, nearestOnTrack, surfaceAt, pointAt, TOTAL_LAPS,
} from './track.js';
import { createKarts, stepKart, aiInput, bumpKarts, driftTier, DRIFT_TIERS } from './karts.js';
import { collectItemBoxes, useItem, updatePeels, ITEMS } from './items.js';
import { drawScene, RESTART_BUTTON, ordinal } from './render.js';
import { RaceAudio } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const hint = document.getElementById('hint');
const audio = new RaceAudio();

const state = {
  track: buildTrack(),
  karts: [], player: null, boxes: [], peels: [],
  particles: [], confetti: [],
  phase: 'countdown', countdown: 3.2, raceTime: 0, time: 0,
  banner: null, results: [], frozen: false,
  camera: { x: 0, y: 0, zoom: 0.95, shake: 0 },
  lastPlayerPlace: 8, lastCountdownBeep: 4,
};

function resetRace() {
  state.karts = createKarts(state.track);
  state.player = state.karts[state.karts.length - 1];
  state.boxes = state.track.itemRows.map(b => ({ ...b, taken: 0 }));
  state.peels = [];
  state.particles = [];
  state.confetti = [];
  state.phase = 'countdown';
  state.countdown = 3.2;
  state.raceTime = 0;
  state.banner = null;
  state.results = [];
  state.lastPlayerPlace = 8;
  state.lastCountdownBeep = 4;
  updatePlaces();
  snapCameraToPlayer();
}

function snapCameraToPlayer() {
  const p = state.player;
  state.camera.x = p.x + Math.cos(p.angle) * 150;
  state.camera.y = p.y + Math.sin(p.angle) * 150;
  state.camera.zoom = 0.95;
  state.camera.shake = 0;
}

function showBanner(text, sub = '', color = '#ffffff', span = 1.9) {
  state.banner = { text, sub, color, span, until: state.time + span };
}

// ------------------------------------------------------------- progress

function updateProgress(kart) {
  const near = nearestOnTrack(state.track, kart.x, kart.y, kart.nearIndex);
  const count = state.track.count;
  let delta = near.index - kart.nearIndex;
  if (delta > count / 2) delta -= count;
  if (delta < -count / 2) delta += count;
  kart.progress += delta;
  kart.nearIndex = near.index;
  kart.surface = surfaceAt(state.track, near);
  const lap = Math.max(1, Math.floor(kart.progress / count) + 1);
  if (lap !== kart.lap && !kart.finished) {
    kart.lap = lap;
    if (kart.isPlayer && state.phase === 'racing') {
      if (lap === TOTAL_LAPS) {
        showBanner('FINAL LAP!', 'One more — bring it home!', '#fde047', 2.2);
        audio.lapFanfare(true);
      } else if (lap > 1 && lap < TOTAL_LAPS) {
        showBanner(`LAP ${lap}`, '', '#ffffff', 1.5);
        audio.lapFanfare(false);
      }
    }
  }
  if (!kart.finished && kart.progress >= TOTAL_LAPS * count) {
    kart.finished = true;
    kart.finishTime = state.raceTime;
    if (kart.isPlayer) finishRace();
  }
}

function updatePlaces() {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  const place = state.player.place;
  if (!state.frozen && state.phase === 'racing' && state.raceTime > 3 &&
      place !== state.lastPlayerPlace) {
    audio.positionSting(place < state.lastPlayerPlace);
    if (place < state.lastPlayerPlace && place <= 3) {
      showBanner(`${ordinal(place).toUpperCase()} PLACE!`, '', '#4ade80', 1.2);
    }
  }
  state.lastPlayerPlace = place;
}

function finishRace() {
  state.phase = 'finished';
  const spacing = state.track.length / state.track.count;
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  state.results = sorted.map(kart => ({
    kart,
    time: kart.finished ? kart.finishTime
      : state.raceTime +
        Math.max(0, (TOTAL_LAPS * state.track.count - kart.progress) *
          spacing) / 255,
  }));
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  audio.finishFanfare(state.player.place === 1);
  burstConfetti();
}

function burstConfetti() {
  const colors = ['#facc15', '#22d3ee', '#e879f9', '#4ade80', '#fb923c', '#ffffff'];
  for (let i = 0; i < 220; i++) {
    state.confetti.push({
      x: Math.random() * 1280, y: -30 - Math.random() * 420,
      vx: (Math.random() - 0.5) * 90, vy: 130 + Math.random() * 190,
      rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 9,
      size: 9 + Math.random() * 11,
      color: colors[i % colors.length],
    });
  }
}

// ------------------------------------------------------------- particles

function spawnSparks(kart) {
  const tier = driftTier(kart.driftCharge);
  const color = tier >= 0 ? DRIFT_TIERS[tier].color : '#e0f2fe';
  const back = 24;
  for (const side of [-19, 19]) {
    const rx = -Math.sin(kart.angle), ry = Math.cos(kart.angle);
    state.particles.push({
      x: kart.x - Math.cos(kart.angle) * back + rx * side,
      y: kart.y - Math.sin(kart.angle) * back + ry * side,
      vx: -kart.vx * 0.25 + (Math.random() - 0.5) * 130,
      vy: -kart.vy * 0.25 + (Math.random() - 0.5) * 130,
      life: 0.34 + Math.random() * 0.22, maxLife: 0.55,
      size: tier >= 2 ? 8.5 : tier === 1 ? 7 : 5.5,
      color,
    });
  }
}

function spawnBurst(x, y, color, n = 16, speed = 190) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    state.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: 0.4 + Math.random() * 0.35, maxLife: 0.75,
      size: 4 + Math.random() * 5, color,
    });
  }
}

function updateParticles(dt) {
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= Math.exp(-2.4 * dt);
    p.vy *= Math.exp(-2.4 * dt);
  }
  state.particles = state.particles.filter(p => p.life > 0);
  for (const c of state.confetti) {
    c.x += c.vx * dt + Math.sin(state.time * 3 + c.rot) * 26 * dt;
    c.y += c.vy * dt;
    c.rot += c.vr * dt;
    if (c.y > 760) { c.y = -24; c.x = Math.random() * 1280; }
  }
}

// ------------------------------------------------------------- input

const keys = new Set();
const pointer = { down: false, x: 0, y: 0, since: 0, moved: false };

function playerInput() {
  const input = {
    throttle: keys.has('ArrowUp') || keys.has('KeyW'),
    brake: keys.has('ArrowDown') || keys.has('KeyS'),
    steer: (keys.has('ArrowLeft') || keys.has('KeyA') ? -1 : 0) +
           (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyK'),
  };
  if (pointer.down && state.phase === 'racing') {
    // Hold the mouse to drive toward the cursor.
    const rect = canvas.getBoundingClientRect();
    const sx = (pointer.x - rect.left) / rect.width * 1280;
    const sy = (pointer.y - rect.top) / rect.height * 720;
    const wx = state.camera.x + (sx - 640) / state.camera.zoom;
    const wy = state.camera.y + (sy - 360) / state.camera.zoom;
    let diff = Math.atan2(wy - state.player.y, wx - state.player.x) -
      state.player.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    input.steer = Math.max(-1, Math.min(1, diff * 2.2));
    input.throttle = true;
    input.drift = Math.abs(diff) > 0.85 && state.player.forwardSpeed > 200;
  }
  return input;
}

function usePlayerItem() {
  if (state.phase !== 'racing') return;
  const result = useItem(state.player);
  if (result) handleItemUse(result);
}

function handleItemUse(result) {
  const kart = result.kart;
  if (result.type === 'peel') state.peels.push(result.peel);
  if (kart.isPlayer) {
    if (result.type === 'boost') {
      audio.boostWhoosh(2);
      state.camera.shake = Math.max(state.camera.shake, 7);
      showBanner('ROCKET BOOST!', '', '#fb923c', 0.9);
    } else if (result.type === 'shield') {
      audio.shieldUp();
      showBanner('BUBBLE SHIELD!', 'Slip peels bounce off', '#38bdf8', 1.1);
    } else {
      audio.peelDrop();
      showBanner('SLIP PEEL DROPPED!', '', '#fde047', 0.9);
    }
  }
}

window.addEventListener('keydown', e => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']
      .includes(e.code)) e.preventDefault();
  audio.ensureStarted();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' || e.code === 'KeyJ') usePlayerItem();
  if (e.code === 'KeyP' && (state.phase === 'racing' || state.phase === 'paused')) {
    state.phase = state.phase === 'paused' ? 'racing' : 'paused';
  }
  if (e.code === 'KeyM') audio.muted = !audio.muted;
  if (e.code === 'KeyR' || (e.code === 'Enter' && state.phase === 'finished')) {
    resetRace();
  }
});
window.addEventListener('keyup', e => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  audio.ensureStarted();
  if (state.phase === 'finished') {
    const rect = canvas.getBoundingClientRect();
    const sx = (e.clientX - rect.left) / rect.width * 1280;
    const sy = (e.clientY - rect.top) / rect.height * 720;
    const b = RESTART_BUTTON;
    if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) {
      resetRace();
    }
    return;
  }
  if (e.button === 2) { usePlayerItem(); return; }
  pointer.down = true;
  pointer.x = e.clientX; pointer.y = e.clientY;
  pointer.since = performance.now();
  pointer.moved = false;
});
canvas.addEventListener('pointermove', e => {
  if (!pointer.down) return;
  if (Math.abs(e.clientX - pointer.x) + Math.abs(e.clientY - pointer.y) > 14) {
    pointer.moved = true;
  }
  pointer.x = e.clientX; pointer.y = e.clientY;
});
canvas.addEventListener('pointerup', () => {
  // A quick click uses the item; a hold drives.
  if (pointer.down && !pointer.moved &&
      performance.now() - pointer.since < 220) usePlayerItem();
  pointer.down = false;
});

// ------------------------------------------------------------- simulation

function stepRace(dt) {
  const sub = Math.max(1, Math.ceil(dt / (1 / 120)));
  const h = dt / sub;
  for (let s = 0; s < sub; s++) {
    for (const kart of state.karts) {
      let input, scale = 1;
      if (kart.isPlayer) {
        input = state.phase === 'racing'
          ? playerInput()
          : { throttle: false, brake: false, steer: 0, drift: false };
      } else {
        const ai = aiInput(kart, state.track, state.player,
                           state.time, state.peels);
        input = state.phase === 'countdown'
          ? { throttle: false, brake: false, steer: 0, drift: false }
          : ai;
        scale = ai.topSpeedScale;
        if (kart.finished) scale *= 0.55;
      }
      const events = stepKart(kart, input, h, kart.surface || 'asphalt', scale);
      if (events.boostTier !== undefined && kart.isPlayer) {
        audio.boostWhoosh(events.boostTier);
        state.camera.shake = Math.max(state.camera.shake,
                                      4 + events.boostTier * 3.5);
        spawnBurst(kart.x, kart.y, DRIFT_TIERS[events.boostTier].color, 14, 150);
      }
      if (kart.drifting && state.phase === 'racing') spawnSparks(kart);
      updateProgress(kart);
    }
    bumpKarts(state.karts);
  }

  if (state.phase === 'racing' || state.phase === 'finished') {
    for (const ev of collectItemBoxes(state.karts, state.boxes, dt)) {
      if (ev.type === 'pickup') {
        spawnBurst(ev.x, ev.y, '#f0abfc', 18, 210);
        if (ev.kart.isPlayer) audio.itemPickup();
      } else if (ev.type === 'itemReady') {
        if (ev.kart.isPlayer) {
          audio.itemReady();
          showBanner(ITEMS[ev.kart.item].label + '!',
                     'SPACE / click to use', ITEMS[ev.kart.item].color, 1.0);
        } else {
          ev.kart.itemCooldown = 1 + Math.random() * 3.2;
        }
      }
    }
    // AI drivers spend their items after a beat.
    for (const kart of state.karts) {
      if (!kart.isPlayer && kart.item && kart.itemCooldown <= 0 &&
          kart.spinTimer <= 0) {
        const result = useItem(kart);
        if (result) handleItemUse(result);
      }
    }
    for (const ev of updatePeels(state.peels, state.karts, dt)) {
      spawnBurst(ev.x, ev.y, ev.type === 'spin' ? '#fde047' : '#38bdf8', 20, 230);
      if (ev.kart.isPlayer) {
        if (ev.type === 'spin') {
          audio.spinOut();
          state.camera.shake = Math.max(state.camera.shake, 10);
          showBanner('SPUN OUT!', 'That peel was not yours', '#fde047', 1.3);
        } else {
          audio.shieldPop();
          showBanner('SHIELD POPPED IT!', '', '#38bdf8', 1.1);
        }
      }
    }
    state.peels = state.peels.filter(p => !p.dead);
  }
  updatePlaces();
}

function updateCamera(dt) {
  const p = state.player;
  const lookX = p.x + p.vx * 0.42 + Math.cos(p.angle) * 46;
  const lookY = p.y + p.vy * 0.42 + Math.sin(p.angle) * 46;
  const k = 1 - Math.exp(-5.2 * dt);
  state.camera.x += (lookX - state.camera.x) * k;
  state.camera.y += (lookY - state.camera.y) * k;
  const targetZoom = state.phase === 'countdown' ? 0.95
    : 1.04 - Math.min(0.16, Math.abs(p.forwardSpeed) / 3200);
  state.camera.zoom += (targetZoom - state.camera.zoom) *
    (1 - Math.exp(-2.4 * dt));
  state.camera.shake *= Math.exp(-7 * dt);
  if (state.camera.shake < 0.05) state.camera.shake = 0;
}

let lastStamp = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - lastStamp) / 1000);
  lastStamp = now;
  if (!state.frozen && state.phase !== 'paused') {
    state.time += dt;
    if (state.phase === 'countdown') {
      state.countdown -= dt;
      const beep = Math.ceil(state.countdown);
      if (beep !== state.lastCountdownBeep && beep >= 1 && beep <= 3) {
        state.lastCountdownBeep = beep;
        audio.countdownBeep(false);
      }
      if (state.countdown <= 0) {
        state.phase = 'racing';
        state.raceTime = 0;
        showBanner('GO!', 'Drift the corners, grab the boxes', '#4ade80', 1.1);
        audio.countdownBeep(true);
      }
    } else if (state.phase === 'racing') {
      state.raceTime += dt;
    }
    if (state.phase !== 'countdown') stepRace(dt);
    else stepRace(0);   // keep surfaces/progress fresh on the grid
    updateParticles(dt);
    updateCamera(dt);
    const p = state.player;
    audio.updateEngine(
      Math.min(1, Math.abs(p.forwardSpeed) / 480),
      p.drifting, state.phase === 'racing');
  }
  drawScene(ctx, state);
}

// ------------------------------------------------- seeded screenshot states
// #shot1..#shot4 stage real race moments with the game's own state so the
// screenshots are honest renders. Normal play never touches this.

function placeKart(kart, index, lateral, lap, speed, yaw = 0) {
  const count = state.track.count;
  const p = pointAt(state.track, index, lateral);
  kart.x = p.x; kart.y = p.y;
  kart.angle = p.angle + yaw;
  kart.vx = Math.cos(p.angle) * speed;
  kart.vy = Math.sin(p.angle) * speed;
  kart.forwardSpeed = speed;
  kart.nearIndex = ((Math.round(index) % count) + count) % count;
  const rel = ((index - state.track.startIndex) % count + count) % count;
  kart.progress = rel + (lap - 1) * count;
  kart.lap = lap;
  kart.finished = false;
  kart.surface = 'asphalt';
}

function stageShot(name) {
  resetRace();
  const count = state.track.count;
  const [vex, nova, roko, mira, jolt, pico, zara] = state.karts;
  const you = state.player;
  state.frozen = true;
  state.time = 42;

  if (name === 'shot1') {
    // Cover: mid-pack drift, purple sparks, item boxes ahead, LAP 2/3, 3rd.
    const base = Math.floor(count * 0.335);
    placeKart(vex, base + 21, -38, 2, 318);
    placeKart(nova, base + 13, 44, 2, 312);
    placeKart(you, base, 4, 2, 322, 0.52);
    placeKart(roko, base - 9, -54, 2, 305, 0.3);
    placeKart(mira, base - 15, 56, 2, 300);
    placeKart(jolt, base - 23, -16, 2, 296);
    placeKart(pico, base - 31, 42, 2, 290);
    placeKart(zara, base - 40, -42, 2, 285);
    you.drifting = true;
    you.driftCharge = 1.85;
    you.item = 'boost';
    roko.drifting = true;
    roko.driftCharge = 1.1;
    state.phase = 'racing';
    state.raceTime = 47.6;
    for (let i = 0; i < 46; i++) spawnSparks(you);
    for (let i = 0; i < 20; i++) spawnSparks(roko);
    state.particles.forEach(p => {
      p.x += p.vx * Math.random() * 0.32;
      p.y += p.vy * Math.random() * 0.32;
    });
    state.camera.x = you.x + Math.cos(you.angle) * 92;
    state.camera.y = you.y + Math.sin(you.angle) * 92;
    state.camera.zoom = 1.1;
  } else if (name === 'shot2') {
    // The whole circuit and the grid, the instant the lights go green.
    state.phase = 'countdown';
    state.countdown = 0.05;
    state.raceTime = 0;
    state.camera.x = 0;
    state.camera.y = 46;
    state.camera.zoom = 0.475;
  } else if (name === 'shot3') {
    // Item play: bubble shield up, a peel waiting, a rival spinning.
    const base = Math.floor(count * 0.52);
    placeKart(vex, base + 15, 30, 2, 310);
    placeKart(you, base, -8, 2, 306);
    placeKart(nova, base - 7, 58, 2, 298);
    placeKart(roko, base - 13, -56, 2, 292);
    placeKart(mira, base - 20, 12, 2, 288);
    placeKart(jolt, base - 28, -34, 2, 282);
    placeKart(pico, base - 36, 46, 2, 276);
    placeKart(zara, base - 4, -66, 2, 120, 1.9);
    zara.spinTimer = 0.8;
    you.shieldTimer = 7;
    you.item = 'peel';
    const peelSpot = pointAt(state.track, base + 7, 36);
    state.peels.push({ x: peelSpot.x, y: peelSpot.y, owner: vex, age: 4, dead: false });
    const peel2 = pointAt(state.track, base - 4, 66);
    state.peels.push({ x: peel2.x, y: peel2.y, owner: you, age: 2, dead: false });
    state.phase = 'racing';
    state.raceTime = 58.3;
    state.camera.x = you.x + Math.cos(you.angle) * 118;
    state.camera.y = you.y + Math.sin(you.angle) * 118;
    state.camera.zoom = 1.02;
  } else if (name === 'shot4') {
    // Crossing first: confetti, checkered line, results table.
    const start = state.track.startIndex;
    placeKart(you, start + 9, -6, 3, 330);
    you.progress = TOTAL_LAPS * count + 9;
    you.finished = true;
    you.finishTime = 91.4;
    you.boostTimer = 0.8;
    const rest = [vex, nova, roko, mira, jolt, pico, zara];
    rest.forEach((kart, i) => {
      placeKart(kart, start - 12 - i * 13, i % 2 === 0 ? 42 : -46, 3, 300 - i * 6);
      kart.progress = TOTAL_LAPS * count - 12 - i * 13;
    });
    state.phase = 'finished';
    state.raceTime = 91.4;
    const spacing = state.track.length / count;
    const sorted = [...state.karts].sort((a, b) => b.progress - a.progress);
    state.results = sorted.map(kart => ({
      kart,
      time: kart.finished ? kart.finishTime
        : 91.4 + (TOTAL_LAPS * count - kart.progress) * spacing / 255,
    }));
    sorted.forEach((kart, i) => { kart.place = i + 1; });
    burstConfetti();
    state.confetti.forEach(c => { c.y = Math.random() * 720; });
    state.camera.x = you.x + 438;
    state.camera.y = you.y - 16;
    state.camera.zoom = 1.0;
  }
  // Staging must not trigger the live position-change banner.
  state.lastPlayerPlace = state.player.place;
  updatePlaces();
  state.lastPlayerPlace = state.player.place;
  state.banner = null;
  if (name === 'shot3') {
    showBanner('BUBBLE SHIELD!', 'Slip peels bounce off', '#38bdf8', 99);
  }
  if (name === 'shot4') state.player.place = 1;
  hint.textContent = '';
}

resetRace();
const shotMatch = /shot[1-4]/.exec(window.location.hash);
if (shotMatch) {
  stageShot(shotMatch[0]);
} else {
  hint.textContent = 'NEON KART GRAND PRIX — ↑ drive · SHIFT drift-boost · SPACE item';
  setTimeout(() => { hint.textContent = ''; }, 6000);
}

// Small handle for automated play-testing in a headless browser.
window.NEON_KART = { state, resetRace, usePlayerItem, stageShot };

requestAnimationFrame(frame);
