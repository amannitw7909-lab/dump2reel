import React, { useRef, useState } from 'react';
import { Clapperboard, FolderPlus, Image as ImageIcon, Music, RefreshCw, Upload } from 'lucide-react';
import {
  AudioTrackState,
  CreationMode,
  CurationProgress,
  ExportProgress,
  FramingMode,
  MediaFilterMode,
  VibePreset,
} from '../types';
import { StoryLayoutPicker } from './StoryLayoutPicker';

interface SidebarProps {
  creationMode: CreationMode;
  onSelectCreationMode: (mode: CreationMode) => void;
  mediaFilter: MediaFilterMode;
  onSelectMediaFilter: (filter: MediaFilterMode) => void;
  selectedStoryLayout: FramingMode | null;
  onSelectStoryLayout: (layout: FramingMode | null) => void;
  photoCount: number;
  videoCount: number;
  heroCount: number;
  sceneCount: number;
  presets: VibePreset[];
  selectedPresetId: string;
  onSelectPreset: (id: string) => void;
  onFilesDropped: (files: File[]) => void;
  onLoadDemoTrip: () => void;
  audioTrack: AudioTrackState | null;
  onAudioFileSelected: (file: File) => void;
  onLoadDemoAudio: () => void;
  curationProgress: CurationProgress;
  exportProgress: ExportProgress;
  onExportOutput: () => void;
  canExport: boolean;
}

export const Sidebar: React.FC<SidebarProps> = ({
  creationMode,
  onSelectCreationMode,
  mediaFilter,
  onSelectMediaFilter,
  selectedStoryLayout,
  onSelectStoryLayout,
  photoCount,
  videoCount,
  heroCount,
  sceneCount,
  presets,
  selectedPresetId,
  onSelectPreset,
  onFilesDropped,
  onLoadDemoTrip,
  audioTrack,
  onAudioFileSelected,
  onLoadDemoAudio,
  curationProgress,
  exportProgress,
  onExportOutput,
  canExport,
}) => {
  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [isPhotoDragOver, setIsPhotoDragOver] = useState(false);
  const [isAudioDragOver, setIsAudioDragOver] = useState(false);

  const handlePhotoDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsPhotoDragOver(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFilesDropped(files);
    }
  };

  const handleAudioDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsAudioDragOver(false);
    const file = Array.from(e.dataTransfer.files).find((f) => {
      const lower = f.name.toLowerCase();
      return (
        f.type.startsWith('audio/') ||
        lower.endsWith('.mp3') ||
        lower.endsWith('.m4a') ||
        lower.endsWith('.wav')
      );
    });
    if (file) {
      onAudioFileSelected(file);
    }
  };

  const totalAssets = photoCount + videoCount;

  return (
    <aside className="w-[296px] shrink-0 border-r border-white/[0.08] bg-[#121418] flex flex-col overflow-y-auto">
      <div className="p-4 space-y-5 flex-1">
        {/* Dedicated Create Story vs Create Reel Mode Switch */}
        <section className="space-y-2">
          <h2 className="text-[12px] font-medium text-[#8C93A0]">Creation Mode</h2>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#181B20] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => onSelectCreationMode('story')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                creationMode === 'story'
                  ? 'bg-[#3B82F6] text-white'
                  : 'text-[#9BA3B0] hover:text-white'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Create Story</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectCreationMode('reel')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-2.5 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                creationMode === 'reel'
                  ? 'bg-[#3B82F6] text-white'
                  : 'text-[#9BA3B0] hover:text-white'
              }`}
            >
              <Clapperboard className="w-3.5 h-3.5 shrink-0" />
              <span>Create Reel</span>
            </button>
          </div>
          <p className="text-[11px] text-[#7D8592] leading-relaxed">
            {creationMode === 'story'
              ? 'Compose 1080×1920 photo Story slides using prebuilt layouts.'
              : 'Build a 1080×1920 Reel combining pictures & video recordings.'}
          </p>
        </section>

        <div className="border-t border-white/[0.07]" />

        {/* Mixed Photo + Video Folder Drop Zone */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[12px] font-medium text-[#8C93A0]">Folder Dump</h2>
            <button
              type="button"
              onClick={onLoadDemoTrip}
              disabled={curationProgress.active}
              className="inline-flex items-center gap-1.5 text-[12px] text-[#3B82F6] hover:text-[#60A5FA] disabled:opacity-40 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Reload Demo</span>
            </button>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsPhotoDragOver(true);
            }}
            onDragLeave={() => setIsPhotoDragOver(false)}
            onDrop={handlePhotoDrop}
            className={`rounded-xl border border-dashed p-3.5 text-center transition-colors ${
              isPhotoDragOver
                ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                : 'border-white/[0.14] bg-[#181B20]'
            }`}
          >
            <FolderPlus className="w-5 h-5 mx-auto text-[#8C93A0] mb-1.5" />
            <p className="text-[12.5px] font-medium text-[#ECEEF2]">
              Drop photos &amp; video recordings
            </p>
            <p className="text-[11px] text-[#7D8592] mt-0.5">
              JPG, PNG, HEIC, MP4, MOV · 100% offline
            </p>

            <div className="mt-2.5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => folderInputRef.current?.click()}
                className="px-3 py-1.5 text-[12px] font-medium rounded-md bg-white/[0.08] hover:bg-white/[0.13] text-[#ECEEF2] transition-colors whitespace-nowrap cursor-pointer"
              >
                Select Folder
              </button>
              <button
                type="button"
                onClick={() => filesInputRef.current?.click()}
                className="px-3 py-1.5 text-[12px] font-medium rounded-md bg-transparent hover:bg-white/[0.06] text-[#9BA3B0] transition-colors whitespace-nowrap cursor-pointer"
              >
                Pick Media
              </button>
            </div>

            <input
              ref={folderInputRef}
              type="file"
              webkitdirectory=""
              multiple
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length > 0) onFilesDropped(list);
                e.target.value = '';
              }}
            />
            <input
              ref={filesInputRef}
              type="file"
              accept="image/*,video/*,.heic,.mov,.mp4,.m4v,.webm"
              multiple
              className="hidden"
              onChange={(e) => {
                const list = e.target.files ? Array.from(e.target.files) : [];
                if (list.length > 0) onFilesDropped(list);
                e.target.value = '';
              }}
            />
          </div>

          {curationProgress.active && (
            <div className="space-y-1.5 pt-1">
              <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#3B82F6] transition-all duration-150"
                  style={{
                    width: `${Math.round(
                      (curationProgress.processed / Math.max(1, curationProgress.total)) * 100
                    )}%`,
                  }}
                />
              </div>
              <p className="text-[11px] font-mono tabular-nums text-[#8C93A0] truncate">
                {curationProgress.stage}
              </p>
            </div>
          )}

          {totalAssets > 0 && !curationProgress.active && (
            <div className="space-y-2 pt-0.5">
              <div className="text-[11.5px] font-mono tabular-nums text-[#9BA3B0]">
                {photoCount} photos · {videoCount} videos → {heroCount} Heroes · {sceneCount} scenes
              </div>
              {/* Source Media Include Filter */}
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-md bg-[#181B20] border border-white/[0.07]">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'photosOnly', label: 'Photos' },
                    { id: 'videosOnly', label: 'Videos' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onSelectMediaFilter(opt.id)}
                    className={`py-1 text-[11px] font-medium rounded transition-colors cursor-pointer whitespace-nowrap ${
                      mediaFilter === opt.id
                        ? 'bg-white/[0.12] text-white'
                        : 'text-[#7D8592] hover:text-[#D5D9E0]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        <div className="border-t border-white/[0.07]" />

        {/* Prebuilt Story Layouts Selector (shown in Create Story mode) */}
        {creationMode === 'story' && (
          <>
            <StoryLayoutPicker
              selectedLayout={selectedStoryLayout}
              onSelectLayout={onSelectStoryLayout}
            />
            <div className="border-t border-white/[0.07]" />
          </>
        )}

        {/* Deterministic Vibe Presets */}
        <section className="space-y-2">
          <h2 className="text-[12px] font-medium text-[#8C93A0]">
            {creationMode === 'story' ? 'Story Style Preset' : 'Reel Pacing Preset'}
          </h2>
          <div className="space-y-1.5">
            {presets.map((preset) => {
              const selected = preset.id === selectedPresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectPreset(preset.id)}
                  className={`w-full text-left px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                    selected
                      ? 'bg-[#3B82F6]/14 border-[#3B82F6]/60 text-white'
                      : 'bg-transparent border-white/[0.07] text-[#C8CDD6] hover:bg-white/[0.04]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium truncate">{preset.name}</span>
                    <span className="text-[10.5px] font-mono text-[#8C93A0] shrink-0">
                      {preset.beatSync ? 'Beat-Sync' : 'Timed'}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#7D8592] mt-0.5 leading-snug">
                    {preset.subtitle}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* Local Audio Beat-Sync Zone (prominent in Create Reel mode) */}
        {creationMode === 'reel' && (
          <>
            <div className="border-t border-white/[0.07]" />
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[12px] font-medium text-[#8C93A0]">Reel Beat-Sync Audio</h2>
                <button
                  type="button"
                  onClick={onLoadDemoAudio}
                  className="text-[11.5px] text-[#3B82F6] hover:text-[#60A5FA] transition-colors cursor-pointer whitespace-nowrap"
                >
                  Use Demo Beat
                </button>
              </div>

              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsAudioDragOver(true);
                }}
                onDragLeave={() => setIsAudioDragOver(false)}
                onDrop={handleAudioDrop}
                className={`rounded-xl border p-3 transition-colors ${
                  isAudioDragOver
                    ? 'border-[#3B82F6] bg-[#3B82F6]/10'
                    : 'border-white/[0.08] bg-[#181B20]'
                }`}
              >
                {audioTrack ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Music className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
                      <span className="text-[12px] font-medium text-[#ECEEF2] truncate">
                        {audioTrack.filename}
                      </span>
                    </div>

                    <div className="relative h-9 flex items-center gap-[1.5px] px-1 rounded bg-[#0F1115] overflow-hidden">
                      {audioTrack.peaks.slice(0, 64).map((peak, i) => (
                        <div
                          key={i}
                          className="flex-1 bg-[#3B82F6]/75 rounded-full"
                          style={{ height: `${Math.max(14, Math.round(peak * 92))}%` }}
                        />
                      ))}
                      {audioTrack.beatTimestamps.map((ts, idx) => {
                        const leftPct = (ts / Math.max(0.1, audioTrack.durationSec)) * 100;
                        if (leftPct > 100) return null;
                        return (
                          <div
                            key={idx}
                            className="absolute top-0 bottom-0 w-[1px] bg-white/55 pointer-events-none"
                            style={{ left: `${leftPct}%` }}
                          />
                        );
                      })}
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8C93A0]">
                      <span>
                        {audioTrack.bpm} BPM · {audioTrack.beatTimestamps.length} beats
                      </span>
                      <span>{audioTrack.durationSec.toFixed(1)}s</span>
                    </div>
                  </div>
                ) : (
                  <div className="text-center py-2">
                    <p className="text-[12px] text-[#9BA3B0]">
                      Drop .mp3, .m4a, or .wav for onset cuts
                    </p>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  className="mt-2.5 w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md bg-white/[0.06] hover:bg-white/[0.11] text-[#D5D9E0] transition-colors cursor-pointer"
                >
                  <Upload className="w-3 h-3" />
                  <span>{audioTrack ? 'Replace Audio File' : 'Choose Audio File'}</span>
                </button>
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*,.mp3,.m4a,.wav"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onAudioFileSelected(file);
                    e.target.value = '';
                  }}
                />
              </div>
            </section>
          </>
        )}
      </div>

      {/* Bottom Export Area */}
      <div className="p-4 border-t border-white/[0.08] bg-[#101216] space-y-2.5">
        {exportProgress.active && (
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
              <div
                className="h-full bg-[#3B82F6] transition-all duration-150"
                style={{ width: `${Math.round(exportProgress.progress * 100)}%` }}
              />
            </div>
            <p className="text-[11px] font-mono tabular-nums text-[#8C93A0] truncate">
              {exportProgress.label}
            </p>
          </div>
        )}
        <button
          type="button"
          onClick={onExportOutput}
          disabled={!canExport || exportProgress.active}
          className="w-full py-2.5 px-4 rounded-lg text-[13px] font-medium bg-[#3B82F6] hover:bg-[#2563EB] disabled:opacity-40 disabled:cursor-not-allowed text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          {creationMode === 'reel'
            ? 'Export Reel (1080×1920 Video)'
            : 'Export Stories (1080×1920 ZIP)'}
        </button>
      </div>
    </aside>
  );
};
