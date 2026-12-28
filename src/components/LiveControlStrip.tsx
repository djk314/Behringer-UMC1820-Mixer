import React, { useState } from 'react';
import {
  Activity,
  BookmarkPlus,
  Circle,
  Lock,
  ShieldCheck,
  Square,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  DcaLevelsTuple,
  DcaMutesTuple,
  MasterLimiterConfig,
  MixerScene,
  MuteGroupsTuple,
  NUM_DCA_GROUPS,
  NUM_MUTE_GROUPS,
} from '../types/mixer';

interface LiveControlStripProps {
  locked: boolean;
  onToggleLock: () => void;
  muteGroupsActive: MuteGroupsTuple;
  onToggleMuteGroup: (groupIdx: number) => void;
  dcaLevelsDb: DcaLevelsTuple;
  dcaMutes: DcaMutesTuple;
  onChangeDcaLevel: (dcaIdx: number, db: number) => void;
  onToggleDcaMute: (dcaIdx: number) => void;
  scenes: MixerScene[];
  activeSceneId: string | null;
  onSaveNewScene: (name: string) => void;
  onRecallScene: (sceneId: string) => void;
  onUpdateScene: (sceneId: string) => void;
  onDeleteScene: (sceneId: string) => void;
  masterLimiter: MasterLimiterConfig;
  onChangeMasterLimiter: (next: MasterLimiterConfig) => void;
  showRta: boolean;
  onToggleRta: () => void;
  isRecording: boolean;
  recordElapsedSecs: number;
  onToggleRecording: () => void;
}

function formatTimer(secs: number): string {
  const s = Math.max(0, Math.floor(secs));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const LiveControlStrip: React.FC<LiveControlStripProps> = ({
  locked,
  onToggleLock,
  muteGroupsActive,
  onToggleMuteGroup,
  dcaLevelsDb,
  dcaMutes,
  onChangeDcaLevel,
  onToggleDcaMute,
  scenes,
  activeSceneId,
  onSaveNewScene,
  onRecallScene,
  onUpdateScene,
  onDeleteScene,
  masterLimiter,
  onChangeMasterLimiter,
  showRta,
  onToggleRta,
  isRecording,
  recordElapsedSecs,
  onToggleRecording,
}) => {
  const [sceneNameDraft, setSceneNameDraft] = useState('');
  const [showDcaRow, setShowDcaRow] = useState(false);

  const handleAddScene = (e: React.FormEvent) => {
    e.preventDefault();
    if (locked) return;
    const trimmed = sceneNameDraft.trim();
    onSaveNewScene(trimmed || `Scene ${scenes.length + 1}`);
    setSceneNameDraft('');
  };

  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-[var(--border-main)] bg-[var(--bg-menubar)] px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Console Lock + Mute Groups */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleLock}
            className={`flex items-center gap-1 px-2.5 py-1 rounded border font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              locked
                ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                : 'bg-[#171C26] border-[#283040] text-slate-300 hover:border-slate-500'
            }`}
            title="Lock console controls to prevent accidental live clicks"
          >
            {locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
            <span>{locked ? 'LOCKED' : 'Lock'}</span>
          </button>

          <div className="w-px h-4 bg-[#2A3242] mx-0.5" />

          <span className="text-[10px] font-mono uppercase text-slate-400 mr-0.5">MG</span>
          {Array.from({ length: NUM_MUTE_GROUPS }, (_, i) => {
            const active = muteGroupsActive[i];
            return (
              <button
                key={`mg-btn-${i}`}
                type="button"
                onClick={() => onToggleMuteGroup(i)}
                className={`px-2 py-1 rounded border font-mono text-[11px] font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'bg-red-600/80 border-red-400 text-white'
                    : 'bg-[#171C26] border-[#283040] text-slate-300 hover:border-red-400/60'
                }`}
                title={`Toggle Mute Group ${i + 1}`}
              >
                MG{i + 1}
              </button>
            );
          })}

          <div className="w-px h-4 bg-[#2A3242] mx-0.5" />

          <button
            type="button"
            onClick={() => setShowDcaRow((v) => !v)}
            className={`px-2 py-1 rounded border font-mono text-[11px] cursor-pointer transition-colors ${
              showDcaRow
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-[#171C26] border-[#283040] text-slate-300 hover:border-sky-400/50'
            }`}
          >
            DCA 1–4
          </button>
        </div>

        {/* Scenes quick recall (keys 1-9) */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] font-mono uppercase text-slate-400 mr-0.5">Scenes</span>
          {scenes.slice(0, 9).map((sc, idx) => {
            const active = sc.id === activeSceneId;
            return (
              <button
                key={sc.id}
                type="button"
                disabled={locked}
                onClick={() => onRecallScene(sc.id)}
                className={`px-2 py-0.5 rounded border font-mono text-[11px] cursor-pointer disabled:opacity-50 transition-colors ${
                  active
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                    : 'bg-[#171C26] border-[#283040] text-slate-300 hover:border-emerald-400/50'
                }`}
                title={`Recall scene "${sc.name}" (key ${idx + 1})`}
              >
                {idx + 1}: {sc.name.slice(0, 10)}
              </button>
            );
          })}
          {!locked && activeSceneId && (
            <>
              <button
                type="button"
                onClick={() => onUpdateScene(activeSceneId)}
                className="px-1.5 py-0.5 rounded border border-[#283040] bg-[#171C26] text-[10px] font-mono text-amber-300 hover:border-amber-400 cursor-pointer"
                title="Overwrite active scene with current mix"
              >
                Upd
              </button>
              <button
                type="button"
                onClick={() => onDeleteScene(activeSceneId)}
                className="p-1 rounded border border-[#283040] bg-[#171C26] text-slate-400 hover:text-red-300 cursor-pointer"
                title="Delete active scene"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </>
          )}
          <form onSubmit={handleAddScene} className="flex items-center gap-1 ml-1">
            <input
              type="text"
              disabled={locked}
              value={sceneNameDraft}
              onChange={(e) => setSceneNameDraft(e.target.value)}
              placeholder="New scene..."
              className="w-24 bg-[#0B0E14] border border-[#283040] rounded px-1.5 py-0.5 text-[11px] text-slate-100 placeholder:text-slate-500 disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={locked}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded border border-[#283040] bg-[#171C26] text-[11px] text-emerald-300 hover:border-emerald-400 cursor-pointer disabled:opacity-50"
              title="Save current mix as new scene"
            >
              <BookmarkPlus className="w-3 h-3" />
            </button>
          </form>
        </div>

        {/* Safety Limiter + RTA + Master REC WAV */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={locked}
            onClick={() =>
              onChangeMasterLimiter({ ...masterLimiter, enabled: !masterLimiter.enabled })
            }
            className={`flex items-center gap-1 px-2 py-1 rounded border font-mono text-[11px] cursor-pointer disabled:opacity-50 ${
              masterLimiter.enabled
                ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                : 'bg-[#171C26] border-[#283040] text-slate-400'
            }`}
            title="Master Safety Brickwall Limiter"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Lim {masterLimiter.ceilingDb.toFixed(1)}dB</span>
          </button>
          {!locked && (
            <input
              type="range"
              aria-label="Master limiter ceiling dB"
              min={-12}
              max={0}
              step={0.5}
              value={masterLimiter.ceilingDb}
              onChange={(e) =>
                onChangeMasterLimiter({ ...masterLimiter, ceilingDb: Number(e.target.value) })
              }
              className="w-16 accent-emerald-400 cursor-pointer"
            />
          )}

          <button
            type="button"
            onClick={onToggleRta}
            className={`flex items-center gap-1 px-2 py-1 rounded border font-mono text-[11px] cursor-pointer ${
              showRta
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-[#171C26] border-[#283040] text-slate-300 hover:border-sky-400/60'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>RTA</span>
          </button>

          <button
            type="button"
            onClick={onToggleRecording}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded border font-mono text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
              isRecording
                ? 'bg-red-600/85 border-red-400 text-white'
                : 'bg-[#171C26] border-[#283040] text-red-300 hover:border-red-400'
            }`}
            title={isRecording ? 'Stop recording and download stereo WAV' : 'Record master stereo mix to WAV'}
          >
            {isRecording ? (
              <>
                <Square className="w-3 h-3 fill-current" />
                <span>REC {formatTimer(recordElapsedSecs)}</span>
              </>
            ) : (
              <>
                <Circle className="w-3 h-3 fill-current" />
                <span>REC WAV</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible DCA 1-4 Bar */}
      {showDcaRow && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 pt-2 border-t border-[#232936]">
          {Array.from({ length: NUM_DCA_GROUPS }, (_, i) => {
            const db = dcaLevelsDb[i] ?? 0;
            const muted = dcaMutes[i] ?? false;
            return (
              <div
                key={`dca-bar-${i}`}
                className="flex items-center gap-2 rounded border border-[#232936] bg-[#0F131B] px-2.5 py-1.5"
              >
                <span className="font-mono text-[11px] font-semibold text-sky-300 w-10">
                  DCA {i + 1}
                </span>
                <input
                  type="range"
                  min={-60}
                  max={12}
                  step={0.5}
                  disabled={locked}
                  value={db}
                  aria-label={`DCA ${i + 1} level`}
                  onChange={(e) => onChangeDcaLevel(i, Number(e.target.value))}
                  className="flex-1 accent-sky-400 cursor-pointer disabled:opacity-50"
                />
                <span className="font-mono tabular-nums text-[10px] text-slate-300 w-11 text-right">
                  {db <= -59.5 ? '-∞' : `${db > 0 ? '+' : ''}${db.toFixed(1)}`}
                </span>
                <button
                  type="button"
                  disabled={locked}
                  onClick={() => onToggleDcaMute(i)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[10px] border cursor-pointer disabled:opacity-50 ${
                    muted
                      ? 'bg-red-600/80 border-red-400 text-white'
                      : 'bg-[#171C26] border-[#2A3242] text-slate-400 hover:text-white'
                  }`}
                >
                  M
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
