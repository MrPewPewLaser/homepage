// Grid layout engine: card positions on a 12-column grid, in cells. No DOM access; layout.js
// measures the page and applies the results.
//
// An item is { x, y, w, h }: x and w in columns (0-based, x + w <= 12), y and h in rows.
// A set of items is an object keyed by module id. Functions return new objects and never
// change the ones they are given.

(function() {
  'use strict';

  const GRID_COLS = 12;
  const GRID_MIN_W = 2;
  const GRID_MIN_H = 3;
  const GRID_MAX_H = 200;

  function toInt(v, fallback) {
    const n = Math.round(Number(v));
    return Number.isFinite(n) ? n : fallback;
  }

  // A valid copy of an item, or null if it can't be read
  function clampItem(item) {
    if (!item || typeof item !== 'object') return null;
    const w = Math.min(GRID_COLS, Math.max(GRID_MIN_W, toInt(item.w, NaN)));
    const h = Math.min(GRID_MAX_H, Math.max(GRID_MIN_H, toInt(item.h, NaN)));
    const x = Math.min(GRID_COLS - w, Math.max(0, toInt(item.x, NaN)));
    const y = Math.max(0, toInt(item.y, NaN));
    if (![x, y, w, h].every(Number.isFinite)) return null;
    return { x, y, w, h };
  }

  function cloneItems(items) {
    const out = {};
    Object.keys(items || {}).forEach(id => {
      const it = items[id];
      out[id] = { x: it.x, y: it.y, w: it.w, h: it.h };
    });
    return out;
  }

  function collides(a, b) {
    return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  }

  // Ids sorted top to bottom, then left to right
  function readingOrder(items) {
    return Object.keys(items).sort((a, b) => {
      const ia = items[a];
      const ib = items[b];
      return ia.y - ib.y || ia.x - ib.x || (a < b ? -1 : a > b ? 1 : 0);
    });
  }

  // Moves each item in `order` down just far enough to clear the items placed before it.
  // `placed` starts with the items that must not move.
  function settleDown(out, order, placed) {
    order.forEach(id => {
      const it = out[id];
      let hit = placed.filter(p => collides(it, p));
      while (hit.length) {
        it.y = Math.max(...hit.map(p => p.y + p.h));
        hit = placed.filter(p => collides(it, p));
      }
      placed.push(it);
    });
    return out;
  }

  // The item `movedId` keeps its place; items it overlaps move down below it, and items they
  // then overlap move down too. Items nothing overlaps stay put, so gaps remain.
  function pushDown(items, movedId) {
    const out = cloneItems(items);
    if (!out[movedId]) return out;
    const order = readingOrder(out).filter(id => id !== movedId);
    return settleDown(out, order, [out[movedId]]);
  }

  // Removes overlaps, keeping the higher item (top to bottom, then left to right) in place
  function resolve(items) {
    const out = cloneItems(items);
    return settleDown(out, readingOrder(out), []);
  }

  // Pulls every item as high as it fits, top to bottom, then left to right
  function tidyUp(items) {
    const out = cloneItems(items);
    const placed = [];
    readingOrder(out).forEach(id => {
      const it = out[id];
      const startY = it.y;
      for (let y = 0; y <= startY; y++) {
        it.y = y;
        if (!placed.some(p => collides(it, p))) break;
      }
      placed.push(it);
    });
    return out;
  }

  // The first place, top to bottom and then left to right, where a w × h item fits
  function firstFreeSpot(items, w, h) {
    const list = Object.keys(items).map(id => items[id]);
    const width = Math.min(GRID_COLS, Math.max(GRID_MIN_W, w));
    const bottom = list.reduce((m, it) => Math.max(m, it.y + it.h), 0);
    for (let y = 0; y <= bottom; y++) {
      for (let x = 0; x + width <= GRID_COLS; x++) {
        const candidate = { x, y, w: width, h };
        if (!list.some(it => collides(candidate, it))) return candidate;
      }
    }
    return { x: 0, y: bottom, w: width, h };
  }

  // Grid items that copy the Flow layout on screen. `slots` are { id, left, top, width, height }
  // in pixels relative to the grid; Flow had `flowCols` columns `gap` pixels apart in a grid
  // `gridWidth` wide. A grid row plus its gap is `rowStep` pixels.
  function seedFromFlow(slots, { gridWidth, flowCols, gap, rowStep }) {
    const cellsPerCol = GRID_COLS / flowCols;
    const colStep = (gridWidth - (flowCols - 1) * gap) / flowCols + gap;
    const out = {};
    slots.forEach(s => {
      const col = Math.max(0, Math.round(s.left / colStep));
      const span = Math.max(1, Math.round((s.width + gap) / colStep));
      // Round the top and bottom edges, not the height: a card's bottom edge plus the gap is
      // the next card's top, so stacked cards round to touching rows and don't overlap.
      const top = Math.round(s.top / rowStep);
      const bottom = Math.round((s.top + s.height + gap) / rowStep);
      const item = clampItem({
        x: col * cellsPerCol,
        y: top,
        w: span * cellsPerCol,
        h: bottom - top
      });
      if (item) out[s.id] = item;
    });
    return resolve(out);
  }

  const api = {
    GRID_COLS,
    GRID_MIN_W,
    GRID_MIN_H,
    clampItem,
    cloneItems,
    collides,
    readingOrder,
    pushDown,
    resolve,
    tidyUp,
    firstFreeSpot,
    seedFromFlow
  };

  if (typeof window !== 'undefined') window.layoutGrid = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();
