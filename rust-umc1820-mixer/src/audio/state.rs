use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Arc;

pub const MAX_INPUT_PAIRS: usize = 8;
pub const NUM_INPUT_STRIPS: usize = MAX_INPUT_PAIRS * 2; // 16 input strips max (8 stereo pairs or 16 split mono)
pub const MAX_AUX_PAIRS: usize = 4;
pub const NUM_AUX_STRIPS: usize = MAX_AUX_PAIRS * 2; // 8 aux buses (4 stereo pairs or 8 split mono)
pub const MAX_INSERTS_PER_STRIP: usize = 5;
pub const TOTAL_STRIPS: usize = NUM_INPUT_STRIPS + NUM_AUX_STRIPS + 1; // 16 IN + 8 AUX + 1 MASTER
pub const NUM_MUTE_GROUPS: usize = 4;
pub const NUM_DCA_GROUPS: usize = 4;
pub const RTA_BANDS: usize = 32;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum StripKind {
    Input,
    Aux,
    Master,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum InputSourceRoute {
    None,
    Mono(usize),
    StereoPair(usize),
}

impl Default for InputSourceRoute {
    fn default() -> Self {
        Self::None
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum OutputTargetRoute {
    None,
    MasterBus,
    Mono(usize),
    StereoPair(usize),
}

impl Default for OutputTargetRoute {
    fn default() -> Self {
        Self::None
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum StripMidiDevice {
    All,
    None,
    Port(String),
}

impl Default for StripMidiDevice {
    fn default() -> Self {
        Self::All
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum MidiPortFilter {
    #[default]
    All,
    None,
    PortIndex(u8),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum PluginFormat {
    AudioUnit, // macOS only (.component)
    Vst3,      // macOS (.vst3) & Linux (.vst3)
    Vst2,      // macOS (.vst) & Linux (.so)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiscoveredPlugin {
    pub name: String,
    pub vendor: String,
    pub format: PluginFormat,
    pub path: PathBuf,
    /// ComponentType/SubType/Manufacturer identifier for macOS AudioUnit
    pub au_component_code: Option<[u32; 3]>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum NativePluginHandle {
    #[allow(dead_code)]
    AudioUnit { unit_ptr: usize, title: String },
    Vst3 { controller_ptr: usize, title: String },
    Vst2 { effect_ptr: usize, title: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginParamDesc {
    pub id: u32,
    pub name: String,
    pub unit: String,
    pub min: f32,
    pub max: f32,
    pub default: f32,
    pub value: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InsertSlotState {
    pub plugin: Option<DiscoveredPlugin>,
    pub bypassed: bool,
    pub params: Vec<PluginParamDesc>,
}

impl Default for InsertSlotState {
    fn default() -> Self {
        Self {
            plugin: None,
            bypassed: false,
            params: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct FiveBandEqParams {
    pub low_db: f32,      // 80 Hz Low Shelf (-15..+15 dB)
    pub low_mid_db: f32,  // 400 Hz Peaking (-15..+15 dB)
    #[serde(default)]
    pub mid_db: f32,      // 1 kHz Peaking (-15..+15 dB) — center rotary knob
    pub high_mid_db: f32, // 2.5 kHz Peaking (-15..+15 dB)
    pub high_db: f32,     // 10 kHz High Shelf (-15..+15 dB)
    pub bypassed: bool,
}

impl Default for FiveBandEqParams {
    fn default() -> Self {
        Self {
            low_db: 0.0,
            low_mid_db: 0.0,
            mid_db: 0.0,
            high_mid_db: 0.0,
            high_db: 0.0,
            bypassed: false,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct StripDynamicsParams {
    #[serde(default)]
    pub hpf_enabled: bool,
    #[serde(default = "default_hpf_freq")]
    pub hpf_freq_hz: f32,
    #[serde(default)]
    pub gate_enabled: bool,
    #[serde(default = "default_gate_thresh")]
    pub gate_threshold_db: f32,
    #[serde(default = "default_gate_release")]
    pub gate_release_ms: f32,
    #[serde(default)]
    pub comp_enabled: bool,
    #[serde(default = "default_comp_thresh")]
    pub comp_threshold_db: f32,
    #[serde(default = "default_comp_ratio")]
    pub comp_ratio: f32,
    #[serde(default = "default_comp_attack")]
    pub comp_attack_ms: f32,
    #[serde(default = "default_comp_release")]
    pub comp_release_ms: f32,
    #[serde(default)]
    pub comp_makeup_db: f32,
}

fn default_hpf_freq() -> f32 {
    80.0
}
fn default_gate_thresh() -> f32 {
    -45.0
}
fn default_gate_release() -> f32 {
    120.0
}
fn default_comp_thresh() -> f32 {
    -18.0
}
fn default_comp_ratio() -> f32 {
    3.0
}
fn default_comp_attack() -> f32 {
    10.0
}
fn default_comp_release() -> f32 {
    120.0
}

impl Default for StripDynamicsParams {
    fn default() -> Self {
        Self {
            hpf_enabled: false,
            hpf_freq_hz: default_hpf_freq(),
            gate_enabled: false,
            gate_threshold_db: default_gate_thresh(),
            gate_release_ms: default_gate_release(),
            comp_enabled: false,
            comp_threshold_db: default_comp_thresh(),
            comp_ratio: default_comp_ratio(),
            comp_attack_ms: default_comp_attack(),
            comp_release_ms: default_comp_release(),
            comp_makeup_db: 0.0,
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct MasterLimiterParams {
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default = "default_limiter_ceiling")]
    pub ceiling_db: f32,
}

fn default_true() -> bool {
    true
}
fn default_limiter_ceiling() -> f32 {
    -0.5
}

impl Default for MasterLimiterParams {
    fn default() -> Self {
        Self {
            enabled: true,
            ceiling_db: -0.5,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SceneStripSnapshot {
    pub volume_db: f32,
    pub gain_db: f32,
    #[serde(default)]
    pub pan: f32,
    #[serde(default)]
    pub phase_invert: bool,
    pub mute: bool,
    pub solo: bool,
    pub eq: FiveBandEqParams,
    #[serde(default)]
    pub dynamics: StripDynamicsParams,
    #[serde(default)]
    pub aux_sends: Vec<f32>,
    #[serde(default)]
    pub mute_groups: [bool; NUM_MUTE_GROUPS],
    #[serde(default)]
    pub dca_group: Option<u8>,
    #[serde(default)]
    pub output_delay_ms: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MixerScene {
    pub name: String,
    pub strips: Vec<SceneStripSnapshot>,
    #[serde(default = "default_aux_pre_fader")]
    pub aux_pre_fader: [bool; NUM_AUX_STRIPS],
    #[serde(default)]
    pub mute_groups_active: [bool; NUM_MUTE_GROUPS],
    #[serde(default)]
    pub dca_levels_db: [f32; NUM_DCA_GROUPS],
    #[serde(default)]
    pub dca_mutes: [bool; NUM_DCA_GROUPS],
    #[serde(default)]
    pub master_limiter: MasterLimiterParams,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StripState {
    pub index: usize,
    pub kind: StripKind,
    pub name: String,
    /// Hardware input selection (Input strips)
    #[serde(default)]
    pub input_route: InputSourceRoute,
    /// Hardware output / bus selection (Input direct out, Aux & Master)
    #[serde(default)]
    pub output_route: OutputTargetRoute,
    /// Rotary gain (-12 dB .. +24 dB). Unused on Master strip.
    pub gain_db: f32,
    /// Phase invert (Ø) on Input strips.
    #[serde(default)]
    pub phase_invert: bool,
    /// Stereo pan (-1.0 Left .. 0.0 Center .. +1.0 Right).
    #[serde(default)]
    pub pan: f32,
    /// Built-in HPF, Noise Gate, and Compressor parameters.
    #[serde(default)]
    pub dynamics: StripDynamicsParams,
    /// Mute Group memberships (MG1..MG4).
    #[serde(default)]
    pub mute_groups: [bool; NUM_MUTE_GROUPS],
    /// Optional DCA/VCA group assignment (0..3).
    #[serde(default)]
    pub dca_group: Option<u8>,
    /// Output alignment delay in ms (0..100 ms, Aux & Master strips).
    #[serde(default)]
    pub output_delay_ms: f32,
    /// Maximum 5 insert plugin slots (VST2 / VST3 / Apple AU).
    pub inserts: [InsertSlotState; MAX_INSERTS_PER_STRIP],
    /// 5-band rotary EQ.
    pub eq: FiveBandEqParams,
    /// 8 auxiliary sends (4 stereo pairs or 8 independent mono buses).
    #[serde(default)]
    pub aux_sends: Vec<f32>,
    /// Solo push button (On/Off). Absent on Master strip.
    pub solo: bool,
    /// Mute push button (On/Off).
    pub mute: bool,
    /// Volume fader in dB (-60 dB = -inf, up to +12 dB).
    pub volume_db: f32,
    /// MIDI channel mode: None = Off, Some(0) = Omni (1..16), Some(1..=16) = channel (Input strips only).
    #[serde(default)]
    pub midi_mode: Option<u8>,
    /// Assigned MIDI input device/port (Input strips only).
    #[serde(default)]
    pub midi_device: StripMidiDevice,
}

impl StripState {
    pub fn new(index: usize, kind: StripKind, name: String) -> Self {
        let input_route = if kind == StripKind::Input {
            if index % 2 == 0 {
                InputSourceRoute::StereoPair(index)
            } else {
                InputSourceRoute::Mono(index)
            }
        } else {
            InputSourceRoute::None
        };
        let output_route = match kind {
            StripKind::Input => OutputTargetRoute::MasterBus,
            StripKind::Aux => {
                let aux_i = index.saturating_sub(NUM_INPUT_STRIPS);
                if aux_i % 2 == 0 {
                    OutputTargetRoute::StereoPair(aux_i)
                } else {
                    OutputTargetRoute::Mono(aux_i)
                }
            }
            StripKind::Master => OutputTargetRoute::StereoPair(8),
        };
        Self {
            index,
            kind,
            name,
            input_route,
            output_route,
            gain_db: 0.0,
            phase_invert: false,
            pan: 0.0,
            dynamics: StripDynamicsParams::default(),
            mute_groups: [false; NUM_MUTE_GROUPS],
            dca_group: None,
            output_delay_ms: 0.0,
            inserts: std::array::from_fn(|_| InsertSlotState::default()),
            eq: FiveBandEqParams::default(),
            aux_sends: vec![0.0; NUM_AUX_STRIPS],
            solo: false,
            mute: false,
            volume_db: 0.0,
            midi_mode: if kind == StripKind::Input { Some(0) } else { None },
            midi_device: if kind == StripKind::Input {
                StripMidiDevice::All
            } else {
                StripMidiDevice::None
            },
        }
    }

    pub fn normalize(&mut self, expected_index: usize) {
        self.index = expected_index;
        self.pan = self.pan.clamp(-1.0, 1.0);
        self.output_delay_ms = self.output_delay_ms.clamp(0.0, 100.0);
        self.dca_group = self.dca_group.filter(|&g| (g as usize) < NUM_DCA_GROUPS);
        if self.aux_sends.len() < NUM_AUX_STRIPS {
            self.aux_sends.resize(NUM_AUX_STRIPS, 0.0);
        } else if self.aux_sends.len() > NUM_AUX_STRIPS {
            self.aux_sends.truncate(NUM_AUX_STRIPS);
        }
        if self.kind != StripKind::Input {
            self.midi_mode = None;
            self.midi_device = StripMidiDevice::None;
            self.phase_invert = false;
        }
    }
}

fn default_player_gain() -> f32 {
    1.0
}

pub fn default_aux_pre_fader() -> [bool; NUM_AUX_STRIPS] {
    [true, true, true, true, false, false, false, false]
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MixerSetFile {
    pub version: u32,
    #[serde(default = "default_input_pairs")]
    pub input_pair_stereo: [bool; MAX_INPUT_PAIRS],
    #[serde(default = "default_aux_pairs")]
    pub aux_pair_stereo: [bool; MAX_AUX_PAIRS],
    #[serde(default = "default_aux_pre_fader")]
    pub aux_pre_fader: [bool; NUM_AUX_STRIPS],
    #[serde(default)]
    pub mute_groups_active: [bool; NUM_MUTE_GROUPS],
    #[serde(default)]
    pub dca_levels_db: [f32; NUM_DCA_GROUPS],
    #[serde(default)]
    pub dca_mutes: [bool; NUM_DCA_GROUPS],
    #[serde(default)]
    pub scenes: Vec<MixerScene>,
    #[serde(default)]
    pub master_limiter: MasterLimiterParams,
    #[serde(default = "default_input_order")]
    pub input_order: Vec<usize>,
    pub strips: Vec<StripState>,
    #[serde(default)]
    pub selected_device: Option<String>,
    #[serde(default)]
    pub buffer_frames: Option<u32>,
    #[serde(default)]
    pub player_file_path: Option<String>,
    #[serde(default)]
    pub player_loop: bool,
    #[serde(default = "default_player_gain")]
    pub player_gain: f32,
    #[serde(default)]
    pub player_target: Option<usize>,
}

fn default_input_pairs() -> [bool; MAX_INPUT_PAIRS] {
    [true; MAX_INPUT_PAIRS]
}

fn default_aux_pairs() -> [bool; MAX_AUX_PAIRS] {
    [true; MAX_AUX_PAIRS]
}

pub fn default_input_order() -> Vec<usize> {
    (0..NUM_INPUT_STRIPS).collect()
}

pub fn normalize_input_order(raw: &[usize]) -> Vec<usize> {
    let mut out = Vec::with_capacity(NUM_INPUT_STRIPS);
    for &idx in raw {
        if idx < NUM_INPUT_STRIPS && !out.contains(&idx) {
            out.push(idx);
        }
    }
    for idx in 0..NUM_INPUT_STRIPS {
        if !out.contains(&idx) {
            out.push(idx);
        }
    }
    out
}

#[derive(Debug, Clone, Copy, Default)]
pub struct MidiMessage {
    pub port_id: u8,
    pub bytes: [u8; 3],
    pub len: u8,
}

impl MidiMessage {
    #[inline]
    pub fn channel(&self) -> Option<u8> {
        if self.len > 0 && self.bytes[0] >= 0x80 && self.bytes[0] < 0xF0 {
            Some((self.bytes[0] & 0x0F) + 1)
        } else {
            None
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct MeterFrame {
    pub peak_l: f32,
    pub peak_r: f32,
    pub rms_l: f32,
    pub rms_r: f32,
    pub clip: bool,
    pub gate_closed: bool,
    pub comp_gr_db: f32,
}

#[derive(Debug, Clone, Copy)]
pub struct RtaFrame {
    pub bands_db: [f32; RTA_BANDS],
}

impl Default for RtaFrame {
    fn default() -> Self {
        Self {
            bands_db: [-90.0; RTA_BANDS],
        }
    }
}

#[derive(Debug, Clone, Copy, Default)]
pub struct PlayerProgress {
    pub playing: bool,
    pub pos_secs: f32,
    pub duration_secs: f32,
}

pub enum MixerCommand {
    SetGain { strip: usize, gain_db: f32 },
    SetPhaseInvert { strip: usize, inverted: bool },
    SetPan { strip: usize, pan: f32 },
    SetDynamics { strip: usize, dynamics: StripDynamicsParams },
    SetStripMuteGroups { strip: usize, mute_groups: [bool; NUM_MUTE_GROUPS] },
    SetStripDcaGroup { strip: usize, dca_group: Option<u8> },
    SetOutputDelayMs { strip: usize, delay_ms: f32 },
    SetAuxPreFader { aux_idx: usize, pre_fader: bool },
    SetMuteGroupActive { group: usize, active: bool },
    SetDcaLevel { dca: usize, level_db: f32 },
    SetDcaMute { dca: usize, mute: bool },
    SetMasterLimiter { params: MasterLimiterParams },
    SetVolume { strip: usize, volume_db: f32 },
    SetMute { strip: usize, mute: bool },
    SetSolo { strip: usize, solo: bool },
    SetEq { strip: usize, eq: FiveBandEqParams },
    SetAuxSend { strip: usize, aux_idx: usize, level: f32 },
    SetInputPairStereo { pair: usize, stereo: bool },
    SetAuxPairStereo { pair: usize, stereo: bool },
    SetInputRoute { strip: usize, route: InputSourceRoute },
    SetOutputRoute { strip: usize, route: OutputTargetRoute },
    SetStripMidiMode { strip: usize, mode: Option<u8> },
    SetStripMidiDevice { strip: usize, filter: MidiPortFilter },
    InstallInsert {
        strip: usize,
        slot: usize,
        plugin: Option<Box<dyn super::plugin_host::HostedPlugin>>,
    },
    BypassInsert { strip: usize, slot: usize, bypassed: bool },
    SetPluginParam { strip: usize, slot: usize, param_id: u32, value: f32 },
    LoadAudioTrack(Option<Arc<super::player::DecodedAudioTrack>>),
    PlayerPlay,
    PlayerPause,
    PlayerStop,
    PlayerSeek(f32),
    PlayerSetLoop(bool),
    PlayerSetGain(f32),
    PlayerSetTarget(Option<usize>),
}
