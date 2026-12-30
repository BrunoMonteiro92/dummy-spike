// Colour helpers.

export function rgb(c, a = 1) {
  return a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}

export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function lighten(c, t) {
  return mix(c, [255, 255, 255], t);
}

export function darken(c, t) {
  return mix(c, [0, 0, 0], t);
}

/**
 * Turn the original ColorTransform offsets (0..255 added to a dark outfit) into a vivid team colour.
 * Very dark picks (like the default 43,43,43) become a graphite colour.
 */
export function teamColor(offsets) {
  const [r, g, b] = offsets;
  const max = Math.max(r, g, b);
  if (max < 60) return [70, 76, 92];
  const k = Math.min(1.35, 235 / max);
  return [Math.min(255, r * k + 18), Math.min(255, g * k + 18), Math.min(255, b * k + 18)];
}

export const SKIN = {
  1: { base: [246, 196, 66], shade: [196, 140, 28], mark: [30, 30, 36] }, // crash-test dummy yellow
  2: { base: [226, 230, 238], shade: [150, 158, 176], mark: [40, 44, 58] }, // pearl mannequin
};
