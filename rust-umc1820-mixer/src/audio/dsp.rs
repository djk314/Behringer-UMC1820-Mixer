use super::state::{
    FiveBandEqParams, MasterLimiterParams, MeterFrame, RtaFrame, StripDynamicsParams, RTA_BANDS,
};
use std::f32::consts::PI;

#[inline]
pub fn db_to_linear(db: f32) -> f32 {
    if db <= -59.5 {
        0.0
    } else {
        10.0_f32.powf(db / 20.0)
    }
}

#[inline]
pub fn linear_to_db(lin: f32) -> f32 {
    if lin <= 1e-5 {
        -60.0
    } else {
        (20.0 * lin.log10()).clamp(-60.0, 12.0)
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1_l: f32,
    z2_l: f32,
    z1_r: f32,
    z2_r: f32,
}

impl Default for Biquad {
    fn default() -> Self {
        Self {
            b0: 1.0,
            b1: 0.0,
            b2: 0.0,
            a1: 0.0,
            a2: 0.0,
            z1_l: 0.0,
            z2_l: 0.0,
            z1_r: 0.0,
            z2_r: 0.0,
        }
    }
}

impl Biquad {
    pub fn set_high_pass(&mut self, sample_rate: f32, freq: f32, q: f32) {
        let omega = 2.0 * PI * (freq / sample_rate).clamp(0.0004, 0.45);
        let cos_w = omega.cos();
        let alpha = omega.sin() / (2.0 * q.max(0.1));
        let a0 = 1.0 + alpha;

        self.b0 = ((1.0 + cos_w) * 0.5) / a0;
        self.b1 = (-(1.0 + cos_w)) / a0;
        self.b2 = ((1.0 + cos_w) * 0.5) / a0;
        self.a1 = (-2.0 * cos_w) / a0;
        self.a2 = (1.0 - alpha) / a0;
    }

    pub fn set_peaking(&mut self, sample_rate: f32, freq: f32, q: f32, gain_db: f32) {
        let a = 10.0_f32.powf(gain_db / 40.0);
        let omega = 2.0 * PI * (freq / sample_rate).clamp(0.001, 0.45);
        let alpha = omega.sin() / (2.0 * q.max(0.1));
        let cos_w = omega.cos();

        let b0 = 1.0 + alpha * a;
        let b1 = -2.0 * cos_w;
        let b2 = 1.0 - alpha * a;
        let a0 = 1.0 + alpha / a;
        let a1 = -2.0 * cos_w;
        let a2 = 1.0 - alpha / a;

        self.b0 = b0 / a0;
        self.b1 = b1 / a0;
        self.b2 = b2 / a0;
        self.a1 = a1 / a0;
        self.a2 = a2 / a0;
    }

    pub fn set_low_shelf(&mut self, sample_rate: f32, freq: f32, gain_db: f32) {
        let a = 10.0_f32.powf(gain_db / 40.0);
        let omega = 2.0 * PI * (freq / sample_rate).clamp(0.001, 0.45);
        let cos_w = omega.cos();
        let sin_w = omega.sin();
        let beta = (a.sqrt()) * sin_w * 1.4142135; // S = 1.0

        let a0 = (a + 1.0) + (a - 1.0) * cos_w + beta;
        self.b0 = (a * ((a + 1.0) - (a - 1.0) * cos_w + beta)) / a0;
        self.b1 = (2.0 * a * ((a - 1.0) - (a + 1.0) * cos_w)) / a0;
        self.b2 = (a * ((a + 1.0) - (a - 1.0) * cos_w - beta)) / a0;
        self.a1 = (-2.0 * ((a - 1.0) + (a + 1.0) * cos_w)) / a0;
        self.a2 = ((a + 1.0) + (a - 1.0) * cos_w - beta) / a0;
    }

    pub fn set_high_shelf(&mut self, sample_rate: f32, freq: f32, gain_db: f32) {
        let a = 10.0_f32.powf(gain_db / 40.0);
        let omega = 2.0 * PI * (freq / sample_rate).clamp(0.001, 0.45);
        let cos_w = omega.cos();
        let sin_w = omega.sin();
        let beta = (a.sqrt()) * sin_w * 1.4142135;

        let a0 = (a + 1.0) - (a - 1.0) * cos_w + beta;
        self.b0 = (a * ((a + 1.0) + (a - 1.0) * cos_w + beta)) / a0;
        self.b1 = (-2.0 * a * ((a - 1.0) + (a + 1.0) * cos_w)) / a0;
        self.b2 = (a * ((a + 1.0) + (a - 1.0) * cos_w - beta)) / a0;
        self.a1 = (2.0 * ((a - 1.0) - (a + 1.0) * cos_w)) / a0;
        self.a2 = ((a + 1.0) - (a - 1.0) * cos_w - beta) / a0;
    }

    #[inline]
    pub fn process_stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        let out_l = self.b0 * l + self.z1_l;
        self.z1_l = self.b1 * l - self.a1 * out_l + self.z2_l;
        self.z2_l = self.b2 * l - self.a2 * out_l;

        let out_r = self.b0 * r + self.z1_r;
        self.z1_r = self.b1 * r - self.a1 * out_r + self.z2_r;
        self.z2_r = self.b2 * r - self.a2 * out_r;

        (out_l, out_r)
    }
}

#[derive(Debug, Clone, Default)]
pub struct FiveBandEqProcessor {
    low: Biquad,
    low_mid: Biquad,
    mid: Biquad,
    high_mid: Biquad,
    high: Biquad,
    bypassed: bool,
}

impl FiveBandEqProcessor {
    pub fn update(&mut self, sample_rate: f32, params: FiveBandEqParams) {
        self.bypassed = params.bypassed;
        self.low.set_low_shelf(sample_rate, 80.0, params.low_db);
        self.low_mid.set_peaking(sample_rate, 400.0, 1.0, params.low_mid_db);
        self.mid.set_peaking(sample_rate, 1000.0, 1.0, params.mid_db);
        self.high_mid.set_peaking(sample_rate, 2500.0, 1.0, params.high_mid_db);
        self.high.set_high_shelf(sample_rate, 10_000.0, params.high_db);
    }

    #[inline]
    pub fn process(&mut self, mut l: f32, mut r: f32) -> (f32, f32) {
        if self.bypassed {
            return (l, r);
        }
        (l, r) = self.low.process_stereo(l, r);
        (l, r) = self.low_mid.process_stereo(l, r);
        (l, r) = self.mid.process_stereo(l, r);
        (l, r) = self.high_mid.process_stereo(l, r);
        self.high.process_stereo(l, r)
    }
}

/// Zero-allocation per-strip HPF + Noise Gate + Compressor processor.
#[derive(Debug, Clone)]
pub struct StripDynamicsProcessor {
    hpf: Biquad,
    hpf_enabled: bool,
    gate_enabled: bool,
    gate_thresh_lin: f32,
    gate_release_coeff: f32,
    gate_gain: f32,
    pub gate_closed: bool,
    comp_enabled: bool,
    comp_thresh_db: f32,
    comp_ratio: f32,
    comp_attack_coeff: f32,
    comp_release_coeff: f32,
    comp_makeup_lin: f32,
    comp_env: f32,
    pub comp_gr_db: f32,
}

impl Default for StripDynamicsProcessor {
    fn default() -> Self {
        Self {
            hpf: Biquad::default(),
            hpf_enabled: false,
            gate_enabled: false,
            gate_thresh_lin: db_to_linear(-45.0),
            gate_release_coeff: 0.999,
            gate_gain: 1.0,
            gate_closed: false,
            comp_enabled: false,
            comp_thresh_db: -18.0,
            comp_ratio: 3.0,
            comp_attack_coeff: 0.99,
            comp_release_coeff: 0.999,
            comp_makeup_lin: 1.0,
            comp_env: 0.0,
            comp_gr_db: 0.0,
        }
    }
}

impl StripDynamicsProcessor {
    pub fn update(&mut self, sample_rate: f32, params: StripDynamicsParams) {
        let sr = sample_rate.max(8000.0);
        self.hpf_enabled = params.hpf_enabled;
        self.hpf
            .set_high_pass(sr, params.hpf_freq_hz.clamp(20.0, 400.0), 0.707);

        self.gate_enabled = params.gate_enabled;
        self.gate_thresh_lin = db_to_linear(params.gate_threshold_db.clamp(-72.0, 0.0));
        let g_rel_s = (params.gate_release_ms.clamp(10.0, 500.0)) * 0.001;
        self.gate_release_coeff = (-1.0 / (g_rel_s * sr)).exp();

        self.comp_enabled = params.comp_enabled;
        self.comp_thresh_db = params.comp_threshold_db.clamp(-48.0, 0.0);
        self.comp_ratio = params.comp_ratio.clamp(1.0, 12.0);
        let atk_s = (params.comp_attack_ms.clamp(1.0, 100.0)) * 0.001;
        let rel_s = (params.comp_release_ms.clamp(20.0, 600.0)) * 0.001;
        self.comp_attack_coeff = (-1.0 / (atk_s * sr)).exp();
        self.comp_release_coeff = (-1.0 / (rel_s * sr)).exp();
        self.comp_makeup_lin = db_to_linear(params.comp_makeup_db.clamp(0.0, 18.0));
    }

    #[inline]
    pub fn process_stereo(&mut self, mut l: f32, mut r: f32) -> (f32, f32) {
        if self.hpf_enabled {
            (l, r) = self.hpf.process_stereo(l, r);
        }

        let detector = l.abs().max(r.abs());

        if self.gate_enabled {
            if detector >= self.gate_thresh_lin {
                self.gate_gain += 0.25 * (1.0 - self.gate_gain);
                self.gate_closed = false;
            } else {
                self.gate_gain *= self.gate_release_coeff;
                self.gate_closed = self.gate_gain < 0.25;
            }
            l *= self.gate_gain;
            r *= self.gate_gain;
        } else {
            self.gate_gain = 1.0;
            self.gate_closed = false;
        }

        if self.comp_enabled {
            let coeff = if detector > self.comp_env {
                self.comp_attack_coeff
            } else {
                self.comp_release_coeff
            };
            self.comp_env = coeff * self.comp_env + (1.0 - coeff) * detector;
            let env_db = if self.comp_env > 1e-6 {
                20.0 * self.comp_env.log10()
            } else {
                -120.0
            };
            let gr_db = if env_db > self.comp_thresh_db && self.comp_ratio > 1.0 {
                -(env_db - self.comp_thresh_db) * (1.0 - 1.0 / self.comp_ratio)
            } else {
                0.0
            };
            self.comp_gr_db = gr_db;
            let g = 10.0_f32.powf(gr_db / 20.0) * self.comp_makeup_lin;
            l *= g;
            r *= g;
        } else {
            self.comp_gr_db = 0.0;
        }

        (l, r)
    }
}

/// Pre-allocated stereo alignment delay line (0..100 ms), zero allocation in callback.
#[derive(Debug, Clone)]
pub struct StereoDelayLine {
    buf_l: Vec<f32>,
    buf_r: Vec<f32>,
    write_pos: usize,
    delay_samples: usize,
}

impl StereoDelayLine {
    pub fn new(sample_rate: f32) -> Self {
        let cap = ((sample_rate.max(8000.0) * 0.105).ceil() as usize).max(64);
        Self {
            buf_l: vec![0.0; cap],
            buf_r: vec![0.0; cap],
            write_pos: 0,
            delay_samples: 0,
        }
    }

    pub fn set_delay_ms(&mut self, sample_rate: f32, ms: f32) {
        let max_d = self.buf_l.len().saturating_sub(1);
        let d = ((ms.clamp(0.0, 100.0) * 0.001) * sample_rate.max(8000.0)).round() as usize;
        self.delay_samples = d.min(max_d);
    }

    #[inline]
    pub fn process_stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        if self.delay_samples == 0 || self.buf_l.is_empty() {
            return (l, r);
        }
        let len = self.buf_l.len();
        self.buf_l[self.write_pos] = l;
        self.buf_r[self.write_pos] = r;
        let read_pos = (self.write_pos + len - self.delay_samples) % len;
        let out_l = self.buf_l[read_pos];
        let out_r = self.buf_r[read_pos];
        self.write_pos = (self.write_pos + 1) % len;
        (out_l, out_r)
    }
}

/// Fast zero-allocation brickwall safety limiter for Master bus protection.
#[derive(Debug, Clone, Copy)]
pub struct SafetyLimiter {
    enabled: bool,
    ceiling_lin: f32,
    gain: f32,
    release_coeff: f32,
    pub gr_db: f32,
}

impl Default for SafetyLimiter {
    fn default() -> Self {
        Self {
            enabled: true,
            ceiling_lin: db_to_linear(-0.5),
            gain: 1.0,
            release_coeff: 0.999,
            gr_db: 0.0,
        }
    }
}

impl SafetyLimiter {
    pub fn update(&mut self, sample_rate: f32, params: MasterLimiterParams) {
        self.enabled = params.enabled;
        self.ceiling_lin = db_to_linear(params.ceiling_db.clamp(-12.0, 0.0)).max(0.05);
        self.release_coeff = (-1.0 / (0.08 * sample_rate.max(8000.0))).exp();
    }

    #[inline]
    pub fn process_stereo(&mut self, l: f32, r: f32) -> (f32, f32) {
        if !self.enabled {
            self.gain = 1.0;
            self.gr_db = 0.0;
            return (l, r);
        }
        let peak = l.abs().max(r.abs());
        let target_gain = if peak > self.ceiling_lin {
            self.ceiling_lin / peak
        } else {
            1.0
        };
        if target_gain < self.gain {
            self.gain = target_gain;
        } else {
            self.gain = self.release_coeff * self.gain + (1.0 - self.release_coeff) * target_gain;
        }
        self.gr_db = if self.gain < 0.999 {
            (20.0 * self.gain.log10()).min(0.0)
        } else {
            0.0
        };
        let out_l = (l * self.gain).clamp(-self.ceiling_lin, self.ceiling_lin);
        let out_r = (r * self.gain).clamp(-self.ceiling_lin, self.ceiling_lin);
        (out_l, out_r)
    }
}

/// Lightweight 32-band log-spaced Goertzel RTA spectrum analyzer (zero allocation).
#[derive(Debug, Clone)]
pub struct SpectrumAnalyzer {
    buf: [f32; 256],
    pos: usize,
    coeffs: [f32; RTA_BANDS],
    smoothed_db: [f32; RTA_BANDS],
}

impl SpectrumAnalyzer {
    pub fn new(sample_rate: f32) -> Self {
        let sr = sample_rate.max(8000.0);
        let min_log = 31.5_f32.log10();
        let max_log = 16_000.0_f32.log10();
        let mut coeffs = [0.0_f32; RTA_BANDS];
        for (i, coeff) in coeffs.iter_mut().enumerate() {
            let t = i as f32 / (RTA_BANDS - 1) as f32;
            let freq = 10.0_f32.powf(min_log + t * (max_log - min_log));
            let omega = 2.0 * PI * (freq / sr).clamp(0.0005, 0.48);
            *coeff = 2.0 * omega.cos();
        }
        Self {
            buf: [0.0; 256],
            pos: 0,
            coeffs,
            smoothed_db: [-90.0; RTA_BANDS],
        }
    }

    pub fn push_block(&mut self, left: &[f32], right: &[f32]) -> Option<RtaFrame> {
        let mut ready = false;
        for (&l, &r) in left.iter().zip(right.iter()) {
            self.buf[self.pos] = 0.5 * (l + r);
            self.pos += 1;
            if self.pos >= self.buf.len() {
                self.pos = 0;
                ready = true;
            }
        }
        if !ready {
            return None;
        }
        let n = self.buf.len() as f32;
        for (i, &coeff) in self.coeffs.iter().enumerate() {
            let mut s1 = 0.0_f32;
            let mut s2 = 0.0_f32;
            for (k, &x) in self.buf.iter().enumerate() {
                let w = 0.5 * (1.0 - (2.0 * PI * k as f32 / n).cos());
                let s0 = x * w + coeff * s1 - s2;
                s2 = s1;
                s1 = s0;
            }
            let power = (s1 * s1 + s2 * s2 - coeff * s1 * s2).max(0.0);
            let mag = (power.sqrt() / (n * 0.25)).max(1e-5);
            let db = (20.0 * mag.log10()).clamp(-90.0, 0.0);
            self.smoothed_db[i] = if db > self.smoothed_db[i] {
                self.smoothed_db[i] + 0.55 * (db - self.smoothed_db[i])
            } else {
                self.smoothed_db[i] + 0.18 * (db - self.smoothed_db[i])
            };
        }
        Some(RtaFrame {
            bands_db: self.smoothed_db,
        })
    }
}

#[derive(Debug, Clone, Default)]
pub struct BallisticMeter {
    peak_l: f32,
    peak_r: f32,
    rms_sq_l: f32,
    rms_sq_r: f32,
    clip_hold: u32,
}

impl BallisticMeter {
    pub fn push_block(
        &mut self,
        left: &[f32],
        right: &[f32],
        sample_rate: f32,
        gate_closed: bool,
        comp_gr_db: f32,
    ) -> MeterFrame {
        let decay = (-1.0 / (0.3 * sample_rate)).exp();
        let rms_alpha = 1.0 - (-1.0 / (0.05 * sample_rate)).exp();

        for (&l, &r) in left.iter().zip(right.iter()) {
            let al = l.abs();
            let ar = r.abs();
            self.peak_l = if al > self.peak_l { al } else { self.peak_l * decay };
            self.peak_r = if ar > self.peak_r { ar } else { self.peak_r * decay };
            self.rms_sq_l += rms_alpha * (l * l - self.rms_sq_l);
            self.rms_sq_r += rms_alpha * (r * r - self.rms_sq_r);
            if al >= 0.99 || ar >= 0.99 {
                self.clip_hold = (sample_rate * 1.5) as u32;
            } else if self.clip_hold > 0 {
                self.clip_hold -= 1;
            }
        }

        MeterFrame {
            peak_l: linear_to_db(self.peak_l),
            peak_r: linear_to_db(self.peak_r),
            rms_l: linear_to_db(self.rms_sq_l.sqrt()),
            rms_r: linear_to_db(self.rms_sq_r.sqrt()),
            clip: self.clip_hold > 0,
            gate_closed,
            comp_gr_db,
        }
    }
}
