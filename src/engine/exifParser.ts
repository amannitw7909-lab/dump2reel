import { ExifMetadata } from '../types';

function readString(view: DataView, start: number, length: number): string {
  let out = '';
  const end = Math.min(start + length, view.byteLength);
  for (let i = start; i < end; i++) {
    const code = view.getUint8(i);
    if (code === 0) break;
    out += String.fromCharCode(code);
  }
  return out.trim();
}

function readRational(view: DataView, offset: number, littleEndian: boolean): number {
  if (offset + 8 > view.byteLength) return 0;
  const num = view.getUint32(offset, littleEndian);
  const den = view.getUint32(offset + 4, littleEndian);
  return den === 0 ? 0 : num / den;
}

function parseExifDate(raw: string): number | null {
  // EXIF format: "YYYY:MM:DD HH:MM:SS"
  const match = raw.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (!match) return null;
  const [, y, m, d, hh, mm, ss] = match;
  const date = new Date(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm), Number(ss));
  const ts = date.getTime();
  return Number.isNaN(ts) ? null : ts;
}

export async function parseExifFromFile(file: File): Promise<ExifMetadata> {
  const fallback: ExifMetadata = {
    timestamp: file.lastModified || Date.now(),
    focalLengthMm: 28,
    aperture: 2.0,
    iso: 100,
    cameraModel: 'Local Camera',
    orientation: 1,
  };

  try {
    // Only inspect first 128 KB where EXIF APP1 resides
    const slice = file.slice(0, 131072);
    const buffer = await slice.arrayBuffer();
    const view = new DataView(buffer);

    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) {
      return fallback;
    }

    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffe1) {
        // APP1 EXIF segment
        const header = readString(view, offset + 2, 4);
        if (header !== 'Exif') break;

        const tiffStart = offset + 8;
        if (tiffStart + 8 > view.byteLength) break;

        const endianTag = view.getUint16(tiffStart, false);
        const little = endianTag === 0x4949;
        const firstIfdOffset = view.getUint32(tiffStart + 4, little);
        const ifd0Start = tiffStart + firstIfdOffset;

        let exifIfdOffset = 0;
        let gpsIfdOffset = 0;

        const readIfd = (
          ifdStart: number,
          handler: (tag: number, type: number, count: number, valueOffset: number) => void
        ) => {
          if (ifdStart + 2 > view.byteLength) return;
          const entries = view.getUint16(ifdStart, little);
          for (let i = 0; i < entries; i++) {
            const entry = ifdStart + 2 + i * 12;
            if (entry + 12 > view.byteLength) break;
            const tag = view.getUint16(entry, little);
            const type = view.getUint16(entry + 2, little);
            const count = view.getUint32(entry + 4, little);
            const valueOffset = entry + 8;
            handler(tag, type, count, valueOffset);
          }
        };

        readIfd(ifd0Start, (tag, _type, count, valueOffset) => {
          if (tag === 0x0112) {
            fallback.orientation = view.getUint16(valueOffset, little);
          } else if (tag === 0x0110) {
            const strOffset = count > 4 ? tiffStart + view.getUint32(valueOffset, little) : valueOffset;
            const model = readString(view, strOffset, count);
            if (model) fallback.cameraModel = model;
          } else if (tag === 0x8769) {
            exifIfdOffset = tiffStart + view.getUint32(valueOffset, little);
          } else if (tag === 0x8825) {
            gpsIfdOffset = tiffStart + view.getUint32(valueOffset, little);
          }
        });

        if (exifIfdOffset > 0) {
          readIfd(exifIfdOffset, (tag, _type, count, valueOffset) => {
            if (tag === 0x9003 || tag === 0x9004) {
              const strOffset = tiffStart + view.getUint32(valueOffset, little);
              const parsed = parseExifDate(readString(view, strOffset, count));
              if (parsed) fallback.timestamp = parsed;
            } else if (tag === 0x920a) {
              const ratOffset = tiffStart + view.getUint32(valueOffset, little);
              const focal = readRational(view, ratOffset, little);
              if (focal > 0 && focal < 1200) fallback.focalLengthMm = Math.round(focal);
            } else if (tag === 0x829d) {
              const ratOffset = tiffStart + view.getUint32(valueOffset, little);
              const fnum = readRational(view, ratOffset, little);
              if (fnum > 0 && fnum < 64) fallback.aperture = Math.round(fnum * 10) / 10;
            } else if (tag === 0x8827) {
              const iso = view.getUint16(valueOffset, little);
              if (iso > 0) fallback.iso = iso;
            }
          });
        }

        if (gpsIfdOffset > 0) {
          let latRef = 'N';
          let lonRef = 'E';
          let latVal: number | undefined;
          let lonVal: number | undefined;

          readIfd(gpsIfdOffset, (tag, _type, _count, valueOffset) => {
            if (tag === 0x0001) {
              latRef = readString(view, valueOffset, 2) || 'N';
            } else if (tag === 0x0003) {
              lonRef = readString(view, valueOffset, 2) || 'E';
            } else if (tag === 0x0002) {
              const o = tiffStart + view.getUint32(valueOffset, little);
              const d = readRational(view, o, little);
              const m = readRational(view, o + 8, little);
              const s = readRational(view, o + 16, little);
              latVal = d + m / 60 + s / 3600;
            } else if (tag === 0x0004) {
              const o = tiffStart + view.getUint32(valueOffset, little);
              const d = readRational(view, o, little);
              const m = readRational(view, o + 8, little);
              const s = readRational(view, o + 16, little);
              lonVal = d + m / 60 + s / 3600;
            }
          });

          if (latVal !== undefined && lonVal !== undefined) {
            fallback.gpsLat = latRef === 'S' ? -latVal : latVal;
            fallback.gpsLon = lonRef === 'W' ? -lonVal : lonVal;
          }
        }
        break;
      } else if ((marker & 0xff00) !== 0xff00) {
        break;
      } else {
        const size = view.getUint16(offset, false);
        offset += size;
      }
    }
  } catch {
    // Gracefully keep file fallback metadata
  }

  return fallback;
}

export function formatExifStamp(exif: ExifMetadata): string {
  const d = new Date(exif.timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} · ${exif.focalLengthMm}mm`;
}
