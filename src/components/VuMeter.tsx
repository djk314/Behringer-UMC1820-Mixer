import React from 'react';
import { useUiStyle } from '../context/UiStyleContext';
import { MeterLevel } from '../types/mixer';

interface VuMeterProps {
  level: MeterLevel;
  height?: number;
}

const SEGMENTS = 18;

export const VuMeter: React.FC<VuMeterProps> = ({ level, height = 148 }) => {
  const isAnalog = useUiStyle() === 'analog';

  const dbToActiveSegments = (db: number) => {
    const norm = Math.max(0, Math.min(1, (db + 54) / 54));
    return Math.round(norm * SEGMENTS);
  };

  const activeL = dbToActiveSegments(level.peakDbL);
  const activeR = dbToActiveSegments(level.peakDbR);

  const renderBar = (activeCount: number, side: string) => (
    <div
      key={side}
      className="flex flex-col-reverse justify-between w-2 h-full"
      aria-label={`VU meter ${side}`}
    >
      {Array.from({ length: SEGMENTS }).map((_, idx) => {
        const isLit = idx < activeCount;
        let litColor = isAnalog
          ? 'bg-emerald-400 shadow-[0_0_5px_rgba(52,211,153,0.75)]'
          : 'bg-emerald-400';
        let offColor = isAnalog ? 'bg-[#0e2019]' : 'bg-[#1A202C]';
        if (idx >= 15) {
          litColor = isAnalog
            ? 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.85)]'
            : 'bg-red-500';
          offColor = isAnalog ? 'bg-[#261113]' : 'bg-[#1A202C]';
        } else if (idx >= 12) {
          litColor = isAnalog
            ? 'bg-amber-400 shadow-[0_0_5px_rgba(251,191,36,0.8)]'
            : 'bg-amber-400';
          offColor = isAnalog ? 'bg-[#251d0e]' : 'bg-[#1A202C]';
        }
        return (
          <div
            key={idx}
            className={`w-full rounded-[1px] transition-colors duration-75 ${
              isLit ? litColor : offColor
            }`}
            style={{ height: Math.max(3, Math.floor((height - 24) / SEGMENTS) - 1) }}
          />
        );
      })}
    </div>
  );

  return (
    <div
      className={`flex flex-col items-center justify-between border rounded px-1 py-1 select-none ${
        isAnalog
          ? 'analog-meter-well'
          : 'bg-[#080A0F] border-[#232936]'
      }`}
      style={{ height }}
      title={`Peak L: ${level.peakDbL.toFixed(1)} dB · Peak R: ${level.peakDbR.toFixed(1)} dB`}
    >
      {/* Clip indicator */}
      <div
        className={`w-full h-1.5 rounded-[1px] mb-1 ${
          level.clip
            ? isAnalog
              ? 'bg-red-500 shadow-[0_0_7px_rgba(239,68,68,0.95)]'
              : 'bg-red-500'
            : isAnalog
              ? 'bg-[#2b1214]'
              : 'bg-[#1A202C]'
        }`}
      />
      <div className="flex gap-1 flex-1 items-stretch">
        {renderBar(activeL, 'L')}
        {renderBar(activeR, 'R')}
      </div>
    </div>
  );
};
