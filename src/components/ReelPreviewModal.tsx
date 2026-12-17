import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download, Pause, Play, RotateCcw, Volume2, VolumeX, X } from 'lucide-react';
import { AudioTrackState, CreationMode, PhotoAsset, StoryboardSlide } from '../types';
import { loadCachedImage, renderSlideToCanvas } from '../engine/imageComposer';

interface ReelPreviewModalProps {
  isOpen: boolean;
  creationMode: CreationMode;
  onClose: () => void;
  slides: StoryboardSlide[];
  photoById: Map<string, PhotoAsset>;
  audioTrack: AudioTrackState | null;
  onExportPrimary: () => void;
}

export const ReelPreviewModal: React.FC<ReelPreviewModalProps> = ({
  isOpen,
  creationMode,
  onClose,
  slides,
  photoById,
  audioTrack,
  onExportPrimary,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [assetsReady, setAssetsReady] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const videoElementsRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const activeVideoSlideIdxRef = useRef<number>(-1);

  const timeline = useMemo(() => {
    const starts: number[] = [];
    let cursor = 0;
    for (const s of slides) {
      starts.push(cursor);
      cursor += s.durationSec;
    }
    return { starts, totalDuration: Math.max(0.5, cursor) };
  }, [slides]);

  // Preload images and prepare local HTMLVideoElement instances for any uploaded video clips
  useEffect(() => {
    if (!isOpen || slides.length === 0) return;
    let cancelled = false;
    setAssetsReady(false);
    activeVideoSlideIdxRef.current = -1;

    (async () => {
      const vids = new Map<string, HTMLVideoElement>();
      for (const slide of slides) {
        const p1 = photoById.get(slide.primaryPhotoId);
        if (p1) {
          await loadCachedImage(p1.objectUrl);
          if (p1.mediaType === 'video' && p1.videoUrl && !vids.has(p1.id)) {
            const vid = document.createElement('video');
            vid.src = p1.videoUrl;
            vid.muted = true;
            vid.playsInline = true;
            vid.preload = 'auto';
            await new Promise<void>((resolve) => {
              vid.onloadeddata = () => resolve();
              vid.onerror = () => resolve();
            });
            vids.set(p1.id, vid);
          }
        }
        if (slide.secondaryPhotoId) {
          const p2 = photoById.get(slide.secondaryPhotoId);
          if (p2) await loadCachedImage(p2.objectUrl);
        }
        if (slide.tertiaryPhotoId) {
          const p3 = photoById.get(slide.tertiaryPhotoId);
          if (p3) await loadCachedImage(p3.objectUrl);
        }
        if (cancelled) return;
      }
      videoElementsRef.current = vids;
      setAssetsReady(true);
      setElapsedSec(0);
      setIsPlaying(true);
    })();

    return () => {
      cancelled = true;
      videoElementsRef.current.forEach((v) => v.pause());
      videoElementsRef.current.clear();
    };
  }, [isOpen, slides, photoById]);

  const stopAudio = () => {
    if (audioSourceRef.current) {
      try {
        audioSourceRef.current.stop();
      } catch {
        // ignore already stopped
      }
      audioSourceRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    gainNodeRef.current = null;
  };

  const startAudioAt = (offsetSec: number) => {
    stopAudio();
    if (creationMode !== 'reel' || !audioTrack?.audioBuffer) return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.value = isMuted ? 0 : 0.85;
      const src = ctx.createBufferSource();
      src.buffer = audioTrack.audioBuffer;
      src.loop = true;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start(0, offsetSec % Math.max(0.5, audioTrack.durationSec));
      audioCtxRef.current = ctx;
      audioSourceRef.current = src;
      gainNodeRef.current = gain;
    } catch {
      // Browser autoplay policy may wait for click
    }
  };

  useEffect(() => {
    if (gainNodeRef.current) {
      gainNodeRef.current.gain.value = isMuted ? 0 : 0.85;
    }
  }, [isMuted]);

  // Playback animation loop
  useEffect(() => {
    if (!isOpen || !assetsReady) return;

    if (!isPlaying) {
      stopAudio();
      videoElementsRef.current.forEach((v) => v.pause());
      return;
    }

    startAudioAt(elapsedSec);
    let rafId = 0;
    let lastPerf = performance.now();

    const loop = (now: number) => {
      const dt = (now - lastPerf) / 1000;
      lastPerf = now;
      setElapsedSec((prev) => {
        const next = prev + dt;
        if (next >= timeline.totalDuration) {
          startAudioAt(0);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(rafId);
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, assetsReady, isPlaying, timeline.totalDuration, creationMode]);

  const currentSlideIdx = useMemo(() => {
    for (let i = timeline.starts.length - 1; i >= 0; i--) {
      if (elapsedSec >= timeline.starts[i]) return i;
    }
    return 0;
  }, [elapsedSec, timeline.starts]);

  // Render live frame with real video clip playback or smooth Reel Ken Burns zoom
  useEffect(() => {
    if (!isOpen || !assetsReady || slides.length === 0) return;
    const out = canvasRef.current;
    const slide = slides[currentSlideIdx];
    if (!out || !slide) return;

    const vidEl = videoElementsRef.current.get(slide.primaryPhotoId) ?? null;

    if (activeVideoSlideIdxRef.current !== currentSlideIdx) {
      videoElementsRef.current.forEach((v) => {
        if (v !== vidEl && !v.paused) v.pause();
      });
      if (vidEl) {
        vidEl.currentTime = slide.trimStartSec;
        if (isPlaying) void vidEl.play().catch(() => {});
      }
      activeVideoSlideIdxRef.current = currentSlideIdx;
    }

    const slideElapsed = Math.max(0, elapsedSec - timeline.starts[currentSlideIdx]);
    const motionProgress =
      creationMode === 'reel'
        ? Math.min(1, slideElapsed / Math.max(0.15, slide.durationSec))
        : undefined;

    void renderSlideToCanvas(out, slide, photoById, 540, 960, {
      liveVideoElement: vidEl,
      motionProgress,
    });
  }, [
    isOpen,
    assetsReady,
    slides,
    currentSlideIdx,
    elapsedSec,
    timeline.starts,
    photoById,
    creationMode,
    isPlaying,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeAsset = slides[currentSlideIdx]
    ? photoById.get(slides[currentSlideIdx].primaryPhotoId)
    : undefined;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[440px] rounded-2xl border border-white/[0.12] bg-[#13161B] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-white/[0.08] flex items-center justify-between">
          <div className="flex items-center gap-2 text-[13px] tabular-nums">
            <span className="font-semibold text-white">
              {creationMode === 'story' ? 'Story Deck Preview' : '9:16 Reel Preview'}
            </span>
            <span className="text-[#6B7280]" aria-hidden="true">·</span>
            <span className="font-mono text-[#9BA3B0]">
              {String(currentSlideIdx + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
            </span>
            {activeAsset?.mediaType === 'video' && (
              <>
                <span className="text-[#6B7280]" aria-hidden="true">·</span>
                <span className="font-mono text-[11px] text-[#60A5FA]">MOV</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close preview"
            className="p-1.5 rounded-md text-[#8C93A0] hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 9:16 Viewport */}
        <div className="p-5 flex flex-col items-center">
          <div className="relative w-[290px] aspect-[9/16] rounded-xl overflow-hidden bg-black ring-1 ring-white/[0.12]">
            <canvas
              ref={canvasRef}
              width={540}
              height={960}
              className="w-full h-full object-cover block"
            />
            {!assetsReady && (
              <div className="absolute inset-0 bg-[#111317] flex items-center justify-center">
                <span className="text-[12px] font-mono text-[#8C93A0]">
                  Preparing 9:16 media…
                </span>
              </div>
            )}
          </div>

          {/* Interactive Timeline + Beat Markers */}
          <div className="w-full mt-4 space-y-1.5">
            <div
              role="slider"
              aria-label="Preview playhead"
              aria-valuemin={0}
              aria-valuemax={timeline.totalDuration}
              aria-valuenow={elapsedSec}
              tabIndex={0}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                const nextTime = ratio * timeline.totalDuration;
                setElapsedSec(nextTime);
                if (isPlaying) startAudioAt(nextTime);
              }}
              className="relative h-2.5 w-full rounded-full bg-white/[0.08] cursor-pointer overflow-hidden"
            >
              <div
                className="h-full bg-[#3B82F6] rounded-full"
                style={{ width: `${(elapsedSec / timeline.totalDuration) * 100}%` }}
              />
              {timeline.starts.slice(1).map((t, idx) => (
                <div
                  key={idx}
                  className="absolute top-0 bottom-0 w-[1px] bg-white/40 pointer-events-none"
                  style={{ left: `${(t / timeline.totalDuration) * 100}%` }}
                />
              ))}
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#8C93A0]">
              <span>{elapsedSec.toFixed(1)}s</span>
              <span>
                {creationMode === 'reel' && audioTrack
                  ? `${audioTrack.bpm} BPM synced`
                  : '1080×1920 Storyboard'}
              </span>
              <span>{timeline.totalDuration.toFixed(1)}s</span>
            </div>
          </div>

          {/* Controls */}
          <div className="w-full mt-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium rounded-lg bg-white/[0.1] hover:bg-white/[0.16] text-white transition-colors cursor-pointer"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setElapsedSec(0);
                  if (isPlaying) startAudioAt(0);
                }}
                aria-label="Restart playback"
                className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#C8CDD6] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {creationMode === 'reel' && audioTrack && (
                <button
                  type="button"
                  onClick={() => setIsMuted((m) => !m)}
                  aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
                  className="p-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[#C8CDD6] transition-colors cursor-pointer"
                >
                  {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onExportPrimary();
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[12px] font-medium rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{creationMode === 'story' ? 'Export PNGs' : 'Export Video'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
