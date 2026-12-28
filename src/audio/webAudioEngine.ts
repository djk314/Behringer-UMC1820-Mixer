import {
  AuxPairStereoState,
  AuxPreFaderTuple,
  DEFAULT_AUX_PRE_FADER,
  DEFAULT_DCA_LEVELS_DB,
  DEFAULT_DCA_MUTES,
  DEFAULT_MASTER_LIMITER,
  DEFAULT_MUTE_GROUPS,
  DcaLevelsTuple,
  DcaMutesTuple,
  DspEffectType,
  InputPairStereoState,
  InputSourceKind,
  InsertPluginSlot,
  MasterLimiterConfig,
  MeterLevel,
  MuteGroupsTuple,
  NUM_AUX_BUSES,
  PlayerStatus,
  StripState,
} from '../types/mixer';

export function dbToGain(db: number): number {
  if (db <= -59.5) return 0;
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 0.0001) return -60;
  return Math.max(-60, Math.min(12, 20 * Math.log10(gain)));
}

export interface LiveSyncOptions {
  auxPreFader: AuxPreFaderTuple;
  muteGroupsActive: MuteGroupsTuple;
  dcaLevelsDb: DcaLevelsTuple;
  dcaMutes: DcaMutesTuple;
  masterLimiter: MasterLimiterConfig;
}

const DEFAULT_LIVE_OPTIONS: LiveSyncOptions = {
  auxPreFader: DEFAULT_AUX_PRE_FADER,
  muteGroupsActive: DEFAULT_MUTE_GROUPS,
  dcaLevelsDb: DEFAULT_DCA_LEVELS_DB,
  dcaMutes: DEFAULT_DCA_MUTES,
  masterLimiter: DEFAULT_MASTER_LIMITER,
};

interface InsertNodeBundle {
  input: AudioNode;
  output: AudioNode;
  dspType: DspEffectType;
  updateParams: (params: Record<string, number>, bypassed: boolean) => void;
  dispose: () => void;
}

interface StripAudioChain {
  inputSum: GainNode;
  trimGain: GainNode;
  phaseGain: GainNode;
  hpfFilter: BiquadFilterNode;
  gateAnalyser: AnalyserNode;
  gateGain: GainNode;
  compInput: GainNode;
  compDry: GainNode;
  compWet: GainNode;
  compNode: DynamicsCompressorNode;
  compMakeup: GainNode;
  compOutput: GainNode;
  insertsInput: GainNode;
  insertsOutput: GainNode;
  eqLow: BiquadFilterNode;
  eqLowMid: BiquadFilterNode;
  eqMid: BiquadFilterNode;
  eqHighMid: BiquadFilterNode;
  eqHigh: BiquadFilterNode;
  panNode: StereoPannerNode;
  muteSoloGain: GainNode;
  faderGain: GainNode;
  dcaGain: GainNode;
  delayNode: DelayNode;
  outRouteGain: GainNode;
  analyserL: AnalyserNode;
  analyserR: AnalyserNode;
  splitter: ChannelSplitterNode;
  auxPreSends: GainNode[];
  auxPostSends: GainNode[];
  activeInserts: InsertNodeBundle[];
  sourceStopper: (() => void) | null;
  currentSource: InputSourceKind;
  clipHoldUntil: number;
  gateEnabled: boolean;
  gateThresholdDb: number;
  gateReleaseMs: number;
  gateIsClosed: boolean;
  compEnabled: boolean;
}

function createSaturationCurve(amount: number): Float32Array<ArrayBuffer> {
  const k = Math.max(0.1, amount) * 1.4;
  const n = 2048;
  const buffer = new ArrayBuffer(n * 4);
  const curve = new Float32Array(buffer);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curve[i] = ((3 + k) * x * 20 * (Math.PI / 180)) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

function createImpulseBuffer(ctx: AudioContext, seconds = 1.6, decay = 2.4): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * seconds);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

function buildInsertNode(ctx: AudioContext, slot: InsertPluginSlot): InsertNodeBundle | null {
  if (!slot.plugin) return null;
  const dspType = slot.plugin.dspType;
  const dryGain = ctx.createGain();
  const wetGain = ctx.createGain();
  const input = ctx.createGain();
  const output = ctx.createGain();

  let cleanup: () => void = () => {};
  let update: (params: Record<string, number>, bypassed: boolean) => void = () => {};

  if (dspType === 'compressor' || dspType === 'limiter') {
    const comp = ctx.createDynamicsCompressor();
    input.connect(dryGain);
    input.connect(comp);
    comp.connect(wetGain);
    dryGain.connect(output);
    wetGain.connect(output);

    update = (params, bypassed) => {
      if (bypassed) {
        dryGain.gain.setTargetAtTime(1, ctx.currentTime, 0.015);
        wetGain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
      } else {
        dryGain.gain.setTargetAtTime(0, ctx.currentTime, 0.015);
        wetGain.gain.setTargetAtTime(1, ctx.currentTime, 0.015);
      }
      if (dspType === 'limiter') {
        comp.threshold.setTargetAtTime(params.threshold ?? -6, ctx.currentTime, 0.02);
        comp.ratio.setTargetAtTime(20, ctx.currentTime, 0.02);
        comp.attack.setTargetAtTime(0.002, ctx.currentTime, 0.02);
        comp.release.setTargetAtTime(0.08, ctx.currentTime, 0.02);
      } else {
        comp.threshold.setTargetAtTime(params.threshold ?? -18, ctx.currentTime, 0.02);
        comp.ratio.setTargetAtTime(params.ratio ?? 4, ctx.currentTime, 0.02);
        comp.attack.setTargetAtTime((params.attackMs ?? 12) / 1000, ctx.currentTime, 0.02);
        comp.release.setTargetAtTime((params.releaseMs ?? 120) / 1000, ctx.currentTime, 0.02);
      }
    };
  } else if (dspType === 'saturator') {
    const shaper = ctx.createWaveShaper();
    shaper.oversample = '2x';
    input.connect(dryGain);
    input.connect(shaper);
    shaper.connect(wetGain);
    dryGain.connect(output);
    wetGain.connect(output);

    update = (params, bypassed) => {
      const mix = bypassed ? 0 : (params.mix ?? 70) / 100;
      shaper.curve = createSaturationCurve(params.drive ?? 35);
      dryGain.gain.setTargetAtTime(1 - mix, ctx.currentTime, 0.015);
      wetGain.gain.setTargetAtTime(mix, ctx.currentTime, 0.015);
    };
  } else if (dspType === 'hpf') {
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    input.connect(dryGain);
    input.connect(filter);
    filter.connect(wetGain);
    dryGain.connect(output);
    wetGain.connect(output);

    update = (params, bypassed) => {
      filter.frequency.setTargetAtTime(params.freq ?? 85, ctx.currentTime, 0.02);
      filter.Q.setTargetAtTime(params.q ?? 0.7, ctx.currentTime, 0.02);
      dryGain.gain.setTargetAtTime(bypassed ? 1 : 0, ctx.currentTime, 0.015);
      wetGain.gain.setTargetAtTime(bypassed ? 0 : 1, ctx.currentTime, 0.015);
    };
  } else if (dspType === 'chorus') {
    const delay = ctx.createDelay(0.1);
    delay.delayTime.value = 0.018;
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 1.4;
    lfoGain.gain.value = 0.004;
    lfo.connect(lfoGain);
    lfoGain.connect(delay.delayTime);
    lfo.start();

    input.connect(dryGain);
    input.connect(delay);
    delay.connect(wetGain);
    dryGain.connect(output);
    wetGain.connect(output);

    update = (params, bypassed) => {
      const mix = bypassed ? 0 : (params.mix ?? 35) / 100;
      lfo.frequency.setTargetAtTime(params.rate ?? 1.4, ctx.currentTime, 0.02);
      lfoGain.gain.setTargetAtTime(((params.depth ?? 45) / 100) * 0.008, ctx.currentTime, 0.02);
      dryGain.gain.setTargetAtTime(1 - mix * 0.5, ctx.currentTime, 0.015);
      wetGain.gain.setTargetAtTime(mix, ctx.currentTime, 0.015);
    };
    cleanup = () => {
      try {
        lfo.stop();
        lfo.disconnect();
      } catch {
        // ignore
      }
    };
  } else if (dspType === 'delay') {
    const delay = ctx.createDelay(1.5);
    const fb = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;

    input.connect(dryGain);
    input.connect(delay);
    delay.connect(lp);
    lp.connect(fb);
    fb.connect(delay);
    lp.connect(wetGain);
    dryGain.connect(output);
    wetGain.connect(output);

    update = (params, bypassed) => {
      const mix = bypassed ? 0 : (params.mix ?? 25) / 100;
      delay.delayTime.setTargetAtTime((params.timeMs ?? 320) / 1000, ctx.currentTime, 0.02);
      fb.gain.setTargetAtTime(Math.min(0.85, (params.feedback ?? 35) / 100), ctx.currentTime, 0.02);
      dryGain.gain.setTargetAtTime(1, ctx.currentTime, 0.015);
      wetGain.gain.setTargetAtTime(mix, ctx.currentTime, 0.015);
    };
  } else if (dspType === 'reverb') {
    const convolver = ctx.createConvolver();
    convolver.buffer = createImpulseBuffer(ctx, 1.8, 2.5);
    input.connect(dryGain);
    input.connect(convolver);
    convolver.connect(wetGain);
    dryGain.connect(output);
    wetGain.connect(output);

    update = (params, bypassed) => {
      const mix = bypassed ? 0 : (params.mix ?? 28) / 100;
      dryGain.gain.setTargetAtTime(1, ctx.currentTime, 0.015);
      wetGain.gain.setTargetAtTime(mix, ctx.currentTime, 0.015);
    };
  }

  update(slot.params, slot.bypassed);
  return {
    input,
    output,
    dspType,
    updateParams: update,
    dispose: () => {
      cleanup();
      input.disconnect();
      output.disconnect();
    },
  };
}

function encodeStereoWav(
  chunksL: Float32Array[],
  chunksR: Float32Array[],
  sampleRate: number
): Blob {
  let totalSamples = 0;
  for (const c of chunksL) totalSamples += c.length;
  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = totalSamples * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // 16-bit
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let ci = 0; ci < chunksL.length; ci++) {
    const l = chunksL[ci];
    const r = chunksR[ci];
    for (let i = 0; i < l.length; i++) {
      const sL = Math.max(-1, Math.min(1, l[i] ?? 0));
      const sR = Math.max(-1, Math.min(1, r[i] ?? 0));
      view.setInt16(offset, sL < 0 ? sL * 0x8000 : sL * 0x7fff, true);
      offset += 2;
      view.setInt16(offset, sR < 0 ? sR * 0x8000 : sR * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export class WebAudioMixerEngine {
  private ctx: AudioContext | null = null;
  private chains = new Map<string, StripAudioChain>();
  private timeDomainBuffer = new Float32Array(512);
  private rtaFreqBuffer = new Float32Array(1024);
  private running = false;

  // Master safety limiter & RTA spectrum analyzer
  private masterLimiterDry: GainNode | null = null;
  private masterLimiterWet: GainNode | null = null;
  private masterLimiterNode: DynamicsCompressorNode | null = null;
  private masterLimiterOut: GainNode | null = null;
  private masterRtaAnalyser: AnalyserNode | null = null;
  private masterLimiterEnabled = true;

  // Live Stereo WAV recorder
  private recProcessor: ScriptProcessorNode | null = null;
  private recSinkGain: GainNode | null = null;
  private recording = false;
  private recChunksL: Float32Array[] = [];
  private recChunksR: Float32Array[] = [];
  private recStartedAtMs = 0;

  // Audio file player (MP3 / WAV)
  private playerBuffer: AudioBuffer | null = null;
  private playerTitle: string | null = null;
  private playerSource: AudioBufferSourceNode | null = null;
  private playerGainNode: GainNode | null = null;
  private playerGainValue = 1.0;
  private playerLoop = false;
  private playerPlaying = false;
  private playerOffsetSecs = 0;
  private playerStartedAtCtxTime = 0;
  private playerTargetStripId: string | null = null;

  private bufferFrames = 128;
  private midiVoices = new Map<
    string,
    { osc: OscillatorNode; gain: GainNode; stripId: string }
  >();

  public isRunning(): boolean {
    return this.running && this.ctx?.state === 'running';
  }

  public getSampleRate(): number {
    return this.ctx?.sampleRate ?? 48000;
  }

  public getLatencyMs(): number {
    if (this.ctx) {
      const base = this.ctx.baseLatency ?? 0;
      const out = (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0;
      if (base + out > 0) {
        return (base + out) * 1000;
      }
    }
    return (this.bufferFrames / this.getSampleRate()) * 1000;
  }

  public isRecording(): boolean {
    return this.recording;
  }

  public getRecordElapsedSecs(): number {
    if (!this.recording) return 0;
    return Math.max(0, (performance.now() - this.recStartedAtMs) / 1000);
  }

  public startRecording(): boolean {
    if (!this.ctx || !this.masterLimiterOut || this.recording) return false;
    this.recChunksL = [];
    this.recChunksR = [];
    if (!this.recProcessor) {
      const proc = this.ctx.createScriptProcessor(4096, 2, 2);
      const sink = this.ctx.createGain();
      sink.gain.value = 0;
      proc.onaudioprocess = (ev) => {
        if (!this.recording) return;
        const inL = ev.inputBuffer.getChannelData(0);
        const inR = ev.inputBuffer.numberOfChannels > 1 ? ev.inputBuffer.getChannelData(1) : inL;
        this.recChunksL.push(new Float32Array(inL));
        this.recChunksR.push(new Float32Array(inR));
      };
      this.masterLimiterOut.connect(proc);
      proc.connect(sink);
      sink.connect(this.ctx.destination);
      this.recProcessor = proc;
      this.recSinkGain = sink;
    }
    this.recStartedAtMs = performance.now();
    this.recording = true;
    return true;
  }

  public stopRecording(): Blob | null {
    if (!this.recording) return null;
    this.recording = false;
    if (this.recChunksL.length === 0) return null;
    const blob = encodeStereoWav(this.recChunksL, this.recChunksR, this.getSampleRate());
    this.recChunksL = [];
    this.recChunksR = [];
    return blob;
  }

  public readRtaSpectrum(): { bins: Float32Array; sampleRate: number } | null {
    if (!this.masterRtaAnalyser || !this.ctx) return null;
    this.masterRtaAnalyser.getFloatFrequencyData(this.rtaFreqBuffer);
    return { bins: this.rtaFreqBuffer, sampleRate: this.ctx.sampleRate };
  }

  public getMasterLimiterGrDb(): number {
    if (!this.masterLimiterNode || !this.masterLimiterEnabled) return 0;
    return Math.min(0, this.masterLimiterNode.reduction ?? 0);
  }

  private resolveLatencyHint(frames: number): AudioContextLatencyCategory {
    if (frames <= 256) return 'interactive';
    if (frames <= 512) return 'balanced';
    return 'playback';
  }

  private ensureContext(strips: StripState[]): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx({ latencyHint: this.resolveLatencyHint(this.bufferFrames) });
      this.buildGraph(strips);
    }
    return this.ctx;
  }

  public async setBufferSize(
    frames: number,
    strips: StripState[],
    inputPairStereo: InputPairStereoState,
    auxPairStereo: AuxPairStereoState,
    liveOptions: LiveSyncOptions = DEFAULT_LIVE_OPTIONS
  ): Promise<void> {
    this.bufferFrames = frames;
    if (!this.ctx) return;
    const wasRunning = this.isRunning();
    const wasPlaying = this.playerPlaying;
    const savedOffset = this.getPlayerStatus().posSecs;

    this.recording = false;
    this.recProcessor?.disconnect();
    this.recSinkGain?.disconnect();
    this.recProcessor = null;
    this.recSinkGain = null;

    this.teardownPlayerSource();
    this.stopAllMidiVoices();
    for (const chain of this.chains.values()) {
      if (chain.sourceStopper) {
        chain.sourceStopper();
        chain.sourceStopper = null;
      }
      for (const bundle of chain.activeInserts) {
        bundle.dispose();
      }
    }
    this.chains.clear();
    this.masterLimiterDry = null;
    this.masterLimiterWet = null;
    this.masterLimiterNode = null;
    this.masterLimiterOut = null;
    this.masterRtaAnalyser = null;

    await this.ctx.close();
    this.ctx = null;

    if (wasRunning) {
      await this.start(strips, inputPairStereo, auxPairStereo, liveOptions);
      if (this.playerBuffer) {
        this.playerOffsetSecs = savedOffset;
        if (wasPlaying) {
          this.startBufferSourceFrom(savedOffset);
        }
      }
    }
  }

  public async start(
    strips: StripState[],
    inputPairStereo: InputPairStereoState = [true, true, true, true, true, true, true, true],
    auxPairStereo: AuxPairStereoState = [true, true, true, true],
    liveOptions: LiveSyncOptions = DEFAULT_LIVE_OPTIONS
  ): Promise<void> {
    const ctx = this.ensureContext(strips);
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    this.running = true;
    this.syncAll(strips, inputPairStereo, auxPairStereo, liveOptions);
  }

  public async stop(): Promise<void> {
    this.running = false;
    if (this.ctx && this.ctx.state === 'running') {
      await this.ctx.suspend();
    }
  }

  public async loadAudioFile(file: File, strips: StripState[]): Promise<PlayerStatus> {
    const ctx = this.ensureContext(strips);
    if (ctx.state === 'suspended') {
      await ctx.resume();
      this.running = true;
    }
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.stopTrack();
    this.playerBuffer = decoded;
    this.playerTitle = file.name;
    this.playerOffsetSecs = 0;
    return this.getPlayerStatus();
  }

  public playTrack(): PlayerStatus {
    if (!this.ctx || !this.playerBuffer || this.playerPlaying) {
      return this.getPlayerStatus();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
      this.running = true;
    }
    this.startBufferSourceFrom(this.playerOffsetSecs);
    return this.getPlayerStatus();
  }

  public pauseTrack(): PlayerStatus {
    if (!this.ctx || !this.playerPlaying) {
      return this.getPlayerStatus();
    }
    const elapsed = this.ctx.currentTime - this.playerStartedAtCtxTime;
    const dur = this.playerBuffer?.duration ?? 0;
    this.playerOffsetSecs = dur > 0 ? Math.min(dur, this.playerOffsetSecs + elapsed) : 0;
    this.teardownPlayerSource();
    this.playerPlaying = false;
    return this.getPlayerStatus();
  }

  public stopTrack(): PlayerStatus {
    this.teardownPlayerSource();
    this.playerPlaying = false;
    this.playerOffsetSecs = 0;
    return this.getPlayerStatus();
  }

  public seekTrack(secs: number): PlayerStatus {
    const dur = this.playerBuffer?.duration ?? 0;
    const clamped = Math.max(0, Math.min(dur, secs));
    this.playerOffsetSecs = clamped;
    if (this.playerPlaying) {
      this.teardownPlayerSource();
      this.startBufferSourceFrom(clamped);
    }
    return this.getPlayerStatus();
  }

  public setPlayerLoop(loop: boolean) {
    this.playerLoop = loop;
    if (this.playerSource) {
      this.playerSource.loop = loop;
    }
  }

  public setPlayerGain(gain: number) {
    this.playerGainValue = Math.max(0, Math.min(2, gain));
    if (this.playerGainNode && this.ctx) {
      this.playerGainNode.gain.setTargetAtTime(this.playerGainValue, this.ctx.currentTime, 0.015);
    }
  }

  public setPlayerTarget(stripId: string | null) {
    this.playerTargetStripId = stripId;
    if (!this.playerGainNode) return;
    this.playerGainNode.disconnect();
    const targetChain = stripId
      ? this.chains.get(stripId)
      : this.chains.get('master');
    if (targetChain) {
      this.playerGainNode.connect(targetChain.inputSum);
    }
  }

  public getPlayerStatus(): PlayerStatus {
    const dur = this.playerBuffer?.duration ?? 0;
    let pos = this.playerOffsetSecs;
    if (this.playerPlaying && this.ctx && dur > 0) {
      const elapsed = this.ctx.currentTime - this.playerStartedAtCtxTime;
      const total = this.playerOffsetSecs + elapsed;
      pos = this.playerLoop ? total % dur : Math.min(dur, total);
    }
    return {
      title: this.playerTitle,
      playing: this.playerPlaying,
      posSecs: pos,
      durationSecs: dur,
    };
  }

  private teardownPlayerSource() {
    if (this.playerSource) {
      this.playerSource.onended = null;
      try {
        this.playerSource.stop();
      } catch {
        // ignore
      }
      this.playerSource.disconnect();
      this.playerSource = null;
    }
  }

  private startBufferSourceFrom(offsetSecs: number) {
    if (!this.ctx || !this.playerBuffer || !this.playerGainNode) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.playerBuffer;
    src.loop = this.playerLoop;
    src.connect(this.playerGainNode);
    const dur = this.playerBuffer.duration;
    const safeOffset = dur > 0 ? offsetSecs % dur : 0;
    this.playerStartedAtCtxTime = this.ctx.currentTime;
    this.playerOffsetSecs = safeOffset;
    this.playerPlaying = true;
    src.onended = () => {
      if (this.playerSource === src && !this.playerLoop) {
        this.playerPlaying = false;
        this.playerOffsetSecs = 0;
        this.playerSource = null;
      }
    };
    src.start(0, safeOffset);
    this.playerSource = src;
  }

  private createStripChain(ctx: AudioContext): StripAudioChain {
    const inputSum = ctx.createGain();
    const trimGain = ctx.createGain();
    const phaseGain = ctx.createGain();

    const hpfFilter = ctx.createBiquadFilter();
    hpfFilter.type = 'allpass';
    hpfFilter.frequency.value = 80;
    hpfFilter.Q.value = 0.707;

    const gateAnalyser = ctx.createAnalyser();
    gateAnalyser.fftSize = 256;
    const gateGain = ctx.createGain();

    const compInput = ctx.createGain();
    const compDry = ctx.createGain();
    const compWet = ctx.createGain();
    compDry.gain.value = 1;
    compWet.gain.value = 0;
    const compNode = ctx.createDynamicsCompressor();
    compNode.threshold.value = -18;
    compNode.ratio.value = 3;
    compNode.attack.value = 0.01;
    compNode.release.value = 0.12;
    compNode.knee.value = 6;
    const compMakeup = ctx.createGain();
    const compOutput = ctx.createGain();

    const insertsInput = ctx.createGain();
    const insertsOutput = ctx.createGain();
    insertsInput.connect(insertsOutput);

    const eqLow = ctx.createBiquadFilter();
    eqLow.type = 'lowshelf';
    eqLow.frequency.value = 80;

    const eqLowMid = ctx.createBiquadFilter();
    eqLowMid.type = 'peaking';
    eqLowMid.frequency.value = 400;
    eqLowMid.Q.value = 1.0;

    const eqMid = ctx.createBiquadFilter();
    eqMid.type = 'peaking';
    eqMid.frequency.value = 1000;
    eqMid.Q.value = 1.0;

    const eqHighMid = ctx.createBiquadFilter();
    eqHighMid.type = 'peaking';
    eqHighMid.frequency.value = 2500;
    eqHighMid.Q.value = 1.0;

    const eqHigh = ctx.createBiquadFilter();
    eqHigh.type = 'highshelf';
    eqHigh.frequency.value = 10000;

    const panNode = ctx.createStereoPanner();
    const muteSoloGain = ctx.createGain();
    const faderGain = ctx.createGain();
    const dcaGain = ctx.createGain();
    const delayNode = ctx.createDelay(0.15);
    delayNode.delayTime.value = 0;
    const outRouteGain = ctx.createGain();

    const splitter = ctx.createChannelSplitter(2);
    const analyserL = ctx.createAnalyser();
    analyserL.fftSize = 512;
    const analyserR = ctx.createAnalyser();
    analyserR.fftSize = 512;

    const auxPreSends: GainNode[] = Array.from({ length: NUM_AUX_BUSES }, () => {
      const g = ctx.createGain();
      g.gain.value = 0;
      return g;
    });
    const auxPostSends: GainNode[] = Array.from({ length: NUM_AUX_BUSES }, () => {
      const g = ctx.createGain();
      g.gain.value = 0;
      return g;
    });

    // Signal chain:
    // inputSum -> trim -> phase -> HPF -> gate -> built-in comp -> inserts -> 5B EQ
    //   -> pan -> mute/solo -> [PRE aux tap] -> fader -> dca -> [POST aux tap] -> delay -> outRoute
    inputSum.connect(trimGain);
    trimGain.connect(phaseGain);
    phaseGain.connect(hpfFilter);
    hpfFilter.connect(gateAnalyser);
    hpfFilter.connect(gateGain);
    gateGain.connect(compInput);

    compInput.connect(compDry);
    compInput.connect(compNode);
    compNode.connect(compMakeup);
    compMakeup.connect(compWet);
    compDry.connect(compOutput);
    compWet.connect(compOutput);

    compOutput.connect(insertsInput);
    insertsOutput.connect(eqLow);
    eqLow.connect(eqLowMid);
    eqLowMid.connect(eqMid);
    eqMid.connect(eqHighMid);
    eqHighMid.connect(eqHigh);
    eqHigh.connect(panNode);
    panNode.connect(muteSoloGain);

    // Pre-fader aux send tap (respects mute/solo & EQ/dynamics, ignores fader & DCA)
    for (const auxPre of auxPreSends) {
      muteSoloGain.connect(auxPre);
    }

    muteSoloGain.connect(faderGain);
    faderGain.connect(dcaGain);

    // Post-fader aux send tap
    for (const auxPost of auxPostSends) {
      dcaGain.connect(auxPost);
    }

    dcaGain.connect(delayNode);
    delayNode.connect(outRouteGain);

    // Post-fader & post-DCA metering
    dcaGain.connect(splitter);
    splitter.connect(analyserL, 0);
    splitter.connect(analyserR, 1);

    return {
      inputSum,
      trimGain,
      phaseGain,
      hpfFilter,
      gateAnalyser,
      gateGain,
      compInput,
      compDry,
      compWet,
      compNode,
      compMakeup,
      compOutput,
      insertsInput,
      insertsOutput,
      eqLow,
      eqLowMid,
      eqMid,
      eqHighMid,
      eqHigh,
      panNode,
      muteSoloGain,
      faderGain,
      dcaGain,
      delayNode,
      outRouteGain,
      analyserL,
      analyserR,
      splitter,
      auxPreSends,
      auxPostSends,
      activeInserts: [],
      sourceStopper: null,
      currentSource: 'none',
      clipHoldUntil: 0,
      gateEnabled: false,
      gateThresholdDb: -45,
      gateReleaseMs: 120,
      gateIsClosed: false,
      compEnabled: false,
    };
  }

  private buildGraph(strips: StripState[]) {
    if (!this.ctx) return;
    const ctx = this.ctx;

    for (const strip of strips) {
      this.chains.set(strip.id, this.createStripChain(ctx));
    }

    const masterStrip = strips.find((s) => s.kind === 'master');
    const auxStrips = strips.filter((s) => s.kind === 'aux');
    const inputStrips = strips.filter((s) => s.kind === 'input');

    const masterChain = masterStrip ? this.chains.get(masterStrip.id) : undefined;
    if (masterChain) {
      const dry = ctx.createGain();
      const wet = ctx.createGain();
      const lim = ctx.createDynamicsCompressor();
      lim.threshold.value = -0.5;
      lim.knee.value = 0;
      lim.ratio.value = 20;
      lim.attack.value = 0.001;
      lim.release.value = 0.08;
      const out = ctx.createGain();

      const rta = ctx.createAnalyser();
      rta.fftSize = 2048;
      rta.smoothingTimeConstant = 0.78;
      rta.minDecibels = -95;
      rta.maxDecibels = 0;

      masterChain.outRouteGain.connect(dry);
      masterChain.outRouteGain.connect(lim);
      lim.connect(wet);
      dry.connect(out);
      wet.connect(out);
      out.connect(rta);
      out.connect(ctx.destination);

      dry.gain.value = 0;
      wet.gain.value = 1;

      this.masterLimiterDry = dry;
      this.masterLimiterWet = wet;
      this.masterLimiterNode = lim;
      this.masterLimiterOut = out;
      this.masterRtaAnalyser = rta;
    }

    // Player Gain -> Master or selected Input strip
    this.playerGainNode = ctx.createGain();
    this.playerGainNode.gain.value = this.playerGainValue;
    this.setPlayerTarget(this.playerTargetStripId);

    // Connect 8 Aux strips -> Master
    auxStrips.forEach((auxStrip) => {
      const auxChain = this.chains.get(auxStrip.id);
      if (auxChain && masterChain) {
        auxChain.outRouteGain.connect(masterChain.inputSum);
      }
    });

    // Connect 16 Input strips -> Master & 8 Aux buses (pre + post taps)
    inputStrips.forEach((inStrip) => {
      const inChain = this.chains.get(inStrip.id);
      if (!inChain) return;
      if (masterChain) {
        inChain.outRouteGain.connect(masterChain.inputSum);
      }
      auxStrips.forEach((auxStrip, auxIdx) => {
        const auxChain = this.chains.get(auxStrip.id);
        if (auxChain && auxIdx < NUM_AUX_BUSES) {
          inChain.auxPreSends[auxIdx].connect(auxChain.inputSum);
          inChain.auxPostSends[auxIdx].connect(auxChain.inputSum);
        }
      });
    });
  }

  public syncAll(
    strips: StripState[],
    inputPairStereo: InputPairStereoState,
    auxPairStereo: AuxPairStereoState,
    liveOptions: LiveSyncOptions = DEFAULT_LIVE_OPTIONS
  ) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    const { auxPreFader, muteGroupsActive, dcaLevelsDb, dcaMutes, masterLimiter } = liveOptions;

    // Master safety brickwall limiter
    this.masterLimiterEnabled = masterLimiter.enabled;
    if (this.masterLimiterDry && this.masterLimiterWet && this.masterLimiterNode) {
      this.masterLimiterDry.gain.setTargetAtTime(masterLimiter.enabled ? 0 : 1, now, 0.015);
      this.masterLimiterWet.gain.setTargetAtTime(masterLimiter.enabled ? 1 : 0, now, 0.015);
      this.masterLimiterNode.threshold.setTargetAtTime(
        Math.max(-12, Math.min(0, masterLimiter.ceilingDb)),
        now,
        0.015
      );
    }

    let inSoloCursor = 0;
    const anyInputSolo = strips.some((s) => {
      if (s.kind !== 'input') return false;
      const pair = Math.floor(inSoloCursor / 2);
      const active = inputPairStereo[pair] ? inSoloCursor % 2 === 0 : true;
      inSoloCursor++;
      return active && s.solo;
    });

    let auxSoloCursor = 0;
    const anyAuxSolo = strips.some((s) => {
      if (s.kind !== 'aux') return false;
      const pair = Math.floor(auxSoloCursor / 2);
      const isActive = auxPairStereo[pair] ? auxSoloCursor % 2 === 0 : true;
      auxSoloCursor++;
      return isActive && s.solo;
    });
    const anySolo = anyInputSolo || anyAuxSolo;

    let inputCursor = 0;
    let auxCursor = 0;
    for (const strip of strips) {
      const chain = this.chains.get(strip.id);
      if (!chain) continue;

      let isSecondaryInputInStereo = false;
      if (strip.kind === 'input') {
        const pair = Math.floor(inputCursor / 2);
        const isStereo = inputPairStereo[pair] ?? true;
        isSecondaryInputInStereo = isStereo && inputCursor % 2 === 1;
        chain.inputSum.channelCount = isStereo ? 2 : 1;
        chain.inputSum.channelCountMode = isStereo ? 'max' : 'explicit';
        inputCursor++;
      }

      // Gain (Input strips only)
      const trimLinear = strip.kind === 'input' ? dbToGain(strip.gainDb) : 1;
      chain.trimGain.gain.setTargetAtTime(trimLinear, now, 0.015);

      // Phase invert (Ø) on Input strips
      const phaseSign = strip.kind === 'input' && strip.phaseInvert ? -1 : 1;
      chain.phaseGain.gain.setTargetAtTime(phaseSign, now, 0.005);

      // Built-in HPF
      const dyn = strip.dynamics;
      if (dyn.hpfEnabled) {
        if (chain.hpfFilter.type !== 'highpass') chain.hpfFilter.type = 'highpass';
        chain.hpfFilter.frequency.setTargetAtTime(
          Math.max(20, Math.min(400, dyn.hpfFreqHz)),
          now,
          0.015
        );
      } else if (chain.hpfFilter.type !== 'allpass') {
        chain.hpfFilter.type = 'allpass';
      }

      // Built-in Noise Gate params (envelope applied in readMeters loop)
      chain.gateEnabled = dyn.gateEnabled;
      chain.gateThresholdDb = dyn.gateThresholdDb;
      chain.gateReleaseMs = dyn.gateReleaseMs;
      if (!dyn.gateEnabled) {
        chain.gateIsClosed = false;
        chain.gateGain.gain.setTargetAtTime(1, now, 0.01);
      }

      // Built-in Compressor
      chain.compEnabled = dyn.compEnabled;
      chain.compDry.gain.setTargetAtTime(dyn.compEnabled ? 0 : 1, now, 0.012);
      chain.compWet.gain.setTargetAtTime(dyn.compEnabled ? 1 : 0, now, 0.012);
      chain.compNode.threshold.setTargetAtTime(
        Math.max(-48, Math.min(0, dyn.compThresholdDb)),
        now,
        0.015
      );
      chain.compNode.ratio.setTargetAtTime(Math.max(1, Math.min(12, dyn.compRatio)), now, 0.015);
      chain.compNode.attack.setTargetAtTime(
        Math.max(0.001, Math.min(0.1, dyn.compAttackMs / 1000)),
        now,
        0.015
      );
      chain.compNode.release.setTargetAtTime(
        Math.max(0.02, Math.min(0.6, dyn.compReleaseMs / 1000)),
        now,
        0.015
      );
      chain.compMakeup.gain.setTargetAtTime(
        dyn.compEnabled ? dbToGain(dyn.compMakeupDb) : 1,
        now,
        0.015
      );

      // 5-Band EQ
      const eqBypass = strip.eq.bypassed;
      chain.eqLow.gain.setTargetAtTime(eqBypass ? 0 : strip.eq.lowGainDb, now, 0.02);
      chain.eqLowMid.gain.setTargetAtTime(eqBypass ? 0 : strip.eq.lowMidGainDb, now, 0.02);
      chain.eqMid.gain.setTargetAtTime(eqBypass ? 0 : (strip.eq.midGainDb ?? 0), now, 0.02);
      chain.eqHighMid.gain.setTargetAtTime(eqBypass ? 0 : strip.eq.highMidGainDb, now, 0.02);
      chain.eqHigh.gain.setTargetAtTime(eqBypass ? 0 : strip.eq.highGainDb, now, 0.02);

      // Stereo Pan (L/R)
      chain.panNode.pan.setTargetAtTime(
        strip.kind === 'master' ? 0 : Math.max(-1, Math.min(1, strip.pan)),
        now,
        0.012
      );

      // Mute / Mute Group / Solo (Master has no Solo)
      const mutedByGroup =
        strip.kind !== 'master' &&
        strip.muteGroups.some((assigned, gIdx) => assigned && muteGroupsActive[gIdx]);
      const effectiveMute = strip.mute || mutedByGroup;
      let isAudible = !effectiveMute && !isSecondaryInputInStereo;
      if (strip.kind !== 'master' && anySolo) {
        isAudible = strip.solo && !effectiveMute && !isSecondaryInputInStereo;
      }
      chain.muteSoloGain.gain.setTargetAtTime(isAudible ? 1 : 0, now, 0.01);

      // Volume Fader
      chain.faderGain.gain.setTargetAtTime(dbToGain(strip.volumeDb), now, 0.015);

      // DCA / VCA scaling (non-Master)
      let dcaLinear = 1;
      if (strip.kind !== 'master' && strip.dcaGroup !== null && strip.dcaGroup >= 0 && strip.dcaGroup < 4) {
        const g = strip.dcaGroup;
        dcaLinear = dcaMutes[g] ? 0 : dbToGain(dcaLevelsDb[g] ?? 0);
      }
      chain.dcaGain.gain.setTargetAtTime(dcaLinear, now, 0.015);

      // Output Alignment Delay (Aux & Master only, 0..100 ms)
      const delaySecs =
        strip.kind === 'input'
          ? 0
          : Math.max(0, Math.min(0.1, (strip.outputDelayMs ?? 0) / 1000));
      chain.delayNode.delayTime.setTargetAtTime(delaySecs, now, 0.02);

      // Output route gating & Mono/Stereo channel mode
      if (strip.kind === 'aux') {
        const pair = Math.floor(auxCursor / 2);
        const isStereoPair = auxPairStereo[pair] ?? true;
        const isSecondaryInStereo = isStereoPair && auxCursor % 2 === 1;
        chain.inputSum.channelCount = isStereoPair ? 2 : 1;
        chain.inputSum.channelCountMode = isStereoPair ? 'max' : 'explicit';
        const routeActive = !isSecondaryInStereo && strip.outputRoute.kind !== 'none';
        chain.outRouteGain.gain.setTargetAtTime(routeActive ? 1 : 0, now, 0.015);
        auxCursor++;
      } else if (strip.kind === 'master') {
        const routeActive = strip.outputRoute.kind !== 'none';
        chain.outRouteGain.gain.setTargetAtTime(routeActive ? 1 : 0, now, 0.015);
      } else {
        const routeActive = !isSecondaryInputInStereo && strip.outputRoute.kind !== 'none';
        chain.outRouteGain.gain.setTargetAtTime(routeActive ? 1 : 0, now, 0.015);
      }

      // 8 Aux Sends with Pre/Post Fader routing
      for (let p = 0; p < 4; p++) {
        const sendL = isSecondaryInputInStereo ? 0 : (strip.auxSends[p * 2] ?? 0) / 100;
        const sendR = isSecondaryInputInStereo ? 0 : (strip.auxSends[p * 2 + 1] ?? 0) / 100;
        const isPreL = Boolean(auxPreFader[p * 2]);
        const isPreR = Boolean(auxPreFader[p * 2 + 1]);

        const effectiveR = auxPairStereo[p] ? 0 : sendR;
        chain.auxPreSends[p * 2].gain.setTargetAtTime(isPreL ? sendL : 0, now, 0.012);
        chain.auxPostSends[p * 2].gain.setTargetAtTime(isPreL ? 0 : sendL, now, 0.012);
        chain.auxPreSends[p * 2 + 1].gain.setTargetAtTime(isPreR ? effectiveR : 0, now, 0.012);
        chain.auxPostSends[p * 2 + 1].gain.setTargetAtTime(isPreR ? 0 : effectiveR, now, 0.012);
      }

      // Sync Inserts if plugin list changed
      this.syncInserts(chain, strip.inserts);

      // Sync Input Source (disable inactive odd stereo half)
      if (strip.kind === 'input') {
        const desiredSource: InputSourceKind = isSecondaryInputInStereo ? 'none' : strip.source;
        if (chain.currentSource !== desiredSource) {
          this.attachSource(chain, desiredSource);
        }
      }
    }
  }

  private syncInserts(chain: StripAudioChain, slots: InsertPluginSlot[]) {
    if (!this.ctx) return;
    const ctx = this.ctx;

    const activeSlots = slots.filter((s) => s.plugin !== null);
    const sameChain =
      activeSlots.length === chain.activeInserts.length &&
      activeSlots.every((s, idx) => s.plugin?.dspType === chain.activeInserts[idx].dspType);

    if (sameChain) {
      activeSlots.forEach((slot, idx) => {
        chain.activeInserts[idx].updateParams(slot.params, slot.bypassed);
      });
      return;
    }

    chain.insertsInput.disconnect();
    for (const bundle of chain.activeInserts) {
      bundle.dispose();
    }
    chain.activeInserts = [];

    let prev: AudioNode = chain.insertsInput;
    for (const slot of activeSlots) {
      const bundle = buildInsertNode(ctx, slot);
      if (bundle) {
        prev.connect(bundle.input);
        prev = bundle.output;
        chain.activeInserts.push(bundle);
      }
    }
    prev.connect(chain.insertsOutput);
  }

  private attachSource(chain: StripAudioChain, kind: InputSourceKind) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    if (chain.sourceStopper) {
      chain.sourceStopper();
      chain.sourceStopper = null;
    }
    chain.currentSource = kind;
    if (kind === 'none') return;

    if (kind === 'sine_1k') {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = 440;
      g.gain.value = 0.14;
      osc.connect(g);
      g.connect(chain.inputSum);
      osc.start();
      chain.sourceStopper = () => {
        osc.stop();
        osc.disconnect();
        g.disconnect();
      };
    } else if (kind === 'pink_noise') {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(chain.inputSum);
      src.start();
      chain.sourceStopper = () => {
        src.stop();
        src.disconnect();
      };
    } else if (kind === 'kick_groove') {
      let step = 0;
      const id = window.setInterval(() => {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        if (step % 4 === 0) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(135, now);
          osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
          g.gain.setValueAtTime(0.45, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
          osc.connect(g);
          g.connect(chain.inputSum);
          osc.start(now);
          osc.stop(now + 0.3);
        } else if (step % 4 === 2) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(220, now);
          osc.frequency.exponentialRampToValueAtTime(110, now + 0.08);
          g.gain.setValueAtTime(0.22, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          osc.connect(g);
          g.connect(chain.inputSum);
          osc.start(now);
          osc.stop(now + 0.13);
        }
        step = (step + 1) % 16;
      }, 145);
      chain.sourceStopper = () => window.clearInterval(id);
    } else if (kind === 'bass_synth') {
      const notes = [55, 55, 65.41, 73.42, 55, 55, 82.41, 73.42];
      let step = 0;
      const id = window.setInterval(() => {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const filt = ctx.createBiquadFilter();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = notes[step % notes.length];
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(520, now);
        filt.frequency.exponentialRampToValueAtTime(160, now + 0.22);
        g.gain.setValueAtTime(0.22, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
        osc.connect(filt);
        filt.connect(g);
        g.connect(chain.inputSum);
        osc.start(now);
        osc.stop(now + 0.27);
        step++;
      }, 290);
      chain.sourceStopper = () => window.clearInterval(id);
    } else if (kind === 'epiano_chord') {
      const chords = [
        [220, 261.63, 329.63, 392.0],
        [174.61, 220, 261.63, 329.63],
        [196, 246.94, 293.66, 349.23],
      ];
      let step = 0;
      const id = window.setInterval(() => {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        const chord = chords[step % chords.length];
        chord.forEach((freq) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.value = freq;
          g.gain.setValueAtTime(0.06, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
          osc.connect(g);
          g.connect(chain.inputSum);
          osc.start(now);
          osc.stop(now + 1.1);
        });
        step++;
      }, 1160);
      chain.sourceStopper = () => window.clearInterval(id);
    } else if (kind === 'lead_arp') {
      const notes = [440, 523.25, 659.25, 783.99, 659.25, 523.25];
      let step = 0;
      const id = window.setInterval(() => {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = notes[step % notes.length];
        g.gain.setValueAtTime(0.14, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g);
        g.connect(chain.inputSum);
        osc.start(now);
        osc.stop(now + 0.19);
        step++;
      }, 193);
      chain.sourceStopper = () => window.clearInterval(id);
    } else if (kind === 'microphone') {
      let stopped = false;
      let streamRef: MediaStream | null = null;
      let mediaNode: MediaStreamAudioSourceNode | null = null;
      navigator.mediaDevices
        .getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } })
        .then((stream) => {
          if (stopped) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef = stream;
          mediaNode = ctx.createMediaStreamSource(stream);
          mediaNode.connect(chain.inputSum);
        })
        .catch(() => {
          // Graceful fallback if mic permission denied
        });
      chain.sourceStopper = () => {
        stopped = true;
        if (mediaNode) mediaNode.disconnect();
        if (streamRef) streamRef.getTracks().forEach((t) => t.stop());
      };
    }
  }

  public readMeters(): Record<string, MeterLevel> {
    const result: Record<string, MeterLevel> = {};
    const now = performance.now();
    const ctxNow = this.ctx?.currentTime ?? 0;

    for (const [id, chain] of this.chains.entries()) {
      // Smooth Noise Gate detector (runs before gateGain)
      if (chain.gateEnabled && this.ctx) {
        const buf = this.timeDomainBuffer.subarray(0, chain.gateAnalyser.fftSize);
        chain.gateAnalyser.getFloatTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i++) {
          const v = Math.abs(buf[i]);
          if (v > peak) peak = v;
        }
        const levelDb = peak > 0.0001 ? 20 * Math.log10(peak) : -90;
        const shouldOpen = levelDb >= chain.gateThresholdDb;
        chain.gateIsClosed = !shouldOpen;
        const tc = shouldOpen ? 0.004 : Math.max(0.015, chain.gateReleaseMs / 3000);
        chain.gateGain.gain.setTargetAtTime(shouldOpen ? 1 : 0.002, ctxNow, tc);
      }

      const readAnalyser = (analyser: AnalyserNode): { peakDb: number; rmsDb: number } => {
        analyser.getFloatTimeDomainData(this.timeDomainBuffer);
        let peak = 0;
        let sumSq = 0;
        for (let i = 0; i < this.timeDomainBuffer.length; i++) {
          const v = Math.abs(this.timeDomainBuffer[i]);
          if (v > peak) peak = v;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / this.timeDomainBuffer.length);
        const peakDb = peak > 0.0001 ? Math.max(-60, 20 * Math.log10(peak)) : -60;
        const rmsDb = rms > 0.0001 ? Math.max(-60, 20 * Math.log10(rms)) : -60;
        return { peakDb, rmsDb };
      };

      const l = readAnalyser(chain.analyserL);
      const r = readAnalyser(chain.analyserR);
      if (l.peakDb >= -0.3 || r.peakDb >= -0.3) {
        chain.clipHoldUntil = now + 1500;
      }

      const compGrDb = chain.compEnabled ? Math.min(0, chain.compNode.reduction ?? 0) : 0;

      result[id] = {
        peakDbL: l.peakDb,
        peakDbR: r.peakDb,
        rmsDbL: l.rmsDb,
        rmsDbR: r.rmsDb,
        clip: now < chain.clipHoldUntil,
        gateClosed: chain.gateEnabled && chain.gateIsClosed,
        compGrDb,
      };
    }
    return result;
  }

  public stopAllMidiVoices() {
    if (!this.ctx) {
      this.midiVoices.clear();
      return;
    }
    const now = this.ctx.currentTime;
    for (const voice of this.midiVoices.values()) {
      try {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setTargetAtTime(0.0001, now, 0.015);
        voice.osc.stop(now + 0.05);
      } catch {
        // ignore
      }
    }
    this.midiVoices.clear();
  }

  public handleMidiMessage(
    data: Uint8Array,
    portName: string,
    strips: StripState[],
    inputPairStereo: InputPairStereoState
  ) {
    if (!this.ctx || this.ctx.state !== 'running' || data.length < 2) return;
    const status = data[0];
    if (status >= 0xf0) return;
    const msgType = status & 0xf0;
    const msgCh = (status & 0x0f) + 1; // 1..16
    const d1 = data[1] ?? 0;
    const d2 = data[2] ?? 0;

    // Only Input strips can receive MIDI (Aux and Master never receive MIDI)
    const matchingInputStrips = strips.filter((st) => {
      if (st.kind !== 'input') return false;
      const pairIdx = Math.floor(st.index / 2);
      const isSecondary = (inputPairStereo[pairIdx] ?? true) && st.index % 2 === 1;
      if (isSecondary) return false;

      if (st.midiDevice === 'none') return false;
      if (st.midiDevice !== 'all' && st.midiDevice !== portName) return false;

      if (st.midiChannel === null || st.midiChannel === undefined) return false;
      if (st.midiChannel !== 0 && st.midiChannel !== msgCh) return false;
      return true;
    });

    if (matchingInputStrips.length === 0) return;
    const now = this.ctx.currentTime;

    if (msgType === 0x90 && d2 > 0) {
      const freq = 440 * Math.pow(2, (d1 - 69) / 12);
      const amp = Math.max(0.03, (d2 / 127) * 0.24);
      for (const st of matchingInputStrips) {
        const chain = this.chains.get(st.id);
        if (!chain) continue;
        const voiceKey = `${st.id}:${msgCh}:${d1}`;
        const existing = this.midiVoices.get(voiceKey);
        if (existing) {
          try {
            existing.gain.gain.cancelScheduledValues(now);
            existing.gain.gain.setTargetAtTime(0.0001, now, 0.01);
            existing.osc.stop(now + 0.03);
          } catch {
            // ignore
          }
          this.midiVoices.delete(voiceKey);
        }
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(amp, now + 0.01);
        osc.connect(g);
        g.connect(chain.inputSum);
        osc.start(now);
        this.midiVoices.set(voiceKey, { osc, gain: g, stripId: st.id });
      }
    } else if (msgType === 0x80 || (msgType === 0x90 && d2 === 0)) {
      for (const st of matchingInputStrips) {
        const voiceKey = `${st.id}:${msgCh}:${d1}`;
        const existing = this.midiVoices.get(voiceKey);
        if (existing) {
          try {
            existing.gain.gain.cancelScheduledValues(now);
            existing.gain.gain.setTargetAtTime(0.0001, now, 0.025);
            existing.osc.stop(now + 0.12);
          } catch {
            // ignore
          }
          this.midiVoices.delete(voiceKey);
        }
      }
    } else if (msgType === 0xb0 && (d1 === 120 || d1 === 123)) {
      for (const st of matchingInputStrips) {
        for (const [k, v] of this.midiVoices.entries()) {
          if (v.stripId === st.id) {
            try {
              v.gain.gain.cancelScheduledValues(now);
              v.gain.gain.setTargetAtTime(0.0001, now, 0.015);
              v.osc.stop(now + 0.06);
            } catch {
              // ignore
            }
            this.midiVoices.delete(k);
          }
        }
      }
    }
  }
}
