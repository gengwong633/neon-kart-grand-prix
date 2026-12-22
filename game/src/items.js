// items.js — glowing item boxes and the three things inside them:
// a rocket boost, a bubble shield, and a slip peel dropped behind you.
// Items are the comeback engine: the kart in last place rolls better.

export const ITEMS = {
  boost:  { label: 'ROCKET BOOST', icon: '»', color: '#fb923c' },
  shield: { label: 'BUBBLE SHIELD', icon: '◎', color: '#38bdf8' },
  peel:   { label: 'SLIP PEEL', icon: '◐', color: '#fde047' },
};
const ITEM_KEYS = Object.keys(ITEMS);

// Roll an item. Trailing karts get rockets more often; leaders get peels
// to defend with. `place` is 1..8.
export function rollItem(place, rand = Math.random) {
  const r = rand();
  if (place >= 6) return r < 0.58 ? 'boost' : r < 0.82 ? 'shield' : 'peel';
  if (place <= 2) return r < 0.24 ? 'boost' : r < 0.55 ? 'shield' : 'peel';
  return ITEM_KEYS[Math.floor(r * 3)];
}

// Check every kart against every live item box. A pickup starts a short
// roulette, then the item sits in the HUD slot until used.
export function collectItemBoxes(karts, boxes, dt) {
  const events = [];
  for (const box of boxes) {
    if (box.taken > 0) { box.taken -= dt; continue; }
    for (const kart of karts) {
      if (kart.item || kart.itemRoulette > 0 || kart.finished) continue;
      const dx = kart.x - box.x, dy = kart.y - box.y;
      if (dx * dx + dy * dy < 44 * 44) {
        box.taken = 6;
        kart.itemRoulette = 0.85;
        kart.pendingItem = rollItem(kart.place);
        events.push({ type: 'pickup', kart, x: box.x, y: box.y });
        break;
      }
    }
  }
  for (const kart of karts) {
    if (kart.itemRoulette > 0) {
      kart.itemRoulette -= dt;
      if (kart.itemRoulette <= 0) {
        kart.item = kart.pendingItem;
        kart.pendingItem = null;
        events.push({ type: 'itemReady', kart });
      }
    }
  }
  return events;
}

// Use the held item. Peels are returned so main.js owns the peel list.
export function useItem(kart) {
  if (!kart.item || kart.spinTimer > 0) return null;
  const kind = kart.item;
  kart.item = null;
  if (kind === 'boost') {
    kart.boostTimer = Math.max(kart.boostTimer, 1.35);
    return { type: 'boost', kart };
  }
  if (kind === 'shield') {
    kart.shieldTimer = 9;
    return { type: 'shield', kart };
  }
  const back = 52;
  return {
    type: 'peel', kart,
    peel: {
      x: kart.x - Math.cos(kart.angle) * back,
      y: kart.y - Math.sin(kart.angle) * back,
      owner: kart, age: 0, dead: false,
    },
  };
}

// Peels sit on the asphalt until somebody runs over one. A shield pops the
// peel harmlessly; bare tires spin exactly once, then drive on.
export function updatePeels(peels, karts, dt) {
  const events = [];
  for (const peel of peels) {
    peel.age += dt;
    if (peel.age > 45) peel.dead = true;
    if (peel.dead) continue;
    for (const kart of karts) {
      if (kart === peel.owner && peel.age < 1.2) continue;
      if (kart.spinTimer > 0 || kart.finished) continue;
      const dx = kart.x - peel.x, dy = kart.y - peel.y;
      if (dx * dx + dy * dy > 34 * 34) continue;
      peel.dead = true;
      if (kart.shieldTimer > 0) {
        kart.shieldTimer = 0;
        events.push({ type: 'shieldPop', kart, x: peel.x, y: peel.y });
      } else {
        kart.spinTimer = 1.15;
        kart.boostTimer = 0;
        events.push({ type: 'spin', kart, x: peel.x, y: peel.y });
      }
      break;
    }
  }
  return events;
}
