use egui::{Color32, Pos2, Rect, Response, Sense, Stroke, Ui, Vec2};
use std::f32::consts::PI;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum UiStyle {
    #[default]
    AnalogStudio,
    ClassicFlat,
}

impl UiStyle {
    pub const ALL: [UiStyle; 2] = [UiStyle::AnalogStudio, UiStyle::ClassicFlat];

    pub fn label(self) -> &'static str {
        match self {
            UiStyle::AnalogStudio => "Analog Studio (SSL / Harrison)",
            UiStyle::ClassicFlat => "Classic Flat",
        }
    }
}

fn ui_style_id() -> egui::Id {
    egui::Id::new("umc_ui_style")
}

pub fn set_ui_style(ctx: &egui::Context, style: UiStyle) {
    ctx.data_mut(|d| d.insert_temp(ui_style_id(), style));
}

pub fn current_ui_style(ctx: &egui::Context) -> UiStyle {
    ctx.data(|d| d.get_temp::<UiStyle>(ui_style_id()).unwrap_or_default())
}

pub fn rotary_knob(
    ui: &mut Ui,
    value: &mut f32,
    range: std::ops::RangeInclusive<f32>,
    default_val: f32,
    label: &str,
    unit: &str,
    accent: Color32,
    size: f32,
) -> Response {
    let label_h = (size * 0.48).clamp(11.0, 16.0);
    let pad_w = (size * 0.36).clamp(8.0, 14.0);
    let (rect, mut response) = ui.allocate_exact_size(
        Vec2::new(size + pad_w, size + label_h + 6.0),
        Sense::click_and_drag(),
    );

    if response.double_clicked() {
        *value = default_val;
        response.mark_changed();
    }
    if response.dragged() {
        let span = *range.end() - *range.start();
        let sensitivity = if ui.input(|i| i.modifiers.shift) {
            0.0015
        } else {
            0.005
        };
        *value = (*value - response.drag_delta().y * span * sensitivity)
            .clamp(*range.start(), *range.end());
        response.mark_changed();
    }

    if ui.is_rect_visible(rect) {
        let style = current_ui_style(ui.ctx());
        let painter = ui.painter();
        let center = Pos2::new(rect.center().x, rect.top() + size * 0.5 + 2.0);
        let radius = size * 0.42;
        let norm = ((*value - *range.start()) / (*range.end() - *range.start())).clamp(0.0, 1.0);
        let is_dark = ui.visuals().dark_mode;
        let start_angle = 0.75 * PI;
        let sweep = 1.5 * PI;
        let angle = start_angle + sweep * norm;

        let label_col = if is_dark {
            Color32::from_rgb(185, 194, 208)
        } else {
            Color32::from_rgb(45, 55, 72)
        };

        match style {
            UiStyle::ClassicFlat => {
                let arc_bg = if is_dark {
                    Color32::from_rgb(38, 45, 58)
                } else {
                    Color32::from_rgb(185, 194, 208)
                };
                let knob_fill = if is_dark {
                    Color32::from_rgb(24, 29, 40)
                } else {
                    Color32::from_rgb(56, 65, 82)
                };
                let knob_stroke = if is_dark {
                    Color32::from_rgb(56, 65, 82)
                } else {
                    Color32::from_rgb(110, 122, 142)
                };

                draw_arc(
                    painter,
                    center,
                    radius + 3.0,
                    start_angle,
                    start_angle + sweep,
                    Stroke::new(2.0_f32, arc_bg),
                );
                draw_arc(
                    painter,
                    center,
                    radius + 3.0,
                    start_angle,
                    angle,
                    Stroke::new(2.5_f32, accent),
                );

                painter.circle_filled(center, radius, knob_fill);
                painter.circle_stroke(center, radius, Stroke::new(1.0_f32, knob_stroke));

                let tip = Pos2::new(
                    center.x + angle.cos() * (radius - 2.0),
                    center.y + angle.sin() * (radius - 2.0),
                );
                let inner = Pos2::new(
                    center.x + angle.cos() * (radius * 0.35),
                    center.y + angle.sin() * (radius * 0.35),
                );
                painter.line_segment([inner, tip], Stroke::new(2.0_f32, Color32::WHITE));
            }
            UiStyle::AnalogStudio => {
                let tick_count = 10;
                let tick_base = if is_dark {
                    Color32::from_rgb(108, 118, 134)
                } else {
                    Color32::from_rgb(90, 102, 120)
                };
                let tick_major = if is_dark {
                    Color32::from_rgb(218, 224, 232)
                } else {
                    Color32::from_rgb(38, 46, 58)
                };
                for t_idx in 0..=tick_count {
                    let frac = t_idx as f32 / tick_count as f32;
                    let ta = start_angle + sweep * frac;
                    let is_major = t_idx == 0 || t_idx == tick_count / 2 || t_idx == tick_count;
                    let r_in = radius + 2.2;
                    let r_out = radius + if is_major { 5.4 } else { 4.2 };
                    let p0 = Pos2::new(center.x + ta.cos() * r_in, center.y + ta.sin() * r_in);
                    let p1 = Pos2::new(center.x + ta.cos() * r_out, center.y + ta.sin() * r_out);
                    painter.line_segment(
                        [p0, p1],
                        Stroke::new(
                            if is_major { 1.35 } else { 0.85 },
                            if is_major { tick_major } else { tick_base },
                        ),
                    );
                }

                // Subtle recessed LED collar arc
                let collar_bg = if is_dark {
                    Color32::from_rgb(18, 21, 27)
                } else {
                    Color32::from_rgb(156, 166, 182)
                };
                draw_arc(
                    painter,
                    center,
                    radius + 1.6,
                    start_angle,
                    start_angle + sweep,
                    Stroke::new(1.5_f32, collar_bg),
                );
                let glow_col =
                    Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 85);
                draw_arc(
                    painter,
                    center,
                    radius + 1.6,
                    start_angle,
                    angle,
                    Stroke::new(3.0_f32, glow_col),
                );
                draw_arc(
                    painter,
                    center,
                    radius + 1.6,
                    start_angle,
                    angle,
                    Stroke::new(1.5_f32, accent),
                );

                // Grounded cast shadow (top-left light source)
                let shadow_alpha = if is_dark { 155 } else { 78 };
                painter.circle_filled(
                    Pos2::new(center.x + 1.6, center.y + 2.2),
                    radius + 0.6,
                    Color32::from_rgba_unmultiplied(0, 0, 0, shadow_alpha),
                );

                // Outer metallic dark skirt
                let skirt_col = if is_dark {
                    Color32::from_rgb(20, 23, 29)
                } else {
                    Color32::from_rgb(48, 54, 66)
                };
                let skirt_rim = if is_dark {
                    Color32::from_rgb(84, 92, 108)
                } else {
                    Color32::from_rgb(112, 122, 138)
                };
                painter.circle_filled(center, radius, skirt_col);
                painter.circle_stroke(center, radius, Stroke::new(1.0_f32, skirt_rim));

                // Inner fluted cap layers for subtle 3D spherical shading
                let body_r = radius * 0.80;
                let cap_base = if is_dark {
                    Color32::from_rgb(42, 47, 56)
                } else {
                    Color32::from_rgb(66, 74, 88)
                };
                let cap_mid = if is_dark {
                    Color32::from_rgb(58, 64, 76)
                } else {
                    Color32::from_rgb(86, 95, 112)
                };
                let cap_hi = if is_dark {
                    Color32::from_rgb(88, 96, 112)
                } else {
                    Color32::from_rgb(122, 132, 150)
                };
                painter.circle_filled(center, body_r, cap_base);
                painter.circle_filled(
                    Pos2::new(center.x - body_r * 0.14, center.y - body_r * 0.14),
                    body_r * 0.84,
                    cap_mid,
                );
                painter.circle_filled(
                    Pos2::new(center.x - body_r * 0.24, center.y - body_r * 0.24),
                    body_r * 0.48,
                    cap_hi,
                );
                // Top-edge machined rim highlight
                painter.circle_stroke(
                    center,
                    body_r,
                    Stroke::new(
                        0.85_f32,
                        if response.dragged() {
                            accent
                        } else {
                            Color32::from_rgba_unmultiplied(255, 255, 255, 38)
                        },
                    ),
                );
                // Colored mini center cap dot (Harrison / SSL style)
                painter.circle_filled(
                    center,
                    (body_r * 0.22).max(1.8),
                    Color32::from_rgba_unmultiplied(accent.r(), accent.g(), accent.b(), 210),
                );

                // Crisp high-contrast engraved pointer notch
                let tip = Pos2::new(
                    center.x + angle.cos() * (radius - 1.2),
                    center.y + angle.sin() * (radius - 1.2),
                );
                let inner = Pos2::new(
                    center.x + angle.cos() * (body_r * 0.34),
                    center.y + angle.sin() * (body_r * 0.34),
                );
                painter.line_segment(
                    [inner, tip],
                    Stroke::new(2.2_f32, Color32::from_rgba_unmultiplied(0, 0, 0, 140)),
                );
                painter.line_segment(
                    [inner, tip],
                    Stroke::new(1.5_f32, Color32::from_rgb(248, 250, 252)),
                );
            }
        }

        let font_sz = (size * 0.34).clamp(8.0, 10.0);
        painter.text(
            Pos2::new(rect.center().x, rect.bottom() - 5.0),
            egui::Align2::CENTER_CENTER,
            format!("{label} {value:.0}{unit}"),
            egui::FontId::monospace(font_sz),
            label_col,
        );
    }

    response
}

fn draw_arc(
    painter: &egui::Painter,
    center: Pos2,
    radius: f32,
    start: f32,
    end: f32,
    stroke: Stroke,
) {
    let steps = 24;
    let pts: Vec<Pos2> = (0..=steps)
        .map(|i| {
            let t = i as f32 / steps as f32;
            let a = start + (end - start) * t;
            Pos2::new(center.x + a.cos() * radius, center.y + a.sin() * radius)
        })
        .collect();
    painter.add(egui::Shape::line(pts, stroke));
}

pub fn vertical_fader(ui: &mut Ui, value_db: &mut f32, height: f32) -> Response {
    let width = (height * 0.25).clamp(24.0, 34.0);
    let (rect, mut response) =
        ui.allocate_exact_size(Vec2::new(width, height), Sense::click_and_drag());
    let min_db = -60.0_f32;
    let max_db = 12.0_f32;

    if response.double_clicked() {
        *value_db = 0.0;
        response.mark_changed();
    }
    if response.dragged() {
        let norm = 1.0
            - ((ui
                .input(|i| i.pointer.interact_pos())
                .unwrap_or(rect.center())
                .y
                - rect.top())
                / rect.height())
            .clamp(0.0, 1.0);
        *value_db = min_db + norm * (max_db - min_db);
        response.mark_changed();
    }

    if ui.is_rect_visible(rect) {
        let style = current_ui_style(ui.ctx());
        let is_dark = ui.visuals().dark_mode;
        let painter = ui.painter();
        let track_x = rect.center().x;
        let norm = ((*value_db - min_db) / (max_db - min_db)).clamp(0.0, 1.0);
        let y = rect.bottom() - 10.0 - norm * (rect.height() - 20.0);
        let cap_w = (width - 6.0).max(18.0);

        match style {
            UiStyle::ClassicFlat => {
                painter.line_segment(
                    [
                        Pos2::new(track_x, rect.top() + 8.0),
                        Pos2::new(track_x, rect.bottom() - 8.0),
                    ],
                    Stroke::new(3.0_f32, Color32::from_rgb(15, 18, 25)),
                );

                let cap = Rect::from_center_size(Pos2::new(track_x, y), Vec2::new(cap_w, 14.0));
                painter.rect_filled(cap, 2.0, Color32::from_rgb(203, 213, 225));
                painter.line_segment(
                    [Pos2::new(cap.left() + 2.0, y), Pos2::new(cap.right() - 2.0, y)],
                    Stroke::new(1.5_f32, Color32::from_rgb(15, 23, 42)),
                );
            }
            UiStyle::AnalogStudio => {
                // Calibration tick marks on both sides (amber unity 0 dB line)
                let ticks = [12.0_f32, 6.0, 0.0, -6.0, -12.0, -24.0, -36.0, -48.0];
                for &tick_db in &ticks {
                    let tn = ((tick_db - min_db) / (max_db - min_db)).clamp(0.0, 1.0);
                    let ty = rect.bottom() - 10.0 - tn * (rect.height() - 20.0);
                    let is_unity = tick_db.abs() < 0.01;
                    let col = if is_unity {
                        Color32::from_rgb(245, 158, 11)
                    } else if is_dark {
                        Color32::from_rgb(98, 108, 126)
                    } else {
                        Color32::from_rgb(95, 108, 126)
                    };
                    let len = if is_unity { 6.5 } else { 4.5 };
                    let stroke = Stroke::new(if is_unity { 1.4 } else { 0.8 }, col);
                    painter.line_segment(
                        [Pos2::new(rect.left() + 1.0, ty), Pos2::new(rect.left() + 1.0 + len, ty)],
                        stroke,
                    );
                    painter.line_segment(
                        [Pos2::new(rect.right() - 1.0 - len, ty), Pos2::new(rect.right() - 1.0, ty)],
                        stroke,
                    );
                }

                // Recessed grooved track slot with metallic lip
                let slot_rect = Rect::from_center_size(
                    Pos2::new(track_x, rect.center().y),
                    Vec2::new(5.5, (rect.height() - 14.0).max(16.0)),
                );
                painter.rect_filled(slot_rect, 2.0, Color32::from_rgb(6, 7, 10));
                painter.rect_stroke(
                    slot_rect,
                    2.0,
                    Stroke::new(
                        0.9_f32,
                        if is_dark {
                            Color32::from_rgb(56, 62, 74)
                        } else {
                            Color32::from_rgb(138, 148, 164)
                        },
                    ),
                );
                // Inner center groove shadow
                painter.line_segment(
                    [
                        Pos2::new(track_x, slot_rect.top() + 2.0),
                        Pos2::new(track_x, slot_rect.bottom() - 2.0),
                    ],
                    Stroke::new(1.8_f32, Color32::from_rgb(2, 3, 5)),
                );

                // Sculpted 3D aluminum / SSL fader cap
                let cap_h = 20.0_f32;
                let cap = Rect::from_center_size(Pos2::new(track_x, y), Vec2::new(cap_w + 2.0, cap_h));
                // Cast shadow below cap
                painter.rect_filled(
                    cap.translate(Vec2::new(1.0, 2.8)),
                    2.5,
                    Color32::from_rgba_unmultiplied(0, 0, 0, if is_dark { 170 } else { 95 }),
                );
                // Base dark metallic side bevel
                painter.rect_filled(cap, 2.0, Color32::from_rgb(82, 90, 102));
                // Upper bright ridge (light from top)
                let top_half = Rect::from_min_max(
                    Pos2::new(cap.left() + 1.0, cap.top() + 1.0),
                    Pos2::new(cap.right() - 1.0, y - 0.5),
                );
                painter.rect_filled(top_half, 1.0, Color32::from_rgb(218, 224, 232));
                // Subtle concave mid sheen on upper slope
                let upper_glint = Rect::from_min_max(
                    Pos2::new(cap.left() + 1.5, cap.top() + 1.5),
                    Pos2::new(cap.right() - 1.5, cap.top() + 4.5),
                );
                painter.rect_filled(upper_glint, 0.5, Color32::from_rgb(244, 247, 250));
                // Lower shaded slope
                let bot_half = Rect::from_min_max(
                    Pos2::new(cap.left() + 1.0, y + 0.5),
                    Pos2::new(cap.right() - 1.0, cap.bottom() - 1.0),
                );
                painter.rect_filled(bot_half, 1.0, Color32::from_rgb(154, 163, 176));
                // Subtle grip grooves
                for offset in [-5.0_f32, -3.0, 3.0, 5.0] {
                    painter.line_segment(
                        [Pos2::new(cap.left() + 3.0, y + offset), Pos2::new(cap.right() - 3.0, y + offset)],
                        Stroke::new(0.7_f32, Color32::from_rgba_unmultiplied(15, 23, 42, 75)),
                    );
                }
                // Engraved high-contrast center index line
                painter.line_segment(
                    [Pos2::new(cap.left() + 1.5, y), Pos2::new(cap.right() - 1.5, y)],
                    Stroke::new(2.0_f32, Color32::from_rgb(15, 20, 28)),
                );
                // Crisp outer frame
                painter.rect_stroke(
                    cap,
                    2.0,
                    Stroke::new(
                        0.9_f32,
                        if response.dragged() {
                            Color32::from_rgb(245, 158, 11)
                        } else {
                            Color32::from_rgb(48, 54, 66)
                        },
                    ),
                );
            }
        }
    }

    response
}

pub fn vu_meter(
    ui: &mut Ui,
    peak_l: f32,
    peak_r: f32,
    rms_l: f32,
    rms_r: f32,
    clip: bool,
    height: f32,
) {
    let width = (height * 0.14).clamp(14.0, 18.0);
    let (rect, _) = ui.allocate_exact_size(Vec2::new(width, height), Sense::hover());
    if !ui.is_rect_visible(rect) {
        return;
    }
    let style = current_ui_style(ui.ctx());
    let painter = ui.painter();

    match style {
        UiStyle::ClassicFlat => {
            painter.rect_filled(rect, 2.0, Color32::from_rgb(8, 10, 15));

            let segments = 16;
            let seg_h = (rect.height() - 8.0) / segments as f32;
            let ch_w = ((width - 6.0) * 0.5).max(4.0);
            for (ch_idx, (&peak_db, &rms_db)) in
                [peak_l, peak_r].iter().zip([rms_l, rms_r].iter()).enumerate()
            {
                let peak_norm = ((peak_db + 60.0) / 60.0).clamp(0.0, 1.0);
                let rms_norm = ((rms_db + 60.0) / 60.0).clamp(0.0, 1.0);
                let peak_count = (peak_norm * segments as f32).round() as usize;
                let rms_count = (rms_norm * segments as f32).round() as usize;
                let x = rect.left() + 2.0 + ch_idx as f32 * (ch_w + 2.0);
                for s in 0..segments {
                    let y = rect.bottom() - 4.0 - (s as f32 + 1.0) * seg_h;
                    let seg_rect = Rect::from_min_size(
                        Pos2::new(x, y),
                        Vec2::new(ch_w, (seg_h - 1.5).max(2.0)),
                    );
                    let color = if s < rms_count {
                        if s >= 14 {
                            Color32::from_rgb(239, 68, 68)
                        } else if s >= 11 {
                            Color32::from_rgb(245, 158, 11)
                        } else {
                            Color32::from_rgb(16, 185, 129)
                        }
                    } else if s < peak_count {
                        Color32::from_rgb(56, 189, 248)
                    } else {
                        Color32::from_rgb(24, 29, 38)
                    };
                    painter.rect_filled(seg_rect, 1.0, color);
                }
            }
            if clip {
                let clip_rect = Rect::from_min_size(rect.min, Vec2::new(rect.width(), 4.0));
                painter.rect_filled(clip_rect, 1.0, Color32::from_rgb(239, 68, 68));
            }
        }
        UiStyle::AnalogStudio => {
            // Recessed smoked-glass meter bezel
            painter.rect_filled(rect, 2.5, Color32::from_rgb(5, 6, 9));
            painter.rect_stroke(rect, 2.5, Stroke::new(1.0_f32, Color32::from_rgb(46, 52, 64)));
            // Subtle inner dark top lip
            painter.line_segment(
                [Pos2::new(rect.left() + 1.5, rect.top() + 1.5), Pos2::new(rect.right() - 1.5, rect.top() + 1.5)],
                Stroke::new(1.0_f32, Color32::from_rgba_unmultiplied(0, 0, 0, 210)),
            );

            let segments = 18;
            let top_pad = 7.0_f32;
            let seg_h = (rect.height() - top_pad - 3.5) / segments as f32;
            let ch_w = ((width - 6.0) * 0.5).max(4.0);
            for (ch_idx, (&peak_db, &rms_db)) in
                [peak_l, peak_r].iter().zip([rms_l, rms_r].iter()).enumerate()
            {
                let peak_norm = ((peak_db + 60.0) / 60.0).clamp(0.0, 1.0);
                let rms_norm = ((rms_db + 60.0) / 60.0).clamp(0.0, 1.0);
                let peak_count = (peak_norm * segments as f32).round() as usize;
                let rms_count = (rms_norm * segments as f32).round() as usize;
                let x = rect.left() + 2.0 + ch_idx as f32 * (ch_w + 2.0);
                for s in 0..segments {
                    let y = rect.bottom() - 3.0 - (s as f32 + 1.0) * seg_h;
                    let seg_rect = Rect::from_min_size(
                        Pos2::new(x, y),
                        Vec2::new(ch_w, (seg_h - 1.4).max(2.0)),
                    );
                    let is_rms = s < rms_count;
                    let is_peak = !is_rms && s < peak_count;
                    let color = if is_rms {
                        if s >= 15 {
                            Color32::from_rgb(248, 62, 62)
                        } else if s >= 12 {
                            Color32::from_rgb(251, 191, 36)
                        } else {
                            Color32::from_rgb(34, 211, 138)
                        }
                    } else if is_peak {
                        Color32::from_rgb(125, 211, 252)
                    } else if s >= 15 {
                        Color32::from_rgb(38, 16, 18)
                    } else if s >= 12 {
                        Color32::from_rgb(38, 30, 14)
                    } else {
                        Color32::from_rgb(14, 30, 24)
                    };

                    if is_rms || is_peak {
                        let halo = Color32::from_rgba_unmultiplied(color.r(), color.g(), color.b(), 68);
                        painter.rect_filled(seg_rect.expand(1.1), 1.5, halo);
                    }
                    painter.rect_filled(seg_rect, 0.8, color);
                }
            }

            // Clip lens indicator at top
            let clip_rect = Rect::from_min_size(
                Pos2::new(rect.left() + 2.0, rect.top() + 2.0),
                Vec2::new(rect.width() - 4.0, 3.5),
            );
            if clip {
                painter.rect_filled(
                    clip_rect.expand(1.4),
                    1.5,
                    Color32::from_rgba_unmultiplied(239, 68, 68, 110),
                );
                painter.rect_filled(clip_rect, 1.0, Color32::from_rgb(255, 72, 72));
            } else {
                painter.rect_filled(clip_rect, 1.0, Color32::from_rgb(44, 18, 20));
            }
        }
    }
}

pub fn push_button(
    ui: &mut Ui,
    label: &str,
    active: &mut bool,
    active_color: Color32,
    scale: f32,
) -> bool {
    let style = current_ui_style(ui.ctx());
    let is_dark = ui.visuals().dark_mode;
    let font_sz = (10.5 * scale).clamp(8.5, 11.5);
    let min_w = (32.0 * scale).clamp(24.0, 42.0);
    let min_h = (21.0 * scale).clamp(17.0, 24.0);

    match style {
        UiStyle::ClassicFlat => {
            let fill = if *active {
                active_color
            } else if is_dark {
                Color32::from_rgb(27, 33, 45)
            } else {
                Color32::from_rgb(212, 220, 232)
            };
            let text_color = if *active {
                Color32::BLACK
            } else if is_dark {
                Color32::from_rgb(180, 190, 205)
            } else {
                Color32::from_rgb(30, 41, 59)
            };
            let btn =
                egui::Button::new(egui::RichText::new(label).size(font_sz).strong().color(text_color))
                    .fill(fill)
                    .min_size(Vec2::new(min_w, min_h));
            if ui.add(btn).clicked() {
                *active = !*active;
                true
            } else {
                false
            }
        }
        UiStyle::AnalogStudio => {
            let text_w = (label.len() as f32 * font_sz * 0.62) + 12.0;
            let desired = Vec2::new(min_w.max(text_w), min_h);
            let (rect, response) = ui.allocate_exact_size(desired, Sense::click());

            if ui.is_rect_visible(rect) {
                let painter = ui.painter();
                let pressed = response.is_pointer_button_down_on();
                let hovered = response.hovered();

                if *active {
                    // Warm backlit LED halo
                    let glow = Color32::from_rgba_unmultiplied(
                        active_color.r(),
                        active_color.g(),
                        active_color.b(),
                        85,
                    );
                    painter.rect_filled(rect.expand(1.6), 3.5, glow);
                }

                let base_fill = if *active {
                    active_color
                } else if is_dark {
                    if hovered {
                        Color32::from_rgb(52, 58, 70)
                    } else {
                        Color32::from_rgb(36, 41, 50)
                    }
                } else if hovered {
                    Color32::from_rgb(206, 214, 226)
                } else {
                    Color32::from_rgb(188, 198, 214)
                };

                // Slight button recess shadow
                painter.rect_filled(
                    rect.translate(Vec2::new(0.0, if pressed { 0.4 } else { 1.4 })),
                    2.5,
                    Color32::from_rgba_unmultiplied(0, 0, 0, if is_dark { 150 } else { 70 }),
                );
                let cap_rect = if pressed {
                    rect.translate(Vec2::new(0.0, 0.7))
                } else {
                    rect
                };
                painter.rect_filled(cap_rect, 2.5, base_fill);
                // Top bevel specular highlight
                painter.line_segment(
                    [
                        Pos2::new(cap_rect.left() + 2.5, cap_rect.top() + 1.0),
                        Pos2::new(cap_rect.right() - 2.5, cap_rect.top() + 1.0),
                    ],
                    Stroke::new(
                        1.0_f32,
                        if *active {
                            Color32::from_rgba_unmultiplied(255, 255, 255, 130)
                        } else {
                            Color32::from_rgba_unmultiplied(255, 255, 255, 42)
                        },
                    ),
                );
                // Outer keycap stroke
                let border_col = if *active {
                    Color32::from_rgba_unmultiplied(255, 255, 255, 115)
                } else if is_dark {
                    Color32::from_rgb(66, 74, 88)
                } else {
                    Color32::from_rgb(118, 128, 144)
                };
                painter.rect_stroke(cap_rect, 2.5, Stroke::new(1.0_f32, border_col));

                let text_col = if *active {
                    Color32::from_rgb(12, 14, 18)
                } else if is_dark {
                    Color32::from_rgb(206, 214, 224)
                } else {
                    Color32::from_rgb(24, 30, 40)
                };
                painter.text(
                    cap_rect.center(),
                    egui::Align2::CENTER_CENTER,
                    label,
                    egui::FontId::proportional(font_sz),
                    text_col,
                );
            }

            if response.clicked() {
                *active = !*active;
                true
            } else {
                false
            }
        }
    }
}
