use super::dsp::{
    db_to_linear, BallisticMeter, FiveBandEqProcessor, SafetyLimiter, SpectrumAnalyzer,
    StereoDelayLine, StripDynamicsProcessor,
};
use super::player::DecodedAudioTrack;
use super::plugin_host::{HostedPlugin, StripInsertRack};
use super::state::{
    default_aux_pre_fader, InputSourceRoute, MeterFrame, MidiMessage, MidiPortFilter, MixerCommand,
    OutputTargetRoute, PlayerProgress, RtaFrame, StripKind, StripState, MAX_AUX_PAIRS,
    MAX_INPUT_PAIRS, MAX_INSERTS_PER_STRIP, NUM_AUX_STRIPS, NUM_DCA_GROUPS, NUM_INPUT_STRIPS,
    NUM_MUTE_GROUPS, TOTAL_STRIPS,
};
use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{BufferSize, SampleRate, Stream, StreamConfig};
use ringbuf::traits::{Consumer, Producer, Split};
use ringbuf::HeapRb;
use std::f32::consts::FRAC_PI_2;
use std::fs::File;
use std::io::{BufWriter, Seek, SeekFrom, Write};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

const MAX_AUDIO_FRAMES: usize = 4096;

pub struct LiveRecorderHandle {
    flag: Arc<AtomicBool>,
    join: Option<JoinHandle<Result<(u64, ringbuf::HeapCons<f32>), String>>>,
    pub path: PathBuf,
}

impl LiveRecorderHandle {
    pub fn stop(mut self) -> Result<(u64, Option<ringbuf::HeapCons<f32>>), String> {
        self.flag.store(false, Ordering::Release);
        if let Some(j) = self.join.take() {
            match j.join() {
                Ok(Ok((frames, rx))) => Ok((frames, Some(rx))),
                Ok(Err(e)) => Err(e),
                Err(_) => Err("Recorder thread panicked".to_string()),
            }
        } else {
            Ok((0, None))
        }
    }
}

pub struct AudioEngineHandle {
    pub command_tx: ringbuf::HeapProd<MixerCommand>,
    pub midi_tx: Option<ringbuf::HeapProd<MidiMessage>>,
    pub meter_rx: ringbuf::HeapCons<[MeterFrame; TOTAL_STRIPS]>,
    pub rta_rx: ringbuf::HeapCons<RtaFrame>,
    pub player_rx: ringbuf::HeapCons<PlayerProgress>,
    pub retired_plugin_rx: ringbuf::HeapCons<Box<dyn HostedPlugin>>,
    pub retired_track_rx: ringbuf::HeapCons<Arc<DecodedAudioTrack>>,
    rec_flag: Arc<AtomicBool>,
    rec_rx: Option<ringbuf::HeapCons<f32>>,
    pub device_name: String,
    pub sample_rate: u32,
    pub buffer_frames: u32,
    pub in_channels: usize,
    pub out_channels: usize,
    _input_stream: Option<Stream>,
    _output_stream: Option<Stream>,
}

impl AudioEngineHandle {
    /// Start writing the live stereo Master bus to a 16-bit PCM WAV file on a background thread.
    pub fn start_recording(&mut self, path: PathBuf) -> Result<LiveRecorderHandle, String> {
        let Some(mut rx) = self.rec_rx.take() else {
            return Err("Recorder is already active".to_string());
        };
        let file = File::create(&path).map_err(|e| format!("Cannot create WAV file: {e}"))?;
        let mut writer = BufWriter::new(file);
        write_wav_header(&mut writer, self.sample_rate, 0)
            .map_err(|e| format!("Failed writing WAV header: {e}"))?;

        let flag = Arc::clone(&self.rec_flag);
        // Drain stale samples before arming
        while rx.try_pop().is_some() {}
        flag.store(true, Ordering::Release);

        let sr = self.sample_rate;
        let thread_flag = Arc::clone(&flag);
        let rec_path = path.clone();

        let join = std::thread::spawn(move || -> Result<(u64, ringbuf::HeapCons<f32>), String> {
            let mut frames_written: u64 = 0;
            let mut batch = [0.0_f32; 2048];
            let mut pcm_bytes = Vec::with_capacity(4096);

            let mut drain_once = |rx: &mut ringbuf::HeapCons<f32>,
                              writer: &mut BufWriter<File>,
                              pcm: &mut Vec<u8>|
             -> Result<u64, String> {
                let n = rx.pop_slice(&mut batch);
                let even = n - (n % 2);
                if even == 0 {
                    return Ok(0);
                }
                pcm.clear();
                for &s in &batch[..even] {
                    let clamped = s.clamp(-1.0, 1.0);
                    let i16_val = (clamped * 32767.0).round() as i16;
                    pcm.extend_from_slice(&i16_val.to_le_bytes());
                }
                writer
                    .write_all(pcm)
                    .map_err(|e| format!("WAV write error: {e}"))?;
                Ok((even / 2) as u64)
            };

            while thread_flag.load(Ordering::Acquire) {
                let w = drain_once(&mut rx, &mut writer, &mut pcm_bytes)?;
                frames_written += w;
                if w == 0 {
                    std::thread::sleep(Duration::from_millis(8));
                }
            }
            // Final flush of remaining samples
            loop {
                let w = drain_once(&mut rx, &mut writer, &mut pcm_bytes)?;
                frames_written += w;
                if w == 0 {
                    break;
                }
            }
            let data_bytes = (frames_written * 4).min(u32::MAX as u64) as u32;
            writer
                .flush()
                .map_err(|e| format!("WAV flush error: {e}"))?;
            writer
                .seek(SeekFrom::Start(0))
                .map_err(|e| format!("WAV seek error: {e}"))?;
            write_wav_header(&mut writer, sr, data_bytes)
                .map_err(|e| format!("WAV header finalize error: {e}"))?;
            writer
                .flush()
                .map_err(|e| format!("WAV final flush error: {e}"))?;
            Ok((frames_written, rx))
        });

        Ok(LiveRecorderHandle {
            flag,
            join: Some(join),
            path: rec_path,
        })
    }

    pub fn restore_recorder_rx(&mut self, rx: Option<ringbuf::HeapCons<f32>>) {
        if rx.is_some() {
            self.rec_rx = rx;
        }
    }

    #[allow(dead_code)]
    pub fn is_recording(&self) -> bool {
        self.rec_flag.load(Ordering::Acquire)
    }
}

fn write_wav_header(
    w: &mut (impl Write + Seek),
    sample_rate: u32,
    data_bytes: u32,
) -> std::io::Result<()> {
    let channels: u16 = 2;
    let bits: u16 = 16;
    let block_align: u16 = channels * (bits / 8);
    let byte_rate: u32 = sample_rate * u32::from(block_align);
    w.write_all(b"RIFF")?;
    w.write_all(&(36_u32.saturating_add(data_bytes)).to_le_bytes())?;
    w.write_all(b"WAVE")?;
    w.write_all(b"fmt ")?;
    w.write_all(&16_u32.to_le_bytes())?;
    w.write_all(&1_u16.to_le_bytes())?; // PCM
    w.write_all(&channels.to_le_bytes())?;
    w.write_all(&sample_rate.to_le_bytes())?;
    w.write_all(&byte_rate.to_le_bytes())?;
    w.write_all(&block_align.to_le_bytes())?;
    w.write_all(&bits.to_le_bytes())?;
    w.write_all(b"data")?;
    w.write_all(&data_bytes.to_le_bytes())?;
    Ok(())
}

struct StripDspRuntime {
    kind: StripKind,
    input_route: InputSourceRoute,
    output_route: OutputTargetRoute,
    gain_db: f32,
    phase_invert: bool,
    pan: f32,
    dynamics: StripDynamicsProcessor,
    mute_groups: [bool; NUM_MUTE_GROUPS],
    dca_group: Option<u8>,
    delay: StereoDelayLine,
    volume_db: f32,
    mute: bool,
    solo: bool,
    midi_mode: Option<u8>,
    midi_port_filter: MidiPortFilter,
    aux_sends: [f32; NUM_AUX_STRIPS],
    eq: FiveBandEqProcessor,
    inserts: StripInsertRack,
    meter: BallisticMeter,
}

impl StripDspRuntime {
    fn new(index: usize, kind: StripKind, out_channels: usize, sample_rate: f32) -> Self {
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
            StripKind::Master => {
                if out_channels >= 10 {
                    OutputTargetRoute::StereoPair(8)
                } else {
                    OutputTargetRoute::StereoPair(0)
                }
            }
        };
        Self {
            kind,
            input_route,
            output_route,
            gain_db: 0.0,
            phase_invert: false,
            pan: 0.0,
            dynamics: StripDynamicsProcessor::default(),
            mute_groups: [false; NUM_MUTE_GROUPS],
            dca_group: None,
            delay: StereoDelayLine::new(sample_rate),
            volume_db: 0.0,
            mute: false,
            solo: false,
            midi_mode: if kind == StripKind::Input { Some(0) } else { None },
            midi_port_filter: if kind == StripKind::Input {
                MidiPortFilter::All
            } else {
                MidiPortFilter::None
            },
            aux_sends: [0.0; NUM_AUX_STRIPS],
            eq: FiveBandEqProcessor::default(),
            inserts: StripInsertRack::default(),
            meter: BallisticMeter::default(),
        }
    }
}

#[inline]
fn equal_power_pan(pan: f32) -> (f32, f32) {
    let norm = (pan.clamp(-1.0, 1.0) + 1.0) * 0.5;
    let angle = norm * FRAC_PI_2;
    (angle.cos() * 1.4142135, angle.sin() * 1.4142135)
}

struct PlayerRuntime {
    track: Option<Arc<DecodedAudioTrack>>,
    pos_frames: f64,
    playing: bool,
    looping: bool,
    gain: f32,
    target: Option<usize>,
}

impl Default for PlayerRuntime {
    fn default() -> Self {
        Self {
            track: None,
            pos_frames: 0.0,
            playing: false,
            looping: false,
            gain: 1.0,
            target: None,
        }
    }
}

impl PlayerRuntime {
    fn render(&mut self, out_l: &mut [f32], out_r: &mut [f32], engine_sr: f32) -> PlayerProgress {
        out_l.fill(0.0);
        out_r.fill(0.0);
        let Some(track) = self.track.as_ref() else {
            self.playing = false;
            return PlayerProgress::default();
        };
        let len = track.left.len();
        if len == 0 || track.sample_rate == 0 {
            self.playing = false;
            return PlayerProgress::default();
        }
        let duration_secs = len as f32 / track.sample_rate as f32;
        if self.playing {
            let step = f64::from(track.sample_rate) / f64::from(engine_sr.max(1.0));
            let gain = self.gain;
            for i in 0..out_l.len() {
                let idx = self.pos_frames.floor() as usize;
                if idx >= len {
                    if self.looping {
                        self.pos_frames = 0.0;
                    } else {
                        self.playing = false;
                        self.pos_frames = 0.0;
                        break;
                    }
                }
                let i0 = (self.pos_frames.floor() as usize).min(len - 1);
                let i1 = (i0 + 1).min(len - 1);
                let frac = (self.pos_frames - i0 as f64) as f32;
                let sl = track.left[i0] + (track.left[i1] - track.left[i0]) * frac;
                let sr = track.right[i0] + (track.right[i1] - track.right[i0]) * frac;
                out_l[i] = sl * gain;
                out_r[i] = sr * gain;
                self.pos_frames += step;
            }
        }
        let pos_secs =
            ((self.pos_frames as f32) / track.sample_rate as f32).clamp(0.0, duration_secs);
        PlayerProgress {
            playing: self.playing,
            pos_secs,
            duration_secs,
        }
    }
}

#[inline]
fn filter_midi_for_strip(
    port_filter: MidiPortFilter,
    mode: Option<u8>,
    src: &[MidiMessage],
    dst: &mut [MidiMessage; 128],
) -> usize {
    if port_filter == MidiPortFilter::None {
        return 0;
    }
    let Some(target) = mode else {
        return 0;
    };
    let mut n = 0;
    for &m in src {
        let port_ok = match port_filter {
            MidiPortFilter::All => true,
            MidiPortFilter::None => false,
            MidiPortFilter::PortIndex(id) => m.port_id == id,
        };
        if !port_ok {
            continue;
        }
        if target == 0 || m.channel() == Some(target) {
            dst[n] = m;
            n += 1;
            if n == 128 {
                break;
            }
        }
    }
    n
}

#[inline]
fn mix_to_hardware(
    route: OutputTargetRoute,
    bus_l: &[f32],
    bus_r: &[f32],
    out: &mut [f32],
    frames: usize,
    out_channels: usize,
) {
    match route {
        OutputTargetRoute::None | OutputTargetRoute::MasterBus => {}
        OutputTargetRoute::Mono(ch) => {
            if ch < out_channels {
                for f in 0..frames {
                    out[f * out_channels + ch] += 0.5 * (bus_l[f] + bus_r[f]);
                }
            }
        }
        OutputTargetRoute::StereoPair(ch) => {
            if ch < out_channels {
                for f in 0..frames {
                    let base = f * out_channels;
                    out[base + ch] += bus_l[f];
                    if ch + 1 < out_channels {
                        out[base + ch + 1] += bus_r[f];
                    }
                }
            }
        }
    }
}

pub fn list_audio_devices() -> Vec<String> {
    let host = cpal::default_host();
    host.output_devices()
        .map(|devs| devs.filter_map(|d| d.name().ok()).collect())
        .unwrap_or_default()
}

pub fn start_audio_engine(
    preferred_device: Option<&str>,
    preferred_buffer_frames: Option<u32>,
) -> Result<AudioEngineHandle, String> {
    let host = cpal::default_host();

    let output_device = host
        .output_devices()
        .ok()
        .and_then(|mut devs| {
            devs.find(|d| {
                let name = d.name().unwrap_or_default();
                if let Some(pref) = preferred_device {
                    name.contains(pref)
                } else {
                    name.contains("UMC1820")
                }
            })
        })
        .or_else(|| host.default_output_device())
        .ok_or_else(|| "No CoreAudio/ALSA output device detected".to_string())?;

    let input_device = host
        .input_devices()
        .ok()
        .and_then(|mut devs| {
            devs.find(|d| {
                let name = d.name().unwrap_or_default();
                if let Some(pref) = preferred_device {
                    name.contains(pref)
                } else {
                    name.contains("UMC1820")
                }
            })
        })
        .or_else(|| host.default_input_device());

    let device_name = output_device
        .name()
        .unwrap_or_else(|_| "Audio Device".into());
    let supported_out = output_device
        .default_output_config()
        .map_err(|e| format!("Invalid output configuration: {e}"))?;

    let sample_rate = supported_out.sample_rate().0;
    let out_channels = supported_out.channels() as usize;
    let buffer_frames = preferred_buffer_frames.unwrap_or(128).clamp(64, 2048);

    let (cmd_tx, cmd_rx) = HeapRb::<MixerCommand>::new(1024).split();
    let (midi_tx, midi_rx) = HeapRb::<MidiMessage>::new(512).split();
    let (meter_tx, meter_rx) = HeapRb::<[MeterFrame; TOTAL_STRIPS]>::new(16).split();
    let (rta_tx, rta_rx) = HeapRb::<RtaFrame>::new(8).split();
    let (player_tx, player_rx) = HeapRb::<PlayerProgress>::new(16).split();
    let (retired_tx, retired_plugin_rx) = HeapRb::<Box<dyn HostedPlugin>>::new(32).split();
    let (retired_track_tx, retired_track_rx) = HeapRb::<Arc<DecodedAudioTrack>>::new(8).split();
    let (rec_tx, rec_rx) = HeapRb::<f32>::new((sample_rate as usize) * 8).split();
    let rec_flag = Arc::new(AtomicBool::new(false));
    let (mut audio_in_tx, mut audio_in_rx) = HeapRb::<f32>::new(sample_rate as usize * 16).split();

    let mut input_stream = None;
    let mut in_channels = 0_usize;

    if let Some(in_dev) = input_device {
        if let Ok(in_cfg) = in_dev.default_input_config() {
            in_channels = in_cfg.channels() as usize;
            let fixed_cfg = StreamConfig {
                channels: in_cfg.channels(),
                sample_rate: SampleRate(sample_rate),
                buffer_size: BufferSize::Fixed(buffer_frames),
            };
            let default_cfg = StreamConfig {
                channels: in_cfg.channels(),
                sample_rate: SampleRate(sample_rate),
                buffer_size: BufferSize::Default,
            };
            let in_stream_res = in_dev
                .build_input_stream(
                    &fixed_cfg,
                    move |data: &[f32], _| {
                        let _ = audio_in_tx.push_slice(data);
                    },
                    |err| eprintln!("CoreAudio/ALSA input stream error: {err}"),
                    None,
                )
                .or_else(|_| {
                    let (mut tx2, rx2) =
                        HeapRb::<f32>::new(sample_rate as usize * in_channels.max(18)).split();
                    audio_in_rx = rx2;
                    in_dev.build_input_stream(
                        &default_cfg,
                        move |data: &[f32], _| {
                            let _ = tx2.push_slice(data);
                        },
                        |err| eprintln!("CoreAudio/ALSA input stream error: {err}"),
                        None,
                    )
                });
            if let Ok(stream) = in_stream_res {
                let _ = stream.play();
                input_stream = Some(stream);
            }
        }
    }

    let sr_init = sample_rate as f32;
    let runtimes: Vec<StripDspRuntime> = (0..TOTAL_STRIPS)
        .map(|i| {
            if i < NUM_INPUT_STRIPS {
                StripDspRuntime::new(i, StripKind::Input, out_channels, sr_init)
            } else if i < NUM_INPUT_STRIPS + NUM_AUX_STRIPS {
                StripDspRuntime::new(i, StripKind::Aux, out_channels, sr_init)
            } else {
                StripDspRuntime::new(i, StripKind::Master, out_channels, sr_init)
            }
        })
        .collect();

    struct OutputCallbackState {
        sr_f32: f32,
        in_channels: usize,
        out_channels: usize,
        cmd_rx: ringbuf::HeapCons<MixerCommand>,
        midi_rx: ringbuf::HeapCons<MidiMessage>,
        meter_tx: ringbuf::HeapProd<[MeterFrame; TOTAL_STRIPS]>,
        rta_tx: ringbuf::HeapProd<RtaFrame>,
        rec_flag: Arc<AtomicBool>,
        rec_tx: ringbuf::HeapProd<f32>,
        player_tx: ringbuf::HeapProd<PlayerProgress>,
        retired_tx: ringbuf::HeapProd<Box<dyn HostedPlugin>>,
        retired_track_tx: ringbuf::HeapProd<Arc<DecodedAudioTrack>>,
        audio_in_rx: ringbuf::HeapCons<f32>,
        runtimes: Vec<StripDspRuntime>,
        input_pair_stereo: [bool; MAX_INPUT_PAIRS],
        aux_pair_stereo: [bool; MAX_AUX_PAIRS],
        aux_pre_fader: [bool; NUM_AUX_STRIPS],
        mute_groups_active: [bool; NUM_MUTE_GROUPS],
        dca_levels_db: [f32; NUM_DCA_GROUPS],
        dca_mutes: [bool; NUM_DCA_GROUPS],
        master_limiter: SafetyLimiter,
        rta: SpectrumAnalyzer,
        player: PlayerRuntime,
        scratch_in: Vec<f32>,
        block_l: Vec<f32>,
        block_r: Vec<f32>,
        pre_l: Vec<f32>,
        pre_r: Vec<f32>,
        player_l: Vec<f32>,
        player_r: Vec<f32>,
        aux_bus_l: Vec<Vec<f32>>,
        aux_bus_r: Vec<Vec<f32>>,
        master_l: Vec<f32>,
        master_r: Vec<f32>,
        direct_hw_out: Vec<f32>,
    }

    let cb_state = OutputCallbackState {
        sr_f32: sr_init,
        in_channels,
        out_channels,
        cmd_rx,
        midi_rx,
        meter_tx,
        rta_tx,
        rec_flag: Arc::clone(&rec_flag),
        rec_tx,
        player_tx,
        retired_tx,
        retired_track_tx,
        audio_in_rx,
        runtimes,
        input_pair_stereo: [true; MAX_INPUT_PAIRS],
        aux_pair_stereo: [true; MAX_AUX_PAIRS],
        aux_pre_fader: default_aux_pre_fader(),
        mute_groups_active: [false; NUM_MUTE_GROUPS],
        dca_levels_db: [0.0; NUM_DCA_GROUPS],
        dca_mutes: [false; NUM_DCA_GROUPS],
        master_limiter: SafetyLimiter::default(),
        rta: SpectrumAnalyzer::new(sr_init),
        player: PlayerRuntime::default(),
        scratch_in: vec![0.0_f32; MAX_AUDIO_FRAMES * in_channels.max(18)],
        block_l: vec![0.0_f32; MAX_AUDIO_FRAMES],
        block_r: vec![0.0_f32; MAX_AUDIO_FRAMES],
        pre_l: vec![0.0_f32; MAX_AUDIO_FRAMES],
        pre_r: vec![0.0_f32; MAX_AUDIO_FRAMES],
        player_l: vec![0.0_f32; MAX_AUDIO_FRAMES],
        player_r: vec![0.0_f32; MAX_AUDIO_FRAMES],
        aux_bus_l: (0..NUM_AUX_STRIPS)
            .map(|_| vec![0.0_f32; MAX_AUDIO_FRAMES])
            .collect(),
        aux_bus_r: (0..NUM_AUX_STRIPS)
            .map(|_| vec![0.0_f32; MAX_AUDIO_FRAMES])
            .collect(),
        master_l: vec![0.0_f32; MAX_AUDIO_FRAMES],
        master_r: vec![0.0_f32; MAX_AUDIO_FRAMES],
        direct_hw_out: vec![0.0_f32; MAX_AUDIO_FRAMES * out_channels.max(16)],
    };

    let shared_cb = Arc::new(Mutex::new(Some(cb_state)));

    let make_callback = |holder: Arc<Mutex<Option<OutputCallbackState>>>| {
        let mut local_state: Option<OutputCallbackState> = None;
        move |out: &mut [f32], _: &cpal::OutputCallbackInfo| {
            if local_state.is_none() {
                if let Ok(mut guard) = holder.try_lock() {
                    local_state = guard.take();
                }
            }
            let Some(st) = local_state.as_mut() else {
                out.fill(0.0);
                return;
            };
            let sr_f32 = st.sr_f32;
            let in_channels = st.in_channels;
            let out_channels = st.out_channels;

            // 1. Drain UI commands without blocking
            while let Some(cmd) = st.cmd_rx.try_pop() {
                match cmd {
                    MixerCommand::SetGain { strip, gain_db } => {
                        if strip < TOTAL_STRIPS && st.runtimes[strip].kind == StripKind::Input {
                            st.runtimes[strip].gain_db = gain_db;
                        }
                    }
                    MixerCommand::SetPhaseInvert { strip, inverted } => {
                        if strip < NUM_INPUT_STRIPS {
                            st.runtimes[strip].phase_invert = inverted;
                        }
                    }
                    MixerCommand::SetPan { strip, pan } => {
                        if strip < TOTAL_STRIPS && st.runtimes[strip].kind != StripKind::Master {
                            st.runtimes[strip].pan = pan.clamp(-1.0, 1.0);
                        }
                    }
                    MixerCommand::SetDynamics { strip, dynamics } => {
                        if strip < TOTAL_STRIPS {
                            st.runtimes[strip].dynamics.update(sr_f32, dynamics);
                        }
                    }
                    MixerCommand::SetStripMuteGroups { strip, mute_groups } => {
                        if strip < TOTAL_STRIPS && st.runtimes[strip].kind != StripKind::Master {
                            st.runtimes[strip].mute_groups = mute_groups;
                        }
                    }
                    MixerCommand::SetStripDcaGroup { strip, dca_group } => {
                        if strip < TOTAL_STRIPS && st.runtimes[strip].kind != StripKind::Master {
                            st.runtimes[strip].dca_group =
                                dca_group.filter(|&g| (g as usize) < NUM_DCA_GROUPS);
                        }
                    }
                    MixerCommand::SetOutputDelayMs { strip, delay_ms } => {
                        if strip < TOTAL_STRIPS && st.runtimes[strip].kind != StripKind::Input {
                            st.runtimes[strip].delay.set_delay_ms(sr_f32, delay_ms);
                        }
                    }
                    MixerCommand::SetAuxPreFader { aux_idx, pre_fader } => {
                        if aux_idx < NUM_AUX_STRIPS {
                            st.aux_pre_fader[aux_idx] = pre_fader;
                        }
                    }
                    MixerCommand::SetMuteGroupActive { group, active } => {
                        if group < NUM_MUTE_GROUPS {
                            st.mute_groups_active[group] = active;
                        }
                    }
                    MixerCommand::SetDcaLevel { dca, level_db } => {
                        if dca < NUM_DCA_GROUPS {
                            st.dca_levels_db[dca] = level_db.clamp(-60.0, 12.0);
                        }
                    }
                    MixerCommand::SetDcaMute { dca, mute } => {
                        if dca < NUM_DCA_GROUPS {
                            st.dca_mutes[dca] = mute;
                        }
                    }
                    MixerCommand::SetMasterLimiter { params } => {
                        st.master_limiter.update(sr_f32, params);
                    }
                    MixerCommand::SetVolume { strip, volume_db } => {
                        if strip < TOTAL_STRIPS {
                            st.runtimes[strip].volume_db = volume_db;
                        }
                    }
                    MixerCommand::SetMute { strip, mute } => {
                        if strip < TOTAL_STRIPS {
                            st.runtimes[strip].mute = mute;
                        }
                    }
                    MixerCommand::SetSolo { strip, solo } => {
                        if strip < TOTAL_STRIPS && st.runtimes[strip].kind != StripKind::Master {
                            st.runtimes[strip].solo = solo;
                        }
                    }
                    MixerCommand::SetEq { strip, eq } => {
                        if strip < TOTAL_STRIPS {
                            st.runtimes[strip].eq.update(sr_f32, eq);
                        }
                    }
                    MixerCommand::SetAuxSend {
                        strip,
                        aux_idx,
                        level,
                    } => {
                        if strip < TOTAL_STRIPS
                            && st.runtimes[strip].kind != StripKind::Master
                            && aux_idx < NUM_AUX_STRIPS
                        {
                            st.runtimes[strip].aux_sends[aux_idx] = level;
                        }
                    }
                    MixerCommand::SetInputPairStereo { pair, stereo } => {
                        if pair < MAX_INPUT_PAIRS {
                            st.input_pair_stereo[pair] = stereo;
                        }
                    }
                    MixerCommand::SetAuxPairStereo { pair, stereo } => {
                        if pair < MAX_AUX_PAIRS {
                            st.aux_pair_stereo[pair] = stereo;
                        }
                    }
                    MixerCommand::SetInputRoute { strip, route } => {
                        if strip < NUM_INPUT_STRIPS {
                            st.runtimes[strip].input_route = route;
                        }
                    }
                    MixerCommand::SetOutputRoute { strip, route } => {
                        if strip < TOTAL_STRIPS {
                            st.runtimes[strip].output_route = route;
                        }
                    }
                    MixerCommand::SetStripMidiMode { strip, mode } => {
                        if strip < NUM_INPUT_STRIPS {
                            st.runtimes[strip].midi_mode = mode;
                        }
                    }
                    MixerCommand::SetStripMidiDevice { strip, filter } => {
                        if strip < NUM_INPUT_STRIPS {
                            st.runtimes[strip].midi_port_filter = filter;
                        }
                    }
                    MixerCommand::InstallInsert {
                        strip,
                        slot,
                        plugin,
                    } => {
                        if strip < TOTAL_STRIPS && slot < MAX_INSERTS_PER_STRIP {
                            let prev = std::mem::replace(
                                &mut st.runtimes[strip].inserts.slots[slot],
                                plugin,
                            );
                            if let Some(old_plugin) = prev {
                                let _ = st.retired_tx.try_push(old_plugin);
                            }
                        }
                    }
                    MixerCommand::BypassInsert {
                        strip,
                        slot,
                        bypassed,
                    } => {
                        if strip < TOTAL_STRIPS && slot < MAX_INSERTS_PER_STRIP {
                            st.runtimes[strip].inserts.set_bypass(slot, bypassed);
                        }
                    }
                    MixerCommand::SetPluginParam {
                        strip,
                        slot,
                        param_id,
                        value,
                    } => {
                        if strip < TOTAL_STRIPS && slot < MAX_INSERTS_PER_STRIP {
                            st.runtimes[strip]
                                .inserts
                                .set_parameter(slot, param_id, value);
                        }
                    }
                    MixerCommand::LoadAudioTrack(new_track) => {
                        st.player.playing = false;
                        st.player.pos_frames = 0.0;
                        if let Some(old) = std::mem::replace(&mut st.player.track, new_track) {
                            let _ = st.retired_track_tx.try_push(old);
                        }
                    }
                    MixerCommand::PlayerPlay => {
                        if st.player.track.is_some() {
                            st.player.playing = true;
                        }
                    }
                    MixerCommand::PlayerPause => {
                        st.player.playing = false;
                    }
                    MixerCommand::PlayerStop => {
                        st.player.playing = false;
                        st.player.pos_frames = 0.0;
                    }
                    MixerCommand::PlayerSeek(secs) => {
                        if let Some(track) = st.player.track.as_ref() {
                            let max_f = track.left.len().saturating_sub(1) as f64;
                            st.player.pos_frames =
                                (f64::from(secs.max(0.0)) * f64::from(track.sample_rate))
                                    .min(max_f);
                        }
                    }
                    MixerCommand::PlayerSetLoop(looping) => {
                        st.player.looping = looping;
                    }
                    MixerCommand::PlayerSetGain(gain) => {
                        st.player.gain = gain.clamp(0.0, 2.0);
                    }
                    MixerCommand::PlayerSetTarget(target) => {
                        st.player.target = target.filter(|&i| i < NUM_INPUT_STRIPS);
                    }
                }
            }

            let mut midi_buf = [MidiMessage::default(); 128];
            let mut midi_count = 0_usize;
            while midi_count < midi_buf.len() {
                if let Some(m) = st.midi_rx.try_pop() {
                    midi_buf[midi_count] = m;
                    midi_count += 1;
                } else {
                    break;
                }
            }
            let mut strip_midi = [MidiMessage::default(); 128];

            let frames = (out.len() / out_channels.max(1)).min(MAX_AUDIO_FRAMES);
            if in_channels > 0 {
                let needed_in = frames * in_channels;
                st.scratch_in[..needed_in].fill(0.0);
                let _ = st.audio_in_rx.pop_slice(&mut st.scratch_in[..needed_in]);
            }

            for b in 0..NUM_AUX_STRIPS {
                st.aux_bus_l[b][..frames].fill(0.0);
                st.aux_bus_r[b][..frames].fill(0.0);
            }
            st.master_l[..frames].fill(0.0);
            st.master_r[..frames].fill(0.0);
            st.direct_hw_out[..frames * out_channels].fill(0.0);

            // MP3/WAV player render
            let progress = st
                .player
                .render(&mut st.player_l[..frames], &mut st.player_r[..frames], sr_f32);
            let _ = st.player_tx.try_push(progress);
            if st.player.target.is_none() {
                for f in 0..frames {
                    st.master_l[f] += st.player_l[f];
                    st.master_r[f] += st.player_r[f];
                }
            }

            // Detect active Solo across active Input & Aux strips
            let mut any_solo = false;
            for p in 0..MAX_INPUT_PAIRS {
                let base = p * 2;
                if st.runtimes[base].solo
                    || (!st.input_pair_stereo[p] && st.runtimes[base + 1].solo)
                {
                    any_solo = true;
                    break;
                }
            }
            if !any_solo {
                for p in 0..MAX_AUX_PAIRS {
                    let base = NUM_INPUT_STRIPS + p * 2;
                    if st.runtimes[base].solo
                        || (!st.aux_pair_stereo[p] && st.runtimes[base + 1].solo)
                    {
                        any_solo = true;
                        break;
                    }
                }
            }
            let mut meters = [MeterFrame::default(); TOTAL_STRIPS];

            // 2. Input strips (8 stereo pairs or up to 16 split mono)
            for p in 0..MAX_INPUT_PAIRS {
                let sub_count = if st.input_pair_stereo[p] { 1 } else { 2 };
                for sub in 0..sub_count {
                    let ch = p * 2 + sub;
                    let rt = &mut st.runtimes[ch];
                    let trim = db_to_linear(rt.gain_db) * if rt.phase_invert { -1.0 } else { 1.0 };
                    let (pan_l, pan_r) = equal_power_pan(rt.pan);
                    let add_player = st.player.target == Some(ch);

                    for f in 0..frames {
                        let (mut in_l, mut in_r) = match rt.input_route {
                            InputSourceRoute::None => (0.0, 0.0),
                            InputSourceRoute::Mono(hw_ch) => {
                                if hw_ch < in_channels {
                                    let s = st.scratch_in[f * in_channels + hw_ch];
                                    (s, s)
                                } else {
                                    (0.0, 0.0)
                                }
                            }
                            InputSourceRoute::StereoPair(hw_ch) => {
                                if hw_ch < in_channels {
                                    let l = st.scratch_in[f * in_channels + hw_ch];
                                    let r = if hw_ch + 1 < in_channels {
                                        st.scratch_in[f * in_channels + hw_ch + 1]
                                    } else {
                                        l
                                    };
                                    (l, r)
                                } else {
                                    (0.0, 0.0)
                                }
                            }
                        };
                        if add_player {
                            in_l += st.player_l[f];
                            in_r += st.player_r[f];
                        }
                        let (dl, dr) = rt.dynamics.process_stereo(in_l * trim, in_r * trim);
                        st.block_l[f] = dl;
                        st.block_r[f] = dr;
                    }

                    let n_midi = filter_midi_for_strip(
                        rt.midi_port_filter,
                        rt.midi_mode,
                        &midi_buf[..midi_count],
                        &mut strip_midi,
                    );
                    rt.inserts.process_with_midi(
                        &mut st.block_l[..frames],
                        &mut st.block_r[..frames],
                        &strip_midi[..n_midi],
                    );

                    let mg_muted = rt
                        .mute_groups
                        .iter()
                        .enumerate()
                        .any(|(g, &assigned)| assigned && st.mute_groups_active[g]);
                    let eff_mute = rt.mute || mg_muted;
                    let audible = if any_solo {
                        rt.solo && !eff_mute
                    } else {
                        !eff_mute
                    };
                    let dca_gain = match rt.dca_group {
                        Some(g) if (g as usize) < NUM_DCA_GROUPS => {
                            let gi = g as usize;
                            if st.dca_mutes[gi] {
                                0.0
                            } else {
                                db_to_linear(st.dca_levels_db[gi])
                            }
                        }
                        _ => 1.0,
                    };
                    let pre_gain = if audible { 1.0 } else { 0.0 };
                    let post_gain = if audible {
                        db_to_linear(rt.volume_db) * dca_gain
                    } else {
                        0.0
                    };

                    for f in 0..frames {
                        let (el, er) = rt.eq.process(st.block_l[f], st.block_r[f]);
                        let pl = el * pan_l * pre_gain;
                        let pr = er * pan_r * pre_gain;
                        if st.input_pair_stereo[p] {
                            st.pre_l[f] = pl;
                            st.pre_r[f] = pr;
                            st.block_l[f] = el * pan_l * post_gain;
                            st.block_r[f] = er * pan_r * post_gain;
                        } else {
                            let pm = 0.5 * (pl + pr);
                            st.pre_l[f] = pm;
                            st.pre_r[f] = pm;
                            let post_m = 0.5 * (el * pan_l + er * pan_r) * post_gain;
                            st.block_l[f] = post_m;
                            st.block_r[f] = post_m;
                        }

                        if rt.output_route == OutputTargetRoute::MasterBus {
                            st.master_l[f] += st.block_l[f];
                            st.master_r[f] += st.block_r[f];
                        }

                        for ap in 0..MAX_AUX_PAIRS {
                            let a_l = ap * 2;
                            let a_r = ap * 2 + 1;
                            if st.aux_pair_stereo[ap] {
                                let send = rt.aux_sends[a_l];
                                let (sl, sr) = if st.aux_pre_fader[a_l] {
                                    (st.pre_l[f], st.pre_r[f])
                                } else {
                                    (st.block_l[f], st.block_r[f])
                                };
                                st.aux_bus_l[a_l][f] += sl * send;
                                st.aux_bus_r[a_l][f] += sr * send;
                            } else {
                                let pre_m = 0.5 * (st.pre_l[f] + st.pre_r[f]);
                                let post_m = 0.5 * (st.block_l[f] + st.block_r[f]);
                                let src_l = if st.aux_pre_fader[a_l] { pre_m } else { post_m };
                                let src_r = if st.aux_pre_fader[a_r] { pre_m } else { post_m };
                                let s_l = src_l * rt.aux_sends[a_l];
                                let s_r = src_r * rt.aux_sends[a_r];
                                st.aux_bus_l[a_l][f] += s_l;
                                st.aux_bus_r[a_l][f] += s_l;
                                st.aux_bus_l[a_r][f] += s_r;
                                st.aux_bus_r[a_r][f] += s_r;
                            }
                        }
                    }

                    mix_to_hardware(
                        rt.output_route,
                        &st.block_l,
                        &st.block_r,
                        &mut st.direct_hw_out,
                        frames,
                        out_channels,
                    );

                    meters[ch] = rt.meter.push_block(
                        &st.block_l[..frames],
                        &st.block_r[..frames],
                        sr_f32,
                        rt.dynamics.gate_closed,
                        rt.dynamics.comp_gr_db,
                    );
                }
            }

            // 3. Aux buses (stereo linked or split mono, with pan, dynamics, DCA/MG & alignment delay)
            for p in 0..MAX_AUX_PAIRS {
                let sub_count = if st.aux_pair_stereo[p] { 1 } else { 2 };
                for sub in 0..sub_count {
                    let aux_i = p * 2 + sub;
                    let idx = NUM_INPUT_STRIPS + aux_i;
                    let rt = &mut st.runtimes[idx];
                    let (pan_l, pan_r) = equal_power_pan(rt.pan);
                    for f in 0..frames {
                        let (dl, dr) = rt
                            .dynamics
                            .process_stereo(st.aux_bus_l[aux_i][f], st.aux_bus_r[aux_i][f]);
                        st.block_l[f] = dl;
                        st.block_r[f] = dr;
                    }

                    rt.inserts.process_with_midi(
                        &mut st.block_l[..frames],
                        &mut st.block_r[..frames],
                        &[],
                    );

                    let mg_muted = rt
                        .mute_groups
                        .iter()
                        .enumerate()
                        .any(|(g, &assigned)| assigned && st.mute_groups_active[g]);
                    let eff_mute = rt.mute || mg_muted;
                    let audible = if any_solo {
                        rt.solo && !eff_mute
                    } else {
                        !eff_mute
                    };
                    let dca_gain = match rt.dca_group {
                        Some(g) if (g as usize) < NUM_DCA_GROUPS => {
                            let gi = g as usize;
                            if st.dca_mutes[gi] {
                                0.0
                            } else {
                                db_to_linear(st.dca_levels_db[gi])
                            }
                        }
                        _ => 1.0,
                    };
                    let fader = if audible {
                        db_to_linear(rt.volume_db) * dca_gain
                    } else {
                        0.0
                    };

                    for f in 0..frames {
                        let (el, er) = rt.eq.process(st.block_l[f], st.block_r[f]);
                        let (dl, dr) = rt
                            .delay
                            .process_stereo(el * pan_l * fader, er * pan_r * fader);
                        if st.aux_pair_stereo[p] {
                            st.aux_bus_l[aux_i][f] = dl;
                            st.aux_bus_r[aux_i][f] = dr;
                        } else {
                            let mono = 0.5 * (dl + dr);
                            st.aux_bus_l[aux_i][f] = mono;
                            st.aux_bus_r[aux_i][f] = mono;
                        }
                        if rt.output_route == OutputTargetRoute::MasterBus {
                            st.master_l[f] += st.aux_bus_l[aux_i][f];
                            st.master_r[f] += st.aux_bus_r[aux_i][f];
                        }
                    }

                    meters[idx] = rt.meter.push_block(
                        &st.aux_bus_l[aux_i][..frames],
                        &st.aux_bus_r[aux_i][..frames],
                        sr_f32,
                        rt.dynamics.gate_closed,
                        rt.dynamics.comp_gr_db,
                    );
                }
            }

            // 4. Master strip (NO Gain, NO Solo, NO MIDI — includes Dynamics, Alignment Delay, Safety Limiter, RTA & Live WAV tap)
            let master_idx = NUM_INPUT_STRIPS + NUM_AUX_STRIPS;
            {
                let rt = &mut st.runtimes[master_idx];
                for f in 0..frames {
                    let (dl, dr) = rt.dynamics.process_stereo(st.master_l[f], st.master_r[f]);
                    st.master_l[f] = dl;
                    st.master_r[f] = dr;
                }
                rt.inserts.process_with_midi(
                    &mut st.master_l[..frames],
                    &mut st.master_r[..frames],
                    &[],
                );
                let fader = if !rt.mute {
                    db_to_linear(rt.volume_db)
                } else {
                    0.0
                };

                for f in 0..frames {
                    let (el, er) = rt.eq.process(st.master_l[f], st.master_r[f]);
                    let (dl, dr) = rt.delay.process_stereo(el * fader, er * fader);
                    let (ll, lr) = st.master_limiter.process_stereo(dl, dr);
                    st.master_l[f] = ll;
                    st.master_r[f] = lr;
                }

                meters[master_idx] = rt.meter.push_block(
                    &st.master_l[..frames],
                    &st.master_r[..frames],
                    sr_f32,
                    rt.dynamics.gate_closed,
                    st.master_limiter.gr_db,
                );

                if let Some(rta_frame) = st.rta.push_block(&st.master_l[..frames], &st.master_r[..frames]) {
                    let _ = st.rta_tx.try_push(rta_frame);
                }

                if st.rec_flag.load(Ordering::Acquire) {
                    for f in 0..frames {
                        let _ = st.rec_tx.try_push(st.master_l[f]);
                        let _ = st.rec_tx.try_push(st.master_r[f]);
                    }
                }
            }

            // 5. Output routing to physical interface channels
            out[..frames * out_channels].copy_from_slice(&st.direct_hw_out[..frames * out_channels]);
            for p in 0..MAX_AUX_PAIRS {
                let sub_count = if st.aux_pair_stereo[p] { 1 } else { 2 };
                for sub in 0..sub_count {
                    let aux_i = p * 2 + sub;
                    let idx = NUM_INPUT_STRIPS + aux_i;
                    mix_to_hardware(
                        st.runtimes[idx].output_route,
                        &st.aux_bus_l[aux_i],
                        &st.aux_bus_r[aux_i],
                        out,
                        frames,
                        out_channels,
                    );
                }
            }
            mix_to_hardware(
                st.runtimes[master_idx].output_route,
                &st.master_l,
                &st.master_r,
                out,
                frames,
                out_channels,
            );

            let _ = st.meter_tx.try_push(meters);
        }
    };

    let fixed_out_cfg = StreamConfig {
        channels: out_channels as u16,
        sample_rate: SampleRate(sample_rate),
        buffer_size: BufferSize::Fixed(buffer_frames),
    };
    let default_out_cfg = StreamConfig {
        channels: out_channels as u16,
        sample_rate: SampleRate(sample_rate),
        buffer_size: BufferSize::Default,
    };

    let output_stream = output_device
        .build_output_stream(
            &fixed_out_cfg,
            make_callback(Arc::clone(&shared_cb)),
            |err| eprintln!("CoreAudio/ALSA output stream error: {err}"),
            None,
        )
        .or_else(|_| {
            output_device.build_output_stream(
                &default_out_cfg,
                make_callback(Arc::clone(&shared_cb)),
                |err| eprintln!("CoreAudio/ALSA output stream error: {err}"),
                None,
            )
        })
        .map_err(|e| format!("Failed to open output stream: {e}"))?;

    output_stream
        .play()
        .map_err(|e| format!("Failed to start output stream: {e}"))?;

    Ok(AudioEngineHandle {
        command_tx: cmd_tx,
        midi_tx: Some(midi_tx),
        meter_rx,
        rta_rx,
        player_rx,
        retired_plugin_rx,
        retired_track_rx,
        rec_flag,
        rec_rx: Some(rec_rx),
        device_name,
        sample_rate,
        buffer_frames,
        in_channels,
        out_channels,
        _input_stream: input_stream,
        _output_stream: Some(output_stream),
    })
}

pub fn default_mixer_strips() -> Vec<StripState> {
    let mut strips = Vec::with_capacity(TOTAL_STRIPS);
    for i in 0..NUM_INPUT_STRIPS {
        let p = i / 2;
        let label = if i % 2 == 0 {
            format!("IN {}/{}", p * 2 + 1, p * 2 + 2)
        } else {
            format!("IN {}", i + 1)
        };
        strips.push(StripState::new(i, StripKind::Input, label));
    }
    let aux_names = [
        "AUX 1/2", "AUX 2", "AUX 3/4", "AUX 4", "AUX 5/6", "AUX 6", "AUX 7/8", "AUX 8",
    ];
    for (idx, label) in aux_names.iter().enumerate() {
        strips.push(StripState::new(
            NUM_INPUT_STRIPS + idx,
            StripKind::Aux,
            (*label).to_string(),
        ));
    }
    strips.push(StripState::new(
        NUM_INPUT_STRIPS + NUM_AUX_STRIPS,
        StripKind::Master,
        "MASTER".to_string(),
    ));
    strips
}
