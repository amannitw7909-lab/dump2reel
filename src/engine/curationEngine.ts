import {
  BurstCluster,
  CurationProgress,
  ExifMetadata,
  MediaType,
  PhotoAsset,
  QualityMetrics,
  SaliencyBox,
  SceneCluster,
} from '../types';
import { parseExifFromFile } from './exifParser';

export interface CurationResult {
  photos: PhotoAsset[];
  scenes: SceneCluster[];
  bursts: BurstCluster[];
}

interface RawMediaInput {
  id: string;
  filename: string;
  mediaType: MediaType;
  objectUrl: string;
  videoUrl?: string;
  videoDurationSec?: number;
  trimStartSec?: number;
  img: HTMLImageElement;
  exif: ExifMetadata;
  variantNote?: string;
}

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.heic'];
const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.m4v', '.webm'];

function isImageFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return file.type.startsWith('image/') || IMAGE_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function isVideoFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return file.type.startsWith('video/') || VIDEO_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

// Extracts a sharp keyframe poster image, duration, and dimensions from a local video file (.mp4/.mov/.webm)
function extractVideoKeyframe(file: File): Promise<{
  posterUrl: string;
  videoUrl: string;
  durationSec: number;
  width: number;
  height: number;
  trimStartSec: number;
}> {
  return new Promise((resolve, reject) => {
    const videoUrl = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = videoUrl;

    const timeout = window.setTimeout(() => {
      reject(new Error('Timed out reading video metadata'));
    }, 8000);

    video.onloadedmetadata = () => {
      const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4.0;
      // Seek to ~25% into clip to avoid initial shutter shake when lifting camera
      const seekTime = Math.min(Math.max(0.2, duration * 0.25), Math.max(0, duration - 0.1));
      video.currentTime = seekTime;
    };

    video.onseeked = () => {
      window.clearTimeout(timeout);
      const w = video.videoWidth || 1080;
      const h = video.videoHeight || 1920;
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const cw = Math.max(2, Math.round(w * scale));
      const ch = Math.max(2, Math.round(h * scale));

      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(video, 0, 0, cw, ch);
      }
      const posterUrl = canvas.toDataURL('image/jpeg', 0.88);
      const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 4.0;
      const trimStartSec = Number(Math.max(0, Math.min(durationSec - 1.2, durationSec * 0.15)).toFixed(2));
      resolve({ posterUrl, videoUrl, durationSec, width: w, height: h, trimStartSec });
    };

    video.onerror = () => {
      window.clearTimeout(timeout);
      reject(new Error(`Unable to decode video file ${file.name}`));
    };
  });
}

// Computes real pixel-level Laplacian edge sharpness, exposure balance,
// attention saliency bounding box, portrait signal, and a 48-dim perceptual feature print.
function analyzeImagePixels(img: HTMLImageElement): {
  quality: QualityMetrics;
  featurePrint: number[];
} {
  const size = 144;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    return {
      quality: {
        sharpness: 75,
        exposure: 75,
        saliency: 75,
        faceScore: 0,
        compositeScore: 75,
        saliencyBox: { x: 0.2, y: 0.2, w: 0.6, h: 0.6 },
        dominantColor: '#1f242c',
      },
      featurePrint: new Array(48).fill(0),
    };
  }

  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);

  const luma = new Float32Array(size * size);
  let sumLuma = 0;
  let clippedHigh = 0;
  let clippedLow = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let skinPixels = 0;
  const totalPixels = size * size;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    luma[p] = y;
    sumLuma += y;
    sumR += r;
    sumG += g;
    sumB += b;
    if (y > 246) clippedHigh++;
    if (y < 10) clippedLow++;

    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    const py = Math.floor(p / size) / size;
    if (py > 0.12 && py < 0.78 && cb >= 77 && cb <= 127 && cr >= 133 && cr <= 173) {
      skinPixels++;
    }
  }

  // 1. Laplacian 3x3 sharpness variance
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < size - 1; y++) {
    const row = y * size;
    for (let x = 1; x < size - 1; x++) {
      const idx = row + x;
      const lap =
        4 * luma[idx] -
        luma[idx - 1] -
        luma[idx + 1] -
        luma[idx - size] -
        luma[idx + size];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const lapMean = lapSum / lapCount;
  const lapVariance = Math.max(0, lapSqSum / lapCount - lapMean * lapMean);
  const sharpness = Math.min(100, Math.round((Math.sqrt(lapVariance) / 34) * 100));

  // 2. Exposure balance
  const meanLuma = sumLuma / totalPixels;
  const targetDistance = Math.abs(meanLuma - 122) / 122;
  const clipPenalty = ((clippedHigh + clippedLow) / totalPixels) * 140;
  const exposure = Math.max(8, Math.min(100, Math.round(100 - targetDistance * 62 - clipPenalty)));

  // 3. Spatial Attention Saliency Grid (9x9)
  const grid = 9;
  const cellW = size / grid;
  const cellEnergy = new Float32Array(grid * grid);
  let maxEnergy = 0.001;
  let totalEnergy = 0;

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let edgeSum = 0;
      let satSum = 0;
      let count = 0;
      const x0 = Math.floor(gx * cellW);
      const y0 = Math.floor(gy * cellW);
      const x1 = Math.min(size - 1, Math.floor((gx + 1) * cellW));
      const y1 = Math.min(size - 1, Math.floor((gy + 1) * cellW));
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const p = y * size + x;
          const di = p * 4;
          const r = data[di];
          const g = data[di + 1];
          const b = data[di + 2];
          const maxC = Math.max(r, g, b);
          const minC = Math.min(r, g, b);
          const sat = maxC > 0 ? (maxC - minC) / maxC : 0;
          const dx = x + 1 < size ? Math.abs(luma[p] - luma[p + 1]) : 0;
          const dy = y + 1 < size ? Math.abs(luma[p] - luma[p + size]) : 0;
          edgeSum += dx + dy;
          satSum += sat * 25;
          count++;
        }
      }
      const cx = (gx + 0.5) / grid - 0.5;
      const cy = (gy + 0.5) / grid - 0.5;
      const centerWeight = 1.15 - Math.sqrt(cx * cx + cy * cy) * 0.45;
      const e = ((edgeSum + satSum) / Math.max(1, count)) * centerWeight;
      cellEnergy[gy * grid + gx] = e;
      if (e > maxEnergy) maxEnergy = e;
      totalEnergy += e;
    }
  }

  let wSum = 0;
  let cxAcc = 0;
  let cyAcc = 0;
  const threshold = maxEnergy * 0.55;
  let minGx = grid;
  let maxGx = 0;
  let minGy = grid;
  let maxGy = 0;

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      const e = cellEnergy[gy * grid + gx];
      if (e >= threshold) {
        wSum += e;
        cxAcc += ((gx + 0.5) / grid) * e;
        cyAcc += ((gy + 0.5) / grid) * e;
        minGx = Math.min(minGx, gx);
        maxGx = Math.max(maxGx, gx);
        minGy = Math.min(minGy, gy);
        maxGy = Math.max(maxGy, gy);
      }
    }
  }

  const centerX = wSum > 0 ? cxAcc / wSum : 0.5;
  const centerY = wSum > 0 ? cyAcc / wSum : 0.5;
  const boxW = Math.max(0.35, Math.min(0.85, (maxGx - minGx + 1) / grid));
  const boxH = Math.max(0.35, Math.min(0.85, (maxGy - minGy + 1) / grid));
  const saliencyBox: SaliencyBox = {
    x: Math.max(0, Math.min(1 - boxW, centerX - boxW / 2)),
    y: Math.max(0, Math.min(1 - boxH, centerY - boxH / 2)),
    w: boxW,
    h: boxH,
  };

  const meanEnergy = totalEnergy / (grid * grid);
  const peakConcentration = maxEnergy / Math.max(0.01, meanEnergy);
  const saliency = Math.min(100, Math.max(35, Math.round(peakConcentration * 42)));

  const skinRatio = skinPixels / totalPixels;
  const faceScore =
    skinRatio > 0.025 && skinRatio < 0.42
      ? Math.min(100, Math.round(52 + Math.min(1, skinRatio * 6) * 44))
      : Math.round(skinRatio * 120);

  const compositeScore = Math.round(
    sharpness * 0.45 + exposure * 0.25 + saliency * 0.2 + faceScore * 0.1
  );

  // 48-dimensional normalized perceptual feature print
  const fpGrid = 4;
  const fpCell = size / fpGrid;
  const rawVec: number[] = [];
  for (let fy = 0; fy < fpGrid; fy++) {
    for (let fx = 0; fx < fpGrid; fx++) {
      let rS = 0;
      let gS = 0;
      let bS = 0;
      let cnt = 0;
      const x0 = Math.floor(fx * fpCell);
      const y0 = Math.floor(fy * fpCell);
      const x1 = Math.floor((fx + 1) * fpCell);
      const y1 = Math.floor((fy + 1) * fpCell);
      for (let y = y0; y < y1; y++) {
        for (let x = x0; x < x1; x++) {
          const di = (y * size + x) * 4;
          rS += data[di];
          gS += data[di + 1];
          bS += data[di + 2];
          cnt++;
        }
      }
      rawVec.push(rS / cnt / 255, gS / cnt / 255, bS / cnt / 255);
    }
  }
  const norm = Math.sqrt(rawVec.reduce((acc, v) => acc + v * v, 0)) || 1;
  const featurePrint = rawVec.map((v) => v / norm);

  const avgR = Math.round((sumR / totalPixels) * 0.45);
  const avgG = Math.round((sumG / totalPixels) * 0.45);
  const avgB = Math.round((sumB / totalPixels) * 0.45);
  const dominantColor = `rgb(${avgR}, ${avgG}, ${avgB})`;

  return {
    quality: {
      sharpness,
      exposure,
      saliency,
      faceScore,
      compositeScore,
      saliencyBox,
      dominantColor,
    },
    featurePrint,
  };
}

function featureDistance(a: number[], b: number[]): number {
  let sum = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

function deriveSceneLabel(index: number, timestamp: number): string {
  const hour = new Date(timestamp).getHours();
  if (hour >= 5 && hour < 10) return `Scene ${index + 1} · Early Morning`;
  if (hour >= 10 && hour < 14) return `Scene ${index + 1} · Midday`;
  if (hour >= 14 && hour < 17) return `Scene ${index + 1} · Afternoon`;
  if (hour >= 17 && hour < 20) return `Scene ${index + 1} · Golden Hour`;
  return `Scene ${index + 1} · After Dark`;
}

export function clusterPhotos(
  analyzed: Omit<PhotoAsset, 'sceneId' | 'burstId' | 'isHero' | 'burstRank'>[],
  sceneWindowMinutes = 10,
  burstDistanceThreshold = 0.22
): CurationResult {
  const sorted = [...analyzed].sort((a, b) => a.exif.timestamp - b.exif.timestamp);
  const sceneWindowMs = sceneWindowMinutes * 60 * 1000;

  const scenes: SceneCluster[] = [];
  const bursts: BurstCluster[] = [];
  const finalizedPhotos: PhotoAsset[] = [];

  const rawScenes: typeof sorted[] = [];
  for (const item of sorted) {
    const current = rawScenes[rawScenes.length - 1];
    if (
      !current ||
      item.exif.timestamp - current[current.length - 1].exif.timestamp > sceneWindowMs
    ) {
      rawScenes.push([item]);
    } else {
      current.push(item);
    }
  }

  rawScenes.forEach((sceneItems, sceneIdx) => {
    const sceneId = `scene-${sceneIdx + 1}`;
    const rawBursts: typeof sorted[] = [];

    for (const item of sceneItems) {
      let matchedBurst: typeof sorted | null = null;
      // Keep video clips as distinct burst candidates so clips are not swallowed by photo bursts
      if (item.mediaType === 'photo') {
        for (const candidate of rawBursts) {
          if (candidate[0].mediaType !== 'photo') continue;
          const dist = featureDistance(item.featurePrint, candidate[0].featurePrint);
          if (dist <= burstDistanceThreshold) {
            matchedBurst = candidate;
            break;
          }
        }
      }
      if (matchedBurst) {
        matchedBurst.push(item);
      } else {
        rawBursts.push([item]);
      }
    }

    const burstIds: string[] = [];
    rawBursts.forEach((burstItems, bIdx) => {
      const burstId = `${sceneId}-burst-${bIdx + 1}`;
      burstIds.push(burstId);

      const ranked = [...burstItems].sort(
        (a, b) => b.quality.compositeScore - a.quality.compositeScore
      );

      const heroId = ranked[0].id;
      bursts.push({
        id: burstId,
        sceneId,
        heroId,
        photoIds: ranked.map((p) => p.id),
        timestamp: ranked[0].exif.timestamp,
      });

      ranked.forEach((p, rankIdx) => {
        finalizedPhotos.push({
          ...p,
          sceneId,
          burstId,
          isHero: rankIdx === 0,
          burstRank: rankIdx + 1,
        });
      });
    });

    scenes.push({
      id: sceneId,
      index: sceneIdx,
      label: deriveSceneLabel(sceneIdx, sceneItems[0].exif.timestamp),
      startTime: sceneItems[0].exif.timestamp,
      endTime: sceneItems[sceneItems.length - 1].exif.timestamp,
      burstIds,
      photoCount: sceneItems.length,
    });
  });

  return { photos: finalizedPhotos, scenes, bursts };
}

export async function ingestUserFiles(
  files: File[],
  onProgress: (progress: CurationProgress) => void,
  sceneWindowMinutes = 10,
  burstDistanceThreshold = 0.22
): Promise<CurationResult> {
  const supported = files.filter((f) => isImageFile(f) || isVideoFile(f));
  const total = supported.length;
  const analyzed: Omit<PhotoAsset, 'sceneId' | 'burstId' | 'isHero' | 'burstRank'>[] = [];

  for (let i = 0; i < total; i++) {
    const file = supported[i];
    const isVid = isVideoFile(file);

    onProgress({
      active: true,
      processed: i + 1,
      total,
      stage: isVid
        ? `Extracting video keyframe & duration (${i + 1}/${total})`
        : `Analyzing EXIF & saliency (${i + 1}/${total})`,
    });

    try {
      if (isVid) {
        const extracted = await extractVideoKeyframe(file);
        const posterImg = await loadImageElement(extracted.posterUrl);
        const { quality, featurePrint } = analyzeImagePixels(posterImg);

        analyzed.push({
          id: `video-${Date.now()}-${i}`,
          filename: file.name,
          mediaType: 'video',
          objectUrl: extracted.posterUrl,
          videoUrl: extracted.videoUrl,
          videoDurationSec: Number(extracted.durationSec.toFixed(2)),
          trimStartSec: extracted.trimStartSec,
          width: extracted.width,
          height: extracted.height,
          isLandscape: extracted.width >= extracted.height,
          exif: {
            timestamp: file.lastModified || Date.now(),
            focalLengthMm: 26,
            aperture: 1.8,
            iso: 200,
            cameraModel: 'Video Recording',
            orientation: 1,
          },
          quality,
          featurePrint,
          variantNote: `Video clip · ${extracted.durationSec.toFixed(1)}s`,
        });
      } else {
        const exif = await parseExifFromFile(file);
        const objectUrl = URL.createObjectURL(file);
        const img = await loadImageElement(objectUrl);
        const { quality, featurePrint } = analyzeImagePixels(img);

        analyzed.push({
          id: `photo-${Date.now()}-${i}`,
          filename: file.name,
          mediaType: 'photo',
          objectUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
          isLandscape: img.naturalWidth >= img.naturalHeight,
          exif,
          quality,
          featurePrint,
        });
      }
    } catch {
      // Skip unsupported/corrupted file cleanly
    }

    if (i % 4 === 0) {
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  onProgress({
    active: true,
    processed: total,
    total,
    stage: 'Clustering scenes, bursts & video clips…',
  });

  const result = clusterPhotos(analyzed, sceneWindowMinutes, burstDistanceThreshold);
  onProgress({ active: false, processed: total, total, stage: 'Complete' });
  return result;
}

function createBurstVariantDataUrl(
  img: HTMLImageElement,
  variant: 'hero' | 'reframe' | 'overexposed' | 'soft'
): string {
  const w = Math.min(img.naturalWidth, 960);
  const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img.src;

  if (variant === 'hero') {
    ctx.drawImage(img, 0, 0, w, h);
  } else if (variant === 'reframe') {
    ctx.filter = 'contrast(1.04) saturate(1.04)';
    ctx.drawImage(
      img,
      img.naturalWidth * 0.06,
      img.naturalHeight * 0.04,
      img.naturalWidth * 0.88,
      img.naturalHeight * 0.9,
      0,
      0,
      w,
      h
    );
  } else if (variant === 'overexposed') {
    ctx.filter = 'brightness(1.38) contrast(0.92)';
    ctx.drawImage(img, 0, 0, w, h);
  } else if (variant === 'soft') {
    ctx.filter = 'blur(2.6px) brightness(0.96)';
    ctx.drawImage(img, 0, 0, w, h);
  }
  ctx.filter = 'none';
  return canvas.toDataURL('image/jpeg', 0.88);
}

const DEMO_SCENES = [
  {
    src: '/src/assets/images/trip_bamboo_path_1797343826430.jpg',
    baseName: 'KYOTO_ARASHIYAMA',
    hour: 7,
    minute: 18,
    dayOffset: 0,
    focalLengthMm: 35,
    aperture: 2.0,
    iso: 200,
    gpsLat: 35.0168,
    gpsLon: 135.6713,
    includeVideoClip: false,
  },
  {
    src: '/src/assets/images/trip_matcha_cafe_1797343828521.jpg',
    baseName: 'KYOTO_MATCHA_HOUSE',
    hour: 10,
    minute: 42,
    dayOffset: 0,
    focalLengthMm: 50,
    aperture: 2.0,
    iso: 160,
    gpsLat: 35.0036,
    gpsLon: 135.7785,
    includeVideoClip: false,
  },
  {
    src: '/src/assets/images/trip_coast_train_1797343827950.jpg',
    baseName: 'KAMAKURA_COASTLINE',
    hour: 15,
    minute: 54,
    dayOffset: 0,
    focalLengthMm: 28,
    aperture: 4.0,
    iso: 100,
    gpsLat: 35.3067,
    gpsLon: 139.5006,
    includeVideoClip: true,
    videoDurationSec: 5.4,
  },
  {
    src: '/src/assets/images/trip_kyoto_street_1797343828581.jpg',
    baseName: 'GION_LANTERN_WALK',
    hour: 17,
    minute: 36,
    dayOffset: 0,
    focalLengthMm: 28,
    aperture: 1.7,
    iso: 400,
    gpsLat: 35.0037,
    gpsLon: 135.7756,
    includeVideoClip: false,
  },
  {
    src: '/src/assets/images/trip_torii_dusk_1797343830407.jpg',
    baseName: 'FUSHIMI_DUSK_GATES',
    hour: 18,
    minute: 48,
    dayOffset: 1,
    focalLengthMm: 24,
    aperture: 2.0,
    iso: 800,
    gpsLat: 34.9671,
    gpsLon: 135.7727,
    includeVideoClip: true,
    videoDurationSec: 4.2,
  },
  {
    src: '/src/assets/images/trip_ramen_night_1797343831127.jpg',
    baseName: 'ALLEY_RAMEN_COUNTER',
    hour: 21,
    minute: 14,
    dayOffset: 1,
    focalLengthMm: 35,
    aperture: 1.8,
    iso: 1250,
    gpsLat: 35.6938,
    gpsLon: 139.7034,
    includeVideoClip: false,
  },
];

export async function loadDemoKyotoTrip(
  onProgress: (progress: CurationProgress) => void,
  sceneWindowMinutes = 10,
  burstDistanceThreshold = 0.25
): Promise<CurationResult> {
  const variants: Array<{
    key: 'hero' | 'reframe' | 'overexposed' | 'soft';
    suffix: string;
    note: string;
    secOffset: number;
  }> = [
    { key: 'hero', suffix: '01', note: 'Sharpest capture', secOffset: 0 },
    { key: 'reframe', suffix: '02', note: 'Alternate tight framing', secOffset: 3 },
    { key: 'overexposed', suffix: '03', note: 'Highlights +1.4 EV', secOffset: 6 },
    { key: 'soft', suffix: '04', note: 'Slight hand motion blur', secOffset: 9 },
  ];

  const videoCount = DEMO_SCENES.filter((s) => s.includeVideoClip).length;
  const total = DEMO_SCENES.length * variants.length + videoCount;
  const rawInputs: RawMediaInput[] = [];
  let processed = 0;

  const baseDate = new Date(2026, 9, 18, 0, 0, 0).getTime();

  for (let sIdx = 0; sIdx < DEMO_SCENES.length; sIdx++) {
    const scene = DEMO_SCENES[sIdx];
    const masterImg = await loadImageElement(scene.src);

    for (let vIdx = 0; vIdx < variants.length; vIdx++) {
      const v = variants[vIdx];
      processed++;
      onProgress({
        active: true,
        processed,
        total,
        stage: `Scoring burst frames (${processed}/${total})`,
      });

      const objectUrl =
        v.key === 'hero' ? scene.src : createBurstVariantDataUrl(masterImg, v.key);
      const variantImg = v.key === 'hero' ? masterImg : await loadImageElement(objectUrl);

      const timestamp =
        baseDate +
        scene.dayOffset * 86400_000 +
        scene.hour * 3600_000 +
        scene.minute * 60_000 +
        v.secOffset * 1000;

      rawInputs.push({
        id: `demo-${sIdx}-${vIdx}`,
        filename: `${scene.baseName}_${v.suffix}.jpg`,
        mediaType: 'photo',
        objectUrl,
        img: variantImg,
        variantNote: v.note,
        exif: {
          timestamp,
          focalLengthMm: scene.focalLengthMm,
          aperture: scene.aperture,
          iso: scene.iso,
          cameraModel: 'Leica Q3',
          gpsLat: scene.gpsLat,
          gpsLon: scene.gpsLon,
          orientation: 1,
        },
      });
    }

    // Include realistic handheld trip video recordings in the demo folder dump
    if (scene.includeVideoClip) {
      processed++;
      onProgress({
        active: true,
        processed,
        total,
        stage: `Indexing video recording (${processed}/${total})`,
      });
      const vidTimestamp =
        baseDate +
        scene.dayOffset * 86400_000 +
        scene.hour * 3600_000 +
        scene.minute * 60_000 +
        42_000;

      rawInputs.push({
        id: `demo-vid-${sIdx}`,
        filename: `${scene.baseName}_CLIP.mov`,
        mediaType: 'video',
        objectUrl: scene.src,
        videoDurationSec: scene.videoDurationSec ?? 4.5,
        trimStartSec: 0.6,
        img: masterImg,
        variantNote: `4K 30fps handheld clip · ${(scene.videoDurationSec ?? 4.5).toFixed(1)}s`,
        exif: {
          timestamp: vidTimestamp,
          focalLengthMm: 26,
          aperture: 1.8,
          iso: scene.iso,
          cameraModel: 'iPhone 16 Pro · 4K MOV',
          gpsLat: scene.gpsLat,
          gpsLon: scene.gpsLon,
          orientation: 1,
        },
      });
    }

    await new Promise((r) => setTimeout(r, 0));
  }

  const analyzed = rawInputs.map((item) => {
    const { quality, featurePrint } = analyzeImagePixels(item.img);
    return {
      id: item.id,
      filename: item.filename,
      mediaType: item.mediaType,
      objectUrl: item.objectUrl,
      videoUrl: item.videoUrl,
      videoDurationSec: item.videoDurationSec,
      trimStartSec: item.trimStartSec,
      width: item.img.naturalWidth,
      height: item.img.naturalHeight,
      isLandscape: item.img.naturalWidth >= item.img.naturalHeight,
      exif: item.exif,
      quality,
      featurePrint,
      variantNote: item.variantNote,
    };
  });

  const result = clusterPhotos(analyzed, sceneWindowMinutes, burstDistanceThreshold);
  onProgress({ active: false, processed: total, total, stage: 'Complete' });
  return result;
}
