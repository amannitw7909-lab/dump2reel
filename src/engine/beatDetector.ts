import { AudioTrackState } from '../types';

// Local RMS energy-flux onset & beat detector mirroring Accelerate (vDSP) in BeatDetector.swift.
export function analyzeAudioBufferBeats(
  audioBuffer: AudioBuffer,
  filename: string,
  isDemoTrack = false
): AudioTrackState {
  const sampleRate = audioBuffer.sampleRate;
  const channelData = audioBuffer.getChannelData(0);
  const length = channelData.length;
  const durationSec = audioBuffer.duration;

  // 1. Compute windowed RMS energy frames (hop 1024 samples ~23ms at 44.1kHz)
  const hopSize = 1024;
  const frameCount = Math.floor(length / hopSize);
  const energies = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    let sumSq = 0;
    const start = f * hopSize;
    for (let i = 0; i < hopSize; i++) {
      const s = channelData[start + i];
      sumSq += s * s;
    }
    energies[f] = Math.sqrt(sumSq / hopSize);
  }

  // 2. Compute half-wave rectified energy flux (onset strength)
  const flux = new Float32Array(frameCount);
  for (let f = 1; f < frameCount; f++) {
    const diff = energies[f] - energies[f - 1];
    flux[f] = diff > 0 ? diff : 0;
  }

  // 3. Adaptive local threshold peak picking with minimum inter-beat interval (0.30s)
  const windowRadius = 16;
  const minIntervalSec = 0.32;
  const beatTimestamps: number[] = [];
  let lastBeatTime = -1;

  for (let f = 2; f < frameCount - 2; f++) {
    const val = flux[f];
    if (val < 0.015) continue;

    // Must be a local maximum
    if (val < flux[f - 1] || val < flux[f + 1]) continue;

    // Local mean over sliding window
    const start = Math.max(0, f - windowRadius);
    const end = Math.min(frameCount - 1, f + windowRadius);
    let localSum = 0;
    for (let k = start; k <= end; k++) {
      localSum += flux[k];
    }
    const localMean = localSum / (end - start + 1);

    if (val > localMean * 1.65) {
      const t = (f * hopSize) / sampleRate;
      if (t - lastBeatTime >= minIntervalSec) {
        beatTimestamps.push(Number(t.toFixed(3)));
        lastBeatTime = t;
      }
    }
  }

  // Ensure beat 0 exists if needed
  if (beatTimestamps.length === 0 || beatTimestamps[0] > 0.4) {
    beatTimestamps.unshift(0);
  }

  // 4. Estimate BPM from median inter-beat interval
  let bpm = 118;
  if (beatTimestamps.length >= 3) {
    const intervals: number[] = [];
    for (let i = 1; i < beatTimestamps.length; i++) {
      const dt = beatTimestamps[i] - beatTimestamps[i - 1];
      if (dt >= 0.3 && dt <= 1.2) {
        intervals.push(dt);
      }
    }
    if (intervals.length > 0) {
      intervals.sort((a, b) => a - b);
      const medianInterval = intervals[Math.floor(intervals.length / 2)];
      bpm = Math.round(60 / medianInterval);
      if (bpm < 70) bpm *= 2;
      if (bpm > 175) bpm = Math.round(bpm / 2);
    }
  }

  // 5. Downsample waveform peaks to 120 bars for clean UI rendering
  const peakCount = 120;
  const peaks: number[] = [];
  const step = Math.max(1, Math.floor(frameCount / peakCount));
  let maxPeak = 0.001;
  for (let i = 0; i < peakCount; i++) {
    let pMax = 0;
    const start = i * step;
    const end = Math.min(frameCount, start + step);
    for (let k = start; k < end; k++) {
      if (energies[k] > pMax) pMax = energies[k];
    }
    peaks.push(pMax);
    if (pMax > maxPeak) maxPeak = pMax;
  }
  const normalizedPeaks = peaks.map((p) => Math.max(0.06, p / maxPeak));

  return {
    filename,
    durationSec,
    peaks: normalizedPeaks,
    beatTimestamps,
    bpm,
    audioBuffer,
    isDemoTrack,
  };
}

export async function decodeAudioFileAndDetectBeats(file: File): Promise<AudioTrackState> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    return analyzeAudioBufferBeats(audioBuffer, file.name, false);
  } finally {
    await ctx.close();
  }
}

// Synthesizes a clean 12-second 118 BPM warm lo-fi travel beat strictly offline using OfflineAudioContext
// so users can test real beat onset detection and beat-synced Reel playback with zero external audio files.
export async function generateOfflineDemoBeatTrack(): Promise<AudioTrackState> {
  const sampleRate = 44100;
  const bpm = 118;
  const beatSec = 60 / bpm;
  const totalBeats = 24;
  const durationSec = totalBeats * beatSec;

  const offline = new OfflineAudioContext(2, Math.ceil(sampleRate * durationSec), sampleRate);

  // Warm Rhodes-like chord frequencies (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
  const chords = [
    [174.61, 220.0, 261.63, 329.63],
    [164.81, 196.0, 246.94, 293.66],
    [146.83, 174.61, 220.0, 261.63],
    [130.81, 164.81, 196.0, 246.94],
  ];

  // 1. Warm filtered chord bed
  for (let bar = 0; bar < totalBeats / 4; bar++) {
    const startTime = bar * 4 * beatSec;
    const chord = chords[bar % chords.length];
    chord.forEach((freq) => {
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      const filter = offline.createBiquadFilter();
      osc.type = 'triangle';
      osc.frequency.value = freq;
      filter.type = 'lowpass';
      filter.frequency.value = 950;

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.065, startTime + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.025, startTime + 4 * beatSec - 0.04);
      gain.gain.linearRampToValueAtTime(0.0001, startTime + 4 * beatSec);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(offline.destination);
      osc.start(startTime);
      osc.stop(startTime + 4 * beatSec);
    });
  }

  // 2. Crisp kick & soft snare transients on beats so the onset detector locks onto every pulse
  for (let b = 0; b < totalBeats; b++) {
    const t = b * beatSec;
    const isKick = b % 2 === 0;

    if (isKick) {
      const osc = offline.createOscillator();
      const gain = offline.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(145, t);
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.12);
      gain.gain.setValueAtTime(0.62, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(offline.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    } else {
      // Soft lo-fi rim / clap transient using noise buffer
      const noiseBuf = offline.createBuffer(1, Math.floor(sampleRate * 0.12), sampleRate);
      const out = noiseBuf.getChannelData(0);
      for (let i = 0; i < out.length; i++) {
        out[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sampleRate * 0.025));
      }
      const noise = offline.createBufferSource();
      noise.buffer = noiseBuf;
      const bandpass = offline.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.value = 1800;
      const gain = offline.createGain();
      gain.gain.setValueAtTime(0.42, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      noise.connect(bandpass);
      bandpass.connect(gain);
      gain.connect(offline.destination);
      noise.start(t);
    }
  }

  const rendered = await offline.startRendering();
  return analyzeAudioBufferBeats(rendered, 'kyoto_lofi_118bpm_offline.wav', true);
}
