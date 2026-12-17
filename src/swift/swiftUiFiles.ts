import { SwiftSourceFile } from './swiftCoreFiles';

export const SWIFT_UI_AND_MEDIA_FILES: SwiftSourceFile[] = [
  {
    path: 'Sources/Dump2Reel/ImageComposer.swift',
    filename: 'ImageComposer.swift',
    category: 'Media',
    frameworks: ['CoreImage', 'CoreImage.CIFilterBuiltins', 'AVFoundation', 'CoreGraphics', 'AppKit'],
    summary: '1080×1920 CoreImage + CoreGraphics pipeline supporting all 7 Story layouts (including 3-Up Film Strip, Collage 1+2, Editorial Cover) and AVAsset video frame extraction.',
    code: `import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import AVFoundation
import CoreGraphics
import AppKit

public final class ImageComposer: @unchecked Sendable {
    public static let canvasSize = CGSize(width: 1080, height: 1920)

    private let context = CIContext(options: [
        .workingColorSpace: CGColorSpaceCreateDeviceRGB(),
        .useSoftwareRenderer: false
    ])

    public init() {}

    /// Renders any StoryboardSlide (photo or video frame at optional timestamp) to a 1080x1920 CGImage.
    public func renderSlide(
        _ slide: StoryboardSlide,
        primary: PhotoItem,
        secondary: PhotoItem? = nil,
        tertiary: PhotoItem? = nil,
        videoFrameOverride: CGImage? = nil,
        targetSize: CGSize = ImageComposer.canvasSize
    ) -> CGImage? {
        let primaryCI: CIImage?
        if let overrideCG = videoFrameOverride {
            primaryCI = CIImage(cgImage: overrideCG)
        } else {
            primaryCI = loadOrientedCIImage(for: primary, atSeconds: slide.trimStartSec)
        }
        guard let primaryCI else { return nil }

        let secondaryCI = secondary.flatMap { loadOrientedCIImage(for: $0, atSeconds: $0.defaultTrimStartSec) }
        let tertiaryCI = tertiary.flatMap { loadOrientedCIImage(for: $0, atSeconds: $0.defaultTrimStartSec) }

        let canvasRect = CGRect(origin: .zero, size: targetSize)
        let scale = targetSize.width / 1080.0
        var composed: CIImage

        switch slide.framingStyle {
        case .saliencyCrop:
            composed = aspectFillSaliency(
                image: primaryCI,
                saliencyBox: primary.quality.saliencyBox,
                targetSize: targetSize
            )

        case .blurBackdrop:
            let bg = makeBlurredBackdrop(from: primaryCI, targetSize: targetSize, blurRadius: 42 * scale, brightness: -0.22)
            let padX = 68 * scale
            let cardW = targetSize.width - padX * 2
            let imgAspect = primaryCI.extent.height / max(1, primaryCI.extent.width)
            let cardH = min(targetSize.height * 0.68, cardW * imgAspect)
            let cardRect = CGRect(
                x: (targetSize.width - cardW) / 2,
                y: (targetSize.height - cardH) / 2,
                width: cardW,
                height: cardH
            )
            let fitted = fitImage(primaryCI, into: cardRect)
            let rounded = maskRounded(fitted, rect: cardRect, radius: 34 * scale)
            composed = rounded.composited(over: bg)

        case .polaroid:
            composed = makeBlurredBackdrop(from: primaryCI, targetSize: targetSize, blurRadius: 46 * scale, brightness: -0.28)

        case .twoUpStack:
            let bg = makeBlurredBackdrop(from: primaryCI, targetSize: targetSize, blurRadius: 50 * scale, brightness: -0.34)
            let padX = 56 * scale
            let padY = 128 * scale
            let gap = 36 * scale
            let slotW = targetSize.width - padX * 2
            let slotH = (targetSize.height - padY * 2 - gap) / 2

            let bottomRect = CGRect(x: padX, y: padY, width: slotW, height: slotH)
            let topRect = CGRect(x: padX, y: padY + slotH + gap, width: slotW, height: slotH)

            let topRounded = composeSlot(primaryCI, saliency: primary.quality.saliencyBox, rect: topRect, radius: 26 * scale)
            let bottomSource = secondaryCI ?? primaryCI
            let bottomRounded = composeSlot(bottomSource, saliency: secondary?.quality.saliencyBox ?? primary.quality.saliencyBox, rect: bottomRect, radius: 26 * scale)

            composed = topRounded.composited(over: bottomRounded).composited(over: bg)

        case .threeUpStrip:
            // 35mm vertical 3-frame contact sheet
            let bg = CIImage(color: CIColor(red: 0.043, green: 0.047, blue: 0.055)).cropped(to: canvasRect)
            let sideRail = 76 * scale
            let topMargin = 112 * scale
            let bottomMargin = 126 * scale
            let gap = 28 * scale
            let slotW = targetSize.width - sideRail * 2
            let slotH = (targetSize.height - topMargin - bottomMargin - gap * 2) / 3

            // CoreImage Y=0 is bottom
            let rect3 = CGRect(x: sideRail, y: bottomMargin, width: slotW, height: slotH)
            let rect2 = CGRect(x: sideRail, y: bottomMargin + slotH + gap, width: slotW, height: slotH)
            let rect1 = CGRect(x: sideRail, y: bottomMargin + (slotH + gap) * 2, width: slotW, height: slotH)

            let slot1 = composeSlot(primaryCI, saliency: primary.quality.saliencyBox, rect: rect1, radius: 12 * scale)
            let slot2 = composeSlot(secondaryCI ?? primaryCI, saliency: secondary?.quality.saliencyBox ?? primary.quality.saliencyBox, rect: rect2, radius: 12 * scale)
            let slot3 = composeSlot(tertiaryCI ?? secondaryCI ?? primaryCI, saliency: tertiary?.quality.saliencyBox ?? primary.quality.saliencyBox, rect: rect3, radius: 12 * scale)

            composed = slot1.composited(over: slot2).composited(over: slot3).composited(over: bg)

        case .collageHeroTwo:
            // Large Hero frame top + 2 side-by-side detail frames bottom
            let bg = makeBlurredBackdrop(from: primaryCI, targetSize: targetSize, blurRadius: 52 * scale, brightness: -0.38)
            let padX = 52 * scale
            let padTop = 112 * scale
            let padBottom = 132 * scale
            let gap = 26 * scale
            let fullW = targetSize.width - padX * 2
            let availH = targetSize.height - padTop - padBottom - gap
            let topH = availH * 0.62
            let bottomH = availH * 0.38
            let halfW = (fullW - gap) / 2

            let bottomLeftRect = CGRect(x: padX, y: padBottom, width: halfW, height: bottomH)
            let bottomRightRect = CGRect(x: padX + halfW + gap, y: padBottom, width: halfW, height: bottomH)
            let topHeroRect = CGRect(x: padX, y: padBottom + bottomH + gap, width: fullW, height: topH)

            let topSlot = composeSlot(primaryCI, saliency: primary.quality.saliencyBox, rect: topHeroRect, radius: 26 * scale)
            let leftSlot = composeSlot(secondaryCI ?? primaryCI, saliency: secondary?.quality.saliencyBox ?? primary.quality.saliencyBox, rect: bottomLeftRect, radius: 22 * scale)
            let rightSlot = composeSlot(tertiaryCI ?? primaryCI, saliency: tertiary?.quality.saliencyBox ?? primary.quality.saliencyBox, rect: bottomRightRect, radius: 22 * scale)

            composed = topSlot.composited(over: leftSlot).composited(over: rightSlot).composited(over: bg)

        case .magazineCover:
            let bg = CIImage(color: CIColor(red: 0.071, green: 0.075, blue: 0.086)).cropped(to: canvasRect)
            let padX = 64 * scale
            let headerH = 210 * scale
            let footerH = 195 * scale
            let photoRect = CGRect(x: padX, y: footerH, width: targetSize.width - padX * 2, height: targetSize.height - headerH - footerH)
            let slot = composeSlot(primaryCI, saliency: primary.quality.saliencyBox, rect: photoRect, radius: 16 * scale)
            composed = slot.composited(over: bg)
        }

        composed = applyFilmLook(
            to: composed.cropped(to: canvasRect),
            grain: slide.filmGrain,
            warmCurve: slide.warmToneCurve,
            vignette: slide.vignette,
            extent: canvasRect
        )

        guard let baseCG = context.createCGImage(composed, from: canvasRect) else {
            return nil
        }

        return renderVectorOverlays(
            baseImage: baseCG,
            slide: slide,
            primary: primary,
            primaryCI: primaryCI,
            targetSize: targetSize
        )
    }

    // MARK: - Media Loading (Photo or Video Keyframe)

    private func loadOrientedCIImage(for item: PhotoItem, atSeconds: Double) -> CIImage? {
        if item.mediaKind == .video {
            let asset = AVURLAsset(url: item.url)
            let generator = AVAssetImageGenerator(asset: asset)
            generator.appliesPreferredTrackTransform = true
            let cmTime = CMTime(seconds: max(0, atSeconds), preferredTimescale: 600)
            if let cg = try? generator.copyCGImage(at: cmTime, actualTime: nil) {
                return CIImage(cgImage: cg)
            }
            return nil
        }
        return CIImage(contentsOf: item.url, options: [.applyOrientationProperty: true])
    }

    private func composeSlot(_ image: CIImage, saliency: CGRect, rect: CGRect, radius: CGFloat) -> CIImage {
        let filled = aspectFillSaliency(image: image, saliencyBox: saliency, targetSize: rect.size)
            .transformed(by: CGAffineTransform(translationX: rect.minX, y: rect.minY))
        return maskRounded(filled, rect: rect, radius: radius)
    }

    private func aspectFillSaliency(image: CIImage, saliencyBox: CGRect, targetSize: CGSize) -> CIImage {
        let src = image.extent
        let scale = max(targetSize.width / src.width, targetSize.height / src.height)
        let scaled = image.transformed(by: CGAffineTransform(scaleX: scale, y: scale))
        let sw = scaled.extent.width
        let sh = scaled.extent.height

        let centerX = saliencyBox.midX * sw
        let centerY = saliencyBox.midY * sh

        let cropX = max(0, min(sw - targetSize.width, centerX - targetSize.width / 2))
        let cropY = max(0, min(sh - targetSize.height, centerY - targetSize.height / 2))

        let cropped = scaled.cropped(to: CGRect(x: scaled.extent.minX + cropX, y: scaled.extent.minY + cropY, width: targetSize.width, height: targetSize.height))
        return cropped.transformed(by: CGAffineTransform(translationX: -cropped.extent.minX, y: -cropped.extent.minY))
    }

    private func makeBlurredBackdrop(from image: CIImage, targetSize: CGSize, blurRadius: CGFloat, brightness: Float) -> CIImage {
        let filled = aspectFillSaliency(image: image, saliencyBox: CGRect(x: 0.25, y: 0.25, width: 0.5, height: 0.5), targetSize: targetSize)
        let clamped = filled.clampedToExtent()

        let blur = CIFilter.gaussianBlur()
        blur.inputImage = clamped
        blur.radius = Float(blurRadius)

        let controls = CIFilter.colorControls()
        controls.inputImage = blur.outputImage
        controls.brightness = brightness
        controls.saturation = 1.15

        return (controls.outputImage ?? filled).cropped(to: CGRect(origin: .zero, size: targetSize))
    }

    private func fitImage(_ image: CIImage, into rect: CGRect) -> CIImage {
        let sx = rect.width / max(1, image.extent.width)
        let sy = rect.height / max(1, image.extent.height)
        return image
            .transformed(by: CGAffineTransform(translationX: -image.extent.minX, y: -image.extent.minY))
            .transformed(by: CGAffineTransform(scaleX: sx, y: sy))
            .transformed(by: CGAffineTransform(translationX: rect.minX, y: rect.minY))
    }

    private func maskRounded(_ image: CIImage, rect: CGRect, radius: CGFloat) -> CIImage {
        let maskGen = CIFilter.roundedRectangleGenerator()
        maskGen.extent = rect
        maskGen.radius = Float(radius)
        maskGen.color = CIColor.white

        guard let mask = maskGen.outputImage else { return image }
        let blend = CIFilter.blendWithAlphaMask()
        blend.inputImage = image
        blend.backgroundImage = CIImage.empty()
        blend.maskImage = mask
        return blend.outputImage ?? image
    }

    private func applyFilmLook(
        to image: CIImage,
        grain: Double,
        warmCurve: Double,
        vignette: Double,
        extent: CGRect
    ) -> CIImage {
        var current = image

        if warmCurve > 0.01 {
            let curve = CIFilter.toneCurve()
            curve.inputImage = current
            let lift = CGFloat(warmCurve * 0.05)
            curve.point0 = CGPoint(x: 0.0, y: lift)
            curve.point1 = CGPoint(x: 0.25, y: 0.25 + lift * 0.4)
            curve.point2 = CGPoint(x: 0.50, y: 0.52)
            curve.point3 = CGPoint(x: 0.75, y: 0.77)
            curve.point4 = CGPoint(x: 1.0, y: 0.98)
            if let curved = curve.outputImage { current = curved }

            let temp = CIFilter.temperatureAndTint()
            temp.inputImage = current
            temp.neutral = CIVector(x: 6500 + CGFloat(warmCurve * 850), y: 0)
            temp.targetNeutral = CIVector(x: 6500, y: 0)
            if let warmed = temp.outputImage { current = warmed }
        }

        if vignette > 0.01 {
            let vig = CIFilter.vignette()
            vig.inputImage = current
            vig.intensity = Float(vignette * 1.4)
            vig.radius = Float(extent.width * 0.9)
            if let vigOut = vig.outputImage { current = vigOut }
        }

        if grain > 0.01 {
            let noise = CIFilter.randomGenerator().outputImage?
                .cropped(to: extent)
                .applyingFilter("CIPhotoEffectMono")
                .applyingFilter("CIColorMatrix", parameters: [
                    "inputAVector": CIVector(x: 0, y: 0, z: 0, w: CGFloat(grain * 0.14))
                ])
            if let grainOverlay = noise {
                let comp = CIFilter.overlayBlendMode()
                comp.inputImage = grainOverlay
                comp.backgroundImage = current
                if let blended = comp.outputImage {
                    current = blended.cropped(to: extent)
                }
            }
        }

        return current.cropped(to: extent)
    }

    private func renderVectorOverlays(
        baseImage: CGImage,
        slide: StoryboardSlide,
        primary: PhotoItem,
        primaryCI: CIImage,
        targetSize: CGSize
    ) -> CGImage? {
        let width = Int(targetSize.width)
        let height = Int(targetSize.height)
        let scale = targetSize.width / 1080.0

        guard let colorSpace = CGColorSpace(name: CGColorSpace.sRGB),
              let cgCtx = CGContext(
                data: nil,
                width: width,
                height: height,
                bitsPerComponent: 8,
                bytesPerRow: 0,
                space: colorSpace,
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
              ) else {
            return baseImage
        }

        cgCtx.draw(baseImage, in: CGRect(origin: .zero, size: targetSize))

        let nsCtx = NSGraphicsContext(cgContext: cgCtx, flipped: false)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = nsCtx

        if slide.framingStyle == .polaroid {
            let frameW = targetSize.width * 0.84
            let border = 42 * scale
            let chin = 165 * scale
            let photoW = frameW - border * 2
            let aspect = min(1.25, max(0.68, primaryCI.extent.height / max(1, primaryCI.extent.width)))
            let photoH = photoW * aspect
            let frameH = photoH + border + chin
            let frameX = (targetSize.width - frameW) / 2
            let frameY = (targetSize.height - frameH) / 2

            let cardRect = CGRect(x: frameX, y: frameY, width: frameW, height: frameH)
            let path = NSBezierPath(roundedRect: cardRect, xRadius: 14 * scale, yRadius: 14 * scale)
            NSColor(calibratedRed: 0.953, green: 0.945, blue: 0.922, alpha: 1.0).setFill()
            path.fill()

            let photoRect = CGRect(x: frameX + border, y: frameY + chin, width: photoW, height: photoH)
            let croppedCI = aspectFillSaliency(image: primaryCI, saliencyBox: primary.quality.saliencyBox, targetSize: photoRect.size)
            if let photoCG = context.createCGImage(croppedCI, from: CGRect(origin: .zero, size: photoRect.size)) {
                cgCtx.draw(photoCG, in: photoRect)
            }

            let note = slide.caption.isEmpty ? primary.exif.formattedStamp : slide.caption
            let attrs: [NSAttributedString.Key: Any] = [
                .font: NSFont.monospacedSystemFont(ofSize: 26 * scale, weight: .medium),
                .foregroundColor: NSColor(calibratedWhite: 0.16, alpha: 1.0)
            ]
            NSString(string: note).draw(at: CGPoint(x: frameX + border, y: frameY + chin * 0.45), withAttributes: attrs)
        } else if slide.framingStyle == .magazineCover {
            let padX = 64 * scale
            let title = slide.caption.isEmpty ? "Travel Monograph" : slide.caption
            let titleAttrs: [NSAttributedString.Key: Any] = [
                .font: NSFont.systemFont(ofSize: 52 * scale, weight: .semibold),
                .foregroundColor: NSColor.white
            ]
            NSString(string: title).draw(at: CGPoint(x: padX, y: targetSize.height - 170 * scale), withAttributes: titleAttrs)

            let footerAttrs: [NSAttributedString.Key: Any] = [
                .font: NSFont.monospacedSystemFont(ofSize: 24 * scale, weight: .regular),
                .foregroundColor: NSColor.white.withAlphaComponent(0.72)
            ]
            let footer = "\\(primary.exif.cameraModel) · \\(primary.exif.formattedStamp)"
            NSString(string: footer).draw(at: CGPoint(x: padX, y: 86 * scale), withAttributes: footerAttrs)
        } else if slide.framingStyle == .threeUpStrip {
            let rebateAttrs: [NSAttributedString.Key: Any] = [
                .font: NSFont.monospacedSystemFont(ofSize: 22 * scale, weight: .medium),
                .foregroundColor: NSColor(calibratedRed: 0.92, green: 0.77, blue: 0.49, alpha: 0.86)
            ]
            NSString(string: "DUMP2REEL 400 · \\(primary.exif.formattedStamp)")
                .draw(at: CGPoint(x: 76 * scale, y: 48 * scale), withAttributes: rebateAttrs)
        } else {
            if !slide.caption.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                let scrimRect = CGRect(x: 0, y: 0, width: targetSize.width, height: targetSize.height * 0.28)
                if let gradient = NSGradient(colors: [
                    NSColor.black.withAlphaComponent(0.75),
                    NSColor.black.withAlphaComponent(0.32),
                    NSColor.clear
                ]) {
                    gradient.draw(in: scrimRect, angle: 90)
                }

                let captionAttrs: [NSAttributedString.Key: Any] = [
                    .font: NSFont.systemFont(ofSize: 56 * scale, weight: .semibold),
                    .foregroundColor: NSColor.white
                ]
                NSString(string: slide.caption).draw(
                    at: CGPoint(x: 72 * scale, y: 165 * scale),
                    withAttributes: captionAttrs
                )
            }

            if slide.showExifStamp {
                let stamp = primary.exif.formattedStamp
                let shadow = NSShadow()
                shadow.shadowColor = NSColor.black.withAlphaComponent(0.8)
                shadow.shadowBlurRadius = 10 * scale
                let stampAttrs: [NSAttributedString.Key: Any] = [
                    .font: NSFont.monospacedSystemFont(ofSize: 28 * scale, weight: .medium),
                    .foregroundColor: NSColor.white.withAlphaComponent(0.92),
                    .shadow: shadow
                ]
                let nsStr = NSString(string: stamp)
                let size = nsStr.size(withAttributes: stampAttrs)
                nsStr.draw(
                    at: CGPoint(x: targetSize.width - 64 * scale - size.width, y: 68 * scale),
                    withAttributes: stampAttrs
                )
            }
        }

        NSGraphicsContext.restoreGraphicsState()
        return cgCtx.makeImage()
    }
}
`,
  },
  {
    path: 'Sources/Dump2Reel/ReelExporter.swift',
    filename: 'ReelExporter.swift',
    category: 'Media',
    frameworks: ['Foundation', 'AVFoundation', 'CoreImage', 'ImageIO', 'UniformTypeIdentifiers'],
    summary: 'Batch 1080×1920 PNG Story exporter + AVAssetWriter H.264 1080×1920 .mp4 Reel encoder supporting BOTH composed photo slides and live 30fps video recording clips + audio muxing.',
    code: `import Foundation
import AVFoundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers

public enum ReelExportError: LocalizedError {
    case failedToCreateWriter
    case failedToRenderFrame
    case pixelBufferPoolMissing
    case exportSessionFailed

    public var errorDescription: String? {
        switch self {
        case .failedToCreateWriter: return "Could not initialize AVAssetWriter."
        case .failedToRenderFrame: return "Failed to compose 1080×1920 slide frame."
        case .pixelBufferPoolMissing: return "Could not allocate CVPixelBuffer pool."
        case .exportSessionFailed: return "Audio/Video composition export failed."
        }
    }
}

public actor ReelExporter {
    private let composer = ImageComposer()

    public init() {}

    /// Exports all Story slides as ready-to-post 1080×1920 .png files into the chosen directory.
    public func exportStoriesPNG(
        slides: [StoryboardSlide],
        photosByID: [UUID: PhotoItem],
        to directoryURL: URL,
        onProgress: @Sendable @escaping (Double, String) -> Void
    ) async throws -> [URL] {
        var exported: [URL] = []
        let total = max(1, slides.count)

        for (index, slide) in slides.enumerated() {
            onProgress(Double(index) / Double(total), "Exporting Story \\(index + 1)/\\(total)…")
            guard let primary = photosByID[slide.primaryPhotoID] else { continue }
            let secondary = slide.secondaryPhotoID.flatMap { photosByID[$0] }
            let tertiary = slide.tertiaryPhotoID.flatMap { photosByID[$0] }

            guard let cgImage = composer.renderSlide(
                slide,
                primary: primary,
                secondary: secondary,
                tertiary: tertiary,
                targetSize: ImageComposer.canvasSize
            ) else {
                throw ReelExportError.failedToRenderFrame
            }

            let filename = String(format: "Dump2Reel_Story_%02d.png", index + 1)
            let outURL = directoryURL.appendingPathComponent(filename)

            guard let destination = CGImageDestinationCreateWithURL(outURL as CFURL, UTType.png.identifier as CFString, 1, nil) else {
                continue
            }
            CGImageDestinationAddImage(destination, cgImage, nil)
            if CGImageDestinationFinalize(destination) {
                exported.append(outURL)
            }
        }

        onProgress(1.0, "Exported \\(exported.count) PNG Stories")
        return exported
    }

    /// Encodes a 1080×1920 30fps H.264 .mp4 Reel combining still pictures and real video clip frames, plus optional audio muxing.
    public func exportReelMP4(
        slides: [StoryboardSlide],
        photosByID: [UUID: PhotoItem],
        audioURL: URL?,
        to destinationURL: URL,
        onProgress: @Sendable @escaping (Double, String) -> Void
    ) async throws -> URL {
        let tempVideoURL = FileManager.default.temporaryDirectory
            .appendingPathComponent("dump2reel_video_\\(UUID().uuidString).mp4")

        try? FileManager.default.removeItem(at: tempVideoURL)
        try? FileManager.default.removeItem(at: destinationURL)

        let writer = try AVAssetWriter(outputURL: tempVideoURL, fileType: .mp4)
        let videoSettings: [String: Any] = [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: 1080,
            AVVideoHeightKey: 1920,
            AVVideoCompressionPropertiesKey: [
                AVVideoAverageBitRateKey: 10_000_000,
                AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel
            ]
        ]

        let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: videoSettings)
        videoInput.expectsMediaDataInRealTime = false

        let pixelAttributes: [String: Any] = [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32ARGB,
            kCVPixelBufferWidthKey as String: 1080,
            kCVPixelBufferHeightKey as String: 1920
        ]
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(
            assetWriterInput: videoInput,
            sourcePixelBufferAttributes: pixelAttributes
        )

        guard writer.canAdd(videoInput) else { throw ReelExportError.failedToCreateWriter }
        writer.add(videoInput)
        writer.startWriting()
        writer.startSession(atSourceTime: .zero)

        let fps: Int32 = 30
        var currentFrameIndex: Int64 = 0
        let totalSlides = max(1, slides.count)

        for (slideIdx, slide) in slides.enumerated() {
            onProgress(Double(slideIdx) / Double(totalSlides) * 0.85, "Encoding slide \\(slideIdx + 1)/\\(totalSlides)…")
            guard let primary = photosByID[slide.primaryPhotoID] else { continue }
            let secondary = slide.secondaryPhotoID.flatMap { photosByID[$0] }
            let tertiary = slide.tertiaryPhotoID.flatMap { photosByID[$0] }
            let frameCount = max(1, Int((slide.durationSec * Double(fps)).rounded()))

            guard let pool = adaptor.pixelBufferPool else {
                throw ReelExportError.pixelBufferPoolMissing
            }

            if primary.mediaKind == .video {
                // Sample real video frames at 30fps starting from slide.trimStartSec
                let asset = AVURLAsset(url: primary.url)
                let generator = AVAssetImageGenerator(asset: asset)
                generator.appliesPreferredTrackTransform = true
                generator.requestedTimeToleranceBefore = CMTime(value: 1, timescale: 60)
                generator.requestedTimeToleranceAfter = CMTime(value: 1, timescale: 60)

                for localFrame in 0..<frameCount {
                    let clipSeconds = slide.trimStartSec + (Double(localFrame) / Double(fps))
                    let sampleTime = CMTime(seconds: clipSeconds, preferredTimescale: 600)
                    let rawFrame = try? generator.copyCGImage(at: sampleTime, actualTime: nil)
                    guard let composedCG = composer.renderSlide(
                        slide,
                        primary: primary,
                        secondary: secondary,
                        tertiary: tertiary,
                        videoFrameOverride: rawFrame,
                        targetSize: ImageComposer.canvasSize
                    ),
                    let pixelBuffer = makePixelBuffer(from: composedCG, pool: pool) else {
                        throw ReelExportError.failedToRenderFrame
                    }

                    while !videoInput.isReadyForMoreMediaData {
                        try await Task.sleep(nanoseconds: 5_000_000)
                    }
                    adaptor.append(pixelBuffer, withPresentationTime: CMTime(value: currentFrameIndex, timescale: fps))
                    currentFrameIndex += 1
                }
            } else {
                // Compose still photo once and hold across slide duration
                guard let cgImage = composer.renderSlide(
                    slide,
                    primary: primary,
                    secondary: secondary,
                    tertiary: tertiary,
                    targetSize: ImageComposer.canvasSize
                ),
                let pixelBuffer = makePixelBuffer(from: cgImage, pool: pool) else {
                    throw ReelExportError.failedToRenderFrame
                }

                for _ in 0..<frameCount {
                    while !videoInput.isReadyForMoreMediaData {
                        try await Task.sleep(nanoseconds: 5_000_000)
                    }
                    adaptor.append(pixelBuffer, withPresentationTime: CMTime(value: currentFrameIndex, timescale: fps))
                    currentFrameIndex += 1
                }
            }
        }

        videoInput.markAsFinished()
        await writer.finishWriting()

        guard let audioURL else {
            try FileManager.default.moveItem(at: tempVideoURL, to: destinationURL)
            onProgress(1.0, "Reel exported")
            return destinationURL
        }

        onProgress(0.92, "Muxing beat-synced audio track…")
        let composition = AVMutableComposition()
        let videoAsset = AVURLAsset(url: tempVideoURL)
        let audioAsset = AVURLAsset(url: audioURL)

        let videoDuration = try await videoAsset.load(.duration)
        if let srcVideoTrack = try await videoAsset.loadTracks(withMediaType: .video).first,
           let dstVideoTrack = composition.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) {
            try dstVideoTrack.insertTimeRange(CMTimeRange(start: .zero, duration: videoDuration), of: srcVideoTrack, at: .zero)
        }

        if let srcAudioTrack = try await audioAsset.loadTracks(withMediaType: .audio).first,
           let dstAudioTrack = composition.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
            let audioDuration = try await audioAsset.load(.duration)
            let clippedDuration = CMTimeMinimum(videoDuration, audioDuration)
            try dstAudioTrack.insertTimeRange(CMTimeRange(start: .zero, duration: clippedDuration), of: srcAudioTrack, at: .zero)
        }

        guard let exportSession = AVAssetExportSession(asset: composition, presetName: AVAssetExportPresetHighestQuality) else {
            throw ReelExportError.exportSessionFailed
        }
        exportSession.outputURL = destinationURL
        exportSession.outputFileType = .mp4
        await exportSession.export()
        try? FileManager.default.removeItem(at: tempVideoURL)

        guard exportSession.status == .completed else {
            throw ReelExportError.exportSessionFailed
        }

        onProgress(1.0, "Beat-synced Reel exported")
        return destinationURL
    }

    private func makePixelBuffer(from cgImage: CGImage, pool: CVPixelBufferPool) -> CVPixelBuffer? {
        var bufferOut: CVPixelBuffer?
        CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &bufferOut)
        guard let buffer = bufferOut else { return nil }

        CVPixelBufferLockBaseAddress(buffer, [])
        defer { CVPixelBufferUnlockBaseAddress(buffer, []) }

        guard let baseAddress = CVPixelBufferGetBaseAddress(buffer),
              let ctx = CGContext(
                data: baseAddress,
                width: 1080,
                height: 1920,
                bitsPerComponent: 8,
                bytesPerRow: CVPixelBufferGetBytesPerRow(buffer),
                space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue
              ) else {
            return nil
        }

        ctx.draw(cgImage, in: CGRect(x: 0, y: 0, width: 1080, height: 1920))
        return buffer
    }
}
`,
  },
  {
    path: 'Sources/Dump2Reel/Dump2ReelApp.swift',
    filename: 'Dump2ReelApp.swift',
    category: 'UI',
    frameworks: ['SwiftUI', 'AppKit', 'AVFoundation'],
    summary: 'macOS 14+ @main entry point and @Observable AppState coordinating Create Story vs Create Reel, Prebuilt Story Layouts, and mixed photo/video curation.',
    code: `import SwiftUI
import AppKit
import AVFoundation

@MainActor
@Observable
public final class AppState {
    public var creationMode: CreationMode = .story
    public var mediaFilter: MediaFilterMode = .photosOnly
    public var selectedStoryLayout: FramingStyle? = nil

    public var photos: [PhotoItem] = []
    public var scenes: [SceneCluster] = []
    public var bursts: [BurstCluster] = []
    public var presets: [VibePreset] = []
    public var selectedPresetID: String = "film-dump"
    public var slides: [StoryboardSlide] = []
    public var selectedSlideID: UUID?
    public var beatAnalysis: BeatAnalysisResult?

    public var isCurating: Bool = false
    public var curationProcessed: Int = 0
    public var curationTotal: Int = 0
    public var curationStage: String = ""

    public var isExporting: Bool = false
    public var exportProgress: Double = 0
    public var exportMessage: String = ""
    public var lastErrorMessage: String?

    private let curationEngine = CurationEngine()
    private let presetManager = PresetManager()
    private let beatDetector = BeatDetector()
    private let exporter = ReelExporter()
    public let composer = ImageComposer()

    public init() {
        self.presets = presetManager.loadPresets()
        if let first = presets.first {
            self.selectedPresetID = first.id
        }
    }

    public var selectedPreset: VibePreset {
        presets.first { $0.id == selectedPresetID } ?? PresetManager.builtInPresets[0]
    }

    public var photosByID: [UUID: PhotoItem] {
        Dictionary(uniqueKeysWithValues: photos.map { ($0.id, $0) })
    }

    public var burstsByID: [UUID: BurstCluster] {
        Dictionary(uniqueKeysWithValues: bursts.map { ($0.id, $0) })
    }

    public var photoOnlyCount: Int {
        photos.filter { $0.mediaKind == .photo }.count
    }

    public var videoOnlyCount: Int {
        photos.filter { $0.mediaKind == .video }.count
    }

    public var heroCount: Int {
        bursts.count
    }

    public func setCreationMode(_ mode: CreationMode) {
        creationMode = mode
        mediaFilter = (mode == .story) ? .photosOnly : .all
        selectedPresetID = (mode == .reel) ? "beat-sync-flashback" : "film-dump"
        rebuildStoryboard()
    }

    public func setMediaFilter(_ filter: MediaFilterMode) {
        mediaFilter = filter
        rebuildStoryboard()
    }

    public func setStoryLayout(_ layout: FramingStyle?) {
        selectedStoryLayout = layout
        rebuildStoryboard()
    }

    public func importFolder(url: URL) {
        let preset = selectedPreset
        isCurating = true
        curationProcessed = 0
        curationTotal = 0
        curationStage = "Scanning photos & video recordings…"
        lastErrorMessage = nil

        Task {
            do {
                let result = try await curationEngine.curateFolder(
                    at: url,
                    sceneWindowMinutes: preset.sceneWindowMinutes,
                    burstDistanceThreshold: preset.burstDistanceThreshold
                ) { processed, total, stage in
                    Task { @MainActor in
                        self.curationProcessed = processed
                        self.curationTotal = total
                        self.curationStage = stage
                    }
                }
                self.photos = result.photos
                self.scenes = result.scenes
                self.bursts = result.bursts
                self.rebuildStoryboard()
            } catch {
                self.lastErrorMessage = error.localizedDescription
            }
            self.isCurating = false
        }
    }

    public func importAudio(url: URL) {
        lastErrorMessage = nil
        Task.detached { [beatDetector] in
            do {
                let analysis = try beatDetector.analyze(url: url)
                await MainActor.run {
                    self.beatAnalysis = analysis
                    if self.creationMode == .reel && self.selectedPreset.beatSync {
                        self.rebuildStoryboard()
                    }
                }
            } catch {
                await MainActor.run {
                    self.lastErrorMessage = error.localizedDescription
                }
            }
        }
    }

    public func selectPreset(_ id: String) {
        selectedPresetID = id
        rebuildStoryboard()
    }

    public func rebuildStoryboard() {
        let curation = CurationResult(photos: photos, scenes: scenes, bursts: bursts)
        slides = presetManager.buildStoryboard(
            preset: selectedPreset,
            curation: curation,
            beatAnalysis: beatAnalysis,
            creationMode: creationMode,
            mediaFilter: mediaFilter,
            storyLayoutOverride: selectedStoryLayout
        )
        selectedSlideID = slides.first?.id
    }

    public func swapBurstHero(slideID: UUID, newPhotoID: UUID) {
        guard let slideIdx = slides.firstIndex(where: { $0.id == slideID }) else { return }
        let burstID = slides[slideIdx].burstID
        slides[slideIdx].primaryPhotoID = newPhotoID

        if let bIdx = bursts.firstIndex(where: { $0.id == burstID }) {
            bursts[bIdx].heroID = newPhotoID
        }
        for i in photos.indices where photos[i].burstID == burstID {
            photos[i].isHero = (photos[i].id == newPhotoID)
        }
    }

    public func moveSlide(from sourceID: UUID, to targetID: UUID) {
        guard let fromIdx = slides.firstIndex(where: { $0.id == sourceID }),
              let toIdx = slides.firstIndex(where: { $0.id == targetID }),
              fromIdx != toIdx else { return }
        let item = slides.remove(at: fromIdx)
        slides.insert(item, at: toIdx)
        for i in slides.indices {
            slides[i].order = i
        }
    }

    public func exportCurrentOutput() {
        guard !slides.isEmpty else { return }
        lastErrorMessage = nil

        if creationMode == .story {
            let panel = NSOpenPanel()
            panel.canChooseFiles = false
            panel.canChooseDirectories = true
            panel.canCreateDirectories = true
            panel.prompt = "Export Stories Here"
            guard panel.runModal() == .OK, let folderURL = panel.url else { return }

            isExporting = true
            Task {
                do {
                    _ = try await exporter.exportStoriesPNG(
                        slides: slides,
                        photosByID: photosByID,
                        to: folderURL
                    ) { progress, msg in
                        Task { @MainActor in
                            self.exportProgress = progress
                            self.exportMessage = msg
                        }
                    }
                } catch {
                    self.lastErrorMessage = error.localizedDescription
                }
                self.isExporting = false
            }
        } else {
            let panel = NSSavePanel()
            panel.allowedContentTypes = [.mpeg4Movie]
            panel.nameFieldStringValue = "Dump2Reel_Reel_1080x1920.mp4"
            guard panel.runModal() == .OK, let fileURL = panel.url else { return }

            isExporting = true
            Task {
                do {
                    _ = try await exporter.exportReelMP4(
                        slides: slides,
                        photosByID: photosByID,
                        audioURL: beatAnalysis?.audioURL,
                        to: fileURL
                    ) { progress, msg in
                        Task { @MainActor in
                            self.exportProgress = progress
                            self.exportMessage = msg
                        }
                    }
                } catch {
                    self.lastErrorMessage = error.localizedDescription
                }
                self.isExporting = false
            }
        }
    }
}

@main
struct Dump2ReelApp: App {
    @State private var appState = AppState()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(appState)
                .preferredColorScheme(.dark)
                .frame(minWidth: 1180, minHeight: 740)
        }
        .windowStyle(.titleBar)
    }
}
`,
  },
  {
    path: 'Sources/Dump2Reel/ContentView.swift',
    filename: 'ContentView.swift',
    category: 'UI',
    frameworks: ['SwiftUI', 'AppKit', 'UniformTypeIdentifiers', 'AVFoundation'],
    summary: 'Complete 3-pane native macOS workspace with separate Create Story / Create Reel modes, Prebuilt Story Layouts selector, mixed photo+video folder drop zone, and Video Trim Inspector.',
    code: `import SwiftUI
import AppKit
import UniformTypeIdentifiers
import AVFoundation

struct ContentView: View {
    @Environment(AppState.self) private var state
    @State private var isGridLayout = true
    @State private var showingPreviewSheet = false
    @State private var draggedSlideID: UUID?

    var body: some View {
        NavigationSplitView {
            SidebarView()
                .navigationSplitViewColumnWidth(min: 270, ideal: 296, max: 330)
        } detail: {
            StoryboardWorkspaceView(
                isGridLayout: $isGridLayout,
                draggedSlideID: $draggedSlideID,
                showingPreviewSheet: $showingPreviewSheet
            )
            .inspector(isPresented: .constant(true)) {
                SlideInspectorView()
                    .inspectorColumnWidth(min: 270, ideal: 292, max: 330)
            }
        }
        .sheet(isPresented: $showingPreviewSheet) {
            ReelPreviewPlayerView()
                .environment(state)
        }
    }
}

// MARK: - Left Sidebar

struct SidebarView: View {
    @Environment(AppState.self) private var state
    @State private var isFolderDropTargeted = false
    @State private var isAudioDropTargeted = false

    private let layoutColumns = [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)]

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                Text("Dump2Reel")
                    .font(.title2.weight(.semibold))

                // Separate Create Story vs Create Reel Mode Switch
                VStack(alignment: .leading, spacing: 6) {
                    Text("Creation Mode")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)
                    Picker("Creation Mode", selection: Binding(
                        get: { state.creationMode },
                        set: { state.setCreationMode($0) }
                    )) {
                        ForEach(CreationMode.allCases) { mode in
                            Text(mode.displayName).tag(mode)
                        }
                    }
                    .pickerStyle(.segmented)
                    .labelsHidden()
                }

                // Folder Drop Zone (Mixed Photos + Video Recordings)
                VStack(spacing: 8) {
                    Image(systemName: "folder.badge.plus")
                        .font(.system(size: 22))
                        .foregroundStyle(.secondary)
                    Text("Drop Photos & Videos Folder")
                        .font(.subheadline.weight(.medium))
                    Text("JPG, PNG, HEIC, MP4, MOV")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                    Button("Choose Folder…") {
                        openFolderPanel()
                    }
                    .buttonStyle(.bordered)
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 16)
                .background(isFolderDropTargeted ? Color.accentColor.opacity(0.15) : Color.primary.opacity(0.04))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .strokeBorder(isFolderDropTargeted ? Color.accentColor : Color.primary.opacity(0.12), style: StrokeStyle(lineWidth: 1, dash: [5]))
                )
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .onDrop(of: [.fileURL], isTargeted: $isFolderDropTargeted) { providers in
                    handleFileDrop(providers: providers) { url in
                        state.importFolder(url: url)
                    }
                }

                if state.isCurating {
                    VStack(alignment: .leading, spacing: 6) {
                        ProgressView(value: Double(state.curationProcessed), total: Double(max(1, state.curationTotal)))
                        Text(state.curationStage)
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                }

                // Unboxed Curation Telemetry + Media Filter
                if !state.photos.isEmpty {
                    VStack(alignment: .leading, spacing: 8) {
                        Text("\\(state.photoOnlyCount) photos · \\(state.videoOnlyCount) videos → \\(state.heroCount) Heroes")
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)

                        Picker("Media Filter", selection: Binding(
                            get: { state.mediaFilter },
                            set: { state.setMediaFilter($0) }
                        )) {
                            ForEach(MediaFilterMode.allCases) { f in
                                Text(f.displayName).tag(f)
                            }
                        }
                        .pickerStyle(.segmented)
                        .labelsHidden()
                    }
                }

                // Prebuilt Story Layouts Picker (in Create Story mode)
                if state.creationMode == .story {
                    Divider()
                    VStack(alignment: .leading, spacing: 8) {
                        HStack {
                            Text("Prebuilt Story Layouts")
                                .font(.caption.weight(.medium))
                                .foregroundStyle(.secondary)
                            Spacer()
                            if state.selectedStoryLayout != nil {
                                Button("Auto Smart") {
                                    state.setStoryLayout(nil)
                                }
                                .buttonStyle(.link)
                                .font(.caption)
                            }
                        }

                        LazyVGrid(columns: layoutColumns, spacing: 8) {
                            ForEach(FramingStyle.allCases) { style in
                                let active = state.selectedStoryLayout == style
                                Button {
                                    state.setStoryLayout(style)
                                } label: {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(style.displayName)
                                            .font(.caption.weight(.medium))
                                            .lineLimit(1)
                                        Text("\\(style.slotCount) \\(style.slotCount == 1 ? "photo" : "photos")")
                                            .font(.caption2)
                                            .foregroundStyle(.secondary)
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(8)
                                    .background(active ? Color.accentColor.opacity(0.18) : Color.primary.opacity(0.04))
                                    .overlay(
                                        RoundedRectangle(cornerRadius: 8)
                                            .strokeBorder(active ? Color.accentColor : Color.primary.opacity(0.08))
                                    )
                                    .clipShape(RoundedRectangle(cornerRadius: 8))
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }

                Divider()

                // Deterministic Vibe Presets
                VStack(alignment: .leading, spacing: 8) {
                    Text(state.creationMode == .story ? "Story Preset" : "Reel Preset")
                        .font(.caption.weight(.medium))
                        .foregroundStyle(.secondary)

                    ForEach(state.presets) { preset in
                        Button {
                            state.selectPreset(preset.id)
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(preset.name)
                                    .font(.subheadline.weight(.semibold))
                                Text(preset.subtitle)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(2)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(9)
                            .background(state.selectedPresetID == preset.id ? Color.accentColor.opacity(0.18) : Color.clear)
                            .overlay(
                                RoundedRectangle(cornerRadius: 8)
                                    .strokeBorder(state.selectedPresetID == preset.id ? Color.accentColor : Color.primary.opacity(0.08))
                            )
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                        }
                        .buttonStyle(.plain)
                    }
                }

                if state.creationMode == .reel {
                    Divider()

                    VStack(alignment: .leading, spacing: 8) {
                        Text("Audio Track (Beat-Sync)")
                            .font(.caption.weight(.medium))
                            .foregroundStyle(.secondary)

                        VStack(alignment: .leading, spacing: 8) {
                            if let analysis = state.beatAnalysis {
                                Text(analysis.audioURL.lastPathComponent)
                                    .font(.caption.weight(.medium))
                                    .lineLimit(1)
                                Text("\\(analysis.bpm) BPM · \\(analysis.beatTimestamps.count) beats · \\(String(format: "%.1fs", analysis.durationSec))")
                                    .font(.caption2.monospacedDigit())
                                    .foregroundStyle(.secondary)
                                AudioWaveformView(peaks: analysis.waveformPeaks)
                                    .frame(height: 32)
                            } else {
                                Text("Drop .mp3, .m4a, or .wav for Accelerate vDSP beat cuts")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Button("Select Audio File…") {
                                openAudioPanel()
                            }
                            .buttonStyle(.bordered)
                            .controlSize(.small)
                        }
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(10)
                        .background(isAudioDropTargeted ? Color.accentColor.opacity(0.15) : Color.primary.opacity(0.04))
                        .clipShape(RoundedRectangle(cornerRadius: 8))
                        .onDrop(of: [.fileURL], isTargeted: $isAudioDropTargeted) { providers in
                            handleFileDrop(providers: providers) { url in
                                state.importAudio(url: url)
                            }
                        }
                    }
                }

                if state.isExporting {
                    VStack(alignment: .leading, spacing: 6) {
                        ProgressView(value: state.exportProgress)
                        Text(state.exportMessage)
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(.secondary)
                    }
                }

                Button {
                    state.exportCurrentOutput()
                } label: {
                    Text(state.creationMode == .story ? "Export 1080×1920 Stories (.png)" : "Export 1080×1920 Reel (.mp4)")
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(state.slides.isEmpty || state.isExporting)
            }
            .padding(16)
        }
    }

    private func openFolderPanel() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        if panel.runModal() == .OK, let url = panel.url {
            state.importFolder(url: url)
        }
    }

    private func openAudioPanel() {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowedContentTypes = [.mp3, .wav, .mpeg4Audio]
        if panel.runModal() == .OK, let url = panel.url {
            state.importAudio(url: url)
        }
    }

    private func handleFileDrop(providers: [NSItemProvider], onURL: @escaping @MainActor (URL) -> Void) -> Bool {
        guard let provider = providers.first else { return false }
        provider.loadItem(forTypeIdentifier: UTType.fileURL.identifier, options: nil) { item, _ in
            guard let data = item as? Data,
                  let url = URL(dataRepresentation: data, relativeTo: nil) else { return }
            Task { @MainActor in onURL(url) }
        }
        return true
    }
}

struct AudioWaveformView: View {
    let peaks: [Float]

    var body: some View {
        Canvas { context, size in
            guard !peaks.isEmpty else { return }
            let barWidth = size.width / CGFloat(peaks.count)
            for (i, peak) in peaks.enumerated() {
                let h = max(3, CGFloat(peak) * size.height)
                let rect = CGRect(x: CGFloat(i) * barWidth, y: (size.height - h) / 2, width: max(1.2, barWidth - 1), height: h)
                context.fill(Path(roundedRect: rect, cornerRadius: 1), with: .color(.accentColor.opacity(0.85)))
            }
        }
    }
}

// MARK: - Center Interactive Storyboard Canvas

struct StoryboardWorkspaceView: View {
    @Environment(AppState.self) private var state
    @Binding var isGridLayout: Bool
    @Binding var draggedSlideID: UUID?
    @Binding var showingPreviewSheet: Bool

    private let columns = [GridItem(.adaptive(minimum: 190, maximum: 230), spacing: 20)]

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text("\\(state.creationMode == .story ? "Story Deck" : "Reel Sequence") · \\(state.slides.count) slides · \\(String(format: "%.1fs", state.slides.reduce(0) { $0 + $1.durationSec }))")
                    .font(.subheadline.monospacedDigit())
                    .foregroundStyle(.secondary)
                Spacer()
                Picker("Layout", selection: $isGridLayout) {
                    Text("Grid").tag(true)
                    Text("Filmstrip").tag(false)
                }
                .pickerStyle(.segmented)
                .frame(width: 150)

                Button {
                    showingPreviewSheet = true
                } label: {
                    Label(state.creationMode == .story ? "Preview Story" : "Preview Reel", systemImage: "play.fill")
                }
                .disabled(state.slides.isEmpty)
            }
            .padding(.horizontal, 20)
            .padding(.vertical, 12)

            Divider()

            if state.slides.isEmpty {
                ContentUnavailableView(
                    "No Trip Media Loaded",
                    systemImage: "photo.stack",
                    description: Text("Drop a folder of photos and video recordings into the sidebar to build a 9:16 Story deck or Reel.")
                )
            } else if isGridLayout {
                ScrollView {
                    LazyVGrid(columns: columns, spacing: 24) {
                        slideCards
                    }
                    .padding(24)
                }
            } else {
                ScrollView(.horizontal) {
                    LazyHStack(spacing: 20) {
                        slideCards
                    }
                    .padding(24)
                }
            }
        }
    }

    @ViewBuilder
    private var slideCards: some View {
        ForEach(state.slides) { slide in
            SlideThumbnailCard(slide: slide, isSelected: state.selectedSlideID == slide.id)
                .onTapGesture {
                    state.selectedSlideID = slide.id
                }
                .draggable(slide.id.uuidString) {
                    Text("Slide \\(slide.order + 1)")
                        .padding(8)
                        .background(.regularMaterial)
                        .clipShape(RoundedRectangle(cornerRadius: 6))
                }
                .dropDestination(for: String.self) { items, _ in
                    guard let draggedStr = items.first,
                          let sourceID = UUID(uuidString: draggedStr) else { return false }
                    state.moveSlide(from: sourceID, to: slide.id)
                    return true
                }
        }
    }
}

struct SlideThumbnailCard: View {
    @Environment(AppState.self) private var state
    let slide: StoryboardSlide
    let isSelected: Bool
    @State private var previewImage: NSImage?
    @State private var showingBurstPopover = false

    var body: some View {
        let burst = state.burstsByID[slide.burstID]
        let siblingCount = burst?.photoIDs.count ?? 1
        let primary = state.photosByID[slide.primaryPhotoID]

        VStack(alignment: .leading, spacing: 8) {
            ZStack(alignment: .bottomLeading) {
                RoundedRectangle(cornerRadius: 12)
                    .fill(Color.black.opacity(0.4))
                if let img = previewImage {
                    Image(nsImage: img)
                        .resizable()
                        .aspectRatio(9.0 / 16.0, contentMode: .fit)
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                } else {
                    ProgressView()
                }
                if primary?.mediaKind == .video {
                    Label(String(format: "MOV %.1fs", primary?.videoDurationSec ?? slide.durationSec), systemImage: "video.fill")
                        .font(.caption2.monospacedDigit())
                        .padding(.horizontal, 7)
                        .padding(.vertical, 3)
                        .background(.black.opacity(0.72))
                        .clipShape(RoundedRectangle(cornerRadius: 5))
                        .padding(8)
                }
            }
            .aspectRatio(9.0 / 16.0, contentMode: .fit)
            .frame(width: 196)
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .strokeBorder(isSelected ? Color.accentColor : Color.white.opacity(0.1), lineWidth: isSelected ? 2 : 1)
            )

            HStack {
                Text(String(format: "#%02d · %.1fs", slide.order + 1, slide.durationSec))
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                Spacer()
                if siblingCount > 1 {
                    Button("Swap Burst (\\(siblingCount))") {
                        showingBurstPopover = true
                    }
                    .buttonStyle(.link)
                    .font(.caption)
                    .popover(isPresented: $showingBurstPopover) {
                        BurstSwapperPopover(slide: slide)
                            .environment(state)
                    }
                }
            }
        }
        .task(id: slide) {
            guard let primary = state.photosByID[slide.primaryPhotoID] else { return }
            let secondary = slide.secondaryPhotoID.flatMap { state.photosByID[$0] }
            let tertiary = slide.tertiaryPhotoID.flatMap { state.photosByID[$0] }
            let composer = state.composer
            let rendered = await Task.detached(priority: .userInitiated) {
                composer.renderSlide(
                    slide,
                    primary: primary,
                    secondary: secondary,
                    tertiary: tertiary,
                    targetSize: CGSize(width: 360, height: 640)
                )
            }.value
            if let cg = rendered {
                self.previewImage = NSImage(cgImage: cg, size: NSSize(width: 360, height: 640))
            }
        }
    }
}

// MARK: - Burst Swapper Popover

struct BurstSwapperPopover: View {
    @Environment(AppState.self) private var state
    let slide: StoryboardSlide

    var body: some View {
        let burst = state.burstsByID[slide.burstID]
        let candidates = (burst?.photoIDs ?? []).compactMap { state.photosByID[$0] }

        VStack(alignment: .leading, spacing: 12) {
            Text("Burst Cluster Candidates")
                .font(.headline)
            Text("Click any frame to promote it as the Hero for Slide \\(slide.order + 1).")
                .font(.caption)
                .foregroundStyle(.secondary)

            ScrollView(.horizontal) {
                HStack(spacing: 12) {
                    ForEach(candidates) { photo in
                        let isCurrent = photo.id == slide.primaryPhotoID
                        Button {
                            state.swapBurstHero(slideID: slide.id, newPhotoID: photo.id)
                        } label: {
                            VStack(alignment: .leading, spacing: 6) {
                                if let nsImg = NSImage(contentsOf: photo.url) {
                                    Image(nsImage: nsImg)
                                        .resizable()
                                        .scaledToFill()
                                        .frame(width: 132, height: 132)
                                        .clipShape(RoundedRectangle(cornerRadius: 8))
                                }
                                Text(isCurrent ? "Current Hero" : "Rank #\\(photo.burstRank)")
                                    .font(.caption.weight(.semibold))
                                Text("Sharp \\(Int(photo.quality.sharpness)) · Exp \\(Int(photo.quality.exposure))")
                                    .font(.caption2.monospacedDigit())
                                    .foregroundStyle(.secondary)
                            }
                            .padding(8)
                            .overlay(
                                RoundedRectangle(cornerRadius: 10)
                                    .strokeBorder(isCurrent ? Color.accentColor : Color.primary.opacity(0.12), lineWidth: isCurrent ? 2 : 1)
                            )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .padding(16)
        .frame(width: 480)
    }
}

// MARK: - Right Slide Inspector

struct SlideInspectorView: View {
    @Environment(AppState.self) private var state

    var body: some View {
        if let selectedID = state.selectedSlideID,
           let idx = state.slides.firstIndex(where: { $0.id == selectedID }) {
            let slideBinding = Binding(
                get: { state.slides[idx] },
                set: { state.slides[idx] = $0 }
            )
            let photo = state.photosByID[state.slides[idx].primaryPhotoID]

            Form {
                Section("9:16 Prebuilt Layout") {
                    Picker("Layout", selection: slideBinding.framingStyle) {
                        ForEach(FramingStyle.allCases) { style in
                            Text(style.displayName).tag(style)
                        }
                    }
                    TextField("Caption / Hook", text: slideBinding.caption)
                    Toggle("Stamp EXIF Corner", isOn: slideBinding.showExifStamp)
                }

                if let photo, photo.mediaKind == .video {
                    Section("Video Clip Trim") {
                        let maxTrim = max(0.0, (photo.videoDurationSec ?? 4.0) - 0.5)
                        Slider(value: slideBinding.trimStartSec, in: 0...max(0.1, maxTrim)) {
                            Text("Trim In: \\(String(format: "%.1fs", slideBinding.trimStartSec.wrappedValue))")
                        }
                    }
                }

                Section("CoreImage Film Look") {
                    Slider(value: slideBinding.filmGrain, in: 0...1) { Text("Film Grain") }
                    Slider(value: slideBinding.warmToneCurve, in: 0...1) { Text("Warm Tone Curve") }
                    Slider(value: slideBinding.vignette, in: 0...1) { Text("Vignette") }
                    Slider(value: slideBinding.durationSec, in: 0.28...5.0) {
                        Text("Duration: \\(String(format: "%.2fs", slideBinding.durationSec.wrappedValue))")
                    }
                }

                if let photo {
                    Section("Vision Quality Metrics") {
                        LabeledContent("Sharpness", value: "\\(Int(photo.quality.sharpness)) / 100")
                        LabeledContent("Exposure", value: "\\(Int(photo.quality.exposure)) / 100")
                        LabeledContent("Saliency", value: "\\(Int(photo.quality.saliency)) / 100")
                        LabeledContent("Source", value: photo.mediaKind == .video ? "Video Clip" : "\\(photo.exif.focalLengthMm)mm · f/\\(String(format: "%.1f", photo.exif.aperture))")
                    }
                }
            }
            .formStyle(.grouped)
        } else {
            ContentUnavailableView("Select a Slide", systemImage: "slider.horizontal.3", description: Text("Choose any slide to edit layout, trim points, overlays, or film tone."))
        }
    }
}

// MARK: - Live Reel Playback Preview Sheet

struct ReelPreviewPlayerView: View {
    @Environment(AppState.self) private var state
    @Environment(\\.dismiss) private var dismiss
    @State private var currentIndex = 0
    @State private var isPlaying = true
    @State private var currentFrame: NSImage?
    @State private var audioPlayer: AVAudioPlayer?

    var body: some View {
        VStack(spacing: 16) {
            HStack {
                Text(state.creationMode == .story ? "Story Deck Preview" : "Live 9:16 Reel Preview")
                    .font(.headline)
                Spacer()
                Button("Close") {
                    audioPlayer?.stop()
                    dismiss()
                }
            }

            ZStack {
                RoundedRectangle(cornerRadius: 16)
                    .fill(Color.black)
                if let frame = currentFrame {
                    Image(nsImage: frame)
                        .resizable()
                        .aspectRatio(9.0 / 16.0, contentMode: .fit)
                        .clipShape(RoundedRectangle(cornerRadius: 16))
                }
            }
            .frame(width: 315, height: 560)

            HStack(spacing: 16) {
                Button(isPlaying ? "Pause" : "Play") {
                    isPlaying.toggle()
                    if isPlaying { audioPlayer?.play() } else { audioPlayer?.pause() }
                }
                Text("Slide \\(currentIndex + 1) / \\(max(1, state.slides.count))")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
            }
        }
        .padding(24)
        .frame(width: 420, height: 680)
        .onAppear {
            if state.creationMode == .reel, let audioURL = state.beatAnalysis?.audioURL {
                audioPlayer = try? AVAudioPlayer(contentsOf: audioURL)
                audioPlayer?.play()
            }
        }
        .onDisappear {
            audioPlayer?.stop()
        }
        .task(id: isPlaying) {
            while isPlaying && !state.slides.isEmpty {
                let slide = state.slides[currentIndex]
                if let primary = state.photosByID[slide.primaryPhotoID] {
                    let secondary = slide.secondaryPhotoID.flatMap { state.photosByID[$0] }
                    let tertiary = slide.tertiaryPhotoID.flatMap { state.photosByID[$0] }
                    if let cg = state.composer.renderSlide(
                        slide,
                        primary: primary,
                        secondary: secondary,
                        tertiary: tertiary,
                        targetSize: CGSize(width: 540, height: 960)
                    ) {
                        currentFrame = NSImage(cgImage: cg, size: NSSize(width: 540, height: 960))
                    }
                }
                let nanos = UInt64(max(0.25, slide.durationSec) * 1_000_000_000)
                try? await Task.sleep(nanoseconds: nanos)
                currentIndex = (currentIndex + 1) % state.slides.count
            }
        }
    }
}
`,
  },
];
