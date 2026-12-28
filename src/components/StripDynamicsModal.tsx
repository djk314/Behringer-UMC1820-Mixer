import React from 'react';
import { X } from 'lucide-react';
import {
  AuxPreFaderTuple,
  MeterLevel,
  MuteGroupsTuple,
  NUM_DCA_GROUPS,
  NUM_MUTE_GROUPS,
  StripDynamics,
  StripState,
} from '../types/mixer';

interface StripDynamicsModalProps {
  strip: StripState | null;
  meter?: MeterLevel;
  auxPreFader: AuxPreFaderTuple;
  locked: boolean;
  onClose: () => void;
  onUpdateStrip: (stripId: string, updater: (prev: StripState) => StripState) => void;
  onToggleAuxPreFader: (auxIdx: number) => void;
}

export const StripDynamicsModal: React.FC<StripDynamicsModalProps> = ({
  strip,
  meter,
  auxPreFader,
  locked,
  onClose,
  onUpdateStrip,
  onToggleAuxPreFader,
}) => {
  if (!strip) return null;

  const dyn = strip.dynamics;
  const updateDyn = (patch: Partial<StripDynamics>) => {
    if (locked) return;
    onUpdateStrip(strip.id, (s) => ({
      ...s,
      dynamics: { ...s.dynamics, ...patch },
    }));
  };

  const grDb = meter?.compGrDb ?? 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Dynamics & Routing for ${strip.name}`}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl rounded-lg border border-[#2D3545] bg-[#12161F] shadow-2xl overflow-hidden text-xs">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#232936] bg-[#0D1017]">
          <div>
            <h2 className="text-sm font-semibold text-slate-100">
              {strip.name} — Live Strip Processing
            </h2>
            <p className="text-[11px] text-slate-400">
              Built-in HPF, Noise Gate, Compressor, Mute Groups, DCA &amp; Alignment Delay
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded border border-[#2A3242] text-slate-300 hover:text-white hover:border-slate-500 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[78vh] overflow-y-auto">
          {/* HPF & Phase Invert */}
          <section className="rounded border border-[#232936] bg-[#0F131B] p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
                High-Pass Filter (HPF)
              </span>
              <button
                type="button"
                disabled={locked}
                onClick={() => updateDyn({ hpfEnabled: !dyn.hpfEnabled })}
                className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer disabled:opacity-50 ${
                  dyn.hpfEnabled
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                    : 'bg-[#171C26] border-[#2A3242] text-slate-400'
                }`}
              >
                {dyn.hpfEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <label className="flex flex-col gap-1">
              <div className="flex justify-between font-mono text-[11px] text-slate-300">
                <span>Cutoff Frequency</span>
                <span className="text-emerald-300">{Math.round(dyn.hpfFreqHz)} Hz</span>
              </div>
              <input
                type="range"
                min={20}
                max={400}
                step={1}
                disabled={locked}
                value={dyn.hpfFreqHz}
                onChange={(e) => updateDyn({ hpfFreqHz: Number(e.target.value) })}
                className="w-full accent-emerald-400 cursor-pointer disabled:opacity-50"
              />
            </label>
            {strip.kind === 'input' && (
              <div className="flex items-center justify-between pt-2 border-t border-[#1E2430]">
                <span className="text-slate-300">Polarity / Phase Invert (Ø)</span>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() =>
                    onUpdateStrip(strip.id, (s) => ({ ...s, phaseInvert: !s.phaseInvert }))
                  }
                  className={`px-2.5 py-0.5 rounded font-mono text-[11px] border cursor-pointer disabled:opacity-50 ${
                    strip.phaseInvert
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#171C26] border-[#2A3242] text-slate-400'
                  }`}
                >
                  {strip.phaseInvert ? 'Ø INVERTED' : 'Ø NORMAL'}
                </button>
              </div>
            )}
          </section>

          {/* Noise Gate */}
          <section className="rounded border border-[#232936] bg-[#0F131B] p-3 flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
                  Noise Gate
                </span>
                {dyn.gateEnabled && (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      meter?.gateClosed ? 'bg-red-500' : 'bg-emerald-400'
                    }`}
                    title={meter?.gateClosed ? 'Gate closed' : 'Gate open'}
                  />
                )}
              </div>
              <button
                type="button"
                disabled={locked}
                onClick={() => updateDyn({ gateEnabled: !dyn.gateEnabled })}
                className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer disabled:opacity-50 ${
                  dyn.gateEnabled
                    ? 'bg-amber-500/20 border-amber-400/60 text-amber-300'
                    : 'bg-[#171C26] border-[#2A3242] text-slate-400'
                }`}
              >
                {dyn.gateEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <label className="flex flex-col gap-1">
              <div className="flex justify-between font-mono text-[11px] text-slate-300">
                <span>Threshold</span>
                <span className="text-amber-300">{dyn.gateThresholdDb.toFixed(0)} dB</span>
              </div>
              <input
                type="range"
                min={-72}
                max={0}
                step={1}
                disabled={locked}
                value={dyn.gateThresholdDb}
                onChange={(e) => updateDyn({ gateThresholdDb: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer disabled:opacity-50"
              />
            </label>
            <label className="flex flex-col gap-1">
              <div className="flex justify-between font-mono text-[11px] text-slate-300">
                <span>Release</span>
                <span className="text-amber-300">{Math.round(dyn.gateReleaseMs)} ms</span>
              </div>
              <input
                type="range"
                min={10}
                max={500}
                step={5}
                disabled={locked}
                value={dyn.gateReleaseMs}
                onChange={(e) => updateDyn({ gateReleaseMs: Number(e.target.value) })}
                className="w-full accent-amber-400 cursor-pointer disabled:opacity-50"
              />
            </label>
          </section>

          {/* Compressor */}
          <section className="rounded border border-[#232936] bg-[#0F131B] p-3 flex flex-col gap-2.5 md:col-span-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
                  Built-in Compressor
                </span>
                {dyn.compEnabled && (
                  <span className="font-mono text-[10px] text-sky-300">
                    GR: {grDb.toFixed(1)} dB
                  </span>
                )}
              </div>
              <button
                type="button"
                disabled={locked}
                onClick={() => updateDyn({ compEnabled: !dyn.compEnabled })}
                className={`px-2 py-0.5 rounded font-mono text-[10px] border cursor-pointer disabled:opacity-50 ${
                  dyn.compEnabled
                    ? 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                    : 'bg-[#171C26] border-[#2A3242] text-slate-400'
                }`}
              >
                {dyn.compEnabled ? 'ON' : 'OFF'}
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] text-slate-400">
                  Thresh {dyn.compThresholdDb.toFixed(0)} dB
                </span>
                <input
                  type="range"
                  min={-48}
                  max={0}
                  step={0.5}
                  disabled={locked}
                  value={dyn.compThresholdDb}
                  onChange={(e) => updateDyn({ compThresholdDb: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer disabled:opacity-50"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] text-slate-400">
                  Ratio {dyn.compRatio.toFixed(1)}:1
                </span>
                <input
                  type="range"
                  min={1}
                  max={12}
                  step={0.5}
                  disabled={locked}
                  value={dyn.compRatio}
                  onChange={(e) => updateDyn({ compRatio: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer disabled:opacity-50"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] text-slate-400">
                  Attack {Math.round(dyn.compAttackMs)} ms
                </span>
                <input
                  type="range"
                  min={1}
                  max={100}
                  step={1}
                  disabled={locked}
                  value={dyn.compAttackMs}
                  onChange={(e) => updateDyn({ compAttackMs: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer disabled:opacity-50"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] text-slate-400">
                  Release {Math.round(dyn.compReleaseMs)} ms
                </span>
                <input
                  type="range"
                  min={20}
                  max={600}
                  step={5}
                  disabled={locked}
                  value={dyn.compReleaseMs}
                  onChange={(e) => updateDyn({ compReleaseMs: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer disabled:opacity-50"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-mono text-[10px] text-slate-400">
                  Makeup +{dyn.compMakeupDb.toFixed(1)} dB
                </span>
                <input
                  type="range"
                  min={0}
                  max={18}
                  step={0.5}
                  disabled={locked}
                  value={dyn.compMakeupDb}
                  onChange={(e) => updateDyn({ compMakeupDb: Number(e.target.value) })}
                  className="w-full accent-sky-400 cursor-pointer disabled:opacity-50"
                />
              </label>
            </div>
          </section>

          {/* Mute Groups & DCA Assignment (non-Master) */}
          {strip.kind !== 'master' && (
            <section className="rounded border border-[#232936] bg-[#0F131B] p-3 flex flex-col gap-2.5">
              <span className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
                Mute Groups &amp; DCA
              </span>
              <div className="flex items-center gap-1.5">
                {Array.from({ length: NUM_MUTE_GROUPS }, (_, gIdx) => {
                  const assigned = Boolean(strip.muteGroups[gIdx]);
                  return (
                    <button
                      key={`mg-assign-${gIdx}`}
                      type="button"
                      disabled={locked}
                      onClick={() =>
                        onUpdateStrip(strip.id, (s) => {
                          const next = [...s.muteGroups] as MuteGroupsTuple;
                          next[gIdx] = !next[gIdx];
                          return { ...s, muteGroups: next };
                        })
                      }
                      className={`flex-1 py-1 rounded font-mono text-[11px] border cursor-pointer disabled:opacity-50 ${
                        assigned
                          ? 'bg-red-500/25 border-red-400 text-red-200'
                          : 'bg-[#171C26] border-[#2A3242] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      MG{gIdx + 1}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="text-slate-300">DCA Group</span>
                <select
                  aria-label="DCA Group"
                  disabled={locked}
                  value={strip.dcaGroup === null ? 'none' : String(strip.dcaGroup)}
                  onChange={(e) => {
                    const val = e.target.value === 'none' ? null : Number(e.target.value);
                    onUpdateStrip(strip.id, (s) => ({ ...s, dcaGroup: val }));
                  }}
                  className="bg-[#0B0E14] border border-[#2A3242] rounded px-2 py-1 font-mono text-[11px] text-slate-100 disabled:opacity-50"
                >
                  <option value="none">None</option>
                  {Array.from({ length: NUM_DCA_GROUPS }, (_, d) => (
                    <option key={`dca-opt-${d}`} value={String(d)}>
                      DCA {d + 1}
                    </option>
                  ))}
                </select>
              </div>
            </section>
          )}

          {/* Alignment Delay (Aux & Master) OR Aux Pre/Post quick toggle (Input) */}
          {strip.kind !== 'input' ? (
            <section className="rounded border border-[#232936] bg-[#0F131B] p-3 flex flex-col gap-2.5">
              <span className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
                Output Alignment Delay
              </span>
              <label className="flex flex-col gap-1">
                <div className="flex justify-between font-mono text-[11px] text-slate-300">
                  <span>Delay Time</span>
                  <span className="text-amber-300">
                    {strip.outputDelayMs.toFixed(1)} ms (~{(strip.outputDelayMs * 0.343).toFixed(1)} m)
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={0.5}
                  disabled={locked}
                  value={strip.outputDelayMs}
                  onChange={(e) =>
                    onUpdateStrip(strip.id, (s) => ({ ...s, outputDelayMs: Number(e.target.value) }))
                  }
                  className="w-full accent-amber-400 cursor-pointer disabled:opacity-50"
                />
              </label>
              {strip.kind === 'aux' && (
                <div className="flex items-center justify-between pt-1 border-t border-[#1E2430]">
                  <span className="text-slate-300">Send Tap Mode</span>
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => onToggleAuxPreFader(strip.index - 16)}
                    className={`px-2.5 py-0.5 rounded font-mono text-[10px] border cursor-pointer disabled:opacity-50 ${
                      auxPreFader[strip.index - 16]
                        ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                        : 'bg-sky-500/20 border-sky-400/60 text-sky-300'
                    }`}
                  >
                    {auxPreFader[strip.index - 16] ? 'PRE-FADER' : 'POST-FADER'}
                  </button>
                </div>
              )}
            </section>
          ) : (
            <section className="rounded border border-[#232936] bg-[#0F131B] p-3 flex flex-col gap-2">
              <span className="font-semibold text-slate-200 uppercase tracking-wider text-[10px]">
                Aux Pre / Post Fader (Global)
              </span>
              <div className="grid grid-cols-4 gap-1.5">
                {auxPreFader.map((isPre, aIdx) => (
                  <button
                    key={`pre-post-${aIdx}`}
                    type="button"
                    disabled={locked}
                    onClick={() => onToggleAuxPreFader(aIdx)}
                    className={`px-1.5 py-1 rounded font-mono text-[10px] border cursor-pointer disabled:opacity-50 ${
                      isPre
                        ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                        : 'bg-sky-500/15 border-sky-400/50 text-sky-300'
                    }`}
                  >
                    A{aIdx + 1} {isPre ? 'PRE' : 'PST'}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
};
