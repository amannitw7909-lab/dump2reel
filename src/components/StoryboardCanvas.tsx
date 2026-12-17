import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Download,
  Film,
  GripVertical,
  Layers,
  LayoutGrid,
  Play,
  SlidersHorizontal,
  Video,
  X,
} from 'lucide-react';
import {
  BurstCluster,
  CreationMode,
  PhotoAsset,
  StoryboardSlide,
} from '../types';
import { exportSingleStoryPng, renderSlideToCanvas } from '../engine/imageComposer';

interface SlideCardProps {
  slide: StoryboardSlide;
  index: number;
  photoById: Map<string, PhotoAsset>;
  burst: BurstCluster | undefined;
  isSelected: boolean;
  isBurstOpen: boolean;
  isDragTarget: boolean;
  onSelect: () => void;
  onToggleBurst: () => void;
  onSwapBurstHero: (newPhotoId: string) => void;
  onDragStart: () => void;
  onDragOver: (e: React.DragEvent) => void;
  onDrop: () => void;
  onDragEnd: () => void;
}

const SlideCanvasCard: React.FC<SlideCardProps> = ({
  slide,
  index,
  photoById,
  burst,
  isSelected,
  isBurstOpen,
  isDragTarget,
  onSelect,
  onToggleBurst,
  onSwapBurstHero,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [rendering, setRendering] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const canvas = canvasRef.current;
    if (!canvas) return;
    setRendering(true);

    renderSlideToCanvas(canvas, slide, photoById, 360, 640)
      .then(() => {
        if (!cancelled) setRendering(false);
      })
      .catch(() => {
        if (!cancelled) setRendering(false);
      });

    return () => {
      cancelled = true;
    };
  }, [slide, photoById]);

  const candidates = (burst?.photoIds ?? [])
    .map((id) => photoById.get(id))
    .filter((p): p is PhotoAsset => Boolean(p));

  const primary = photoById.get(slide.primaryPhotoId);
  const isVideo = primary?.mediaType === 'video';

  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`relative group flex flex-col w-[212px] shrink-0 select-none transition-transform duration-150 ${
        isDragTarget ? 'scale-[1.02]' : ''
      }`}
    >
      {/* 9:16 Live Composed Frame */}
      <div
        role="button"
        tabIndex={0}
        onClick={onSelect}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect();
          }
        }}
        className={`relative aspect-[9/16] w-full rounded-xl overflow-hidden bg-[#15181D] cursor-pointer transition-all duration-150 ${
          isSelected
            ? 'ring-2 ring-[#3B82F6] ring-offset-2 ring-offset-[#0D0E10]'
            : isDragTarget
              ? 'ring-2 ring-white/50'
              : 'ring-1 ring-white/[0.1] hover:ring-white/[0.26]'
        }`}
      >
        <canvas
          ref={canvasRef}
          width={360}
          height={640}
          className="w-full h-full object-cover block"
        />

        {rendering && (
          <div className="absolute inset-0 bg-[#14161B] flex items-center justify-center">
            <span className="text-[11px] font-mono text-[#7D8592]">Composing…</span>
          </div>
        )}

        {/* Top subtle hover controls (Drag handle & single PNG export) */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity duration-150">
          <span
            title="Drag to reorder slide"
            className="p-1.5 rounded-md bg-black/70 text-white/85 backdrop-blur-sm cursor-grab active:cursor-grabbing"
          >
            <GripVertical className="w-3.5 h-3.5" />
          </span>
          <button
            type="button"
            title="Download 1080×1920 PNG"
            onClick={(e) => {
              e.stopPropagation();
              void exportSingleStoryPng(slide, photoById, index);
            }}
            className="p-1.5 rounded-md bg-black/70 hover:bg-black/90 text-white/90 backdrop-blur-sm transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Video indicator scrim (functional media-type signifier) */}
        {isVideo && (
          <div className="absolute bottom-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-black/70 backdrop-blur-sm text-[10.5px] font-mono tabular-nums text-white/95">
            <Video className="w-3 h-3 text-[#60A5FA]" />
            <span>MOV · {(primary.videoDurationSec ?? slide.durationSec).toFixed(1)}s</span>
          </div>
        )}
      </div>

      {/* Quiet Unboxed Slide Metadata Row */}
      <div className="mt-2.5 flex items-center justify-between gap-2 px-0.5">
        <div className="flex items-center gap-1.5 text-[12px] font-mono tabular-nums text-[#9BA3B0] truncate">
          <span className="text-[#ECEEF2] font-medium">
            {String(index + 1).padStart(2, '0')}
          </span>
          <span aria-hidden="true">·</span>
          <span>{slide.durationSec.toFixed(2)}s</span>
          {slide.beatTimestampSec !== undefined && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-[#3B82F6]">@{slide.beatTimestampSec.toFixed(1)}s</span>
            </>
          )}
        </div>

        {candidates.length > 1 ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleBurst();
            }}
            className={`inline-flex items-center gap-1 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isBurstOpen ? 'text-white' : 'text-[#3B82F6] hover:text-[#60A5FA]'
            }`}
          >
            <Layers className="w-3 h-3" />
            <span>Burst ({candidates.length})</span>
          </button>
        ) : (
          <span className="text-[11px] font-mono tabular-nums text-[#676F7D] shrink-0">
            {isVideo ? 'Clip' : primary ? `Q${primary.quality.compositeScore}` : ''}
          </span>
        )}
      </div>

      {/* 1-Click Burst Swapper Popover */}
      {isBurstOpen && candidates.length > 1 && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute z-40 left-0 top-[calc(100%+8px)] w-[370px] rounded-xl border border-white/[0.14] bg-[#16191F] shadow-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-[13px] font-semibold text-white">
                Burst Swapper · Slide {String(index + 1).padStart(2, '0')}
              </h3>
              <p className="text-[11px] text-[#8C93A0]">
                Pick any sibling frame to promote as Hero in 1 click.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleBurst}
              className="p-1 rounded-md text-[#8C93A0] hover:text-white hover:bg-white/[0.08] cursor-pointer"
              aria-label="Close Burst Swapper"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {candidates.map((candidate) => {
              const isCurrent = candidate.id === slide.primaryPhotoId;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  onClick={() => onSwapBurstHero(candidate.id)}
                  className={`text-left rounded-lg border p-2 transition-colors cursor-pointer ${
                    isCurrent
                      ? 'border-[#3B82F6] bg-[#3B82F6]/12'
                      : 'border-white/[0.08] bg-[#111317] hover:border-white/[0.22]'
                  }`}
                >
                  <div className="relative aspect-[4/3] w-full rounded-md overflow-hidden bg-[#0D0E10] mb-2">
                    <img
                      src={candidate.objectUrl}
                      alt={candidate.filename}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {isCurrent && (
                      <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-[#3B82F6] text-white flex items-center justify-center">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#ECEEF2]">
                    <span>{isCurrent ? 'Active Hero' : `Rank #${candidate.burstRank}`}</span>
                    <span className="font-mono tabular-nums text-[#9BA3B0]">
                      Score {candidate.quality.compositeScore}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] font-mono tabular-nums text-[#7D8592]">
                    Sharp {candidate.quality.sharpness} · Exp {candidate.quality.exposure}
                  </div>
                  {candidate.variantNote && (
                    <div className="mt-0.5 text-[11px] text-[#8C93A0] truncate">
                      {candidate.variantNote}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

interface StoryboardCanvasProps {
  creationMode: CreationMode;
  slides: StoryboardSlide[];
  photoById: Map<string, PhotoAsset>;
  burstById: Map<string, BurstCluster>;
  selectedSlideId: string | null;
  onSelectSlide: (id: string) => void;
  onReorderSlides: (fromIndex: number, toIndex: number) => void;
  onSwapBurstHero: (slideId: string, newPhotoId: string) => void;
  onOpenPreview: () => void;
  onLoadDemoTrip: () => void;
  presetName: string;
}

export const StoryboardCanvas: React.FC<StoryboardCanvasProps> = ({
  creationMode,
  slides,
  photoById,
  burstById,
  selectedSlideId,
  onSelectSlide,
  onReorderSlides,
  onSwapBurstHero,
  onOpenPreview,
  onLoadDemoTrip,
  presetName,
}) => {
  const [layoutMode, setLayoutMode] = useState<'grid' | 'filmstrip'>('grid');
  const [openBurstSlideId, setOpenBurstSlideId] = useState<string | null>(null);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const totalDuration = slides.reduce((sum, s) => sum + s.durationSec, 0);
  const videoSlideCount = slides.filter(
    (s) => photoById.get(s.primaryPhotoId)?.mediaType === 'video'
  ).length;

  return (
    <main
      className="flex-1 min-w-0 flex flex-col bg-[#0D0E10] overflow-hidden"
      onClick={() => {
        if (openBurstSlideId) setOpenBurstSlideId(null);
      }}
    >
      {/* Workspace Toolbar */}
      <div className="h-12 shrink-0 border-b border-white/[0.08] px-6 flex items-center justify-between gap-4 bg-[#101215]">
        <div className="flex items-center gap-2 text-[13px] text-[#9BA3B0] tabular-nums min-w-0">
          <span className="font-medium text-[#ECEEF2] whitespace-nowrap">
            {creationMode === 'story' ? 'Story Deck' : 'Reel Sequence'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="truncate">{presetName}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            {slides.length} {slides.length === 1 ? 'slide' : 'slides'}
          </span>
          {videoSlideCount > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap text-[#60A5FA]">
                {videoSlideCount} video {videoSlideCount === 1 ? 'clip' : 'clips'}
              </span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">{totalDuration.toFixed(1)}s</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Segmented Layout Control */}
          <div className="flex items-center p-0.5 rounded-lg bg-[#181B20] border border-white/[0.08]">
            <button
              type="button"
              onClick={() => setLayoutMode('grid')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'grid'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-[#8C93A0] hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Grid</span>
            </button>
            <button
              type="button"
              onClick={() => setLayoutMode('filmstrip')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                layoutMode === 'filmstrip'
                  ? 'bg-white/[0.12] text-white'
                  : 'text-[#8C93A0] hover:text-white'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>Filmstrip</span>
            </button>
          </div>

          <button
            type="button"
            disabled={slides.length === 0}
            onClick={onOpenPreview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-lg bg-white/[0.08] hover:bg-white/[0.14] disabled:opacity-40 text-white transition-colors whitespace-nowrap cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{creationMode === 'story' ? 'Preview Story' : 'Preview Reel'}</span>
          </button>
        </div>
      </div>

      {/* Storyboard Viewport */}
      {slides.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <SlidersHorizontal className="w-8 h-8 text-[#565E6B] mb-3" />
          <h2 className="font-display text-[17px] font-semibold text-white">
            No matching media in current filter
          </h2>
          <p className="text-[13px] text-[#8C93A0] max-w-md mt-1.5 leading-relaxed">
            Drop a folder containing photos and video recordings into the sidebar, switch the
            media filter to All, or load the Kyoto mixed-media demo trip.
          </p>
          <button
            type="button"
            onClick={onLoadDemoTrip}
            className="mt-5 px-4 py-2 text-[13px] font-medium rounded-lg bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors cursor-pointer"
          >
            Load Kyoto Autumn Demo Trip
          </button>
        </div>
      ) : layoutMode === 'grid' ? (
        <div className="flex-1 overflow-y-auto p-6 pb-48">
          <div className="flex flex-wrap gap-6">
            {slides.map((slide, idx) => (
              <SlideCanvasCard
                key={slide.id}
                slide={slide}
                index={idx}
                photoById={photoById}
                burst={burstById.get(slide.burstId)}
                isSelected={slide.id === selectedSlideId}
                isBurstOpen={openBurstSlideId === slide.id}
                isDragTarget={dragOverIdx === idx && draggedIdx !== idx}
                onSelect={() => onSelectSlide(slide.id)}
                onToggleBurst={() =>
                  setOpenBurstSlideId((prev) => (prev === slide.id ? null : slide.id))
                }
                onSwapBurstHero={(newPhotoId) => {
                  onSwapBurstHero(slide.id, newPhotoId);
                  setOpenBurstSlideId(null);
                }}
                onDragStart={() => setDraggedIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIdx(idx);
                }}
                onDrop={() => {
                  if (draggedIdx !== null && draggedIdx !== idx) {
                    onReorderSlides(draggedIdx, idx);
                  }
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-x-auto overflow-y-auto p-6 pb-48 flex items-start">
          <div className="flex items-start gap-6">
            {slides.map((slide, idx) => (
              <SlideCanvasCard
                key={slide.id}
                slide={slide}
                index={idx}
                photoById={photoById}
                burst={burstById.get(slide.burstId)}
                isSelected={slide.id === selectedSlideId}
                isBurstOpen={openBurstSlideId === slide.id}
                isDragTarget={dragOverIdx === idx && draggedIdx !== idx}
                onSelect={() => onSelectSlide(slide.id)}
                onToggleBurst={() =>
                  setOpenBurstSlideId((prev) => (prev === slide.id ? null : slide.id))
                }
                onSwapBurstHero={(newPhotoId) => {
                  onSwapBurstHero(slide.id, newPhotoId);
                  setOpenBurstSlideId(null);
                }}
                onDragStart={() => setDraggedIdx(idx)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOverIdx(idx);
                }}
                onDrop={() => {
                  if (draggedIdx !== null && draggedIdx !== idx) {
                    onReorderSlides(draggedIdx, idx);
                  }
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
              />
            ))}
          </div>
        </div>
      )}
    </main>
  );
};
