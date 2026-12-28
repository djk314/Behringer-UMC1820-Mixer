export type StripKind = 'input' | 'aux' | 'master';

export type PluginFormat = 'AU' | 'VST3' | 'VST2';

export type DspEffectType =
  | 'compressor'
  | 'saturator'
  | 'hpf'
  | 'chorus'
  | 'delay'
  | 'reverb'
  | 'limiter';

export interface PluginDescriptor {
  id: string;
  name: string;
  vendor: string;
  format: PluginFormat;
  category: string;
  dspType: DspEffectType;
  defaultParams: Record<string, number>;
}

export interface InsertPluginSlot {
  slotIndex: number; // 0..4 (max 5 inserts per strip)
  plugin: PluginDescriptor | null;
  bypassed: boolean;
  params: Record<string, number>;
}

export interface FiveBandEq {
  lowGainDb: number;     // 80 Hz Low Shelf (-15 .. +15 dB)
  lowMidGainDb: number;  // 400 Hz Peaking (-15 .. +15 dB)
  midGainDb: number;     // 1 kHz Peaking (-15 .. +15 dB) — center 5th knob
  highMidGainDb: number; // 2.5 kHz Peaking (-15 .. +15 dB)
  highGainDb: number;    // 10 kHz High Shelf (-15 .. +15 dB)
  bypassed: boolean;
}

export interface StripDynamics {
  hpfEnabled: boolean;
  hpfFreqHz: number;       // 20 .. 400 Hz
  gateEnabled: boolean;
  gateThresholdDb: number; // -72 .. 0 dB
  gateReleaseMs: number;   // 10 .. 500 ms
  compEnabled: boolean;
  compThresholdDb: number; // -48 .. 0 dB
  compRatio: number;       // 1 .. 12 : 1
  compAttackMs: number;    // 1 .. 100 ms
  compReleaseMs: number;   // 20 .. 600 ms
  compMakeupDb: number;    // 0 .. 18 dB
}

export interface MasterLimiterConfig {
  enabled: boolean;
  ceilingDb: number; // -12 .. 0 dB (default -0.5)
}

export type MuteGroupsTuple = [boolean, boolean, boolean, boolean];
export type DcaLevelsTuple = [number, number, number, number];
export type DcaMutesTuple = [boolean, boolean, boolean, boolean];
export type AuxPreFaderTuple = [
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
];

export interface MixerSceneStripSnapshot {
  id: string;
  volumeDb: number;
  gainDb: number;
  pan: number;
  phaseInvert: boolean;
  mute: boolean;
  solo: boolean;
  eq: FiveBandEq;
  dynamics: StripDynamics;
  auxSends: AuxSendsTuple;
  muteGroups: MuteGroupsTuple;
  dcaGroup: number | null;
  outputDelayMs: number;
}

export interface MixerScene {
  id: string;
  name: string;
  strips: MixerSceneStripSnapshot[];
  auxPreFader: AuxPreFaderTuple;
  muteGroupsActive: MuteGroupsTuple;
  dcaLevelsDb: DcaLevelsTuple;
  dcaMutes: DcaMutesTuple;
  masterLimiter: MasterLimiterConfig;
}

export type InputSourceKind =
  | 'none'
  | 'kick_groove'
  | 'bass_synth'
  | 'epiano_chord'
  | 'lead_arp'
  | 'pink_noise'
  | 'sine_1k'
  | 'microphone';

export type HardwareInputRoute =
  | { kind: 'none' }
  | { kind: 'mono'; channel: number }
  | { kind: 'stereo'; channel: number };

export type HardwareOutputRoute =
  | { kind: 'none' }
  | { kind: 'master' }
  | { kind: 'mono'; channel: number }
  | { kind: 'stereo'; channel: number };

export type AuxSendsTuple = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type AuxPairStereoState = [boolean, boolean, boolean, boolean];
export type InputPairStereoState = [
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
  boolean,
];
export type AudioBufferLatencyPreset = 64 | 128 | 256 | 512 | 1024 | 2048;

export type UiThemeId =
  | 'noir_studio'
  | 'nuit_console'
  | 'ardoise'
  | 'titane'
  | 'lumiere_jour';

export interface MidiPortInfo {
  id: string;
  name: string;
}

export interface StripState {
  id: string;
  index: number;
  kind: StripKind;
  name: string;
  hardwareChannelLabel: string;
  inputRoute: HardwareInputRoute;
  outputRoute: HardwareOutputRoute;
  /** Rotary Gain (-12 dB .. +24 dB). Not rendered/active on Master strip. */
  gainDb: number;
  /** Phase invert (Ø) on input strips. */
  phaseInvert: boolean;
  /** Stereo Pan (-1.0 Left .. 0.0 Center .. +1.0 Right). */
  pan: number;
  /** Built-in HPF, Noise Gate & Compressor per strip. */
  dynamics: StripDynamics;
  /** Membership in Mute Groups MG1..MG4. */
  muteGroups: MuteGroupsTuple;
  /** Optional DCA/VCA group assignment (0..3 or null). */
  dcaGroup: number | null;
  /** Output alignment delay in ms (0..100 ms) — Aux & Master strips. */
  outputDelayMs: number;
  /** MIDI Input device routing ('all' | 'none' | portName) — Input strips only. */
  midiDevice: string;
  /** MIDI Channel routing (null = Off, 0 = Omni, 1..16 = Channel) — Input strips only. */
  midiChannel: number | null;
  /** Maximum 5 insert plugins per strip (VST2 / VST3 / Apple AU). */
  inserts: InsertPluginSlot[];
  /** 5-band rotary EQ (with center Mid band). */
  eq: FiveBandEq;
  /** 8 auxiliary rotary sends (4 stereo pairs or 8 independent mono buses, 0..100%). */
  auxSends: AuxSendsTuple;
  /** Solo push button (On/Off). Absent on Master strip. */
  solo: boolean;
  /** Mute push button (On/Off). */
  mute: boolean;
  /** Fader volume in dB (-60 dB = -inf, up to +12 dB). */
  volumeDb: number;
  /** Simulated / live audio source for Web Audio testing on input strips. */
  source: InputSourceKind;
}

export interface MixerSetSnapshot {
  version: number;
  inputPairStereo?: InputPairStereoState;
  auxPairStereo: AuxPairStereoState;
  auxPreFader?: AuxPreFaderTuple;
  muteGroupsActive?: MuteGroupsTuple;
  dcaLevelsDb?: DcaLevelsTuple;
  dcaMutes?: DcaMutesTuple;
  scenes?: MixerScene[];
  masterLimiter?: MasterLimiterConfig;
  inputOrder?: number[];
  bufferFrames?: AudioBufferLatencyPreset;
  strips: StripState[];
  playerLoop?: boolean;
  playerGain?: number;
  playerTargetStripId?: string | null;
}

export interface PlayerStatus {
  title: string | null;
  playing: boolean;
  posSecs: number;
  durationSecs: number;
}

export interface MeterLevel {
  peakDbL: number;
  peakDbR: number;
  rmsDbL: number;
  rmsDbR: number;
  clip: boolean;
  gateClosed?: boolean;
  compGrDb?: number;
}

export const MAX_INSERTS_PER_STRIP = 5;
export const MAX_INPUT_PAIRS = 8;
export const NUM_INPUT_STRIPS = MAX_INPUT_PAIRS * 2;
export const MAX_AUX_PAIRS = 4;
export const NUM_AUX_BUSES = 8;
export const NUM_MUTE_GROUPS = 4;
export const NUM_DCA_GROUPS = 4;

export const DEFAULT_AUX_PRE_FADER: AuxPreFaderTuple = [
  true,
  true,
  true,
  true,
  false,
  false,
  false,
  false,
];

export const DEFAULT_MUTE_GROUPS: MuteGroupsTuple = [false, false, false, false];
export const DEFAULT_DCA_LEVELS_DB: DcaLevelsTuple = [0, 0, 0, 0];
export const DEFAULT_DCA_MUTES: DcaMutesTuple = [false, false, false, false];

export function createDefaultDynamics(): StripDynamics {
  return {
    hpfEnabled: false,
    hpfFreqHz: 80,
    gateEnabled: false,
    gateThresholdDb: -45,
    gateReleaseMs: 120,
    compEnabled: false,
    compThresholdDb: -18,
    compRatio: 3,
    compAttackMs: 10,
    compReleaseMs: 120,
    compMakeupDb: 0,
  };
}

export const DEFAULT_MASTER_LIMITER: MasterLimiterConfig = {
  enabled: true,
  ceilingDb: -0.5,
};

export const PLUGIN_CATALOG: PluginDescriptor[] = [
  {
    id: 'au-dynamics-comp',
    name: 'AUDynamicsProcessor',
    vendor: 'Apple AudioUnit',
    format: 'AU',
    category: 'Dynamics',
    dspType: 'compressor',
    defaultParams: { threshold: -18, ratio: 4, attackMs: 12, releaseMs: 120 },
  },
  {
    id: 'vst3-tube-sat',
    name: 'ConsoleDrive Tube',
    vendor: 'Studio DSP',
    format: 'VST3',
    category: 'Saturation',
    dspType: 'saturator',
    defaultParams: { drive: 35, mix: 70 },
  },
  {
    id: 'au-hpf-filter',
    name: 'AUFilter HPF 80Hz',
    vendor: 'Apple AudioUnit',
    format: 'AU',
    category: 'Filter',
    dspType: 'hpf',
    defaultParams: { freq: 85, q: 0.7 },
  },
  {
    id: 'vst3-chorus-dim',
    name: 'Dimension Ensemble',
    vendor: 'OpenAudio',
    format: 'VST3',
    category: 'Modulation',
    dspType: 'chorus',
    defaultParams: { rate: 1.4, depth: 45, mix: 35 },
  },
  {
    id: 'vst2-tape-echo',
    name: 'RE-201 Tape Echo',
    vendor: 'Legacy VST2',
    format: 'VST2',
    category: 'Delay',
    dspType: 'delay',
    defaultParams: { timeMs: 320, feedback: 35, mix: 25 },
  },
  {
    id: 'au-matrix-reverb',
    name: 'AUMatrixReverb Hall',
    vendor: 'Apple AudioUnit',
    format: 'AU',
    category: 'Reverb',
    dspType: 'reverb',
    defaultParams: { decay: 45, mix: 28 },
  },
  {
    id: 'vst3-brick-limiter',
    name: 'L1 Master Limiter',
    vendor: 'Studio DSP',
    format: 'VST3',
    category: 'Mastering',
    dspType: 'limiter',
    defaultParams: { ceiling: -0.5, threshold: -6 },
  },
];

export const AUX_PAIR_LABELS: [string, string, string, string] = [
  'Aux 1/2',
  'Aux 3/4',
  'Aux 5/6',
  'Aux 7/8',
];

export function formatInputRouteLabel(route: HardwareInputRoute): string {
  if (route.kind === 'none') return 'None (Synth/WAV)';
  if (route.kind === 'mono') return `Input In ${route.channel + 1}`;
  return `Pair In ${route.channel + 1}/${route.channel + 2}`;
}

export function formatOutputRouteLabel(route: HardwareOutputRoute): string {
  if (route.kind === 'none') return 'Out: None';
  if (route.kind === 'master') return 'To Master';
  if (route.kind === 'mono') return `Output Out ${route.channel + 1}`;
  return `Output Out ${route.channel + 1}/${route.channel + 2}`;
}

export function formatPanLabel(pan: number): string {
  if (Math.abs(pan) < 0.03) return 'C';
  const pct = Math.round(Math.abs(pan) * 100);
  return pan < 0 ? `L${pct}` : `R${pct}`;
}
