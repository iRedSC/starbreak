export type SoundEvent =
  | 'shoot'
  | 'hit'
  | 'kill'
  | 'hurt'
  | 'boost'
  | 'surge'
  | 'rebound'
  | 'slam'
  | 'plead'
  | 'lock'
  | 'pod'
  | 'roar'
  | 'snare'
  | 'snared'
  | 'coil'
  | 'lunge'
  | 'heavy'
  | 'shotgun'
  | 'tally'
  | 'bank'
  | 'jump'
  | 'laser'
  | 'tractor'
  | 'capture'
  | 'rescue'
  | 'drill'
  | 'wave'
  | 'lost'
  | 'win'
  | 'skim'
  | 'volley'
  | 'repair';

type Graph = {
  context: AudioContext;
  master: GainNode;
  effects: GainNode;
  noise: AudioBuffer;
  engineTone: OscillatorNode;
  engineDrive: OscillatorNode;
  engineFilter: BiquadFilterNode;
  engineGain: GainNode;
  music: HTMLAudioElement;
};

type Beam = {
  release: number;
  gain: AudioParam;
  sources: AudioScheduledSourceNode[];
};

const ENGINE_SMOOTHING = 0.05;
const NOISE_SECONDS = 2;
const MUSIC_LEVEL = 0.35;
const KILL_WINDOW = 0.5;
const MIN_GAP: Partial<Record<SoundEvent, number>> = {
  hit: 0.025, kill: 0.015, shoot: 0.035, heavy: 0.055, skim: 0.08, rebound: 0.07,
  volley: 0.045, pod: 0.08, slam: 0.12, roar: 0.35, drill: 0.18,
};

function ignoreRejection(): void {}

function variation(amount = 0.1): number {
  return 1 + (Math.random() * 2 - 1) * amount;
}

function effectsBus(context: AudioContext, master: GainNode): GainNode {
  const effects = context.createGain();
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -13;
  compressor.knee.value = 9;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.006;
  compressor.release.value = 0.12;
  const ceiling = context.createWaveShaper();
  ceiling.curve = Float32Array.from({ length: 2049 }, (_, index) =>
    0.61 * Math.tanh((index / 1024 - 1) / 0.61),
  );
  effects.connect(compressor).connect(ceiling).connect(master);

  const room = context.createDelay(0.1);
  room.delayTime.value = 0.043;
  const damping = context.createBiquadFilter();
  damping.type = 'bandpass';
  damping.frequency.value = 1050;
  damping.Q.value = 0.48;
  const reflection = context.createGain();
  reflection.gain.value = 0.16;
  effects.connect(room).connect(damping).connect(reflection).connect(compressor);
  reflection.connect(room);
  return effects;
}

function build(muted: boolean, track: string): Graph {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(context.destination);
  const effects = effectsBus(context, master);

  const noise = context.createBuffer(1, NOISE_SECONDS * context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;

  const engineTone = context.createOscillator();
  engineTone.type = 'triangle';
  const engineDrive = context.createOscillator();
  engineDrive.type = 'sawtooth';
  const driveGain = context.createGain();
  driveGain.gain.value = 0.32;
  const engineRumble = context.createBufferSource();
  engineRumble.buffer = noise;
  engineRumble.loop = true;
  const engineFilter = context.createBiquadFilter();
  engineFilter.type = 'lowpass';
  engineFilter.Q.value = 0.8;
  engineFilter.frequency.value = 130;
  const engineGain = context.createGain();
  engineGain.gain.value = 0;
  engineTone.connect(engineFilter);
  engineDrive.connect(driveGain).connect(engineFilter);
  engineRumble.connect(engineFilter);
  engineFilter.connect(engineGain).connect(effects);
  engineTone.frequency.value = 35;
  engineDrive.frequency.value = 71;
  engineTone.start();
  engineDrive.start();
  engineRumble.start();

  const music = new Audio(track);
  music.loop = true;
  music.preload = 'auto';
  const musicGain = context.createGain();
  musicGain.gain.value = MUSIC_LEVEL;
  context.createMediaElementSource(music).connect(musicGain).connect(master);

  return { context, master, effects, noise, engineTone, engineDrive, engineFilter, engineGain, music };
}

type Envelope = { delay?: number; attack?: number; sweep?: number; flutter?: number };

function voice(graph: Graph, now: number, level: number) {
  const { context, effects, noise } = graph;

  function layer(source: AudioScheduledSourceNode, output: AudioNode, frequency: AudioParam,
    from: number, to: number, duration: number, peak: number, options: Envelope) {
    const { delay = 0, attack = 0.002, sweep = duration, flutter } = options;
    const start = now + delay;
    const end = start + duration;
    const amp = context.createGain();
    frequency.setValueAtTime(from, start);
    frequency.exponentialRampToValueAtTime(to, start + sweep);
    amp.gain.setValueAtTime(0, start);
    amp.gain.linearRampToValueAtTime(peak * level, start + attack);
    amp.gain.exponentialRampToValueAtTime(peak * level * 0.025, end - 0.005);
    amp.gain.linearRampToValueAtTime(0, end);
    if (flutter) {
      const rotor = context.createOscillator();
      const depth = context.createGain();
      rotor.frequency.setValueAtTime(flutter, start);
      rotor.frequency.linearRampToValueAtTime(flutter * 1.65, end);
      depth.gain.value = 0.68;
      const pulse = context.createGain();
      rotor.connect(depth).connect(pulse.gain);
      output.connect(pulse).connect(amp);
      rotor.start(start);
      rotor.stop(end);
    } else {
      output.connect(amp);
    }
    amp.connect(effects);
    if (source instanceof AudioBufferSourceNode) source.start(start, Math.random() * (NOISE_SECONDS - duration));
    else source.start(start);
    source.stop(end);
  }

  function tone(from: number, to: number, duration: number, peak: number,
    options: Envelope & { type?: 'sine' | 'triangle'; fm?: number } = {}) {
    const carrier = context.createOscillator();
    carrier.type = options.type ?? 'triangle';
    if (options.fm) {
      const modulator = context.createOscillator();
      const depth = context.createGain();
      const start = now + (options.delay ?? 0);
      modulator.frequency.value = options.fm;
      depth.gain.setValueAtTime(from * 1.3, start);
      depth.gain.exponentialRampToValueAtTime(to * 0.18, start + duration);
      modulator.connect(depth).connect(carrier.frequency);
      modulator.start(start);
      modulator.stop(start + duration);
    }
    layer(carrier, carrier, carrier.frequency, from, to, duration, peak, options);
  }

  function burst(from: number, to: number, duration: number, peak: number,
    options: Envelope & { resonance?: number } = {}) {
    const source = context.createBufferSource();
    source.buffer = noise;
    const filter = context.createBiquadFilter();
    filter.type = options.resonance ? 'bandpass' : 'lowpass';
    filter.Q.value = options.resonance ?? 0.7;
    source.connect(filter);
    const pitch = variation(0.13);
    layer(source, filter, filter.frequency, from * pitch, to * pitch, duration, peak, options);
  }

  return { tone, burst };
}

function sustain(graph: Graph, previous: Beam | undefined, laser: boolean): Beam {
  const { context, effects, noise } = graph;
  const now = context.currentTime;
  // The laser's sound dies between its pulses; the tractor's hum runs on from one call to the next.
  const release = now + (laser ? 0.065 : 1.08);
  const fade = laser ? 0.024 : 0.065;
  let beam = previous;
  if (!beam || now >= beam.release) {
    const amp = context.createGain();
    amp.gain.setValueAtTime(0, now);
    amp.gain.linearRampToValueAtTime(1, now + (laser ? 0.018 : 0.12));
    amp.connect(effects);
    const sources: AudioScheduledSourceNode[] = [];
    for (const pitch of laser ? [94, 142] : [59, 61.5]) {
      const hum = context.createOscillator();
      hum.type = 'triangle';
      hum.frequency.value = pitch;
      const volume = context.createGain();
      volume.gain.value = laser ? 0.033 : 0.052;
      hum.connect(volume).connect(amp);
      hum.start(now);
      sources.push(hum);
    }
    const hiss = context.createBufferSource();
    hiss.buffer = noise;
    hiss.loop = true;
    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = laser ? 2140 : 420;
    filter.Q.value = laser ? 1.9 : 3;
    const volume = context.createGain();
    volume.gain.value = laser ? 0.07 : 0.18;
    hiss.connect(filter).connect(volume).connect(amp);
    hiss.start(now);
    sources.push(hiss);
    beam = { sources, gain: amp.gain, release };
    const active = beam;
    hiss.onended = () => { active.sources.length = 0; amp.disconnect(); };
  } else {
    beam.gain.cancelScheduledValues(beam.release);
    beam.release = release;
  }
  beam.gain.setTargetAtTime(0, release, fade);
  for (const source of beam.sources) source.stop(release + fade * 6);
  return beam;
}

export class Sound {
  private beams: Partial<Record<'laser' | 'tractor', Beam>> = {};
  private lastPlayed: Partial<Record<SoundEvent, number>> = {};
  private graph: Graph | null = null;
  private muted = false;
  private source = '';
  private musicWanted = false;
  private killTimes: number[] = [];

  private killScale(now: number): number {
    this.killTimes = this.killTimes.filter((time) => now - time < KILL_WINDOW);
    const scale = 1 / Math.sqrt(1 + this.killTimes.length);
    this.killTimes.push(now);
    return scale;
  }

  unlock(): void {
    if (!this.graph) this.graph = build(this.muted, this.source);
    this.graph.context.resume().catch(ignoreRejection);
    this.syncMusic();
  }

  /** Sets which song plays. Switching restarts from the top; naming the current song does nothing. */
  track(source: string): void {
    if (source === this.source) return;
    this.source = source;
    if (!this.graph) return;
    this.graph.music.src = source;
    this.syncMusic();
  }

  /** Seconds into the current song, or 0 before sound is unlocked. Formations that dance to the music read this. */
  get musicTime(): number {
    return this.graph?.music.currentTime ?? 0;
  }

  music(playing: boolean): void {
    this.musicWanted = playing;
    this.syncMusic();
  }

  private syncMusic(): void {
    if (!this.graph) return;
    if (this.musicWanted) {
      this.graph.music.play().catch(ignoreRejection);
    } else {
      this.graph.music.pause();
    }
  }

  mute(muted: boolean): void {
    this.muted = muted;
    if (!this.graph) return;
    this.graph.master.gain.setTargetAtTime(muted ? 0 : 1, this.graph.context.currentTime, ENGINE_SMOOTHING);
  }

  engine(speedFraction: number, boosting: boolean, drifting: boolean): void {
    if (!this.graph) return;
    const { context, engineTone, engineDrive, engineFilter, engineGain } = this.graph;
    const speed = Math.min(1, Math.max(0, speedFraction || 0));
    const now = context.currentTime;
    const rpm = 35 + speed * 29 + (boosting ? 12 : 0);
    engineTone.frequency.setTargetAtTime(rpm, now, ENGINE_SMOOTHING);
    engineDrive.frequency.setTargetAtTime(rpm * 2.025, now, 0.09);
    engineFilter.frequency.setTargetAtTime(130 + speed * 260 + (drifting ? 190 : 0) + (boosting ? 330 : 0), now, ENGINE_SMOOTHING);
    engineGain.gain.setTargetAtTime(speed * 0.044 + (boosting ? 0.03 : 0), now, ENGINE_SMOOTHING);
  }

  play(event: SoundEvent): void {
    if (!this.graph) return;
    const graph = this.graph;
    const now = graph.context.currentTime;
    if (now - (this.lastPlayed[event] ?? -Infinity) < (MIN_GAP[event] ?? 0.012)) return;
    this.lastPlayed[event] = now;
    if (event === 'laser' || event === 'tractor') {
      this.beams[event] = sustain(graph, this.beams[event], event === 'laser');
      return;
    }
    const pitch = variation(0.07);
    const { tone, burst } = voice(graph, now, variation(0.08) * (event === 'kill' ? this.killScale(now) : 1));
    switch (event) {
      case 'shoot':
        burst(2900, 750, 0.027, 0.19);
        tone(182 * pitch, 58 * pitch, 0.145, 0.16, { sweep: 0.036 });
        burst(930, 240, 0.108, 0.21, { delay: 0.016 * variation(), resonance: 1.3 });
        break;
      case 'heavy':
        burst(3700, 390, 0.07, 0.32);
        tone(154 * pitch, 43, 0.34, 0.25, { sweep: 0.065, type: 'sine' });
        tone(119, 72, 0.16, 0.092, { delay: 0.036, fm: 271 * pitch });
        burst(1200, 130, 0.32, 0.26, { delay: 0.02 });
        break;
      case 'shotgun':
        burst(5200, 520, 0.09, 0.42);
        tone(128 * pitch, 36, 0.38, 0.3, { sweep: 0.05, type: 'sine' });
        burst(1500, 110, 0.4, 0.34, { delay: 0.014 });
        burst(2600, 1500, 0.045, 0.09, { delay: 0.36, resonance: 2.2 });
        break;
      case 'hit':
        burst(4800, 1700, 0.037, 0.25, { resonance: 2.3 });
        tone(246 * pitch, 88, 0.077, 0.083, { sweep: 0.022, fm: 493 * pitch });
        burst(2100, 530, 0.085, 0.26, { delay: 0.019 * variation(0.45), resonance: 3.2 });
        break;
      case 'kill':
        burst(4100, 540, 0.095, 0.38);
        tone(142 * pitch, 39, 0.37, 0.195, { sweep: 0.094 });
        burst(1850, 260, 0.26, 0.39, { delay: 0.024 * variation(0.4), resonance: 1.7, flutter: 31 * pitch });
        burst(780, 100, 0.47, 0.26, { attack: 0.042 });
        break;
      case 'hurt':
        burst(3100, 270, 0.24, 0.34);
        tone(154, 49, 0.42, 0.21, { fm: 103 * pitch, sweep: 0.16 });
        tone(93, 36, 0.33, 0.13, { delay: 0.105 });
        break;
      case 'rebound':
        burst(2500, 290, 0.12, 0.23);
        tone(135 * pitch, 56, 0.19, 0.16, { sweep: 0.033 });
        tone(92, 157, 0.2, 0.075, { delay: 0.026, fm: 327 * pitch });
        break;
      case 'slam':
        burst(4900, 340, 0.115, 0.46);
        tone(163 * pitch, 37, 0.74, 0.32, { sweep: 0.095, type: 'sine' });
        tone(97, 238, 0.33, 0.15, { delay: 0.054, fm: 371 * pitch });
        burst(1780, 105, 0.89, 0.39, { attack: 0.057 });
        break;
      case 'boost':
        tone(112 * pitch, 43, 0.22, 0.105, { sweep: 0.058 });
        burst(440, 2400, 0.29, 0.24, { attack: 0.065, resonance: 0.85 });
        burst(1350, 170, 0.39, 0.2, { delay: 0.09, attack: 0.05 });
        break;
      case 'surge':
        // An afterburner lighting: a crack, a deep push, the roar rushing up past you, and a long tail.
        burst(5200, 800, 0.07, 0.34);
        tone(48, 168, 0.62, 0.26, { attack: 0.02, sweep: 0.42, type: 'sine' });
        tone(91 * pitch, 262, 0.55, 0.1, { attack: 0.05, sweep: 0.44, fm: 58 });
        burst(240, 3900, 0.52, 0.46, { attack: 0.14, resonance: 0.8 });
        burst(520, 1700, 0.68, 0.24, { delay: 0.04, attack: 0.12, resonance: 1.1, flutter: 29 });
        burst(3000, 170, 0.95, 0.28, { delay: 0.3, attack: 0.08 });
        break;
      case 'drill':
        burst(530, 2100, 0.61, 0.24, { attack: 0.23, flutter: 11, resonance: 1.1 });
        tone(59, 114, 0.59, 0.102, { attack: 0.14, fm: 46 });
        break;
      case 'skim':
        burst(2900, 460, 0.18, 0.136, { attack: 0.036, resonance: 1.15 });
        break;
      case 'volley':
        burst(1630, 490, 0.069, 0.145, { resonance: 1.6 });
        tone(164 * pitch, 81, 0.097, 0.06, { sweep: 0.041, fm: 215 });
        break;
      case 'lock':
        for (const delay of [0, 0.2, 0.4]) {
          tone(132, 114, 0.155, 0.125, { delay, fm: 301 });
          burst(1900, 780, 0.075, 0.17, { delay, resonance: 2 });
        }
        break;
      case 'capture':
        burst(450, 2900, 0.35, 0.25, { attack: 0.27, resonance: 1.5 });
        tone(165, 33, 0.78, 0.22, { attack: 0.12, fm: 79 });
        burst(2400, 90, 0.56, 0.36, { delay: 0.28 });
        tone(89, 36, 0.53, 0.19, { delay: 0.28, sweep: 0.09 });
        break;
      case 'rescue':
        burst(3200, 440, 0.16, 0.32);
        tone(144, 55, 0.47, 0.22, { sweep: 0.07 });
        burst(440, 3700, 0.97, 0.21, { attack: 0.33, resonance: 1.3 });
        [110, 165, 220, 277.18, 330].forEach((note, index) => {
          tone(note * 0.985, note, 1.23 - index * 0.1, 0.113 - index * 0.014,
            { delay: 0.052 + index * 0.093, attack: 0.065, sweep: 0.09 });
        });
        break;
      case 'snare':
        burst(620, 3200, 0.28, 0.23, { attack: 0.05, resonance: 1.6, flutter: 15 });
        tone(174 * pitch, 62, 0.22, 0.105, { fm: 233 });
        break;
      case 'snared':
        burst(2700, 250, 0.43, 0.24, { resonance: 2.4, flutter: 19 });
        tone(131, 45, 0.57, 0.15, { fm: 63 });
        break;
      case 'coil':
        tone(47, 108, 1, 0.139, { attack: 0.79, fm: 41 });
        burst(280, 1900, 1, 0.25, { attack: 0.83, resonance: 1.7, flutter: 10 });
        break;
      case 'lunge':
        burst(3700, 290, 0.35, 0.29, { attack: 0.024 });
        tone(185 * pitch, 47, 0.34, 0.165, { sweep: 0.089, fm: 186 });
        break;
      case 'pod':
        burst(2450, 650, 0.047, 0.21);
        tone(173 * pitch, 69, 0.163, 0.115, { sweep: 0.05 });
        burst(410, 2250, 0.24, 0.18, { attack: 0.053, resonance: 1.1 });
        break;
      case 'roar':
        tone(53, 106, 1.51, 0.2, { attack: 0.39, fm: 39 });
        tone(87, 34, 1.72, 0.186, { delay: 0.16, attack: 0.49, fm: 56 });
        burst(270, 1850, 1.42, 0.39, { attack: 0.61, resonance: 1.4, flutter: 13 });
        burst(2300, 105, 1.09, 0.31, { delay: 0.83, attack: 0.09 });
        break;
      case 'plead':
        // A tired machine's moan, sinking, with a catch in it.
        tone(311, 138, 1.9, 0.12, { attack: 0.3, type: 'sine', fm: 5 });
        tone(207, 92, 2.1, 0.1, { delay: 0.22, attack: 0.4, type: 'sine' });
        burst(620, 180, 1.8, 0.09, { attack: 0.5, resonance: 4, flutter: 5 });
        break;
      case 'wave':
        burst(320, 1410, 0.47, 0.16, { attack: 0.22, resonance: 1.6, flutter: 24 });
        tone(89, 48, 0.33, 0.109, { delay: 0.12 });
        break;
      case 'repair':
        burst(2600, 720, 0.056, 0.16);
        tone(217, 220, 0.34, 0.074, { attack: 0.016 });
        tone(328, 330, 0.38, 0.057, { delay: 0.073, attack: 0.022 });
        break;
      case 'tally':
        burst(2100, 530, 0.044, 0.19);
        tone(137 * pitch, 76, 0.158, 0.137, { sweep: 0.037, fm: 310 });
        break;
      case 'bank':
        burst(610, 3200, 0.96, 0.22, { attack: 0.77, resonance: 2.5, flutter: 18 });
        tone(74, 147, 0.95, 0.097, { attack: 0.71 });
        tone(152, 73, 0.2, 0.143, { delay: 0.86, sweep: 0.045 });
        break;
      case 'jump':
        tone(42, 124, 1.54, 0.17, { attack: 1.39, fm: 34 });
        burst(170, 3350, 1.53, 0.28, { attack: 1.41, resonance: 1.15 });
        tone(142, 36, 0.87, 0.27, { delay: 1.45, sweep: 0.15, type: 'sine' });
        burst(3600, 105, 0.95, 0.34, { delay: 1.45 });
        break;
      case 'win':
        burst(280, 2400, 1.06, 0.21, { attack: 0.42 });
        [73.42, 110, 146.83, 185].forEach((note, index) => {
          const delay = index * 0.155;
          tone(note * 1.12, note, 0.8, 0.123, { delay, attack: 0.014, sweep: 0.046 });
          burst(1650, 370, 0.1, 0.17, { delay });
        });
        break;
      case 'lost':
        tone(96, 32, 1.25, 0.16, { fm: 69, attack: 0.08 });
        burst(1250, 95, 1.21, 0.26, { attack: 0.12 });
        tone(69, 36, 0.74, 0.12, { delay: 0.39, type: 'sine' });
        break;
    }
  }
}
