import React, { useId, useRef, useState } from 'react';
import { useUiStyle } from '../context/UiStyleContext';

interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue?: number;
  unit?: string;
  accentColor?: string;
  size?: number;
  bipolar?: boolean;
  onChange: (value: number) => void;
}

export const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  defaultValue = 0,
  unit = 'dB',
  accentColor = '#38BDF8',
  size = 38,
  bipolar = true,
  onChange,
}) => {
  const uiStyle = useUiStyle();
  const isAnalog = uiStyle === 'analog';
  const rawId = useId();
  const uid = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const [isDragging, setIsDragging] = useState(false);
  const startYRef = useRef<number>(0);
  const startValRef = useRef<number>(value);

  const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
  const startAngle = 135; // degrees (bottom-left)
  const sweepAngle = 270; // degrees clockwise to bottom-right
  const currentAngle = startAngle + norm * sweepAngle;

  const zeroNorm = bipolar ? Math.max(0, Math.min(1, (0 - min) / (max - min))) : 0;
  const zeroAngle = startAngle + zeroNorm * sweepAngle;

  const r = size / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;

  const polarToCartesian = (angleDeg: number, radius: number) => {
    const rad = (angleDeg * Math.PI) / 180;
    return {
      x: cx + radius * Math.cos(rad),
      y: cy + radius * Math.sin(rad),
    };
  };

  const describeArc = (a1: number, a2: number, radius: number) => {
    const start = Math.min(a1, a2);
    const end = Math.max(a1, a2);
    if (end - start < 0.5) return '';
    const p1 = polarToCartesian(start, radius);
    const p2 = polarToCartesian(end, radius);
    const largeArc = end - start > 180 ? 1 : 0;
    return `M ${p1.x} ${p1.y} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x} ${p2.y}`;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
    setIsDragging(true);
    startYRef.current = e.clientY;
    startValRef.current = value;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const dy = startYRef.current - e.clientY;
    const span = max - min;
    const sensitivity = e.shiftKey ? 0.0025 : 0.0075;
    const next = Math.max(min, Math.min(max, startValRef.current + dy * span * sensitivity));
    onChange(Math.round(next * 10) / 10);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    setIsDragging(false);
    try {
      (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  };

  const handleDoubleClick = () => {
    onChange(defaultValue);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const step = (max - min) * (e.shiftKey ? 0.01 : 0.03);
    const delta = e.deltaY < 0 ? step : -step;
    const next = Math.max(min, Math.min(max, value + delta));
    onChange(Math.round(next * 10) / 10);
  };

  const pointerTip = polarToCartesian(currentAngle, isAnalog ? r - 3.6 : r - 3);
  const pointerBase = polarToCartesian(currentAngle, r * (isAnalog ? 0.28 : 0.35));

  const formattedValue =
    unit === '%'
      ? `${Math.round(value)}%`
      : `${value > 0 && bipolar ? '+' : ''}${value.toFixed(1)}`;

  const tickCount = 10;
  const gradBodyId = `knob-body-${uid}`;
  const gradSkirtId = `knob-skirt-${uid}`;
  const shadowFilterId = `knob-sh-${uid}`;

  return (
    <div className="flex flex-col items-center select-none gap-0.5">
      <div
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        title={`${label}: ${formattedValue} ${unit} (Double-click to reset, Shift+Drag for fine control)`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onDoubleClick={handleDoubleClick}
        onWheel={handleWheel}
        onKeyDown={(e) => {
          const step = (max - min) * 0.05;
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(max, Math.round((value + step) * 10) / 10));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(min, Math.round((value - step) * 10) / 10));
          }
        }}
        className="cursor-ns-resize focus:outline-none focus-visible:ring-1 focus-visible:ring-sky-400 rounded-full"
        style={{ width: size, height: size }}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
          {isAnalog ? (
            <>
              <defs>
                <radialGradient id={gradSkirtId} cx="35%" cy="30%" r="72%">
                  <stop offset="0%" stopColor="#4b5563" />
                  <stop offset="55%" stopColor="#1e222b" />
                  <stop offset="100%" stopColor="#0a0c10" />
                </radialGradient>
                <radialGradient id={gradBodyId} cx="32%" cy="28%" r="72%">
                  <stop offset="0%" stopColor="#64748b" />
                  <stop offset="48%" stopColor="#2e3440" />
                  <stop offset="100%" stopColor="#14171e" />
                </radialGradient>
                <filter id={shadowFilterId} x="-35%" y="-35%" width="170%" height="180%">
                  <feDropShadow dx="0" dy="2" stdDeviation="1.8" floodColor="#000000" floodOpacity="0.72" />
                </filter>
              </defs>

              {/* Radial calibration ticks */}
              {Array.from({ length: tickCount + 1 }).map((_, idx) => {
                const frac = idx / tickCount;
                const a = startAngle + sweepAngle * frac;
                const isMajor = idx === 0 || idx === tickCount / 2 || idx === tickCount;
                const p1 = polarToCartesian(a, r + 0.5);
                const p2 = polarToCartesian(a, r + (isMajor ? 3.5 : 2.3));
                return (
                  <line
                    key={idx}
                    x1={p1.x}
                    y1={p1.y}
                    x2={p2.x}
                    y2={p2.y}
                    stroke={isMajor ? '#cbd5e1' : '#64748b'}
                    strokeWidth={isMajor ? 1.2 : 0.75}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Recessed collar track */}
              <path
                d={describeArc(startAngle, startAngle + sweepAngle, r - 0.8)}
                fill="none"
                stroke="#0c0f14"
                strokeWidth={2.2}
                strokeLinecap="round"
              />
              {/* Soft LED glow under active arc */}
              <path
                d={describeArc(zeroAngle, currentAngle, r - 0.8)}
                fill="none"
                stroke={accentColor}
                strokeWidth={3.6}
                strokeOpacity={0.28}
                strokeLinecap="round"
              />
              {/* Active collar arc */}
              <path
                d={describeArc(zeroAngle, currentAngle, r - 0.8)}
                fill="none"
                stroke={accentColor}
                strokeWidth={1.7}
                strokeLinecap="round"
              />

              {/* Drop-shadowed metallic skirt */}
              <g filter={`url(#${shadowFilterId})`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={r - 3.0}
                  fill={`url(#${gradSkirtId})`}
                  stroke={isDragging ? accentColor : '#4b5563'}
                  strokeWidth={0.9}
                />
              </g>

              {/* Sculpted 3D inner cap */}
              <circle
                cx={cx}
                cy={cy}
                r={r - 5.2}
                fill={`url(#${gradBodyId})`}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth={0.65}
              />

              {/* Colored center cap accent dot (Harrison / SSL touch) */}
              <circle
                cx={cx}
                cy={cy}
                r={Math.max(1.8, (r - 5.2) * 0.24)}
                fill={accentColor}
                fillOpacity={0.85}
              />

              {/* Engraved pointer shadow + white notch */}
              <line
                x1={pointerBase.x}
                y1={pointerBase.y}
                x2={pointerTip.x}
                y2={pointerTip.y}
                stroke="rgba(0,0,0,0.65)"
                strokeWidth={2.4}
                strokeLinecap="round"
              />
              <line
                x1={pointerBase.x}
                y1={pointerBase.y}
                x2={pointerTip.x}
                y2={pointerTip.y}
                stroke="#f8fafc"
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            </>
          ) : (
            <>
              {/* Track background arc */}
              <path
                d={describeArc(startAngle, startAngle + sweepAngle, r)}
                fill="none"
                stroke="var(--knob-track)"
                strokeWidth={2.5}
                strokeLinecap="round"
              />
              {/* Active arc */}
              <path
                d={describeArc(zeroAngle, currentAngle, r)}
                fill="none"
                stroke={accentColor}
                strokeWidth={2.5}
                strokeLinecap="round"
              />
              {/* Knob body */}
              <circle
                cx={cx}
                cy={cy}
                r={r - 3.5}
                fill="var(--knob-body)"
                stroke={isDragging ? accentColor : 'var(--knob-stroke)'}
                strokeWidth={1.25}
              />
              {/* Pointer line */}
              <line
                x1={pointerBase.x}
                y1={pointerBase.y}
                x2={pointerTip.x}
                y2={pointerTip.y}
                stroke="var(--knob-pointer)"
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            </>
          )}
        </svg>
      </div>
      <div className="flex flex-col items-center leading-tight">
        <span className="text-[10px] font-medium text-[var(--text-muted)] tracking-tight whitespace-nowrap">
          {label}
        </span>
        <span className="text-[10px] font-mono tabular-nums text-[var(--text-main)]">
          {formattedValue}
        </span>
      </div>
    </div>
  );
};
