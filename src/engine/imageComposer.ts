import { AudioTrackState, ExportProgress, PhotoAsset, StoryboardSlide } from '../types';
import { formatExifStamp } from './exifParser';
import { buildZipBlob, triggerBlobDownload, ZipEntry } from './zipBuilder';

const imageCache = new Map<string, HTMLImageElement>();

export function loadCachedImage(url: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageCache.set(url, img);
      resolve(img);
    };
    img.onerror = reject;
    img.src = url;
  });
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCoverWithSaliency(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | HTMLVideoElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  saliencyCenterX: number,
  saliencyCenterY: number,
  zoomFactor = 1.0
): void {
  const iw =
    source instanceof HTMLVideoElement ? source.videoWidth || 1080 : source.naturalWidth;
  const ih =
    source instanceof HTMLVideoElement ? source.videoHeight || 1920 : source.naturalHeight;
  const targetRatio = dw / dh;
  const imgRatio = iw / ih;

  let sw = iw;
  let sh = ih;
  let sx = 0;
  let sy = 0;

  if (imgRatio > targetRatio) {
    sw = ih * targetRatio;
    const idealCenter = saliencyCenterX * iw;
    sx = Math.max(0, Math.min(iw - sw, idealCenter - sw / 2));
  } else {
    sh = iw / targetRatio;
    const idealCenter = saliencyCenterY * ih;
    sy = Math.max(0, Math.min(ih - sh, idealCenter - sh / 2));
  }

  // Optional gentle Ken Burns zoom for Reel photo/motion playback
  if (zoomFactor > 1.001) {
    const newSw = sw / zoomFactor;
    const newSh = sh / zoomFactor;
    sx += (sw - newSw) * 0.5;
    sy += (sh - newSh) * 0.5;
    sw = newSw;
    sh = newSh;
  }

  ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
}

let cachedGrainCanvas: HTMLCanvasElement | null = null;
function getGrainTile(): HTMLCanvasElement {
  if (cachedGrainCanvas) return cachedGrainCanvas;
  const tile = document.createElement('canvas');
  tile.width = 160;
  tile.height = 160;
  const gctx = tile.getContext('2d');
  if (gctx) {
    const imgData = gctx.createImageData(160, 160);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    gctx.putImageData(imgData, 0, 0);
  }
  cachedGrainCanvas = tile;
  return tile;
}

export interface RenderSlideOptions {
  liveVideoElement?: HTMLVideoElement | null;
  motionProgress?: number; // 0..1 for subtle Ken Burns zoom on photos/demo clips in Reels
}

export async function renderSlideToCanvas(
  canvas: HTMLCanvasElement,
  slide: StoryboardSlide,
  photoById: Map<string, PhotoAsset>,
  targetWidth = 1080,
  targetHeight = 1920,
  options: RenderSlideOptions = {}
): Promise<void> {
  if (canvas.width !== targetWidth || canvas.height !== targetHeight) {
    canvas.width = targetWidth;
    canvas.height = targetHeight;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const primary = photoById.get(slide.primaryPhotoId);
  if (!primary) return;

  const scale = targetWidth / 1080;
  const primaryImg = await loadCachedImage(primary.objectUrl);
  const primarySource: HTMLImageElement | HTMLVideoElement =
    options.liveVideoElement && options.liveVideoElement.readyState >= 2
      ? options.liveVideoElement
      : primaryImg;

  const secondary = slide.secondaryPhotoId ? photoById.get(slide.secondaryPhotoId) : undefined;
  const secondaryImg = secondary ? await loadCachedImage(secondary.objectUrl) : null;
  const tertiary = slide.tertiaryPhotoId ? photoById.get(slide.tertiaryPhotoId) : undefined;
  const tertiaryImg = tertiary ? await loadCachedImage(tertiary.objectUrl) : null;

  const motionZoom =
    options.motionProgress !== undefined && !options.liveVideoElement
      ? 1 + options.motionProgress * (primary.mediaType === 'video' ? 0.1 : 0.05)
      : 1.0;

  ctx.save();
  ctx.fillStyle = '#0D0E10';
  ctx.fillRect(0, 0, targetWidth, targetHeight);

  const salX = primary.quality.saliencyBox.x + primary.quality.saliencyBox.w / 2;
  const salY = primary.quality.saliencyBox.y + primary.quality.saliencyBox.h / 2;

  const drawBlurredBackdrop = (brightness = 0.52, blurPx = 40) => {
    ctx.save();
    ctx.filter = `blur(${Math.round(blurPx * scale)}px) brightness(${brightness}) saturate(1.16)`;
    drawCoverWithSaliency(
      ctx,
      primaryImg,
      -40 * scale,
      -40 * scale,
      targetWidth + 80 * scale,
      targetHeight + 80 * scale,
      0.5,
      0.5
    );
    ctx.restore();
  };

  const drawClippedSlot = (
    src: HTMLImageElement | HTMLVideoElement,
    photo: PhotoAsset,
    x: number,
    y: number,
    w: number,
    h: number,
    radius: number,
    zoom = 1.0
  ) => {
    const sx = photo.quality.saliencyBox.x + photo.quality.saliencyBox.w / 2;
    const sy = photo.quality.saliencyBox.y + photo.quality.saliencyBox.h / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 32 * scale;
    ctx.shadowOffsetY = 14 * scale;
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.fillStyle = '#111';
    ctx.fill();
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.clip();
    drawCoverWithSaliency(ctx, src, x, y, w, h, sx, sy, zoom);
    ctx.restore();

    ctx.save();
    drawRoundedRectPath(ctx, x, y, w, h, radius);
    ctx.strokeStyle = 'rgba(255,255,255,0.13)';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.stroke();
    ctx.restore();
  };

  if (slide.framingMode === 'saliencyCrop') {
    drawCoverWithSaliency(
      ctx,
      primarySource,
      0,
      0,
      targetWidth,
      targetHeight,
      salX,
      salY,
      motionZoom
    );
  } else if (slide.framingMode === 'blurBackdrop') {
    drawBlurredBackdrop(0.56, 38);
    const padX = 68 * scale;
    const cardW = targetWidth - padX * 2;
    const aspect = primaryImg.naturalHeight / primaryImg.naturalWidth;
    const cardH = Math.min(targetHeight * 0.68, cardW * aspect);
    const cardX = (targetWidth - cardW) / 2;
    const cardY = (targetHeight - cardH) / 2;
    drawClippedSlot(primarySource, primary, cardX, cardY, cardW, cardH, 34 * scale, motionZoom);
  } else if (slide.framingMode === 'polaroid') {
    drawBlurredBackdrop(0.45, 44);
    const frameW = targetWidth * 0.84;
    const border = 42 * scale;
    const bottomFooter = 165 * scale;
    const photoW = frameW - border * 2;
    const photoAspect = Math.min(
      1.25,
      Math.max(0.68, primaryImg.naturalHeight / primaryImg.naturalWidth)
    );
    const photoH = photoW * photoAspect;
    const frameH = photoH + border + bottomFooter;
    const frameX = (targetWidth - frameW) / 2;
    const frameY = (targetHeight - frameH) / 2;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.58)';
    ctx.shadowBlur = 64 * scale;
    ctx.shadowOffsetY = 28 * scale;
    drawRoundedRectPath(ctx, frameX, frameY, frameW, frameH, 14 * scale);
    ctx.fillStyle = '#F3F1EB';
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(frameX + border, frameY + border, photoW, photoH);
    ctx.clip();
    drawCoverWithSaliency(
      ctx,
      primarySource,
      frameX + border,
      frameY + border,
      photoW,
      photoH,
      salX,
      salY,
      motionZoom
    );
    ctx.restore();

    ctx.save();
    ctx.fillStyle = '#2B2A27';
    ctx.font = `500 ${Math.round(26 * scale)}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';
    const noteText = slide.caption || formatExifStamp(primary.exif);
    ctx.fillText(noteText, frameX + border, frameY + border + photoH + bottomFooter * 0.46);
    ctx.fillStyle = '#737067';
    ctx.font = `400 ${Math.round(20 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `${primary.exif.cameraModel} · f/${primary.exif.aperture} · ISO ${primary.exif.iso}`,
      frameX + border,
      frameY + border + photoH + bottomFooter * 0.72
    );
    ctx.restore();
  } else if (slide.framingMode === 'twoUpStack') {
    drawBlurredBackdrop(0.32, 48);
    const padX = 56 * scale;
    const padY = 128 * scale;
    const gap = 36 * scale;
    const slotW = targetWidth - padX * 2;
    const slotH = (targetHeight - padY * 2 - gap) / 2;

    drawClippedSlot(primarySource, primary, padX, padY, slotW, slotH, 26 * scale, motionZoom);
    if (secondaryImg && secondary) {
      drawClippedSlot(secondaryImg, secondary, padX, padY + slotH + gap, slotW, slotH, 26 * scale);
    } else {
      drawClippedSlot(primaryImg, primary, padX, padY + slotH + gap, slotW, slotH, 26 * scale, 1.12);
    }
  } else if (slide.framingMode === 'threeUpStrip') {
    // 35mm vertical 3-frame contact sheet strip
    ctx.fillStyle = '#0B0C0E';
    ctx.fillRect(0, 0, targetWidth, targetHeight);

    const sideRail = 76 * scale;
    const topMargin = 112 * scale;
    const bottomMargin = 126 * scale;
    const gap = 28 * scale;
    const slotW = targetWidth - sideRail * 2;
    const slotH = (targetHeight - topMargin - bottomMargin - gap * 2) / 3;

    // Subtle film sprocket holes along left & right rails
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    const holeW = 22 * scale;
    const holeH = 34 * scale;
    const holePitch = 82 * scale;
    for (let hy = 60 * scale; hy < targetHeight - 60 * scale; hy += holePitch) {
      drawRoundedRectPath(ctx, 26 * scale, hy, holeW, holeH, 6 * scale);
      ctx.fill();
      drawRoundedRectPath(ctx, targetWidth - 26 * scale - holeW, hy, holeW, holeH, 6 * scale);
      ctx.fill();
    }

    const frames: Array<{ img: HTMLImageElement | HTMLVideoElement; photo: PhotoAsset; tag: string }> = [
      { img: primarySource, photo: primary, tag: '01A' },
      { img: secondaryImg ?? primaryImg, photo: secondary ?? primary, tag: '02A' },
      { img: tertiaryImg ?? secondaryImg ?? primaryImg, photo: tertiary ?? secondary ?? primary, tag: '03A' },
    ];

    frames.forEach((f, idx) => {
      const y = topMargin + idx * (slotH + gap);
      drawClippedSlot(f.img, f.photo, sideRail, y, slotW, slotH, 12 * scale, idx === 0 ? motionZoom : 1);

      ctx.save();
      ctx.fillStyle = 'rgba(235, 196, 126, 0.78)';
      ctx.font = `500 ${Math.round(18 * scale)}px "JetBrains Mono", monospace`;
      ctx.fillText(f.tag, sideRail + 14 * scale, y + 32 * scale);
      ctx.restore();
    });

    // Bottom film rebate stamp
    ctx.save();
    ctx.fillStyle = 'rgba(235, 196, 126, 0.85)';
    ctx.font = `500 ${Math.round(22 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `DUMP2REEL 400 · ${formatExifStamp(primary.exif)}`,
      sideRail,
      targetHeight - 54 * scale
    );
    ctx.restore();
  } else if (slide.framingMode === 'collageHeroTwo') {
    // Editorial Collage 1 + 2: Large hero top, two side-by-side detail frames bottom
    drawBlurredBackdrop(0.28, 52);
    const padX = 52 * scale;
    const padTop = 112 * scale;
    const padBottom = 132 * scale;
    const gap = 26 * scale;
    const fullW = targetWidth - padX * 2;
    const availH = targetHeight - padTop - padBottom - gap;
    const topH = availH * 0.62;
    const bottomH = availH * 0.38;
    const halfW = (fullW - gap) / 2;

    drawClippedSlot(primarySource, primary, padX, padTop, fullW, topH, 26 * scale, motionZoom);
    drawClippedSlot(
      secondaryImg ?? primaryImg,
      secondary ?? primary,
      padX,
      padTop + topH + gap,
      halfW,
      bottomH,
      22 * scale
    );
    drawClippedSlot(
      tertiaryImg ?? primaryImg,
      tertiary ?? primary,
      padX + halfW + gap,
      padTop + topH + gap,
      halfW,
      bottomH,
      22 * scale
    );
  } else if (slide.framingMode === 'magazineCover') {
    // Archival Monograph / Magazine Cover Story Layout
    ctx.fillStyle = '#121316';
    ctx.fillRect(0, 0, targetWidth, targetHeight);

    const padX = 64 * scale;
    const headerH = 210 * scale;
    const footerH = 195 * scale;
    const photoW = targetWidth - padX * 2;
    const photoH = targetHeight - headerH - footerH;

    // Top editorial header
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.52)';
    ctx.font = `500 ${Math.round(22 * scale)}px "JetBrains Mono", monospace`;
    const dateStr = new Date(primary.exif.timestamp).toLocaleDateString('en-US', {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
    ctx.fillText(dateStr, padX, 92 * scale);
    ctx.textAlign = 'right';
    ctx.fillText(formatExifStamp(primary.exif), targetWidth - padX, 92 * scale);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#F7F8FA';
    ctx.font = `600 ${Math.round(54 * scale)}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    const title = slide.caption.trim() || 'Travel Monograph';
    ctx.fillText(title, padX, 168 * scale, photoW);
    ctx.restore();

    drawClippedSlot(primarySource, primary, padX, headerH, photoW, photoH, 16 * scale, motionZoom);

    // Bottom thin divider + technical optics footer
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = Math.max(1, 1.5 * scale);
    ctx.beginPath();
    ctx.moveTo(padX, targetHeight - footerH + 46 * scale);
    ctx.lineTo(targetWidth - padX, targetHeight - footerH + 46 * scale);
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = `400 ${Math.round(24 * scale)}px "JetBrains Mono", monospace`;
    ctx.fillText(
      `${primary.exif.cameraModel} · ${primary.exif.focalLengthMm}mm f/${primary.exif.aperture}`,
      padX,
      targetHeight - footerH + 104 * scale
    );
    ctx.restore();
  }

  // --- CoreImage-equivalent Color Pipeline ---
  if (slide.warmToneCurve > 0.01) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(255, 198, 138, ${(slide.warmToneCurve * 0.42).toFixed(3)})`;
    ctx.fillRect(0, 0, targetWidth, targetHeight);

    ctx.globalCompositeOperation = 'lighten';
    ctx.fillStyle = `rgba(24, 20, 18, ${(slide.warmToneCurve * 0.24).toFixed(3)})`;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.restore();
  }

  if (slide.vignette > 0.01) {
    ctx.save();
    const grad = ctx.createRadialGradient(
      targetWidth / 2,
      targetHeight / 2,
      targetWidth * 0.28,
      targetWidth / 2,
      targetHeight / 2,
      targetHeight * 0.72
    );
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${(slide.vignette * 0.65).toFixed(3)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.restore();
  }

  if (slide.filmGrain > 0.01) {
    ctx.save();
    const pattern = ctx.createPattern(getGrainTile(), 'repeat');
    if (pattern) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = slide.filmGrain * 0.24;
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }
    ctx.restore();
  }

  const suppressOverlayText =
    slide.framingMode === 'polaroid' ||
    slide.framingMode === 'magazineCover' ||
    slide.framingMode === 'threeUpStrip';

  if (slide.caption.trim().length > 0 && !suppressOverlayText) {
    ctx.save();
    const scrimGrad = ctx.createLinearGradient(0, targetHeight * 0.72, 0, targetHeight);
    scrimGrad.addColorStop(0, 'rgba(0,0,0,0)');
    scrimGrad.addColorStop(0.55, 'rgba(0,0,0,0.45)');
    scrimGrad.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = scrimGrad;
    ctx.fillRect(0, targetHeight * 0.72, targetWidth, targetHeight * 0.28);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `600 ${Math.round(58 * scale)}px "Plus Jakarta Sans", -apple-system, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0,0,0,0.45)';
    ctx.shadowBlur = 18 * scale;
    ctx.fillText(slide.caption, 72 * scale, targetHeight - 172 * scale, targetWidth - 144 * scale);
    ctx.restore();
  }

  if (slide.showExifStamp && !suppressOverlayText) {
    ctx.save();
    const stampText = formatExifStamp(primary.exif);
    ctx.font = `500 ${Math.round(28 * scale)}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.8)';
    ctx.shadowBlur = 12 * scale;
    ctx.fillStyle = 'rgba(248, 249, 252, 0.92)';
    ctx.fillText(stampText, targetWidth - 64 * scale, targetHeight - 72 * scale);
    ctx.restore();
  }

  ctx.restore();
}

export async function exportSingleStoryPng(
  slide: StoryboardSlide,
  photoById: Map<string, PhotoAsset>,
  index: number
): Promise<void> {
  const canvas = document.createElement('canvas');
  await renderSlideToCanvas(canvas, slide, photoById, 1080, 1920);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return;
  const num = String(index + 1).padStart(2, '0');
  triggerBlobDownload(blob, `Dump2Reel_Story_${num}.png`);
}

export async function exportAllStoriesZip(
  slides: StoryboardSlide[],
  photoById: Map<string, PhotoAsset>,
  onProgress: (p: ExportProgress) => void
): Promise<void> {
  const entries: ZipEntry[] = [];
  const canvas = document.createElement('canvas');

  for (let i = 0; i < slides.length; i++) {
    onProgress({
      active: true,
      progress: i / slides.length,
      label: `Rendering 1080×1920 PNG (${i + 1}/${slides.length})`,
    });
    await renderSlideToCanvas(canvas, slides[i], photoById, 1080, 1920);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/png')
    );
    if (blob) {
      const buf = new Uint8Array(await blob.arrayBuffer());
      const num = String(i + 1).padStart(2, '0');
      entries.push({ path: `Dump2Reel_Stories/Story_${num}.png`, data: buf });
    }
  }

  onProgress({ active: true, progress: 0.98, label: 'Packaging ZIP archive…' });
  const zipBlob = buildZipBlob(entries);
  triggerBlobDownload(zipBlob, 'Dump2Reel_Stories_1080x1920.zip');
  onProgress({ active: false, progress: 1, label: '' });
}

export async function exportReelVideo(
  slides: StoryboardSlide[],
  photoById: Map<string, PhotoAsset>,
  audioTrack: AudioTrackState | null,
  onProgress: (p: ExportProgress) => void
): Promise<void> {
  if (slides.length === 0) return;

  onProgress({ active: true, progress: 0.05, label: 'Preparing 1080×1920 Reel media…' });

  // Prepare video elements for any real uploaded video clips
  const videoElements = new Map<string, HTMLVideoElement>();
  for (const slide of slides) {
    const primary = photoById.get(slide.primaryPhotoId);
    if (primary?.mediaType === 'video' && primary.videoUrl && !videoElements.has(primary.id)) {
      const vid = document.createElement('video');
      vid.src = primary.videoUrl;
      vid.muted = true;
      vid.playsInline = true;
      vid.preload = 'auto';
      await new Promise<void>((resolve) => {
        vid.onloadeddata = () => resolve();
        vid.onerror = () => resolve();
      });
      videoElements.set(primary.id, vid);
    }
  }

  // Pre-cache all still images so frame compositing runs cleanly at 30fps
  for (const slide of slides) {
    const p1 = photoById.get(slide.primaryPhotoId);
    if (p1) await loadCachedImage(p1.objectUrl);
    if (slide.secondaryPhotoId) {
      const p2 = photoById.get(slide.secondaryPhotoId);
      if (p2) await loadCachedImage(p2.objectUrl);
    }
    if (slide.tertiaryPhotoId) {
      const p3 = photoById.get(slide.tertiaryPhotoId);
      if (p3) await loadCachedImage(p3.objectUrl);
    }
  }

  const outputCanvas = document.createElement('canvas');
  outputCanvas.width = 1080;
  outputCanvas.height = 1920;

  const videoStream = outputCanvas.captureStream(30);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;

  const combinedStream = new MediaStream();
  videoStream.getVideoTracks().forEach((t) => combinedStream.addTrack(t));

  if (audioTrack?.audioBuffer) {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx = new AudioCtx();
    const dest = audioCtx.createMediaStreamDestination();
    audioSource = audioCtx.createBufferSource();
    audioSource.buffer = audioTrack.audioBuffer;
    audioSource.connect(dest);
    dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
  }

  const preferredMime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc1.42E01E,mp4a.40.2')
    ? 'video/mp4;codecs=avc1.42E01E,mp4a.40.2'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';

  const recorder = new MediaRecorder(combinedStream, {
    mimeType: preferredMime,
    videoBitsPerSecond: 8_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const recordingDone = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: preferredMime.split(';')[0] }));
    };
  });

  const totalDurationSec = slides.reduce((acc, s) => acc + s.durationSec, 0);
  const startTimes: number[] = [];
  let cursor = 0;
  for (const s of slides) {
    startTimes.push(cursor);
    cursor += s.durationSec;
  }

  recorder.start(100);
  if (audioSource) {
    audioSource.start(0);
  }

  let activeSlideIdx = -1;
  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const tick = async () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= totalDurationSec) {
        resolve();
        return;
      }

      let slideIdx = 0;
      for (let i = startTimes.length - 1; i >= 0; i--) {
        if (elapsedSec >= startTimes[i]) {
          slideIdx = i;
          break;
        }
      }

      const slide = slides[slideIdx];
      const slideLocalElapsed = Math.max(0, elapsedSec - startTimes[slideIdx]);
      const motionProgress = Math.min(1, slideLocalElapsed / Math.max(0.1, slide.durationSec));
      const vidEl = videoElements.get(slide.primaryPhotoId) ?? null;

      if (slideIdx !== activeSlideIdx) {
        // Pause any previous video element and start the new clip from trimStartSec
        videoElements.forEach((v) => {
          if (v !== vidEl && !v.paused) v.pause();
        });
        if (vidEl) {
          vidEl.currentTime = slide.trimStartSec;
          void vidEl.play().catch(() => {});
        }
        activeSlideIdx = slideIdx;
      }

      await renderSlideToCanvas(outputCanvas, slide, photoById, 1080, 1920, {
        liveVideoElement: vidEl,
        motionProgress,
      });

      onProgress({
        active: true,
        progress: Math.min(0.96, elapsedSec / totalDurationSec),
        label: `Encoding 1080×1920 Reel (${elapsedSec.toFixed(1)}s / ${totalDurationSec.toFixed(1)}s)`,
      });

      requestAnimationFrame(() => void tick());
    };
    requestAnimationFrame(() => void tick());
  });

  videoElements.forEach((v) => v.pause());
  if (audioSource) {
    try {
      audioSource.stop();
    } catch {
      // ignore if already stopped
    }
  }
  if (audioCtx) {
    await audioCtx.close();
  }
  recorder.stop();

  const videoBlob = await recordingDone;
  const ext = preferredMime.includes('mp4') ? 'mp4' : 'webm';
  triggerBlobDownload(videoBlob, `Dump2Reel_Reel_1080x1920.${ext}`);
  onProgress({ active: false, progress: 1, label: '' });
}
