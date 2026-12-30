// Seven-segment LED digits for the scoreboard.
import { rgb } from './palette.js';

//   a
// f   b
//   g
// e   c
//   d
const SEGMENTS = {
  0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g',
};

function segPath(ctx, seg, w, h, t) {
  const hw = w;
  const hh = h / 2;
  const g = t * 0.5;
  const H = (x, y, len) => {
    ctx.moveTo(x + g, y);
    ctx.lineTo(x + g + t * 0.5, y - t * 0.5);
    ctx.lineTo(x + len - g - t * 0.5, y - t * 0.5);
    ctx.lineTo(x + len - g, y);
    ctx.lineTo(x + len - g - t * 0.5, y + t * 0.5);
    ctx.lineTo(x + g + t * 0.5, y + t * 0.5);
    ctx.closePath();
  };
  const V = (x, y, len) => {
    ctx.moveTo(x, y + g);
    ctx.lineTo(x + t * 0.5, y + g + t * 0.5);
    ctx.lineTo(x + t * 0.5, y + len - g - t * 0.5);
    ctx.lineTo(x, y + len - g);
    ctx.lineTo(x - t * 0.5, y + len - g - t * 0.5);
    ctx.lineTo(x - t * 0.5, y + g + t * 0.5);
    ctx.closePath();
  };
  switch (seg) {
    case 'a': H(0, 0, hw); break;
    case 'g': H(0, hh, hw); break;
    case 'd': H(0, h, hw); break;
    case 'f': V(0, 0, hh); break;
    case 'b': V(hw, 0, hh); break;
    case 'e': V(0, hh, hh); break;
    case 'c': V(hw, hh, hh); break;
    default: break;
  }
}

/** Draw a string of digits. `align` decides whether x is the left or right edge. */
export function drawSevenSeg(ctx, text, x, y, w, h, color, align = 'left') {
  const t = Math.max(1.6, w * 0.2);
  const adv = w + t * 1.6;
  const total = text.length * adv - t * 1.6;
  let cx = align === 'right' ? x - total : x;
  ctx.save();
  for (const ch of text) {
    const on = SEGMENTS[ch] || '';
    ctx.save();
    ctx.translate(cx, y);
    ctx.transform(1, 0, -0.08, 1, 0, 0);
    // unlit segments
    ctx.fillStyle = 'rgba(255,255,255,0.05)';
    ctx.beginPath();
    for (const s of 'abcdefg') segPath(ctx, s, w, h, t);
    ctx.fill();
    // lit segments with glow
    ctx.shadowColor = rgb(color, 0.9);
    ctx.shadowBlur = 8;
    ctx.fillStyle = rgb(color);
    ctx.beginPath();
    for (const s of on) segPath(ctx, s, w, h, t);
    ctx.fill();
    ctx.restore();
    cx += adv;
  }
  ctx.restore();
}
