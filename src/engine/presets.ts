import {
  AudioTrackState,
  BurstCluster,
  CreationMode,
  FramingMode,
  MediaFilterMode,
  PhotoAsset,
  SceneCluster,
  StoryboardSlide,
  StoryLayoutTemplate,
  VibePreset,
} from '../types';

export const PREBUILT_STORY_LAYOUTS: StoryLayoutTemplate[] = [
  {
    id: 'blurBackdrop',
    name: 'Scrapbook Blur',
    subtitle: 'Rounded card over color-matched blur',
    slots: 1,
  },
  {
    id: 'twoUpStack',
    name: '2-Up Vertical',
    subtitle: 'Pairs 2 photos cleanly top & bottom',
    slots: 2,
  },
  {
    id: 'threeUpStrip',
    name: '3-Up Film Strip',
    subtitle: '35mm vertical 3-frame contact sheet',
    slots: 3,
  },
  {
    id: 'collageHeroTwo',
    name: 'Collage 1 + 2',
    subtitle: 'Large Hero above 2 detail frames',
    slots: 3,
  },
  {
    id: 'polaroid',
    name: 'Archival Polaroid',
    subtitle: 'Matte border with lens EXIF chin',
    slots: 1,
  },
  {
    id: 'magazineCover',
    name: 'Editorial Cover',
    subtitle: 'Framed monograph with title & date',
    slots: 1,
  },
  {
    id: 'saliencyCrop',
    name: 'Full Bleed 9:16',
    subtitle: 'Saliency-centered edge-to-edge crop',
    slots: 1,
  },
];

export const BUILT_IN_PRESETS: VibePreset[] = [
  {
    id: 'film-dump',
    name: 'Film Dump',
    subtitle: '8–12 Heroes · 2-Up Landscapes · EXIF Stamp',
    outputFormat: 'stories',
    minShots: 4,
    maxShots: 12,
    defaultFraming: 'blurBackdrop',
    stackLandscapePairs: true,
    filmGrain: 0.28,
    warmToneCurve: 0.42,
    vignette: 0.22,
    stampExif: true,
    beatSync: false,
    defaultSlideDurationSec: 2.4,
    captionTemplates: [],
    sceneWindowMinutes: 10,
    burstDistanceThreshold: 0.25,
  },
  {
    id: 'beat-sync-flashback',
    name: 'Beat-Sync Flashback',
    subtitle: 'Onset-Cut Sequence · Photos & Video Clips',
    outputFormat: 'reel',
    minShots: 6,
    maxShots: 28,
    defaultFraming: 'saliencyCrop',
    stackLandscapePairs: false,
    filmGrain: 0.16,
    warmToneCurve: 0.24,
    vignette: 0.18,
    stampExif: false,
    beatSync: true,
    defaultSlideDurationSec: 0.51,
    captionTemplates: ['Kyoto Flashback'],
    sceneWindowMinutes: 10,
    burstDistanceThreshold: 0.25,
  },
  {
    id: 'chronological-mini-vlog',
    name: 'Chronological Mini-Vlog',
    subtitle: '1 Hero per Scene · Motion Clips · Hook Templates',
    outputFormat: 'reel',
    minShots: 4,
    maxShots: 14,
    defaultFraming: 'saliencyCrop',
    stackLandscapePairs: false,
    filmGrain: 0.12,
    warmToneCurve: 0.18,
    vignette: 0.14,
    stampExif: true,
    beatSync: false,
    defaultSlideDurationSec: 1.9,
    captionTemplates: [
      'Day 1 · Early Light',
      'Morning Coffee',
      'Afternoon Coast',
      'Golden Hour',
      'Blue Hour Dusk',
      'Late Night Counter',
    ],
    sceneWindowMinutes: 10,
    burstDistanceThreshold: 0.25,
  },
];

export interface StoryboardBuildOptions {
  creationMode: CreationMode;
  mediaFilter: MediaFilterMode;
  storyLayoutOverride?: FramingMode | null;
}

export function generateStoryboardFromPreset(
  preset: VibePreset,
  photos: PhotoAsset[],
  scenes: SceneCluster[],
  bursts: BurstCluster[],
  audioTrack: AudioTrackState | null,
  options: StoryboardBuildOptions = {
    creationMode: preset.outputFormat === 'reel' ? 'reel' : 'story',
    mediaFilter: 'all',
    storyLayoutOverride: null,
  }
): StoryboardSlide[] {
  if (photos.length === 0 || bursts.length === 0) return [];

  const photoById = new Map(photos.map((p) => [p.id, p]));
  const burstById = new Map(bursts.map((b) => [b.id, b]));

  const matchesFilter = (asset: PhotoAsset): boolean => {
    if (options.mediaFilter === 'photosOnly') return asset.mediaType === 'photo';
    if (options.mediaFilter === 'videosOnly') return asset.mediaType === 'video';
    return true;
  };

  let selectedHeroes: PhotoAsset[] = [];

  if (preset.id === 'chronological-mini-vlog') {
    for (const scene of scenes) {
      const sceneHeroes = scene.burstIds
        .map((bid) => burstById.get(bid))
        .filter((b): b is BurstCluster => Boolean(b))
        .map((b) => photoById.get(b.heroId))
        .filter((p): p is PhotoAsset => p !== undefined && matchesFilter(p))
        .sort((a, b) => b.quality.compositeScore - a.quality.compositeScore);
      if (sceneHeroes.length > 0) {
        selectedHeroes.push(sceneHeroes[0]);
      }
    }
    selectedHeroes = selectedHeroes.slice(0, preset.maxShots);
  } else if (options.creationMode === 'reel' && preset.beatSync) {
    const allHeroes = bursts
      .map((b) => photoById.get(b.heroId))
      .filter((p): p is PhotoAsset => p !== undefined && matchesFilter(p))
      .sort((a, b) => a.exif.timestamp - b.exif.timestamp);

    selectedHeroes = allHeroes.slice(0, preset.maxShots);

    // Include sharp alternate frames if beat track has more beats than heroes
    if (
      audioTrack &&
      audioTrack.beatTimestamps.length > selectedHeroes.length &&
      selectedHeroes.length < 12
    ) {
      const extras = photos
        .filter((p) => !p.isHero && matchesFilter(p) && p.quality.sharpness >= 50)
        .sort((a, b) => b.quality.compositeScore - a.quality.compositeScore);
      for (const extra of extras) {
        if (selectedHeroes.length >= Math.min(preset.maxShots, audioTrack.beatTimestamps.length)) {
          break;
        }
        selectedHeroes.push(extra);
      }
    }
  } else {
    selectedHeroes = bursts
      .map((b) => photoById.get(b.heroId))
      .filter((p): p is PhotoAsset => p !== undefined && matchesFilter(p))
      .sort((a, b) => b.quality.compositeScore - a.quality.compositeScore)
      .slice(0, preset.maxShots)
      .sort((a, b) => a.exif.timestamp - b.exif.timestamp);
  }

  if (selectedHeroes.length === 0) return [];

  const slides: StoryboardSlide[] = [];
  const forcedLayout =
    options.creationMode === 'story' ? options.storyLayoutOverride ?? null : null;

  // Multi-slot prebuilt Story Layouts (3-Up Film Strip, Collage 1+2, or 2-Up Vertical)
  if (forcedLayout === 'threeUpStrip' || forcedLayout === 'collageHeroTwo') {
    for (let i = 0; i < selectedHeroes.length; i += 3) {
      const a = selectedHeroes[i];
      const b = selectedHeroes[i + 1] ?? selectedHeroes[(i + 1) % selectedHeroes.length];
      const c = selectedHeroes[i + 2] ?? selectedHeroes[(i + 2) % selectedHeroes.length];

      slides.push({
        id: `slide-${slides.length + 1}-${a.id}`,
        order: slides.length,
        primaryPhotoId: a.id,
        secondaryPhotoId: b?.id,
        tertiaryPhotoId: c?.id,
        burstId: a.burstId,
        secondaryBurstId: b?.burstId,
        tertiaryBurstId: c?.burstId,
        framingMode: forcedLayout,
        caption: preset.captionTemplates[slides.length] ?? '',
        showExifStamp: preset.stampExif,
        filmGrain: preset.filmGrain,
        warmToneCurve: preset.warmToneCurve,
        vignette: preset.vignette,
        durationSec: preset.defaultSlideDurationSec,
        trimStartSec: a.trimStartSec ?? 0,
      });
    }
    return slides;
  }

  if (forcedLayout === 'twoUpStack') {
    for (let i = 0; i < selectedHeroes.length; i += 2) {
      const a = selectedHeroes[i];
      const b = selectedHeroes[i + 1] ?? selectedHeroes[(i + 1) % selectedHeroes.length];
      slides.push({
        id: `slide-${slides.length + 1}-${a.id}`,
        order: slides.length,
        primaryPhotoId: a.id,
        secondaryPhotoId: b?.id,
        burstId: a.burstId,
        secondaryBurstId: b?.burstId,
        framingMode: 'twoUpStack',
        caption: preset.captionTemplates[slides.length] ?? '',
        showExifStamp: preset.stampExif,
        filmGrain: preset.filmGrain,
        warmToneCurve: preset.warmToneCurve,
        vignette: preset.vignette,
        durationSec: preset.defaultSlideDurationSec,
        trimStartSec: a.trimStartSec ?? 0,
      });
    }
    return slides;
  }

  // Default Film Dump landscape 2-up auto-stacking in Story mode when no single-frame override is forced
  if (
    options.creationMode === 'story' &&
    !forcedLayout &&
    preset.stackLandscapePairs
  ) {
    let i = 0;
    while (i < selectedHeroes.length) {
      const current = selectedHeroes[i];
      const next = selectedHeroes[i + 1];

      if (current.isLandscape && next && next.isLandscape) {
        slides.push({
          id: `slide-${slides.length + 1}-${current.id}`,
          order: slides.length,
          primaryPhotoId: current.id,
          secondaryPhotoId: next.id,
          burstId: current.burstId,
          secondaryBurstId: next.burstId,
          framingMode: 'twoUpStack',
          caption: preset.captionTemplates[slides.length] ?? '',
          showExifStamp: preset.stampExif,
          filmGrain: preset.filmGrain,
          warmToneCurve: preset.warmToneCurve,
          vignette: preset.vignette,
          durationSec: preset.defaultSlideDurationSec,
          trimStartSec: current.trimStartSec ?? 0,
        });
        i += 2;
      } else {
        slides.push({
          id: `slide-${slides.length + 1}-${current.id}`,
          order: slides.length,
          primaryPhotoId: current.id,
          burstId: current.burstId,
          framingMode: current.isLandscape ? preset.defaultFraming : 'saliencyCrop',
          caption: preset.captionTemplates[slides.length] ?? '',
          showExifStamp: preset.stampExif,
          filmGrain: preset.filmGrain,
          warmToneCurve: preset.warmToneCurve,
          vignette: preset.vignette,
          durationSec: preset.defaultSlideDurationSec,
          trimStartSec: current.trimStartSec ?? 0,
        });
        i += 1;
      }
    }
    return slides;
  }

  // Standard 1-per-slide sequence (Stories with single-slot prebuilt layout OR Reels with Photos + Video Clips)
  selectedHeroes.forEach((hero, idx) => {
    let durationSec =
      hero.mediaType === 'video' && options.creationMode === 'reel'
        ? Math.min(2.6, Math.max(1.2, hero.videoDurationSec ?? 2.2))
        : preset.defaultSlideDurationSec;
    let beatTimestampSec: number | undefined = undefined;

    if (
      options.creationMode === 'reel' &&
      preset.beatSync &&
      audioTrack &&
      audioTrack.beatTimestamps.length > 1
    ) {
      const beatIdx = idx % (audioTrack.beatTimestamps.length - 1);
      const start = audioTrack.beatTimestamps[beatIdx];
      const end = audioTrack.beatTimestamps[beatIdx + 1];
      beatTimestampSec = start;
      // Give video clips a 2-beat window when possible so motion shines cleanly
      const spanEnd =
        hero.mediaType === 'video' && beatIdx + 2 < audioTrack.beatTimestamps.length
          ? audioTrack.beatTimestamps[beatIdx + 2]
          : end;
      durationSec = Math.max(0.32, Math.min(2.4, Number((spanEnd - start).toFixed(3))));
    }

    const framingMode: FramingMode =
      forcedLayout ??
      (options.creationMode === 'reel'
        ? 'saliencyCrop'
        : hero.isLandscape
          ? preset.defaultFraming
          : 'saliencyCrop');

    const defaultCaption =
      forcedLayout === 'magazineCover'
        ? preset.captionTemplates[idx] ?? `Kyoto · Frame ${String(idx + 1).padStart(2, '0')}`
        : preset.captionTemplates[idx] ?? '';

    slides.push({
      id: `slide-${idx + 1}-${hero.id}`,
      order: idx,
      primaryPhotoId: hero.id,
      burstId: hero.burstId,
      framingMode,
      caption: defaultCaption,
      showExifStamp: preset.stampExif,
      filmGrain: preset.filmGrain,
      warmToneCurve: preset.warmToneCurve,
      vignette: preset.vignette,
      durationSec,
      trimStartSec: hero.trimStartSec ?? 0,
      beatTimestampSec,
    });
  });

  return slides;
}

export function validatePresetsJson(rawJson: string): {
  presets: VibePreset[] | null;
  error: string | null;
} {
  try {
    const parsed = JSON.parse(rawJson);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return { presets: null, error: 'Presets JSON must be a non-empty array of preset objects.' };
    }
    for (const item of parsed) {
      if (!item || typeof item.id !== 'string' || typeof item.name !== 'string') {
        return { presets: null, error: 'Each preset must include string "id" and "name" fields.' };
      }
      if (item.outputFormat !== 'stories' && item.outputFormat !== 'reel') {
        return {
          presets: null,
          error: `Preset "${item.name}" outputFormat must be "stories" or "reel".`,
        };
      }
    }
    return { presets: parsed as VibePreset[], error: null };
  } catch (err) {
    return {
      presets: null,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}
