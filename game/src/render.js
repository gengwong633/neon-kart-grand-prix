// render.js — all drawing. Top-down, camera glued to the player, karts big,
// edges unmistakable, HUD text huge: every frame must read at thumbnail
// size, because that is how the game is judged and how it feels to play.

import { TRACK_HALF_WIDTH, SHORTCUT_HALF_WIDTH, TOTAL_LAPS, pointAt } from './track.js';
import { DRIFT_TIERS, driftTier } from './karts.js';
import { ITEMS } from './items.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const RESTART_BUTTON = { x: 490, y: 586, w: 300, h: 58 };

export function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][((n % 100) > 10 && (n % 100) < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

function outlinedText(ctx, text, x, y, font, fill, align = 'center', lineWidth = 8) {
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = 'rgba(4,6,24,0.88)';
  ctx.lineWidth = lineWidth;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------- world

function drawGround(ctx, state) {
  const { camera } = state;
  const grad = ctx.createRadialGradient(
    camera.x, camera.y, 120, camera.x, camera.y, 1150);
  grad.addColorStop(0, '#0e5c3f');
  grad.addColorStop(0.6, '#0a4630');
  grad.addColorStop(1, '#06301f');
  ctx.fillStyle = grad;
  const span = 1700 / camera.zoom;
  ctx.fillRect(camera.x - span, camera.y - span, span * 2, span * 2);

  // Mown stripes + speckle, anchored to the world so speed reads.
  ctx.fillStyle = 'rgba(255,255,255,0.045)';
  const stripe = 150;
  const x0 = Math.floor((camera.x - span) / stripe) * stripe;
  for (let x = x0; x < camera.x + span; x += stripe * 2) {
    ctx.fillRect(x, camera.y - span, stripe, span * 2);
  }
  ctx.fillStyle = 'rgba(190,242,255,0.16)';
  const cell = 92;
  const gx = Math.floor((camera.x - span) / cell) * cell;
  const gy = Math.floor((camera.y - span) / cell) * cell;
  for (let x = gx; x < camera.x + span; x += cell) {
    for (let y = gy; y < camera.y + span; y += cell) {
      const jitter = ((x * 31 + y * 17) % 40) - 20;
      ctx.beginPath();
      ctx.arc(x + jitter, y - jitter, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Trees and neon pylons scattered off-track.
  for (const d of state.track.decorations) {
    if (Math.abs(d.x - camera.x) > span || Math.abs(d.y - camera.y) > span) continue;
    if (d.kind < 0.72) {
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.arc(d.x + 5, d.y + 7, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f7a4d';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#16a34a';
      ctx.beginPath(); ctx.arc(d.x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.62, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4ade80';
      ctx.beginPath(); ctx.arc(d.x - d.r * 0.42, d.y - d.r * 0.45, d.r * 0.3, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillStyle = '#1e1b4b';
      roundRect(ctx, d.x - 7, d.y - 7, 14, 14, 4); ctx.fill();
      ctx.fillStyle = d.kind < 0.86 ? '#22d3ee' : '#e879f9';
      ctx.beginPath(); ctx.arc(d.x, d.y, 5.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function strokeCenterline(ctx, track, lateral, width, style, dash = null) {
  ctx.beginPath();
  for (let i = 0; i <= track.count; i++) {
    const s = track.samples[i % track.count];
    const x = s.x + s.nx * lateral, y = s.y + s.ny * lateral;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.strokeStyle = style;
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash || []);
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawTrack(ctx, state) {
  const { track, time } = state;
  // Shortcut dirt first, under the asphalt it connects.
  ctx.beginPath();
  track.shortcut.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
  ctx.lineWidth = SHORTCUT_HALF_WIDTH * 2 + 16;
  ctx.strokeStyle = '#7c4a21';
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.lineWidth = SHORTCUT_HALF_WIDTH * 2;
  ctx.strokeStyle = '#a16207';
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(253,224,71,0.75)';
  ctx.setLineDash([18, 22]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white kerbs: alternating chunks under the asphalt edge.
  const chunk = 7;
  for (let i = 0; i < track.count; i += chunk) {
    ctx.beginPath();
    for (let k = 0; k <= chunk; k++) {
      const s = track.samples[(i + k) % track.count];
      if (k === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
    }
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 30;
    ctx.strokeStyle = (i / chunk) % 2 === 0 ? '#dc2626' : '#f8fafc';
    ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
    ctx.stroke();
  }
  // Asphalt, then neon edge glow, then a dashed center line.
  strokeCenterline(ctx, track, 0, TRACK_HALF_WIDTH * 2, '#252b4a');
  strokeCenterline(ctx, track, 0, TRACK_HALF_WIDTH * 2 - 26, '#2b3257');
  ctx.save();
  ctx.shadowBlur = 14;
  ctx.shadowColor = '#22d3ee';
  strokeCenterline(ctx, track, TRACK_HALF_WIDTH - 3, 6, '#22d3ee');
  ctx.shadowColor = '#e879f9';
  strokeCenterline(ctx, track, -TRACK_HALF_WIDTH + 3, 6, '#e879f9');
  ctx.restore();
  strokeCenterline(ctx, track, 0, 5, 'rgba(226,232,255,0.5)', [34, 40]);

  // Start/finish checker band + a banner gantry shadow line.
  const start = pointAt(track, track.startIndex, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.angle);
  const cols = 10, cellW = (TRACK_HALF_WIDTH * 2) / cols;
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#0f172a' : '#f8fafc';
      ctx.fillRect(-15 + r * 15, -TRACK_HALF_WIDTH + c * cellW, 15, cellW);
    }
  }
  ctx.restore();

  // Item boxes: spinning glowing cubes with a "?" — readable at any size.
  for (const box of state.boxes) {
    if (box.taken > 0) continue;
    const bob = Math.sin(time * 3.4 + box.x * 0.02) * 4;
    const hue = (time * 160 + box.x) % 360;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.rotate(Math.sin(time * 2.2 + box.y * 0.03) * 0.24);
    ctx.shadowBlur = 22;
    ctx.shadowColor = `hsl(${hue} 95% 65%)`;
    ctx.fillStyle = `hsl(${hue} 90% 55%)`;
    roundRect(ctx, -21, -21, 42, 42, 9); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    roundRect(ctx, -21, -21, 42, 15, 8); ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3.5;
    roundRect(ctx, -21, -21, 42, 42, 9); ctx.stroke();
    outlinedText(ctx, '?', 0, 3, '900 32px "Arial Black", Arial', '#ffffff', 'center', 6);
    ctx.restore();
  }

  // Dropped slip peels.
  for (const peel of state.peels) {
    ctx.save();
    ctx.translate(peel.x, peel.y);
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.ellipse(2, 5, 17, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fde047';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (const a of [-0.9, -0.3, 0.35, 0.95]) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(Math.cos(a) * 13, Math.sin(a) * 13 - 6,
                           Math.cos(a) * 19, Math.sin(a) * 19 + 3);
      ctx.stroke();
    }
    ctx.fillStyle = '#fef9c3';
    ctx.beginPath(); ctx.arc(0, -2, 6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

function drawKart(ctx, kart, time, isLeader) {
  ctx.save();
  ctx.translate(kart.x, kart.y);

  // Boost flames behind the exhausts.
  if (kart.boostTimer > 0) {
    const flick = 30 + Math.sin(time * 46 + kart.number * 9) * 11;
    ctx.save();
    ctx.rotate(kart.angle);
    for (const side of [-13, 13]) {
      const grad = ctx.createLinearGradient(-24, side, -24 - flick - 34, side);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.3, '#fbbf24');
      grad.addColorStop(0.7, '#f97316');
      grad.addColorStop(1, 'rgba(239,68,68,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-22, side - 8);
      ctx.lineTo(-24 - flick - 38, side);
      ctx.lineTo(-22, side + 8);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.rotate(kart.angle);
  // Shadow, wheels, body.
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath(); ctx.ellipse(3, 6, 33, 21, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0b0f1e';
  for (const [wx, wy] of [[19, -21], [19, 21], [-19, -22], [-19, 22]]) {
    roundRect(ctx, wx - 10, wy - 6.5, 20, 13, 5); ctx.fill();
    ctx.fillStyle = '#475569';
    roundRect(ctx, wx - 4, wy - 3, 8, 6, 2); ctx.fill();
    ctx.fillStyle = '#0b0f1e';
  }
  // Rear spoiler.
  ctx.fillStyle = kart.accent;
  roundRect(ctx, -31, -24, 11, 48, 4); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  roundRect(ctx, -31, -24, 5, 48, 3); ctx.fill();
  // Body: nose, side pods, cockpit.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.quadraticCurveTo(30, -15, 12, -17);
  ctx.lineTo(-14, -19);
  ctx.quadraticCurveTo(-27, -18, -27, -8);
  ctx.lineTo(-27, 8);
  ctx.quadraticCurveTo(-27, 18, -14, 19);
  ctx.lineTo(12, 17);
  ctx.quadraticCurveTo(30, 15, 34, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(2,6,23,0.55)';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.quadraticCurveTo(28, -9, 14, -10);
  ctx.lineTo(14, 10);
  ctx.quadraticCurveTo(28, 9, 34, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#111827';
  ctx.beginPath(); ctx.ellipse(-6, 0, 15, 11.5, 0, 0, Math.PI * 2); ctx.fill();
  // Driver helmet with visor.
  ctx.fillStyle = kart.isPlayer ? '#0e7490' : kart.accent;
  ctx.beginPath(); ctx.arc(-5, 0, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath(); ctx.ellipse(1.5, 0, 6, 8.5, 0, -Math.PI / 2, Math.PI / 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.arc(-9, -4, 3.4, 0, Math.PI * 2); ctx.fill();
  // Racing number on the nose.
  ctx.save();
  ctx.translate(21, 0);
  ctx.rotate(Math.PI / 2);
  outlinedText(ctx, String(kart.number), 0, 0,
    '900 15px "Arial Black", Arial', '#ffffff', 'center', 4);
  ctx.restore();
  ctx.restore();

  // Shield bubble.
  if (kart.shieldTimer > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    const pulse = 46 + Math.sin(time * 6) * 3;
    ctx.fillStyle = 'rgba(56,189,248,0.20)';
    ctx.strokeStyle = 'rgba(125,211,252,0.95)';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(0, 0, pulse, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, pulse - 6, -2.4, -1.2); ctx.stroke();
    ctx.restore();
  }

  // Spin stars.
  if (kart.spinTimer > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y - 34);
    for (let i = 0; i < 3; i++) {
      const a = time * 9 + i * (Math.PI * 2 / 3);
      outlinedText(ctx, '★', Math.cos(a) * 17, Math.sin(a) * 6,
        '900 19px Arial', '#fde047', 'center', 4);
    }
    ctx.restore();
  }

  // Name plate. The player gets a bouncing arrow and a bold YOU.
  const labelY = kart.y - 46;
  if (kart.isPlayer) {
    const bounce = Math.sin(time * 5) * 4;
    ctx.fillStyle = '#facc15';
    ctx.strokeStyle = 'rgba(4,6,24,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(kart.x - 13, labelY - 22 + bounce);
    ctx.lineTo(kart.x + 13, labelY - 22 + bounce);
    ctx.lineTo(kart.x, labelY - 4 + bounce);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    outlinedText(ctx, 'YOU', kart.x, labelY - 38 + bounce,
      '900 21px "Arial Black", Arial', '#fde047', 'center', 6);
  } else {
    outlinedText(ctx, kart.name, kart.x, labelY,
      '900 16px "Arial Black", Arial', isLeader ? '#fde047' : '#ffffff',
      'center', 5);
  }

  // Drift charge bar over the player's kart, colored by tier.
  if (kart.isPlayer && kart.drifting) {
    const tier = driftTier(kart.driftCharge);
    const frac = Math.min(1, kart.driftCharge / DRIFT_TIERS[2].charge);
    const w = 84;
    ctx.fillStyle = 'rgba(4,6,24,0.75)';
    roundRect(ctx, kart.x - w / 2, kart.y + 34, w, 13, 6); ctx.fill();
    ctx.fillStyle = tier >= 0 ? DRIFT_TIERS[tier].color : '#e2e8f0';
    if (frac > 0.02) {
      roundRect(ctx, kart.x - w / 2 + 2, kart.y + 36, (w - 4) * frac, 9, 4);
      ctx.fill();
    }
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- HUD

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function drawMinimap(ctx, state) {
  const { track, karts, player } = state;
  const box = { x: 22, y: VIEW_H - 196, w: 252, h: 172 };
  ctx.fillStyle = 'rgba(5,10,32,0.72)';
  roundRect(ctx, box.x, box.y, box.w, box.h, 14); ctx.fill();
  ctx.strokeStyle = 'rgba(125,211,252,0.65)';
  ctx.lineWidth = 2.5;
  roundRect(ctx, box.x, box.y, box.w, box.h, 14); ctx.stroke();
  const sx = v => box.x + 14 + (v - track.bounds.minX) /
    (track.bounds.maxX - track.bounds.minX) * (box.w - 28);
  const sy = v => box.y + 12 + (v - track.bounds.minY) /
    (track.bounds.maxY - track.bounds.minY) * (box.h - 24);
  ctx.beginPath();
  track.shortcut.forEach((p, i) =>
    i === 0 ? ctx.moveTo(sx(p.x), sy(p.y)) : ctx.lineTo(sx(p.x), sy(p.y)));
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(253,224,71,0.8)';
  ctx.setLineDash([4, 4]); ctx.stroke(); ctx.setLineDash([]);
  ctx.beginPath();
  for (let i = 0; i <= track.count; i += 4) {
    const s = track.samples[i % track.count];
    if (i === 0) ctx.moveTo(sx(s.x), sy(s.y)); else ctx.lineTo(sx(s.x), sy(s.y));
  }
  ctx.closePath();
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#334155';
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#e2e8f0';
  ctx.stroke();
  const start = track.samples[track.startIndex];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(sx(start.x) - 2, sy(start.y) - 7, 4, 14);
  for (const kart of karts) {
    if (kart === player) continue;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(sx(kart.x), sy(kart.y), 5, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#facc15';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.arc(sx(player.x), sy(player.y), 7.5, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
}

function drawHud(ctx, state) {
  const { player, phase, raceTime, banner, countdown } = state;
  // Lap, huge, top-left. Position, huge, top-right. Nothing competes.
  outlinedText(ctx, `LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`,
    26, 52, '900 62px "Arial Black", Arial', '#ffffff', 'left', 11);
  outlinedText(ctx, formatTime(raceTime), 30, 102,
    '900 27px "Arial Black", Arial', '#a5f3fc', 'left', 6);
  outlinedText(ctx, ordinal(player.place), VIEW_W - 118, 56,
    '900 76px "Arial Black", Arial',
    player.place === 1 ? '#fde047' : '#ffffff', 'center', 12);
  outlinedText(ctx, '/ 8', VIEW_W - 34, 66,
    '900 30px "Arial Black", Arial', '#cbd5e1', 'center', 6);
  outlinedText(ctx, 'NEON KART GRAND PRIX', VIEW_W / 2, 34,
    '900 25px "Arial Black", Arial', '#67e8f9', 'center', 6);

  drawMinimap(ctx, state);

  // Item slot, bottom-right, big enough to read in a thumbnail.
  const slot = { x: VIEW_W - 132, y: VIEW_H - 150, w: 108, h: 108 };
  ctx.fillStyle = 'rgba(5,10,32,0.78)';
  roundRect(ctx, slot.x, slot.y, slot.w, slot.h, 16); ctx.fill();
  ctx.strokeStyle = player.item ? ITEMS[player.item].color : 'rgba(148,163,184,0.7)';
  ctx.lineWidth = player.item ? 5 : 3;
  roundRect(ctx, slot.x, slot.y, slot.w, slot.h, 16); ctx.stroke();
  if (player.itemRoulette > 0) {
    const keys = Object.keys(ITEMS);
    const shown = ITEMS[keys[Math.floor(state.time * 14) % keys.length]];
    outlinedText(ctx, shown.icon, slot.x + slot.w / 2, slot.y + 44,
      '900 52px Arial', shown.color, 'center', 7);
    outlinedText(ctx, '···', slot.x + slot.w / 2, slot.y + 84,
      '900 22px Arial', '#e2e8f0', 'center', 5);
  } else if (player.item) {
    const item = ITEMS[player.item];
    outlinedText(ctx, item.icon, slot.x + slot.w / 2, slot.y + 42,
      '900 54px Arial', item.color, 'center', 7);
    outlinedText(ctx, item.label, slot.x + slot.w / 2, slot.y + 84,
      '900 16px "Arial Black", Arial', '#ffffff', 'center', 5);
  } else {
    outlinedText(ctx, '?', slot.x + slot.w / 2, slot.y + 46,
      '900 46px "Arial Black", Arial', 'rgba(226,232,240,0.55)', 'center', 6);
    outlinedText(ctx, 'ITEM', slot.x + slot.w / 2, slot.y + 84,
      '900 16px "Arial Black", Arial', 'rgba(226,232,240,0.7)', 'center', 5);
  }
  const kmh = Math.round(Math.abs(player.forwardSpeed) * 0.42);
  outlinedText(ctx, `${kmh} km/h`, slot.x + slot.w / 2, slot.y - 26,
    '900 27px "Arial Black", Arial',
    player.boostTimer > 0 ? '#fb923c' : '#ffffff', 'center', 6);

  // One line of controls, always visible, never a menu.
  outlinedText(ctx,
    '↑/W drive · ←→ steer · SHIFT drift-boost · SPACE item · P pause · R restart',
    VIEW_W / 2, VIEW_H - 24, '700 21px Arial', '#e0f2fe', 'center', 5);

  // Center banners: countdown, GO, lap calls, finish.
  if (phase === 'countdown') {
    const n = Math.ceil(countdown);
    const label = countdown > 0.15 ? String(Math.min(3, n)) : 'GO!';
    const scale = 1 + Math.max(0, (countdown % 1) - 0.72) * 1.4;
    ctx.save();
    ctx.translate(VIEW_W / 2, 300);
    ctx.scale(scale, scale);
    outlinedText(ctx, label, 0, 0, '900 150px "Arial Black", Arial',
      label === 'GO!' ? '#4ade80' : '#fde047', 'center', 18);
    ctx.restore();
    outlinedText(ctx, 'Hold SHIFT in corners to charge a drift-boost!',
      VIEW_W / 2, 428, '900 29px "Arial Black", Arial', '#ffffff', 'center', 7);
  } else if (banner && banner.until > state.time) {
    const pop = 1 + Math.max(0, banner.until - state.time - banner.span + 0.25) * 0.9;
    ctx.save();
    ctx.translate(VIEW_W / 2, 252);
    ctx.scale(pop, pop);
    outlinedText(ctx, banner.text, 0, 0, '900 74px "Arial Black", Arial',
      banner.color || '#ffffff', 'center', 14);
    ctx.restore();
    if (banner.sub) {
      outlinedText(ctx, banner.sub, VIEW_W / 2, 316,
        '900 27px "Arial Black", Arial', '#e0f2fe', 'center', 6);
    }
  }
  if (phase === 'paused') {
    ctx.fillStyle = 'rgba(3,6,24,0.55)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    outlinedText(ctx, 'PAUSED', VIEW_W / 2, 330,
      '900 84px "Arial Black", Arial', '#ffffff', 'center', 14);
    outlinedText(ctx, 'Press P to keep racing', VIEW_W / 2, 402,
      '900 27px "Arial Black", Arial', '#a5f3fc', 'center', 6);
  }
}

function drawResults(ctx, state) {
  const { results, player } = state;
  ctx.fillStyle = 'rgba(3,6,24,0.52)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const panel = { x: 340, y: 74, w: 600, h: 486 };
  ctx.fillStyle = 'rgba(8,14,44,0.94)';
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 22); ctx.fill();
  ctx.strokeStyle = '#22d3ee';
  ctx.lineWidth = 4;
  roundRect(ctx, panel.x, panel.y, panel.w, panel.h, 22); ctx.stroke();
  const won = player.place === 1;
  outlinedText(ctx, won ? '🏁 YOU WIN!' : `🏁 FINISHED ${ordinal(player.place)}`,
    VIEW_W / 2, panel.y + 52, '900 54px "Arial Black", Arial',
    won ? '#fde047' : '#ffffff', 'center', 10);
  results.forEach((row, i) => {
    const y = panel.y + 118 + i * 43;
    if (row.kart.isPlayer) {
      ctx.fillStyle = 'rgba(250,204,21,0.22)';
      roundRect(ctx, panel.x + 26, y - 19, panel.w - 52, 38, 10); ctx.fill();
    }
    ctx.fillStyle = row.kart.color;
    ctx.beginPath(); ctx.arc(panel.x + 92, y, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.stroke();
    outlinedText(ctx, ordinal(i + 1), panel.x + 52, y,
      '900 26px "Arial Black", Arial', i === 0 ? '#fde047' : '#e2e8f0',
      'center', 5);
    outlinedText(ctx, row.kart.name, panel.x + 128, y,
      '900 27px "Arial Black", Arial',
      row.kart.isPlayer ? '#fde047' : '#ffffff', 'left', 5);
    outlinedText(ctx, row.time ? formatTime(row.time) : '—',
      panel.x + panel.w - 44, y, '900 25px "Arial Black", Arial',
      '#a5f3fc', 'right', 5);
  });
  const b = RESTART_BUTTON;
  ctx.fillStyle = '#16a34a';
  roundRect(ctx, b.x, b.y, b.w, b.h, 16); ctx.fill();
  ctx.strokeStyle = '#bbf7d0'; ctx.lineWidth = 3.5;
  roundRect(ctx, b.x, b.y, b.w, b.h, 16); ctx.stroke();
  outlinedText(ctx, '↻ RACE AGAIN (R)', VIEW_W / 2, b.y + b.h / 2 + 1,
    '900 27px "Arial Black", Arial', '#ffffff', 'center', 6);
}

function drawSpeedLines(ctx, state) {
  if (state.player.boostTimer <= 0 || state.phase !== 'racing') return;
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2 + Math.sin(state.time * 7 + i) * 0.08;
    const r0 = 330 + ((i * 67 + state.time * 900) % 190);
    const len = 70 + (i % 5) * 22;
    ctx.lineWidth = 3 + (i % 3);
    ctx.beginPath();
    ctx.moveTo(VIEW_W / 2 + Math.cos(a) * r0, VIEW_H / 2 + Math.sin(a) * r0 * 0.62);
    ctx.lineTo(VIEW_W / 2 + Math.cos(a) * (r0 + len),
               VIEW_H / 2 + Math.sin(a) * (r0 + len) * 0.62);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- frame

export function drawScene(ctx, state) {
  const { camera } = state;
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  const shakeX = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake : 0;
  const shakeY = camera.shake > 0 ? (Math.random() - 0.5) * camera.shake : 0;
  ctx.translate(VIEW_W / 2 + shakeX, VIEW_H / 2 + shakeY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-camera.x, -camera.y);
  drawGround(ctx, state);
  drawTrack(ctx, state);
  drawParticles(ctx, state.particles);
  const leader = state.karts.reduce((a, b) => (b.place < a.place ? b : a));
  const sorted = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, state.time, kart === leader);
  ctx.restore();

  drawSpeedLines(ctx, state);
  // Confetti lives in screen space so the finish fills the frame.
  for (const c of state.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.rot);
    ctx.fillStyle = c.color;
    ctx.fillRect(-c.size / 2, -c.size / 4, c.size, c.size / 2);
    ctx.restore();
  }
  drawHud(ctx, state);
  if (state.phase === 'finished') drawResults(ctx, state);
}
