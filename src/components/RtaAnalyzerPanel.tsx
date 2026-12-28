import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface RtaAnalyzerPanelProps {
  readSpectrum: () => { bins: Float32Array; sampleRate: number } | null;
  engineRunning: boolean;
  onClose: () => void;
}

const FREQ_LABELS = [31, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -90;
const MAX_DB = 0;

function freqToX(freq: number, width: number): number {
  const minLog = Math.log10(MIN_FREQ);
  const maxLog = Math.log10(MAX_FREQ);
  return ((Math.log10(Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq))) - minLog) / (maxLog - minLog)) * width;
}

function formatFreq(hz: number): string {
  return hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)}k` : `${Math.round(hz)}`;
}

export const RtaAnalyzerPanel: React.FC<RtaAnalyzerPanelProps> = ({
  readSpectrum,
  engineRunning,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const peakHoldRef = useRef<Float32Array>(new Float32Array(64).fill(MIN_DB));
  const [dominantPeak, setDominantPeak] = useState<{ freq: number; db: number } | null>(null);

  useEffect(() => {
    let rafId = 0;
    let lastLabelUpdate = 0;
    const NUM_BANDS = 64;

    const render = (now: number) => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const rect = canvas.getBoundingClientRect();
          const w = Math.max(300, Math.floor(rect.width));
          const h = Math.max(120, Math.floor(rect.height));
          if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Background
          ctx.fillStyle = '#090C12';
          ctx.fillRect(0, 0, w, h);

          const padBottom = 18;
          const padTop = 8;
          const plotH = h - padBottom - padTop;

          // dB horizontal grid
          ctx.strokeStyle = 'rgba(148,163,184,0.12)';
          ctx.lineWidth = 1;
          ctx.font = '10px monospace';
          ctx.fillStyle = 'rgba(148,163,184,0.6)';
          for (const db of [-12, -24, -36, -48, -60, -72]) {
            const y = padTop + ((MAX_DB - db) / (MAX_DB - MIN_DB)) * plotH;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
            ctx.fillText(`${db}`, 4, y - 2);
          }

          // Frequency vertical grid
          for (const f of FREQ_LABELS) {
            const x = freqToX(f, w);
            ctx.beginPath();
            ctx.moveTo(x, padTop);
            ctx.lineTo(x, padTop + plotH);
            ctx.stroke();
            ctx.fillText(formatFreq(f), x - 8, h - 4);
          }

          const spec = readSpectrum();
          let maxBandDb = MIN_DB;
          let maxBandFreq = 0;

          if (spec && engineRunning) {
            const { bins, sampleRate } = spec;
            const nyquist = sampleRate / 2;
            const minLog = Math.log10(MIN_FREQ);
            const maxLog = Math.log10(MAX_FREQ);
            const barW = Math.max(2, w / NUM_BANDS - 1.5);

            for (let b = 0; b < NUM_BANDS; b++) {
              const f0 = Math.pow(10, minLog + (b / NUM_BANDS) * (maxLog - minLog));
              const f1 = Math.pow(10, minLog + ((b + 1) / NUM_BANDS) * (maxLog - minLog));
              const i0 = Math.max(1, Math.floor((f0 / nyquist) * bins.length));
              const i1 = Math.min(bins.length - 1, Math.max(i0, Math.ceil((f1 / nyquist) * bins.length)));
              let bandMax = MIN_DB;
              for (let i = i0; i <= i1; i++) {
                const v = bins[i];
                if (Number.isFinite(v) && v > bandMax) bandMax = v;
              }
              const clamped = Math.max(MIN_DB, Math.min(MAX_DB, bandMax));
              if (clamped > peakHoldRef.current[b]) {
                peakHoldRef.current[b] = clamped;
              } else {
                peakHoldRef.current[b] = Math.max(MIN_DB, peakHoldRef.current[b] - 0.35);
              }
              if (clamped > maxBandDb) {
                maxBandDb = clamped;
                maxBandFreq = Math.sqrt(f0 * f1);
              }

              const norm = (clamped - MIN_DB) / (MAX_DB - MIN_DB);
              const bh = norm * plotH;
              const x = (b / NUM_BANDS) * w + 0.5;
              const y = padTop + plotH - bh;

              const color =
                clamped > -6 ? '#ef4444' : clamped > -18 ? '#f59e0b' : '#38bdf8';
              ctx.fillStyle = color;
              ctx.fillRect(x, y, barW, bh);

              // Peak hold tick
              const phNorm = (peakHoldRef.current[b] - MIN_DB) / (MAX_DB - MIN_DB);
              const phY = padTop + plotH - phNorm * plotH;
              ctx.fillStyle = 'rgba(248,250,252,0.8)';
              ctx.fillRect(x, Math.max(padTop, phY - 1), barW, 1.5);
            }
          }

          if (now - lastLabelUpdate > 150) {
            lastLabelUpdate = now;
            setDominantPeak(
              engineRunning && maxBandDb > -65 ? { freq: maxBandFreq, db: maxBandDb } : null
            );
          }
        }
      }
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [readSpectrum, engineRunning]);

  return (
    <div className="rounded-md border border-[#232936] bg-[#0D1118] overflow-hidden">
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#232936] bg-[#111620]">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-sky-300">Master RTA Spectrum (20 Hz – 20 kHz)</span>
          {dominantPeak ? (
            <span className="font-mono text-[11px] text-amber-300">
              Peak: {formatFreq(dominantPeak.freq)} Hz ({dominantPeak.db.toFixed(1)} dB)
            </span>
          ) : (
            <span className="font-mono text-[11px] text-slate-500">
              {engineRunning ? 'Signal below -65 dB' : 'Start Web Audio to inspect live spectrum'}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close RTA"
          className="p-1 rounded text-slate-400 hover:text-white cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="h-40 w-full px-2 py-1.5">
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
    </div>
  );
};
