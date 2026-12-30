// Keyboard / touch / gamepad input mapped onto the original actions of input/control.as.
// "jump" behaves like key_stack[38]: one press triggers one jump attempt and is then consumed
// (keyboard auto-repeat retriggers it, exactly like in Flash).

const KEYMAP_2P = {
  ArrowUp: 'jump1', ArrowDown: 'down1', ArrowLeft: 'left1', ArrowRight: 'right1', Space: 'pass1',
  KeyW: 'jump2', KeyS: 'down2', KeyA: 'left2', KeyD: 'right2', KeyR: 'pass2',
};
// Against the computer the human may use either set of keys.
const KEYMAP_CPU = {
  ArrowUp: 'jump1', ArrowDown: 'down1', ArrowLeft: 'left1', ArrowRight: 'right1', Space: 'pass1',
  KeyW: 'jump1', KeyS: 'down1', KeyA: 'left1', KeyD: 'right1', KeyR: 'pass1',
};

export class Input {
  constructor() {
    this.mode = 'cpu';
    this.down = new Map(); // action -> number of sources holding it
    this.latched = new Set();
    this.keySources = new Map(); // code -> action
    this.virtual = new Map(); // touch pointer id -> action
    this.padPrev = [{}, {}];
    this.enabled = false;

    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.clear());
  }

  setMode(mode) {
    this.mode = mode;
    this.clear();
  }

  clear() {
    this.down.clear();
    this.latched.clear();
    this.keySources.clear();
  }

  map() {
    return this.mode === '2p' ? KEYMAP_2P : KEYMAP_CPU;
  }

  onKey(e, isDown) {
    if (!this.enabled) return;
    const action = this.map()[e.code];
    if (!action) return;
    e.preventDefault();
    if (isDown) {
      if (!this.keySources.has(e.code)) {
        this.keySources.set(e.code, action);
        this.press(action);
      } else if (action.startsWith('jump')) {
        this.latched.add(action); // auto-repeat
      }
    } else if (this.keySources.has(e.code)) {
      this.keySources.delete(e.code);
      this.release(action);
    }
  }

  press(action) {
    this.down.set(action, (this.down.get(action) || 0) + 1);
    this.latched.add(action);
  }

  release(action) {
    const n = (this.down.get(action) || 0) - 1;
    if (n <= 0) this.down.delete(action);
    else this.down.set(action, n);
  }

  held(action) {
    return this.down.has(action);
  }

  /** Consume a jump request. */
  take(action) {
    if (this.latched.has(action)) {
      this.latched.delete(action);
      return true;
    }
    return false;
  }

  /** Called once per tick: read gamepads (pad 0 -> player 1, pad 1 -> player 2). */
  pollGamepads() {
    if (!this.enabled || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    for (let i = 0; i < 2; i++) {
      const pad = pads[i];
      const prev = this.padPrev[i];
      const player = this.mode === 'cpu' ? 1 : i + 1;
      const now = {};
      if (pad && pad.connected) {
        const ax = pad.axes[0] || 0;
        const ay = pad.axes[1] || 0;
        const b = (n) => !!(pad.buttons[n] && pad.buttons[n].pressed);
        now['left' + player] = ax < -0.4 || b(14);
        now['right' + player] = ax > 0.4 || b(15);
        now['down' + player] = ay > 0.5 || b(13);
        now['jump' + player] = b(0) || b(12);
        now['pass' + player] = b(2) || b(1) || b(5) || b(7);
      }
      for (const a of new Set([...Object.keys(prev), ...Object.keys(now)])) {
        if (now[a] && !prev[a]) this.press(a);
        if (!now[a] && prev[a]) this.release(a);
      }
      this.padPrev[i] = now;
    }
  }

  /** Bind on-screen touch buttons: elements with data-action. */
  bindTouch(root) {
    const start = (e) => {
      const el = e.target.closest('[data-action]');
      if (!el) return;
      e.preventDefault();
      const action = el.dataset.action;
      this.virtual.set(e.pointerId, { action, el });
      el.classList.add('active');
      this.press(action);
      el.setPointerCapture?.(e.pointerId);
    };
    const end = (e) => {
      const v = this.virtual.get(e.pointerId);
      if (!v) return;
      this.virtual.delete(e.pointerId);
      v.el.classList.remove('active');
      this.release(v.action);
    };
    root.addEventListener('pointerdown', start);
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }
}
