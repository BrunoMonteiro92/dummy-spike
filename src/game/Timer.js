// Deterministic emulation of flash.utils.Timer driven by the simulation clock.
// One simulation tick is 1000/30 ms. Time is kept in integer thirds of a millisecond
// so that 30 ticks are exactly one second (no floating point drift).

const UNITS_PER_MS = 3;
const UNITS_PER_TICK = 100; // 1000 ms / 30 ticks * 3

export class TimerClock {
  constructor() {
    this.now = 0;
    this.timers = [];
    this.seq = 0;
  }

  create(delayMs, repeatCount = 0) {
    const t = new GameTimer(this, delayMs, repeatCount, this.seq++);
    this.timers.push(t);
    return t;
  }

  /** Advance one tick and fire every timer that became due (earliest first). */
  tick() {
    this.now += UNITS_PER_TICK;
    for (let guard = 0; guard < 1000; guard++) {
      let next = null;
      for (const t of this.timers) {
        if (t.running && t.due <= this.now && (!next || t.due < next.due || (t.due === next.due && t.seq < next.seq))) next = t;
      }
      if (!next) break;
      next.fire();
    }
    // forget timers that can never fire again and are not referenced as running
    if (this.timers.length > 64) this.timers = this.timers.filter((t) => t.running || t.keep);
  }
}

export class GameTimer {
  constructor(clock, delayMs, repeatCount, seq) {
    this.clock = clock;
    this.delay = delayMs * UNITS_PER_MS;
    this.repeatCount = repeatCount;
    this.currentCount = 0;
    this.running = false;
    this.due = 0;
    this.seq = seq;
    this.keep = false;
    this.listeners = [];
  }

  /** Long-lived timers are never garbage collected from the clock. */
  persistent() {
    this.keep = true;
    return this;
  }

  on(fn) {
    this.listeners.push(fn);
    return this;
  }

  off(fn) {
    this.listeners = this.listeners.filter((f) => f !== fn);
  }

  start() {
    if (this.running) return;
    if (!this.clock.timers.includes(this)) this.clock.timers.push(this);
    this.running = true;
    this.due = this.clock.now + this.delay;
  }

  stop() {
    this.running = false;
  }

  reset() {
    this.running = false;
    this.currentCount = 0;
  }

  fire() {
    this.currentCount++;
    this.due = this.clock.now + this.delay;
    for (const fn of this.listeners.slice()) fn(this);
    if (this.running && this.repeatCount > 0 && this.currentCount >= this.repeatCount) this.running = false;
  }
}
