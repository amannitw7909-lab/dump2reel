import React from 'react';
import { Download } from 'lucide-react';
import { FramingMode, PhotoAsset, StoryboardSlide } from '../types';
import { formatExifStamp } from '../engine/exifParser';
import { exportSingleStoryPng } from '../engine/imageComposer';
import { PREBUILT_STORY_LAYOUTS } from '../engine/presets';

interface SlideInspectorProps {
  slide: StoryboardSlide | null;
  slideIndex: number;
  photoById: Map<string, PhotoAsset>;
  onUpdateSlide: (slideId: string, patch: Partial<StoryboardSlide>) => void;
}

const QUICK_CAPTIONS = ['Day 1', 'Morning Light', 'Golden Hour', 'After Dark', ''];

export const SlideInspector: React.FC<SlideInspectorProps> = ({
  slide,
  slideIndex,
  photoById,
  onUpdateSlide,
}) => {
  if (!slide) {
    return (
      <aside className="w-[292px] shrink-0 border-l border-white/[0.08] bg-[#121418] p-6 flex flex-col justify-center text-center">
        <p className="text-[13px] font-medium text-[#9BA3B0]">No slide selected</p>
        <p className="text-[12px] text-[#6B7280] mt-1">
          Click any 9:16 frame in the storyboard to customize layout, clip trim, film tone, or captions.
        </p>
      </aside>
    );
  }

  const primary = photoById.get(slide.primaryPhotoId);
  const isVideo = primary?.mediaType === 'video';
  const maxTrimStart = Math.max(0, (primary?.videoDurationSec ?? 4.0) - 0.5);

  return (
    <aside className="w-[292px] shrink-0 border-l border-white/[0.08] bg-[#121418] overflow-y-auto">
      <div className="p-4 space-y-5">
        {/* Slide Header */}
        <div className="flex items-center justify-between">
          <div className="min-w-0">
            <h2 className="text-[13px] font-semibold text-white">
              Slide {String(slideIndex + 1).padStart(2, '0')} · {isVideo ? 'Video Clip' : 'Photo'}
            </h2>
            {primary && (
              <p className="text-[11px] font-mono text-[#7D8592] mt-0.5 truncate max-w-[185px]">
                {primary.filename}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void exportSingleStoryPng(slide, photoById, slideIndex)}
            title="Export this slide as 1080×1920 PNG"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-md bg-white/[0.07] hover:bg-white/[0.12] text-[#ECEEF2] transition-colors cursor-pointer shrink-0"
          >
            <Download className="w-3 h-3" />
            <span>PNG</span>
          </button>
        </div>

        {/* All 7 Prebuilt 9:16 Layout Overrides */}
        <section className="space-y-2.5">
          <label className="block text-[12px] font-medium text-[#8C93A0]">
            Slide 9:16 Layout
          </label>
          <div className="grid grid-cols-2 gap-1.5">
            {PREBUILT_STORY_LAYOUTS.map((opt) => {
              const active = slide.framingMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() =>
                    onUpdateSlide(slide.id, { framingMode: opt.id as FramingMode })
                  }
                  className={`px-2 py-2 text-[11.5px] font-medium rounded-lg border text-center transition-colors truncate cursor-pointer ${
                    active
                      ? 'bg-[#3B82F6]/16 border-[#3B82F6] text-white'
                      : 'bg-[#181B20] border-white/[0.07] text-[#9BA3B0] hover:text-white'
                  }`}
                >
                  {opt.name}
                </button>
              );
            })}
          </div>
        </section>

        {/* Video Clip Trim Controls (shown when slide primary asset is a video recording) */}
        {isVideo && primary && (
          <>
            <div className="border-t border-white/[0.07]" />
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[12px] font-medium text-[#8C93A0]">Video Clip Trim</h3>
                <span className="text-[11px] font-mono tabular-nums text-[#C8CDD6]">
                  Source {(primary.videoDurationSec ?? 4.0).toFixed(1)}s
                </span>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[12px] tabular-nums">
                  <span className="text-[#C8CDD6]">Trim In Point</span>
                  <span className="font-mono text-[#8C93A0]">
                    {slide.trimStartSec.toFixed(1)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxTrimStart}
                  step={0.1}
                  value={Math.min(slide.trimStartSec, maxTrimStart)}
                  onChange={(e) =>
                    onUpdateSlide(slide.id, { trimStartSec: Number(e.target.value) })
                  }
                  className="w-full accent-[#3B82F6] cursor-pointer"
                />
              </div>
            </section>
          </>
        )}

        <div className="border-t border-white/[0.07]" />

        {/* Overlay & EXIF Stamp */}
        <section className="space-y-3">
          <div className="space-y-1.5">
            <label
              htmlFor="slide-caption-input"
              className="block text-[12px] font-medium text-[#8C93A0]"
            >
              Caption / Title Overlay
            </label>
            <input
              id="slide-caption-input"
              type="text"
              value={slide.caption}
              onChange={(e) => onUpdateSlide(slide.id, { caption: e.target.value })}
              placeholder="e.g. Day 1 · Golden Hour"
              className="w-full px-3 py-2 text-[13px] rounded-lg bg-[#181B20] border border-white/[0.1] text-white placeholder-[#5B6370] focus:outline-none focus:border-[#3B82F6]"
            />
            <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1">
              {QUICK_CAPTIONS.map((tpl) => (
                <button
                  key={tpl || 'clear'}
                  type="button"
                  onClick={() => onUpdateSlide(slide.id, { caption: tpl })}
                  className="text-[11px] text-[#7D8592] hover:text-[#ECEEF2] transition-colors cursor-pointer"
                >
                  {tpl || 'Clear'}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between pt-1 cursor-pointer">
            <span className="text-[12px] text-[#C8CDD6]">
              EXIF Corner Stamp {primary ? `(${formatExifStamp(primary.exif)})` : ''}
            </span>
            <input
              type="checkbox"
              checked={slide.showExifStamp}
              onChange={(e) =>
                onUpdateSlide(slide.id, { showExifStamp: e.target.checked })
              }
              className="accent-[#3B82F6] w-4 h-4 rounded cursor-pointer"
            />
          </label>
        </section>

        <div className="border-t border-white/[0.07]" />

        {/* CoreImage Film Look Controls */}
        <section className="space-y-3.5">
          <h3 className="text-[12px] font-medium text-[#8C93A0]">Film Look &amp; Timing</h3>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px] tabular-nums">
              <span className="text-[#C8CDD6]">Warm Tone Curve</span>
              <span className="font-mono text-[#8C93A0]">
                {Math.round(slide.warmToneCurve * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={slide.warmToneCurve}
              onChange={(e) =>
                onUpdateSlide(slide.id, { warmToneCurve: Number(e.target.value) })
              }
              className="w-full accent-[#3B82F6] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px] tabular-nums">
              <span className="text-[#C8CDD6]">Film Grain</span>
              <span className="font-mono text-[#8C93A0]">
                {Math.round(slide.filmGrain * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={slide.filmGrain}
              onChange={(e) =>
                onUpdateSlide(slide.id, { filmGrain: Number(e.target.value) })
              }
              className="w-full accent-[#3B82F6] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px] tabular-nums">
              <span className="text-[#C8CDD6]">Vignette</span>
              <span className="font-mono text-[#8C93A0]">
                {Math.round(slide.vignette * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.02}
              value={slide.vignette}
              onChange={(e) =>
                onUpdateSlide(slide.id, { vignette: Number(e.target.value) })
              }
              className="w-full accent-[#3B82F6] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[12px] tabular-nums">
              <span className="text-[#C8CDD6]">Slide Duration</span>
              <span className="font-mono text-[#8C93A0]">
                {slide.durationSec.toFixed(2)}s
              </span>
            </div>
            <input
              type="range"
              min={0.28}
              max={4.5}
              step={0.05}
              value={slide.durationSec}
              onChange={(e) =>
                onUpdateSlide(slide.id, { durationSec: Number(e.target.value) })
              }
              className="w-full accent-[#3B82F6] cursor-pointer"
            />
          </div>
        </section>

        <div className="border-t border-white/[0.07]" />

        {/* Local Curation Quality Analysis */}
        {primary && (
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[12px] font-medium text-[#8C93A0]">
                Local Quality Metrics
              </h3>
              <span className="text-[12px] font-mono tabular-nums text-white">
                {primary.quality.compositeScore} / 100
              </span>
            </div>

            <div className="space-y-2.5">
              {[
                { label: 'Laplacian Sharpness', value: primary.quality.sharpness },
                { label: 'Exposure Balance', value: primary.quality.exposure },
                { label: 'Attention Saliency', value: primary.quality.saliency },
              ].map((metric) => (
                <div key={metric.label} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] tabular-nums">
                    <span className="text-[#9BA3B0]">{metric.label}</span>
                    <span className="font-mono text-[#D5D9E0]">{metric.value}</span>
                  </div>
                  <div className="h-1 w-full rounded-full bg-white/[0.08] overflow-hidden">
                    <div
                      className="h-full bg-[#3B82F6]/85 rounded-full"
                      style={{ width: `${metric.value}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-2 space-y-1.5 text-[11px] font-mono tabular-nums text-[#8C93A0]">
              <div className="flex justify-between">
                <span>Source</span>
                <span className="text-[#C8CDD6]">{primary.exif.cameraModel}</span>
              </div>
              <div className="flex justify-between">
                <span>Optics</span>
                <span className="text-[#C8CDD6]">
                  {primary.exif.focalLengthMm}mm · f/{primary.exif.aperture} · ISO {primary.exif.iso}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Dimensions</span>
                <span className="text-[#C8CDD6]">
                  {primary.width} × {primary.height}
                </span>
              </div>
              {primary.exif.gpsLat !== undefined && primary.exif.gpsLon !== undefined && (
                <div className="flex justify-between">
                  <span>GPS</span>
                  <span className="text-[#C8CDD6]">
                    {primary.exif.gpsLat.toFixed(3)}, {primary.exif.gpsLon.toFixed(3)}
                  </span>
                </div>
              )}
            </div>
          </section>
        )}
      </div>
    </aside>
  );
};
