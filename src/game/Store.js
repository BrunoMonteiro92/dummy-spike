// Settings and tournament progress, kept in localStorage.
import { levelPoints } from './levels.js';

const KEY = 'dummy-spike.v1';

const DEFAULTS = {
  p1: { slider: 5, style: 1 },
  p2: { slider: 35, style: 2 },
  musicVol: 0.6,
  soundVol: 0.9,
  muted: false,
  shadows: true,
  effects: true,
  lang: null, // null = follow the browser language
  access: 1,
  score1: [0, 0, 0, 0, 0],
  score2: [0, 0, 0, 0, 0],
};

export class Store {
  constructor() {
    this.data = structuredClone(DEFAULTS);
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        this.data = { ...this.data, ...saved, p1: { ...DEFAULTS.p1, ...saved.p1 }, p2: { ...DEFAULTS.p2, ...saved.p2 } };
      }
    } catch {
      /* storage unavailable: keep defaults */
    }
  }

  save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.data));
    } catch {
      /* ignore */
    }
  }

  get totalScore() {
    let t = 0;
    for (let i = 0; i < 5; i++) t += levelPoints(i, this.data.score1[i], this.data.score2[i]);
    return t;
  }

  /** Same bookkeeping as game.endGame for tournament matches. */
  recordResult(level, won, point1, point2) {
    const i = level - 1;
    const d = this.data;
    if (won) {
      if (d.score1[i] < point1) {
        d.score2[i] = point2;
        d.score1[i] = point1;
      }
      if (d.score1[i] === point1 && point2 < d.score2[i]) {
        d.score2[i] = point2;
        d.score1[i] = point1;
      }
      if (d.access === level) d.access++;
    } else if (d.score1[i] < point1) {
      d.score2[i] = point2;
      d.score1[i] = point1;
    }
    this.save();
  }

  resetProgress() {
    this.data.access = 1;
    this.data.score1 = [0, 0, 0, 0, 0];
    this.data.score2 = [0, 0, 0, 0, 0];
    this.save();
  }
}
