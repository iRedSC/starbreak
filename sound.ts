export type SoundEvent =
  | 'shoot'
  | 'hit'
  | 'kill'
  | 'hurt'
  | 'boost'
  | 'rebound'
  | 'slam'
  | 'lock'
  | 'pod'
  | 'roar'
  | 'snare'
  | 'snared'
  | 'coil'
  | 'lunge'
  | 'heavy'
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
  noise: AudioBuffer;
  engineTone: OscillatorNode;
  engineFilter: BiquadFilterNode;
  engineGain: GainNode;
  music: HTMLAudioElement;
};

type Shape = {
  from: number;
  to: number;
  start: number;
  length: number;
  peak: number;
};

const ATTACK = 0.004;
const TAIL = 0.02;
const MIN_LEVEL = 0.0001;
const ENGINE_SMOOTHING = 0.05;
const NOISE_SECONDS = 2;
const MUSIC_LEVEL = 0.35;
const VARIATION = 0.1;
const DRILL_PULSES = 8;
const DRILL_PULSE_GAP = 0.05;
const KILL_WINDOW = 0.5;

function ignoreRejection(): void {}

function variation(): number {
  return 1 - VARIATION + Math.random() * VARIATION * 2;
}

function build(muted: boolean, track: string): Graph {
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = muted ? 0 : 1;
  master.connect(context.destination);

  const noise = context.createBuffer(1, NOISE_SECONDS * context.sampleRate, context.sampleRate);
  const data = noise.getChannelData(0);
  for (let index = 0; index < data.length; index++) data[index] = Math.random() * 2 - 1;

  const engineTone = context.createOscillator();
  engineTone.type = 'triangle';
  engineTone.frequency.value = 34;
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
  engineRumble.connect(engineFilter);
  engineFilter.connect(engineGain).connect(master);
  engineTone.start();
  engineRumble.start();

  const music = new Audio(track);
  music.loop = true;
  music.preload = 'auto';
  const musicGain = context.createGain();
  musicGain.gain.value = MUSIC_LEVEL;
  context.createMediaElementSource(music).connect(musicGain).connect(master);

  return { context, master, noise, engineTone, engineFilter, engineGain, music };
}

function envelope(param: AudioParam, start: number, length: number, peak: number): void {
  param.setValueAtTime(MIN_LEVEL, start);
  param.exponentialRampToValueAtTime(peak, start + ATTACK);
  param.exponentialRampToValueAtTime(MIN_LEVEL, start + length);
}

function thump(graph: Graph, shape: Shape): void {
  const oscillator = graph.context.createOscillator();
  const amp = graph.context.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(shape.from, shape.start);
  oscillator.frequency.exponentialRampToValueAtTime(shape.to, shape.start + shape.length);
  envelope(amp.gain, shape.start, shape.length, shape.peak);
  oscillator.connect(amp).connect(graph.master);
  oscillator.start(shape.start);
  oscillator.stop(shape.start + shape.length + TAIL);
}

function grit(graph: Graph, shape: Shape, type: BiquadFilterType, quality: number): void {
  const source = graph.context.createBufferSource();
  const filter = graph.context.createBiquadFilter();
  const amp = graph.context.createGain();
  source.buffer = graph.noise;
  filter.type = type;
  filter.Q.value = quality;
  filter.frequency.setValueAtTime(shape.from, shape.start);
  filter.frequency.exponentialRampToValueAtTime(shape.to, shape.start + shape.length);
  envelope(amp.gain, shape.start, shape.length, shape.peak);
  source.connect(filter).connect(amp).connect(graph.master);
  source.start(shape.start, Math.random() * (NOISE_SECONDS - shape.length), shape.length);
}

export class Sound {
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
    const { context, engineTone, engineFilter, engineGain } = this.graph;
    const speed = Math.min(1, Math.max(0, speedFraction || 0));
    const now = context.currentTime;
    engineTone.frequency.setTargetAtTime(34 + speed * 26 + (boosting ? 10 : 0), now, ENGINE_SMOOTHING);
    engineFilter.frequency.setTargetAtTime(130 + speed * 240 + (drifting ? 160 : 0), now, ENGINE_SMOOTHING);
    engineGain.gain.setTargetAtTime(speed * 0.06 + (boosting ? 0.03 : 0), now, ENGINE_SMOOTHING);
  }

  play(event: SoundEvent): void {
    if (!this.graph) return;
    const graph = this.graph;
    const now = graph.context.currentTime;
    const roll = variation();
    switch (event) {
      case 'shoot':
        thump(graph, { from: 150 * roll, to: 55 * roll, start: now, length: 0.09, peak: 0.14 * roll });
        thump(graph, { from: 90 * roll, to: 40, start: now, length: 0.16, peak: 0.07 * roll });
        grit(graph, { from: 1400, to: 300, start: now, length: 0.03, peak: 0.06 }, 'lowpass', 1);
        grit(graph, { from: 520, to: 180, start: now, length: 0.08, peak: 0.05 }, 'lowpass', 0.9);
        break;
      case 'hit': {
        grit(graph, { from: 3200 * roll, to: 1400, start: now, length: 0.035, peak: 0.12 * roll }, 'bandpass', 2.5);
        grit(graph, { from: 2400 * roll, to: 900, start: now + 0.02, length: 0.05, peak: 0.1 * roll }, 'bandpass', 2);
        grit(graph, { from: 1800, to: 700, start: now + 0.07, length: 0.04, peak: 0.06 }, 'bandpass', 2);
        grit(graph, { from: 1200, to: 300, start: now + 0.045, length: 0.12, peak: 0.1 }, 'lowpass', 0.8);
        thump(graph, { from: 110 * roll, to: 50, start: now, length: 0.08, peak: 0.1 * roll });
        break;
      }
      case 'kill': {
        const level = roll * this.killScale(now);
        grit(graph, { from: 2200, to: 700, start: now, length: 0.05, peak: 0.1 * level }, 'bandpass', 1.4);
        grit(graph, { from: 500, to: 150, start: now + 0.03, length: 0.1, peak: 0.08 * level }, 'lowpass', 0.9);
        grit(graph, { from: 1000, to: 120, start: now, length: 0.5, peak: 0.14 * level }, 'lowpass', 0.7);
        thump(graph, { from: 80 * roll, to: 28, start: now, length: 0.45, peak: 0.16 * level });
        break;
      }
      case 'hurt':
        grit(graph, { from: 300, to: 160, start: now, length: 0.3, peak: 0.14 * roll }, 'bandpass', 1.2);
        thump(graph, { from: 70 * roll, to: 40, start: now, length: 0.25, peak: 0.14 * roll });
        break;
      case 'rebound':
        thump(graph, { from: 65, to: 175, start: now, length: 0.23, peak: 0.19 });
        grit(graph, { from: 1700, to: 200, start: now, length: 0.38, peak: 0.14 }, 'lowpass', 0.8);
        break;
      case 'slam':
        thump(graph, { from: 95, to: 24, start: now, length: 0.7, peak: 0.3 });
        thump(graph, { from: 48, to: 180, start: now + 0.05, length: 0.28, peak: 0.16 });
        grit(graph, { from: 2600, to: 90, start: now, length: 0.9, peak: 0.2 }, 'lowpass', 0.7);
        grit(graph, { from: 700, to: 200, start: now + 0.08, length: 0.35, peak: 0.12 }, 'bandpass', 1.1);
        break;
      case 'laser':
        thump(graph, { from: 96, to: 92, start: now, length: 0.26, peak: 0.1 });
        thump(graph, { from: 144, to: 139, start: now, length: 0.26, peak: 0.05 });
        grit(graph, { from: 1900, to: 1500, start: now, length: 0.26, peak: 0.035 }, 'bandpass', 3);
        break;
      case 'tally':
        thump(graph, { from: 120, to: 78, start: now, length: 0.22, peak: 0.2 });
        grit(graph, { from: 900, to: 300, start: now, length: 0.12, peak: 0.06 }, 'lowpass', 0.9);
        break;
      case 'bank':
        thump(graph, { from: 82, to: 196, start: now, length: 0.9, peak: 0.2 });
        thump(graph, { from: 123, to: 294, start: now + 0.1, length: 0.9, peak: 0.12 });
        grit(graph, { from: 500, to: 2600, start: now, length: 0.95, peak: 0.07 }, 'lowpass', 0.8);
        break;
      case 'jump':
        thump(graph, { from: 44, to: 150, start: now, length: 1.5, peak: 0.3 });
        grit(graph, { from: 180, to: 3200, start: now, length: 1.5, peak: 0.16 }, 'lowpass', 0.7);
        grit(graph, { from: 2600, to: 120, start: now + 1.45, length: 0.9, peak: 0.18 }, 'lowpass', 0.7);
        break;
      case 'heavy':
        thump(graph, { from: 110 * roll, to: 34, start: now, length: 0.24, peak: 0.24 * roll });
        thump(graph, { from: 62 * roll, to: 30, start: now, length: 0.32, peak: 0.12 * roll });
        grit(graph, { from: 900, to: 160, start: now, length: 0.12, peak: 0.09 }, 'lowpass', 0.9);
        break;
      case 'snared':
        thump(graph, { from: 130, to: 44, start: now, length: 0.5, peak: 0.26 });
        grit(graph, { from: 1300, to: 240, start: now, length: 0.6, peak: 0.14 }, 'bandpass', 1.6);
        break;
      case 'snare':
        grit(graph, { from: 380, to: 1500, start: now, length: 0.28, peak: 0.16 }, 'bandpass', 1.4);
        thump(graph, { from: 150, to: 62, start: now, length: 0.3, peak: 0.2 });
        thump(graph, { from: 150, to: 62, start: now + 0.07, length: 0.3, peak: 0.14 });
        thump(graph, { from: 150, to: 62, start: now + 0.14, length: 0.3, peak: 0.1 });
        break;
      case 'coil':
        thump(graph, { from: 46, to: 92, start: now, length: 0.95, peak: 0.26 });
        grit(graph, { from: 200, to: 1200, start: now, length: 0.95, peak: 0.09 }, 'bandpass', 2.2);
        break;
      case 'lunge':
        grit(graph, { from: 2400, to: 260, start: now, length: 0.55, peak: 0.2 }, 'lowpass', 0.8);
        thump(graph, { from: 170, to: 48, start: now, length: 0.5, peak: 0.24 });
        break;
      case 'pod':
        thump(graph, { from: 210, to: 70, start: now, length: 0.34, peak: 0.2 * roll });
        grit(graph, { from: 600, to: 2400, start: now, length: 0.42, peak: 0.1 }, 'bandpass', 1.2);
        break;
      case 'roar':
        thump(graph, { from: 38, to: 96, start: now, length: 1.6, peak: 0.34 });
        thump(graph, { from: 57, to: 30, start: now + 0.2, length: 1.6, peak: 0.26 });
        grit(graph, { from: 140, to: 1700, start: now, length: 1.8, peak: 0.16 }, 'bandpass', 1.6);
        grit(graph, { from: 2200, to: 180, start: now + 0.9, length: 1.1, peak: 0.12 }, 'lowpass', 0.8);
        break;
      case 'lock':
        for (const beat of [0, 0.2, 0.4]) {
          thump(graph, { from: 150, to: 215, start: now + beat, length: 0.16, peak: 0.2 });
          grit(graph, { from: 700, to: 1100, start: now + beat, length: 0.12, peak: 0.07 }, 'bandpass', 2);
        }
        break;
      case 'tractor':
        thump(graph, { from: 62, to: 118, start: now, length: 1.1, peak: 0.24 });
        thump(graph, { from: 93, to: 177, start: now, length: 1.1, peak: 0.1 });
        grit(graph, { from: 260, to: 900, start: now, length: 1.1, peak: 0.1 }, 'lowpass', 0.9);
        break;
      case 'capture':
        thump(graph, { from: 210, to: 38, start: now, length: 0.7, peak: 0.3 });
        grit(graph, { from: 1600, to: 140, start: now, length: 0.8, peak: 0.16 }, 'lowpass', 0.8);
        break;
      case 'rescue':
        thump(graph, { from: 88, to: 262, start: now, length: 0.45, peak: 0.22 });
        thump(graph, { from: 131, to: 392, start: now + 0.14, length: 0.5, peak: 0.16 });
        grit(graph, { from: 400, to: 2200, start: now, length: 0.5, peak: 0.08 }, 'lowpass', 0.8);
        break;
      case 'boost':
        grit(graph, { from: 250, to: 900, start: now, length: 0.5, peak: 0.1 * roll }, 'lowpass', 0.7);
        thump(graph, { from: 60 * roll, to: 40, start: now, length: 0.3, peak: 0.05 * roll });
        break;
      case 'drill':
        for (let index = 0; index < DRILL_PULSES; index++) {
          grit(
            graph,
            { from: 260, to: 340, start: now + index * DRILL_PULSE_GAP, length: 0.035, peak: 0.1 * variation() },
            'bandpass',
            1.5,
          );
        }
        thump(graph, { from: 65 * roll, to: 45, start: now, length: 0.4, peak: 0.06 * roll });
        break;
      case 'wave':
        thump(graph, { from: 70 * roll, to: 45, start: now, length: 0.22, peak: 0.13 * roll });
        thump(graph, { from: 55 * roll, to: 38, start: now + 0.16, length: 0.22, peak: 0.1 * roll });
        break;
      case 'lost':
        grit(graph, { from: 500, to: 80, start: now, length: 1.2, peak: 0.16 * roll }, 'lowpass', 0.7);
        thump(graph, { from: 70 * roll, to: 30, start: now, length: 1, peak: 0.12 * roll });
        break;
      case 'win':
        grit(graph, { from: 200, to: 700, start: now, length: 0.8, peak: 0.1 }, 'lowpass', 0.7);
        [60, 75, 95].forEach((base, index) => {
          thump(graph, { from: base * roll, to: base * 0.5, start: now + index * 0.2, length: 0.22, peak: 0.12 * roll });
        });
        break;
      case 'skim':
        grit(graph, { from: 450, to: 650, start: now, length: 0.16, peak: 0.05 * roll }, 'bandpass', 1);
        break;
      case 'volley':
        grit(graph, { from: 500, to: 160, start: now, length: 0.3, peak: 0.06 * roll }, 'lowpass', 0.8);
        thump(graph, { from: 120 * roll, to: 70, start: now, length: 0.2, peak: 0.06 * roll });
        break;
      case 'repair':
        thump(graph, { from: 330 * roll, to: 520, start: now, length: 0.18, peak: 0.08 * roll });
        thump(graph, { from: 440 * roll, to: 660, start: now + 0.08, length: 0.26, peak: 0.07 * roll });
        grit(graph, { from: 800, to: 2400, start: now + 0.05, length: 0.25, peak: 0.03 }, 'bandpass', 3);
        break;
    }
  }
}
