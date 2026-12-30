// Procedural sound effects and music with the Web Audio API (no audio files needed).
// Sound names follow the original game's events: VH1-3 (hits), W1 (wall/floor), SCORE3 (point),
// EX1 (trap released), EXPLOSION1 (bonebreaker blows up), B1 (UI click).

export class Audio {
  constructor() {
    this.ctx = null;
    this.musicVol = 0.6;
    this.soundVol = 0.9;
    this.muted = false;
    this.track = null;
    this.wantedTrack = null;
    this.nextNoteTime = 0;
    this.step = 0;
    this.timer = null;
  }

  /** Must be called from a user gesture (browser autoplay policy). */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      comp.connect(this.master);
      this.sfx = this.ctx.createGain();
      this.sfx.connect(comp);
      this.music = this.ctx.createGain();
      this.music.connect(comp);
      this.noiseBuf = this.makeNoise();
      // a short room reverb for the music bus
      this.reverb = this.ctx.createConvolver();
      this.reverb.buffer = this.makeImpulse(1.6);
      const rv = this.ctx.createGain();
      rv.gain.value = 0.25;
      this.reverb.connect(rv);
      rv.connect(comp);
      this.applyVolumes();
      if (this.wantedTrack) this.playMusic(this.wantedTrack);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  setVolumes(musicVol, soundVol, muted) {
    this.musicVol = musicVol;
    this.soundVol = soundVol;
    this.muted = muted;
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.music.gain.setTargetAtTime(this.muted ? 0 : this.musicVol * 0.35, t, 0.05);
    this.sfx.gain.setTargetAtTime(this.muted ? 0 : this.soundVol, t, 0.02);
  }

  makeNoise() {
    const len = this.ctx.sampleRate * 1.5;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  makeImpulse(seconds) {
    const rate = this.ctx.sampleRate;
    const len = rate * seconds;
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  // ------------------------------------------------------------ building blocks

  out(pan) {
    const g = this.ctx.createGain();
    if (this.ctx.createStereoPanner) {
      const p = this.ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan || 0));
      g.connect(p);
      p.connect(this.sfx);
    } else {
      g.connect(this.sfx);
    }
    return g;
  }

  tone({ type = 'sine', f0, f1 = f0, dur, vol = 0.5, pan = 0, attack = 0.002, when = 0, dest = null }) {
    const c = this.ctx;
    const t = c.currentTime + when;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest || this.out(pan));
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  noise({ dur, vol = 0.4, pan = 0, type = 'lowpass', f0 = 2000, f1 = f0, q = 0.7, when = 0, dest = null }) {
    const c = this.ctx;
    const t = c.currentTime + when;
    const src = c.createBufferSource();
    src.buffer = this.noiseBuf;
    const filt = c.createBiquadFilter();
    filt.type = type;
    filt.Q.value = q;
    filt.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) filt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(dest || this.out(pan));
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------ effects

  /** @param {string} name original sound id; @param {number} x ball x in metres (for stereo pan) */
  play(name, x = 10.6, strength = 5) {
    if (!this.ctx || this.muted || this.soundVol <= 0) return;
    const pan = (x - 10.6) / 14;
    switch (name) {
      case 'VH1':
      case 'VH2':
      case 'VH3': {
        const p = { VH1: 1, VH2: 1.12, VH3: 0.9 }[name];
        this.tone({ type: 'sine', f0: 210 * p, f1: 80 * p, dur: 0.16, vol: 0.7, pan });
        this.tone({ type: 'triangle', f0: 520 * p, f1: 300 * p, dur: 0.06, vol: 0.25, pan });
        this.noise({ dur: 0.07, vol: 0.5, pan, type: 'bandpass', f0: 2600 * p, q: 1.2 });
        break;
      }
      case 'W1': {
        const v = Math.min(1, 0.25 + strength / 18);
        this.tone({ type: 'sine', f0: 120, f1: 45, dur: 0.22, vol: 0.8 * v, pan });
        this.noise({ dur: 0.12, vol: 0.35 * v, pan, f0: 900, f1: 200 });
        break;
      }
      case 'SCORE3':
        [0, 0.09, 0.18].forEach((w, i) => {
          this.tone({ type: 'triangle', f0: [660, 880, 1320][i], dur: 0.35, vol: 0.3, when: w });
          this.tone({ type: 'sine', f0: [1320, 1760, 2640][i], dur: 0.25, vol: 0.08, when: w });
        });
        break;
      case 'EX1':
        for (let i = 0; i < 3; i++) this.tone({ type: 'square', f0: 520, f1: 980, dur: 0.18, vol: 0.12, when: i * 0.2, pan });
        this.noise({ dur: 0.6, vol: 0.2, pan, type: 'bandpass', f0: 400, f1: 3000, q: 2 });
        break;
      case 'EXPLOSION1':
        this.tone({ type: 'sine', f0: 90, f1: 28, dur: 0.9, vol: 0.9, pan });
        this.noise({ dur: 1.1, vol: 0.9, pan, f0: 3000, f1: 120 });
        this.noise({ dur: 0.25, vol: 0.5, pan, type: 'highpass', f0: 3000 });
        break;
      case 'B1':
        this.tone({ type: 'triangle', f0: 900, f1: 1300, dur: 0.06, vol: 0.18 });
        break;
      case 'WIN':
        [523, 659, 784, 1047].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.5, vol: 0.28, when: i * 0.12 }));
        this.tone({ type: 'sine', f0: 1568, dur: 0.9, vol: 0.12, when: 0.48 });
        break;
      case 'LOSE':
        [392, 349, 311, 262].forEach((f, i) => this.tone({ type: 'triangle', f0: f, dur: 0.45, vol: 0.25, when: i * 0.18 }));
        break;
      case 'JUMP':
        this.noise({ dur: 0.12, vol: 0.08, pan, type: 'bandpass', f0: 600, f1: 1800, q: 1.5 });
        break;
      default:
        break;
    }
  }

  // ------------------------------------------------------------ music (simple step sequencer)

  playMusic(name) {
    this.wantedTrack = name;
    if (!this.ctx) return;
    if (this.track === name) return;
    this.track = name;
    this.step = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.1;
    if (!this.timer) this.timer = setInterval(() => this.schedule(), 50);
  }

  stopMusic() {
    this.track = null;
    this.wantedTrack = null;
  }

  schedule() {
    if (!this.ctx || !this.track) return;
    const song = SONGS[this.track];
    const spb = 60 / song.bpm / 4; // 16th notes
    while (this.nextNoteTime < this.ctx.currentTime + 0.15) {
      this.playStep(song, this.step, this.nextNoteTime - this.ctx.currentTime);
      this.step = (this.step + 1) % (song.bars * 16);
      this.nextNoteTime += spb;
    }
  }

  playStep(song, step, when) {
    const s16 = step % 16;
    const bar = Math.floor(step / 16) % song.chords.length;
    const chord = song.chords[bar];
    const dest = this.music;
    const spb = 60 / song.bpm / 4;
    if (song.kick && song.kick[s16] === 'x') {
      this.tone({ type: 'sine', f0: 140, f1: 40, dur: 0.22, vol: 0.9, when, dest });
    }
    if (song.snare && song.snare[s16] === 'x') {
      this.noise({ dur: 0.14, vol: 0.35, type: 'bandpass', f0: 1800, q: 0.8, when, dest });
      this.tone({ type: 'triangle', f0: 220, f1: 160, dur: 0.08, vol: 0.2, when, dest });
    }
    if (song.hat && song.hat[s16] === 'x') {
      this.noise({ dur: 0.04, vol: 0.12, type: 'highpass', f0: 8000, when, dest });
    }
    if (song.bass && song.bass[s16] !== '.') {
      const f = midi(chord[0] - 24 + (song.bass[s16] === 'o' ? 12 : 0));
      this.tone({ type: 'sawtooth', f0: f, dur: spb * 1.8, vol: 0.18, when, dest, attack: 0.01 });
      this.tone({ type: 'sine', f0: f, dur: spb * 1.8, vol: 0.3, when, dest, attack: 0.01 });
    }
    if (song.arp && song.arp[s16] !== '.') {
      const idx = Number(song.arp[s16]);
      const f = midi(chord[idx % chord.length] + 12 * Math.floor(idx / chord.length));
      this.tone({ type: 'square', f0: f, dur: spb * 0.9, vol: 0.05, when, dest: this.reverb, attack: 0.005 });
      this.tone({ type: 'triangle', f0: f, dur: spb * 1.4, vol: 0.09, when, dest, attack: 0.005 });
    }
    if (song.pad && s16 === 0) {
      for (const n of chord) this.tone({ type: 'sine', f0: midi(n), dur: spb * 15, vol: 0.05, when, dest: this.reverb, attack: 0.4 });
    }
  }
}

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

const SONGS = {
  menu: {
    bpm: 96,
    bars: 4,
    chords: [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]],
    kick: 'x.......x.......',
    hat: '....x.......x...',
    bass: 'x.......x...o...',
    arp: '0.1.2.3.2.1.0.2.',
    pad: true,
  },
  game: {
    bpm: 122,
    bars: 4,
    chords: [[52, 55, 59], [48, 52, 55], [50, 53, 57], [47, 50, 54]],
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    hat: '..x...x...x...xx',
    bass: 'x.x.o..xx.x.o...',
    arp: '0..1..2.3..2..1.',
    pad: false,
  },
};
