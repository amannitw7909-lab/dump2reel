export type MediaType = 'photo' | 'video';

export type CreationMode = 'story' | 'reel';

export type MediaFilterMode = 'all' | 'photosOnly' | 'videosOnly';

export interface ExifMetadata {
  timestamp: number; // Unix ms
  focalLengthMm: number;
  aperture: number;
  iso: number;
  cameraModel: string;
  gpsLat?: number;
  gpsLon?: number;
  orientation: number;
}

export interface SaliencyBox {
  x: number; // normalized 0..1
  y: number;
  w: number;
  h: number;
}

export interface QualityMetrics {
  sharpness: number; // 0..100 (Laplacian edge variance)
  exposure: number; // 0..100 (histogram balance)
  saliency: number; // 0..100 (attention contrast focus)
  faceScore: number; // 0..100 (portrait skin/face region signal)
  compositeScore: number; // weighted 0..100
  saliencyBox: SaliencyBox;
  dominantColor: string;
}

export interface PhotoAsset {
  id: string;
  filename: string;
  mediaType: MediaType;
  objectUrl: string; // Poster/still URL used for thumbnail & Story rendering
  videoUrl?: string; // Actual local video Blob URL when user drops .mp4/.mov/.webm
  videoDurationSec?: number;
  trimStartSec?: number;
  width: number;
  height: number;
  isLandscape: boolean;
  exif: ExifMetadata;
  quality: QualityMetrics;
  featurePrint: number[];
  sceneId: string;
  burstId: string;
  isHero: boolean;
  burstRank: number; // 1 = Hero, 2+ = burst sibling
  variantNote?: string;
}

export interface BurstCluster {
  id: string;
  sceneId: string;
  heroId: string;
  photoIds: string[];
  timestamp: number;
}

export interface SceneCluster {
  id: string;
  index: number;
  label: string;
  startTime: number;
  endTime: number;
  burstIds: string[];
  photoCount: number;
}

export type FramingMode =
  | 'saliencyCrop'
  | 'blurBackdrop'
  | 'polaroid'
  | 'twoUpStack'
  | 'threeUpStrip'
  | 'collageHeroTwo'
  | 'magazineCover';

export type OutputFormat = 'stories' | 'reel';

export interface StoryLayoutTemplate {
  id: FramingMode;
  name: string;
  subtitle: string;
  slots: 1 | 2 | 3;
}

export interface VibePreset {
  id: string;
  name: string;
  subtitle: string;
  outputFormat: OutputFormat;
  minShots: number;
  maxShots: number;
  defaultFraming: FramingMode;
  stackLandscapePairs: boolean;
  filmGrain: number; // 0..1
  warmToneCurve: number; // 0..1
  vignette: number; // 0..1
  stampExif: boolean;
  beatSync: boolean;
  defaultSlideDurationSec: number;
  captionTemplates: string[];
  sceneWindowMinutes: number;
  burstDistanceThreshold: number;
}

export interface StoryboardSlide {
  id: string;
  order: number;
  primaryPhotoId: string;
  secondaryPhotoId?: string;
  tertiaryPhotoId?: string;
  burstId: string;
  secondaryBurstId?: string;
  tertiaryBurstId?: string;
  framingMode: FramingMode;
  caption: string;
  showExifStamp: boolean;
  filmGrain: number;
  warmToneCurve: number;
  vignette: number;
  durationSec: number;
  trimStartSec: number;
  beatTimestampSec?: number;
}

export interface AudioTrackState {
  filename: string;
  durationSec: number;
  peaks: number[];
  beatTimestamps: number[];
  bpm: number;
  audioBuffer: AudioBuffer | null;
  isDemoTrack: boolean;
}

export interface CurationProgress {
  active: boolean;
  processed: number;
  total: number;
  stage: string;
}

export interface ExportProgress {
  active: boolean;
  progress: number; // 0..1
  label: string;
}
