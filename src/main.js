// Application shell: menus, match lifecycle and the fixed-rate game loop.
import { Audio } from './audio/Audio.js';
import { TICK_RATE } from './game/constants.js';
import { Input } from './game/Input.js';
import { LEVELS, levelPoints, sliderColor, twoPlayerParams } from './game/levels.js';
import { Simulation } from './game/Simulation.js';
import { Store } from './game/Store.js';
import { detectLang, getLang, LANGS, setLang, t } from './i18n.js';
import { Renderer } from './render/Renderer.js';
import { teamColor, rgb } from './render/palette.js';
import { drawPreview } from './ui/preview.js';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const TICK = 1 / TICK_RATE;

class App {
  constructor() {
    this.store = new Store();
    this.audio = new Audio();
    this.input = new Input();
    this.renderer = new Renderer($('#game'), $('#bg'), $('#vignette'));
    this.sim = null;
    this.demo = null;
    this.state = 'menu'; // menu | playing | paused | over
    this.acc = 0;
    this.last = performance.now();
    this.instPage = 0;
    this.overTimer = null;
    this.lastOver = null;

    setLang(this.store.data.lang || detectLang());
    this.renderLangSwitches();
    this.applySettings();
    this.bindUI();
    this.startDemo();
    this.show('menu');
    this.audio.playMusic('menu');
    requestAnimationFrame((t) => this.frame(t));
  }

  // ------------------------------------------------------------------ settings

  applySettings() {
    const d = this.store.data;
    this.renderer.settings.shadows = d.shadows;
    this.renderer.settings.effects = d.effects;
    this.audio.setVolumes(d.musicVol, d.soundVol, d.muted);
    $('#btn-sound').textContent = d.muted ? '🔇' : '🔊';
  }

  /** Language buttons on the main menu and in the options screen. */
  renderLangSwitches() {
    for (const box of $$('.lang-switch')) {
      box.innerHTML = '';
      for (const { code, label } of LANGS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.lang = code;
        b.textContent = label;
        b.className = code === getLang() ? 'selected' : '';
        b.setAttribute('aria-pressed', String(code === getLang()));
        b.addEventListener('click', () => this.changeLang(code));
        box.append(b);
      }
    }
  }

  changeLang(code) {
    this.audio.play('B1');
    this.store.data.lang = code;
    this.store.save();
    setLang(code);
    this.renderLangSwitches();
    if (this.currentScreen === 'tournament') this.renderTournament();
    if (this.currentScreen === 'options') {
      this.renderStylePick(1);
      this.renderStylePick(2);
    }
    if (this.currentScreen === 'over' && this.lastOver) this.fillGameOver(this.lastOver);
    const again = $(`.lang-switch [lang="${code}"]`);
    if (again && matchMedia('(pointer: fine)').matches) again.focus({ preventScroll: true });
  }

  playerLook(n) {
    const p = this.store.data[n === 1 ? 'p1' : 'p2'];
    return { color: sliderColor(p.slider), style: p.style };
  }

  // ------------------------------------------------------------------ UI wiring

  bindUI() {
    const click = () => this.audio.play('B1');
    document.addEventListener('pointerdown', () => this.audio.unlock(), { capture: true });
    document.addEventListener('keydown', () => this.audio.unlock(), { capture: true });

    $$('[data-go]').forEach((b) =>
      b.addEventListener('click', () => {
        click();
        const go = b.dataset.go;
        if (go === 'twoplayer') this.startMatch(this.twoPlayerMatch());
        else this.show(go);
      }),
    );

    $('#btn-reset').addEventListener('click', () => {
      if (confirm(t('tour.resetConfirm'))) {
        this.store.resetProgress();
        this.renderTournament();
      }
    });

    // options
    for (const n of [1, 2]) {
      const key = n === 1 ? 'p1' : 'p2';
      const slider = $(`#p${n}-color`);
      slider.value = this.store.data[key].slider;
      const refresh = () => {
        const col = teamColor(sliderColor(this.store.data[key].slider));
        slider.style.setProperty('--thumb', rgb(col));
        this.renderStylePick(n);
      };
      slider.addEventListener('input', () => {
        this.store.data[key].slider = Number(slider.value);
        this.store.save();
        refresh();
      });
      refresh();
    }
    const bindCheck = (id, key) => {
      const el = $(id);
      el.checked = this.store.data[key];
      el.addEventListener('change', () => {
        this.store.data[key] = el.checked;
        this.store.save();
        this.applySettings();
      });
    };
    bindCheck('#opt-shadows', 'shadows');
    bindCheck('#opt-effects', 'effects');
    const bindRange = (id, key) => {
      const el = $(id);
      el.value = this.store.data[key];
      el.addEventListener('input', () => {
        this.store.data[key] = Number(el.value);
        this.store.save();
        this.applySettings();
      });
      el.addEventListener('change', () => this.audio.play('VH1'));
    };
    bindRange('#opt-music', 'musicVol');
    bindRange('#opt-sound', 'soundVol');

    // instructions
    $('#inst-next').addEventListener('click', () => {
      click();
      this.instPage = (this.instPage + 1) % 4;
      this.renderInstructions();
    });

    // HUD
    $('#btn-pause').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.togglePause();
    });
    $('#btn-menu').addEventListener('click', () => {
      click();
      this.toMenu();
    });
    $('#btn-sound').addEventListener('click', (e) => {
      e.currentTarget.blur();
      this.toggleMute();
    });
    $('#btn-resume').addEventListener('click', () => this.togglePause());
    $('#btn-quit').addEventListener('click', () => this.toMenu());
    $('#btn-again').addEventListener('click', () => {
      click();
      this.playAgain();
    });
    $('#btn-next').addEventListener('click', () => {
      click();
      this.startMatch(this.levelMatch(this.sim.params.currentLevel + 1));
    });
    $('#btn-over-menu').addEventListener('click', () => {
      click();
      this.toMenu();
    });

    window.addEventListener('keydown', (e) => {
      if (e.code === 'KeyF' && !e.repeat) this.toggleFullscreen();
      if (e.code === 'KeyM' && !e.repeat) this.toggleMute();
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) {
        if (this.state === 'playing' || this.state === 'paused') this.togglePause();
        else if (this.state === 'menu' && this.currentScreen !== 'menu') this.show('menu');
      }
      if (e.code === 'Enter' && this.state === 'menu' && this.currentScreen === 'menu') this.show('tournament');
    });

    this.input.bindTouch($('#touch'));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'playing' && this.sim?.canPause()) this.togglePause();
    });
  }

  toggleFullscreen() {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.();
  }

  toggleMute() {
    this.store.data.muted = !this.store.data.muted;
    this.store.save();
    this.applySettings();
  }

  show(name) {
    this.currentScreen = name;
    for (const s of ['menu', 'tournament', 'options', 'instructions', 'pause', 'over']) {
      $(`#screen-${s}`).classList.toggle('hidden', s !== name);
    }
    if (name === 'tournament') this.renderTournament();
    if (name === 'instructions') this.renderInstructions();
    if (name === 'options') {
      this.renderStylePick(1);
      this.renderStylePick(2);
    }
    const first = $(`#screen-${name} button`);
    if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
  }

  hideScreens() {
    this.currentScreen = null;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    $$('.screen').forEach((s) => s.classList.add('hidden'));
  }

  renderStylePick(n) {
    const key = n === 1 ? 'p1' : 'p2';
    const box = $(`#p${n}-style`);
    box.innerHTML = '';
    for (const [style, label] of [[1, t('style.dummy')], [2, t('style.mannequin')]]) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = this.store.data[key].style === style ? 'selected' : '';
      const c = document.createElement('canvas');
      drawPreview(c, style, sliderColor(this.store.data[key].slider), n);
      b.append(c, document.createTextNode(label));
      b.addEventListener('click', () => {
        this.store.data[key].style = style;
        this.store.save();
        this.audio.play('B1');
        this.renderStylePick(n);
      });
      box.append(b);
    }
  }

  renderTournament() {
    const d = this.store.data;
    const box = $('#levels');
    box.innerHTML = '';
    LEVELS.forEach((L, i) => {
      const locked = d.access < L.level;
      const b = document.createElement('button');
      b.className = 'level' + (d.score1[i] > 0 && d.access > L.level ? ' done' : '');
      b.disabled = locked;
      const col = teamColor(L.compColor);
      const pts = levelPoints(i, d.score1[i], d.score2[i]);
      b.innerHTML = `
        <span class="num" style="background:${rgb(col)}">${L.level}</span>
        <span class="name"><b>${locked ? '🔒 ' : ''}${t(`level.${L.level}`)}</b><small>${L.level === 5 ? t('tour.startsWithBomb') : t('tour.opponent', { n: L.level })}</small></span>
        <span class="result">${d.score1[i]} : ${d.score2[i]}</span>
        <span class="pts">${pts}</span>`;
      b.addEventListener('click', () => {
        this.audio.play('B1');
        this.startMatch(this.levelMatch(L.level));
      });
      box.append(b);
    });
    $('#total-score').textContent = String(this.store.totalScore);
  }

  renderInstructions() {
    $$('.pages .page').forEach((p, i) => p.classList.toggle('active', i === this.instPage));
    $('#inst-dots').innerHTML = [0, 1, 2, 3].map((i) => `<i class="${i === this.instPage ? 'on' : ''}"></i>`).join('');
  }

  // ------------------------------------------------------------------ matches

  levelMatch(level) {
    const L = LEVELS[level - 1];
    return {
      mode: 'cpu',
      currentLevel: L.level,
      bFirstExecuter: L.bFirstExecuter,
      myExSpeed: L.myExSpeed,
      compExSpeed: L.compExSpeed,
      AImaxSpeed: L.AImaxSpeed,
      myExLife: L.myExLife,
      compExLife: L.compExLife,
      p1: this.playerLook(1),
      p2: { color: L.compColor, style: L.compStyle },
    };
  }

  twoPlayerMatch() {
    return { mode: '2p', ...twoPlayerParams(this.store.data.access), p1: this.playerLook(1), p2: this.playerLook(2) };
  }

  /** Background demo behind the menus: the computer plays against an idle dummy, silently. */
  startDemo() {
    const params = { ...this.levelMatch(3), p1: this.playerLook(1) };
    const visualOnly = new Set(['touch', 'sound', 'trap', 'explosion', 'newround']);
    this.demo = new Simulation(params, (type, e) => {
      if (visualOnly.has(type)) this.renderer.onEvent(type, e, this.demo);
    });
    this.demo.idle = true;
  }

  startMatch(params) {
    clearTimeout(this.overTimer);
    const wipe = $('#wipe');
    wipe.classList.remove('run');
    void wipe.offsetWidth;
    wipe.classList.add('run');
    wipe.addEventListener('animationend', () => wipe.classList.remove('run'), { once: true });
    this.audio.play('EX1', 10.6);
    this.state = 'starting';
    setTimeout(() => {
      this.hideScreens();
      this.sim = new Simulation(params, (type, e) => this.onSimEvent(type, e));
      this.renderer.trail.length = 0;
      this.renderer.banner = null;
      this.renderer.particles.list.length = 0;
      this.input.setMode(params.mode);
      this.input.enabled = true;
      this.state = 'playing';
      this.acc = 0;
      $('#hud').classList.remove('hidden');
      $('#touch').classList.toggle('hidden', !matchMedia('(pointer: coarse)').matches);
      this.audio.playMusic('game');
    }, 420);
  }

  onSimEvent(type, e) {
    this.renderer.onEvent(type, e, this.sim);
    switch (type) {
      case 'sound':
        this.audio.play(e.name, e.x, e.strength);
        break;
      case 'jump':
        this.audio.play('JUMP', e.player === 1 ? 5 : 16);
        break;
      case 'gameover': {
        const p = this.sim.params;
        if (p.mode === 'cpu') this.store.recordResult(p.currentLevel, e.winner === 1, e.point1, e.point2);
        const won = p.mode === '2p' || e.winner === 1;
        setTimeout(() => this.audio.play(won ? 'WIN' : 'LOSE'), 250);
        this.overTimer = setTimeout(() => this.showGameOver(e), 1600);
        break;
      }
      default:
        break;
    }
  }

  showGameOver(e) {
    if (!this.sim || this.state !== 'playing') return;
    this.state = 'over';
    this.lastOver = e;
    this.fillGameOver(e);
    this.show('over');
  }

  fillGameOver(e) {
    const p = this.sim.params;
    const c1 = rgb(teamColor(p.p1.color));
    const c2 = rgb(teamColor(p.p2.color));
    $('#over-score').innerHTML = `<span style="color:${c1}">${e.point1}</span><span class="vs">:</span><span style="color:${c2}">${e.point2}</span>`;
    if (p.mode === 'cpu') {
      const name = t(`level.${p.currentLevel}`);
      $('#over-title').textContent = e.winner === 1 ? t('over.youBeat', { name }) : t('over.beatYou', { name });
      const i = p.currentLevel - 1;
      const d = this.store.data;
      $('#over-detail').innerHTML = t('over.detail', { pts: levelPoints(i, e.point1, e.point2), best: `${d.score1[i]} : ${d.score2[i]}`, total: this.store.totalScore });
      const canNext = d.access > p.currentLevel && p.currentLevel !== 5;
      $('#btn-next').classList.toggle('hidden', !canNext);
      if (e.winner === 1 && p.currentLevel === 5) $('#over-detail').innerHTML += `<br>${t('over.champion')}`;
    } else {
      $('#over-title').textContent = t('over.playerWins', { n: e.winner });
      $('#over-detail').textContent = '';
      $('#btn-next').classList.add('hidden');
    }
  }

  playAgain() {
    this.hideScreens();
    this.renderer.banner = null;
    this.sim.playAgain();
    this.state = 'playing';
    this.input.clear();
  }

  togglePause() {
    if (this.state === 'playing' && this.sim && this.sim.canPause()) {
      this.state = 'paused';
      this.show('pause');
      this.input.clear();
    } else if (this.state === 'paused') {
      this.state = 'playing';
      this.hideScreens();
      this.last = performance.now();
    }
  }

  toMenu() {
    clearTimeout(this.overTimer);
    this.sim = null;
    this.state = 'menu';
    this.input.enabled = false;
    this.input.clear();
    $('#hud').classList.add('hidden');
    $('#touch').classList.add('hidden');
    this.renderer.banner = null;
    this.startDemo();
    this.show('menu');
    this.audio.playMusic('menu');
  }

  // ------------------------------------------------------------------ loop

  frame(now) {
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    const running = this.state === 'playing' || this.state === 'over';
    const inMatch = this.sim && (running || this.state === 'paused' || this.state === 'starting');
    const sim = inMatch ? this.sim : this.demo;
    // a paused match (or the screen behind the transition) is drawn frozen
    const ticking = inMatch ? running : this.state !== 'starting';
    if (ticking) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= TICK && n < 8) {
        this.renderer.snapshot(sim);
        if (sim !== this.demo) this.input.pollGamepads();
        sim.tick(sim === this.demo ? IDLE_INPUT : this.input);
        this.renderer.afterTick(sim);
        this.acc -= TICK;
        n++;
      }
      if (n === 8) this.acc = 0;
    }
    if (sim === this.demo && this.demo.over) this.startDemo();
    const alpha = ticking ? this.acc / TICK : 1;
    this.renderer.render(sim, alpha, this.state === 'paused' ? 0 : dt);
    requestAnimationFrame((t) => this.frame(t));
  }
}

const IDLE_INPUT = { held: () => false, take: () => false };

window.app = new App();
