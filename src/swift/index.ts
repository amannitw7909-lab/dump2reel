import { buildZipBlob, triggerBlobDownload, ZipEntry } from '../engine/zipBuilder';
import { SWIFT_CORE_FILES, SwiftSourceFile } from './swiftCoreFiles';
import { SWIFT_UI_AND_MEDIA_FILES } from './swiftUiFiles';

export type { SwiftSourceFile };

export const ALL_SWIFT_PROJECT_FILES: SwiftSourceFile[] = [
  ...SWIFT_CORE_FILES,
  ...SWIFT_UI_AND_MEDIA_FILES,
];

export function downloadNativeMacOSProjectZip(): void {
  const encoder = new TextEncoder();
  const entries: ZipEntry[] = ALL_SWIFT_PROJECT_FILES.map((file) => ({
    path: `Dump2Reel-macOS/${file.path}`,
    data: encoder.encode(file.code),
  }));

  const readme = `# Dump2Reel (Native macOS 14+ SwiftUI App)

100% local & offline macOS desktop application built exclusively with Apple native frameworks:
- Swift 5.9+ & SwiftUI (macOS 14.0+ Sonoma / Sequoia)
- Vision (VNGenerateImageFeaturePrintRequest, VNDetectFaceRectanglesRequest, VNGenerateAttentionBasedSaliencyImageRequest)
- CoreImage (Laplacian sharpness, CIAreaAverage exposure, Saliency Crop, Blur Backdrop, 2-Up Stack, Film Grain, Tone Curve)
- Accelerate (vDSP energy-flux beat & onset detection)
- AVFoundation (AVAudioFile, AVAssetWriter 1080x1920 H.264 .mp4, AVMutableComposition audio muxing)
- ImageIO & UniformTypeIdentifiers

## Quick Start on Apple Silicon
1. Double-click \`Package.swift\` to open directly in Xcode 15+, select **My Mac**, and press **Cmd + R**.
2. Or run directly from Terminal:
   \`\`\`bash
   cd Dump2Reel-macOS
   swift run Dump2Reel
   \`\`\`
`;

  entries.push({
    path: 'Dump2Reel-macOS/README.md',
    data: encoder.encode(readme),
  });

  const zipBlob = buildZipBlob(entries);
  triggerBlobDownload(zipBlob, 'Dump2Reel-macOS-SwiftUI.zip');
}
