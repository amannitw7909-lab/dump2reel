export interface SwiftSourceFile {
  path: string;
  filename: string;
  category: 'Project' | 'Engine' | 'Media' | 'UI';
  frameworks: string[];
  summary: string;
  code: string;
}

export const SWIFT_CORE_FILES: SwiftSourceFile[] = [
  {
    path: 'Package.swift',
    filename: 'Package.swift',
    category: 'Project',
    frameworks: ['PackageDescription'],
    summary: 'Zero-dependency Swift 5.9 macOS 14+ executable package manifest. Open directly in Xcode or run `swift run`.',
    code: `// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "Dump2Reel",
    platforms: [
        .macOS(.v14)
    ],
    products: [
        .executable(name: "Dump2Reel", targets: ["Dump2Reel"])
    ],
    dependencies: [],
    targets: [
        .executableTarget(
            name: "Dump2Reel",
            dependencies: [],
            path: "Sources/Dump2Reel",
            resources: [
                .copy("Resources/Presets.json")
            ]
        )
    ]
)
`,
  },
  {
    path: 'Sources/Dump2Reel/Models.swift',
    filename: 'Models.swift',
    category: 'Engine',
    frameworks: ['Foundation', 'CoreGraphics', 'Vision'],
    summary: 'Sendable domain models for mixed Photo/Video media, EXIF metadata, Vision quality metrics, CreationMode, and 7 prebuilt Story layouts.',
    code: `import Foundation
import CoreGraphics
import Vision

public enum MediaKind: String, Codable, Hashable, Sendable {
    case photo
    case video
}

public enum CreationMode: String, Codable, CaseIterable, Identifiable, Sendable {
    case story
    case reel

    public var id: String { rawValue }
    public var displayName: String {
        self == .story ? "Create Story" : "Create Reel"
    }
}

public enum MediaFilterMode: String, Codable, CaseIterable, Identifiable, Sendable {
    case all
    case photosOnly
    case videosOnly

    public var id: String { rawValue }
    public var displayName: String {
        switch self {
        case .all: return "All"
        case .photosOnly: return "Photos"
        case .videosOnly: return "Videos"
        }
    }
}

public struct ExifMetadata: Codable, Hashable, Sendable {
    public var timestamp: Date
    public var focalLengthMm: Int
    public var aperture: Double
    public var iso: Int
    public var cameraModel: String
    public var latitude: Double?
    public var longitude: Double?
    public var orientation: UInt32

    public var formattedStamp: String {
        let formatter = DateFormatter()
        formatter.dateFormat = "HH:mm"
        return "\\(formatter.string(from: timestamp)) · \\(focalLengthMm)mm"
    }
}

public struct QualityScore: Codable, Hashable, Sendable {
    public var sharpness: Double       // 0...100 via CoreImage Laplacian variance
    public var exposure: Double        // 0...100 via CIAreaAverage luminance balance
    public var saliency: Double        // 0...100 via VNGenerateAttentionBasedSaliencyImageRequest
    public var faceScore: Double       // 0...100 via VNDetectFaceRectanglesRequest
    public var saliencyBox: CGRect     // Normalized Vision coordinates (0...1, origin bottom-left)

    public var composite: Double {
        (sharpness * 0.45) + (exposure * 0.25) + (saliency * 0.20) + (faceScore * 0.10)
    }
}

public struct PhotoItem: Identifiable, Hashable, Sendable {
    public let id: UUID
    public let url: URL
    public let filename: String
    public let mediaKind: MediaKind
    public let videoDurationSec: Double?
    public let defaultTrimStartSec: Double
    public let pixelWidth: Int
    public let pixelHeight: Int
    public let exif: ExifMetadata
    public let quality: QualityScore
    public var sceneID: UUID?
    public var burstID: UUID?
    public var isHero: Bool = false
    public var burstRank: Int = 1

    public var isLandscape: Bool {
        pixelWidth >= pixelHeight
    }

    public init(
        id: UUID = UUID(),
        url: URL,
        mediaKind: MediaKind = .photo,
        videoDurationSec: Double? = nil,
        defaultTrimStartSec: Double = 0,
        pixelWidth: Int,
        pixelHeight: Int,
        exif: ExifMetadata,
        quality: QualityScore
    ) {
        self.id = id
        self.url = url
        self.filename = url.lastPathComponent
        self.mediaKind = mediaKind
        self.videoDurationSec = videoDurationSec
        self.defaultTrimStartSec = defaultTrimStartSec
        self.pixelWidth = pixelWidth
        self.pixelHeight = pixelHeight
        self.exif = exif
        self.quality = quality
    }
}

public struct BurstCluster: Identifiable, Hashable, Sendable {
    public let id: UUID
    public let sceneID: UUID
    public var heroID: UUID
    public var photoIDs: [UUID]
    public let timestamp: Date
}

public struct SceneCluster: Identifiable, Hashable, Sendable {
    public let id: UUID
    public let index: Int
    public let label: String
    public let startTime: Date
    public let endTime: Date
    public var burstIDs: [UUID]
    public let photoCount: Int
}

public enum FramingStyle: String, Codable, CaseIterable, Identifiable, Sendable {
    case saliencyCrop
    case blurBackdrop
    case twoUpStack
    case threeUpStrip
    case collageHeroTwo
    case polaroid
    case magazineCover

    public var id: String { rawValue }

    public var displayName: String {
        switch self {
        case .saliencyCrop: return "Full Bleed 9:16"
        case .blurBackdrop: return "Scrapbook Blur"
        case .twoUpStack: return "2-Up Vertical"
        case .threeUpStrip: return "3-Up Film Strip"
        case .collageHeroTwo: return "Collage 1 + 2"
        case .polaroid: return "Archival Polaroid"
        case .magazineCover: return "Editorial Cover"
        }
    }

    public var slotCount: Int {
        switch self {
        case .twoUpStack: return 2
        case .threeUpStrip, .collageHeroTwo: return 3
        default: return 1
        }
    }
}

public enum OutputFormat: String, Codable, Sendable {
    case stories
    case reel
}

public struct VibePreset: Identifiable, Codable, Hashable, Sendable {
    public var id: String
    public var name: String
    public var subtitle: String
    public var outputFormat: OutputFormat
    public var minShots: Int
    public var maxShots: Int
    public var defaultFraming: FramingStyle
    public var stackLandscapePairs: Bool
    public var filmGrain: Double
    public var warmToneCurve: Double
    public var vignette: Double
    public var stampExif: Bool
    public var beatSync: Bool
    public var defaultSlideDurationSec: Double
    public var captionTemplates: [String]
    public var sceneWindowMinutes: Double
    public var burstDistanceThreshold: Float
}

public struct StoryboardSlide: Identifiable, Hashable, Sendable {
    public let id: UUID
    public var order: Int
    public var primaryPhotoID: UUID
    public var secondaryPhotoID: UUID?
    public var tertiaryPhotoID: UUID?
    public var burstID: UUID
    public var secondaryBurstID: UUID?
    public var tertiaryBurstID: UUID?
    public var framingStyle: FramingStyle
    public var caption: String
    public var showExifStamp: Bool
    public var filmGrain: Double
    public var warmToneCurve: Double
    public var vignette: Double
    public var durationSec: Double
    public var trimStartSec: Double
    public var beatTimestampSec: Double?

    public init(
        id: UUID = UUID(),
        order: Int,
        primaryPhotoID: UUID,
        secondaryPhotoID: UUID? = nil,
        tertiaryPhotoID: UUID? = nil,
        burstID: UUID,
        secondaryBurstID: UUID? = nil,
        tertiaryBurstID: UUID? = nil,
        framingStyle: FramingStyle,
        caption: String = "",
        showExifStamp: Bool = false,
        filmGrain: Double = 0.2,
        warmToneCurve: Double = 0.3,
        vignette: Double = 0.2,
        durationSec: Double = 2.0,
        trimStartSec: Double = 0.0,
        beatTimestampSec: Double? = nil
    ) {
        self.id = id
        self.order = order
        self.primaryPhotoID = primaryPhotoID
        self.secondaryPhotoID = secondaryPhotoID
        self.tertiaryPhotoID = tertiaryPhotoID
        self.burstID = burstID
        self.secondaryBurstID = secondaryBurstID
        self.tertiaryBurstID = tertiaryBurstID
        self.framingStyle = framingStyle
        self.caption = caption
        self.showExifStamp = showExifStamp
        self.filmGrain = filmGrain
        self.warmToneCurve = warmToneCurve
        self.vignette = vignette
        self.durationSec = durationSec
        self.trimStartSec = trimStartSec
        self.beatTimestampSec = beatTimestampSec
    }
}

public struct BeatAnalysisResult: Sendable, Hashable {
    public let audioURL: URL
    public let durationSec: Double
    public let beatTimestamps: [Double]
    public let bpm: Int
    public let waveformPeaks: [Float]
}

public struct CurationResult: Sendable {
    public let photos: [PhotoItem]
    public let scenes: [SceneCluster]
    public let bursts: [BurstCluster]
}
`,
  },
  {
    path: 'Sources/Dump2Reel/CurationEngine.swift',
    filename: 'CurationEngine.swift',
    category: 'Engine',
    frameworks: ['Foundation', 'Vision', 'CoreImage', 'AVFoundation', 'ImageIO', 'UniformTypeIdentifiers'],
    summary: 'Concurrent TaskGroup ingestion for mixed Photos (.jpg/.png/.heic) & Video Recordings (.mov/.mp4/.m4v), ImageIO/AVAsset metadata, Vision FeaturePrint burst clustering, and quality scoring.',
    code: `import Foundation
import Vision
import CoreImage
import CoreImage.CIFilterBuiltins
import AVFoundation
import ImageIO
import UniformTypeIdentifiers

public actor CurationEngine {
    private let ciContext = CIContext(options: [
        .workingColorSpace: CGColorSpaceCreateDeviceRGB(),
        .useSoftwareRenderer: false
    ])

    private static let photoExtensions: Set<String> = ["jpg", "jpeg", "png", "heic"]
    private static let videoExtensions: Set<String> = ["mov", "mp4", "m4v"]

    private struct AnalyzedMedia: @unchecked Sendable {
        let item: PhotoItem
        let featurePrint: VNFeaturePrintObservation?
    }

    public init() {}

    /// Recursively discovers supported photo and video recording files inside a local folder.
    public nonisolated func discoverMedia(in folderURL: URL) -> [URL] {
        let fm = FileManager.default
        guard let enumerator = fm.enumerator(
            at: folderURL,
            includingPropertiesForKeys: [.isRegularFileKey, .contentTypeKey],
            options: [.skipsHiddenFiles, .skipsPackageDescendants]
        ) else {
            return []
        }

        var results: [URL] = []
        for case let fileURL as URL in enumerator {
            let ext = fileURL.pathExtension.lowercased()
            if Self.photoExtensions.contains(ext) || Self.videoExtensions.contains(ext) {
                results.append(fileURL)
            }
        }
        return results.sorted { $0.lastPathComponent < $1.lastPathComponent }
    }

    /// Processes 200-500 mixed photos & video clips concurrently via bounded Swift TaskGroup.
    public func curateFolder(
        at folderURL: URL,
        sceneWindowMinutes: Double = 10.0,
        burstDistanceThreshold: Float = 0.52,
        onProgress: @Sendable @escaping (Int, Int, String) -> Void
    ) async throws -> CurationResult {
        let urls = discoverMedia(in: folderURL)
        let total = urls.count
        guard total > 0 else {
            return CurationResult(photos: [], scenes: [], bursts: [])
        }

        let maxConcurrency = max(2, ProcessInfo.processInfo.activeProcessorCount - 1)
        var analyzed: [AnalyzedMedia] = []
        analyzed.reserveCapacity(total)

        try await withThrowingTaskGroup(of: AnalyzedMedia?.self) { group in
            var submitted = 0
            var completed = 0

            while submitted < min(maxConcurrency, total) {
                let url = urls[submitted]
                submitted += 1
                group.addTask { [self] in
                    await self.analyzeSingleAsset(url: url)
                }
            }

            for try await maybeAsset in group {
                completed += 1
                if let asset = maybeAsset {
                    analyzed.append(asset)
                }
                onProgress(completed, total, "Analyzing media EXIF, keyframes & saliency (\\(completed)/\\(total))")

                if submitted < total {
                    let nextURL = urls[submitted]
                    submitted += 1
                    group.addTask { [self] in
                        await self.analyzeSingleAsset(url: nextURL)
                    }
                }
            }
        }

        onProgress(total, total, "Clustering scenes, bursts & video clips…")
        return cluster(
            analyzed: analyzed,
            sceneWindowMinutes: sceneWindowMinutes,
            burstDistanceThreshold: burstDistanceThreshold
        )
    }

    // MARK: - Per-Asset Photo & Video Analysis

    private func analyzeSingleAsset(url: URL) async -> AnalyzedMedia? {
        let ext = url.pathExtension.lowercased()
        if Self.videoExtensions.contains(ext) {
            return await analyzeVideoRecording(url: url)
        }
        return analyzePhoto(url: url)
    }

    private func analyzeVideoRecording(url: URL) async -> AnalyzedMedia? {
        let asset = AVURLAsset(url: url)
        let duration = (try? await asset.load(.duration)) ?? CMTime(seconds: 4.0, preferredTimescale: 600)
        let durationSec = max(0.5, CMTimeGetSeconds(duration).isFinite ? CMTimeGetSeconds(duration) : 4.0)

        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 512, height: 512)

        // Extract a stable keyframe 25% into the clip to avoid initial handheld lift shake
        let sampleTime = CMTime(seconds: min(max(0.2, durationSec * 0.25), max(0.0, durationSec - 0.1)), preferredTimescale: 600)
        guard let cgThumb = try? await generator.image(at: sampleTime).image else {
            return nil
        }

        var pixelW = cgThumb.width
        var pixelH = cgThumb.height
        if let videoTrack = try? await asset.loadTracks(withMediaType: .video).first,
           let natural = try? await videoTrack.load(.naturalSize),
           let transform = try? await videoTrack.load(.preferredTransform) {
            let transformed = natural.applying(transform)
            pixelW = max(1, Int(abs(transformed.width)))
            pixelH = max(1, Int(abs(transformed.height)))
        }

        let creationDate = (try? await asset.load(.creationDate)?.load(.dateValue))
            ?? (try? url.resourceValues(forKeys: [.creationDateKey]).creationDate)
            ?? Date()

        let exif = ExifMetadata(
            timestamp: creationDate,
            focalLengthMm: 26,
            aperture: 1.8,
            iso: 200,
            cameraModel: "Video Clip",
            latitude: nil,
            longitude: nil,
            orientation: 1
        )

        let (quality, featurePrint) = scoreCGImage(cgThumb)
        let trimStart = max(0.0, min(durationSec - 1.2, durationSec * 0.15))

        let item = PhotoItem(
            url: url,
            mediaKind: .video,
            videoDurationSec: durationSec,
            defaultTrimStartSec: trimStart,
            pixelWidth: pixelW,
            pixelHeight: pixelH,
            exif: exif,
            quality: quality
        )
        return AnalyzedMedia(item: item, featurePrint: featurePrint)
    }

    private func analyzePhoto(url: URL) -> AnalyzedMedia? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
            return nil
        }

        let exif = extractExif(from: source, url: url)

        let thumbOptions: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 512
        ]
        guard let cgThumb = CGImageSourceCreateThumbnailAtIndex(source, 0, thumbOptions as CFDictionary) else {
            return nil
        }

        let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]
        let pixelWidth = (props?[kCGImagePropertyPixelWidth] as? Int) ?? cgThumb.width
        let pixelHeight = (props?[kCGImagePropertyPixelHeight] as? Int) ?? cgThumb.height

        let (quality, featurePrint) = scoreCGImage(cgThumb)

        let item = PhotoItem(
            url: url,
            mediaKind: .photo,
            pixelWidth: pixelWidth,
            pixelHeight: pixelHeight,
            exif: exif,
            quality: quality
        )
        return AnalyzedMedia(item: item, featurePrint: featurePrint)
    }

    private func scoreCGImage(_ cgThumb: CGImage) -> (QualityScore, VNFeaturePrintObservation?) {
        let ciImage = CIImage(cgImage: cgThumb)
        let sharpness = computeLaplacianSharpness(ciImage: ciImage)
        let exposure = computeExposureBalance(ciImage: ciImage)

        let featureRequest = VNGenerateImageFeaturePrintRequest()
        let saliencyRequest = VNGenerateAttentionBasedSaliencyImageRequest()
        let faceRequest = VNDetectFaceRectanglesRequest()

        let handler = VNImageRequestHandler(cgImage: cgThumb, options: [:])
        try? handler.perform([featureRequest, saliencyRequest, faceRequest])

        let featurePrint = featureRequest.results?.first as? VNFeaturePrintObservation

        var saliencyBox = CGRect(x: 0.2, y: 0.2, width: 0.6, height: 0.6)
        var saliencyScore: Double = 65.0
        if let salObs = saliencyRequest.results?.first as? VNSaliencyImageObservation,
           let primaryObj = salObs.salientObjects?.first {
            saliencyBox = primaryObj.boundingBox
            let area = Double(primaryObj.boundingBox.width * primaryObj.boundingBox.height)
            let framingPenalty = abs(area - 0.35) * 90.0
            saliencyScore = max(35.0, min(100.0, 96.0 - framingPenalty))
        }

        var faceScore: Double = 0.0
        if let faces = faceRequest.results, !faces.isEmpty {
            let maxFaceArea = faces.map { Double($0.boundingBox.width * $0.boundingBox.height) }.max() ?? 0
            faceScore = min(100.0, 62.0 + min(38.0, maxFaceArea * 420.0))
        }

        let quality = QualityScore(
            sharpness: sharpness,
            exposure: exposure,
            saliency: saliencyScore,
            faceScore: faceScore,
            saliencyBox: saliencyBox
        )
        return (quality, featurePrint)
    }

    private func extractExif(from source: CGImageSource, url: URL) -> ExifMetadata {
        let props = (CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any]) ?? [:]
        let exifDict = (props[kCGImagePropertyExifDictionary] as? [CFString: Any]) ?? [:]
        let tiffDict = (props[kCGImagePropertyTIFFDictionary] as? [CFString: Any]) ?? [:]
        let gpsDict = (props[kCGImagePropertyGPSDictionary] as? [CFString: Any]) ?? [:]

        var timestamp = (try? url.resourceValues(forKeys: [.creationDateKey]).creationDate) ?? Date()
        if let dateStr = exifDict[kCGImagePropertyExifDateTimeOriginal] as? String {
            let parser = DateFormatter()
            parser.dateFormat = "yyyy:MM:dd HH:mm:ss"
            if let parsed = parser.date(from: dateStr) {
                timestamp = parsed
            }
        }

        let focal = Int((exifDict[kCGImagePropertyExifFocalLenIn35mmFilm] as? Double)
            ?? (exifDict[kCGImagePropertyExifFocalLength] as? Double)
            ?? 28.0)
        let aperture = (exifDict[kCGImagePropertyExifFNumber] as? Double) ?? 2.0
        let iso = (exifDict[kCGImagePropertyExifISOSpeedRatings] as? [Int])?.first ?? 100
        let model = (tiffDict[kCGImagePropertyTIFFModel] as? String)?.trimmingCharacters(in: .whitespacesAndNewlines) ?? "Apple Camera"
        let orientation = (props[kCGImagePropertyOrientation] as? UInt32) ?? 1

        var lat = gpsDict[kCGImagePropertyGPSLatitude] as? Double
        if let ref = gpsDict[kCGImagePropertyGPSLatitudeRef] as? String, ref == "S", let v = lat {
            lat = -v
        }
        var lon = gpsDict[kCGImagePropertyGPSLongitude] as? Double
        if let ref = gpsDict[kCGImagePropertyGPSLongitudeRef] as? String, ref == "W", let v = lon {
            lon = -v
        }

        return ExifMetadata(
            timestamp: timestamp,
            focalLengthMm: focal,
            aperture: aperture,
            iso: iso,
            cameraModel: model,
            latitude: lat,
            longitude: lon,
            orientation: orientation
        )
    }

    private func computeLaplacianSharpness(ciImage: CIImage) -> Double {
        let mono = ciImage.applyingFilter("CIPhotoEffectMono")
        let weights = CIVector(values: [
             0, -1,  0,
            -1,  4, -1,
             0, -1,  0
        ], count: 9)

        let laplacian = mono.applyingFilter("CIConvolution3X3", parameters: [
            kCIInputWeightsKey: weights,
            kCIInputBiasKey: 0.5
        ])

        let extent = laplacian.extent
        let sampleWidth = min(Int(extent.width), 256)
        let sampleHeight = min(Int(extent.height), 256)
        guard sampleWidth > 4, sampleHeight > 4 else { return 50.0 }

        var bitmap = [UInt8](repeating: 0, count: sampleWidth * sampleHeight * 4)
        ciContext.render(
            laplacian,
            toBitmap: &bitmap,
            rowBytes: sampleWidth * 4,
            bounds: CGRect(x: 0, y: 0, width: sampleWidth, height: sampleHeight),
            format: .RGBA8,
            colorSpace: CGColorSpaceCreateDeviceRGB()
        )

        var sum: Double = 0
        var sumSq: Double = 0
        let count = Double(sampleWidth * sampleHeight)
        for i in stride(from: 0, to: bitmap.count, by: 4) {
            let v = Double(bitmap[i]) - 127.5
            sum += v
            sumSq += v * v
        }
        let mean = sum / count
        let variance = max(0, (sumSq / count) - (mean * mean))
        return min(100.0, (sqrt(variance) / 30.0) * 100.0)
    }

    private func computeExposureBalance(ciImage: CIImage) -> Double {
        let avgFilter = CIFilter.areaAverage()
        avgFilter.inputImage = ciImage
        avgFilter.extent = ciImage.extent
        guard let output = avgFilter.outputImage else { return 75.0 }

        var pixel = [UInt8](repeating: 0, count: 4)
        ciContext.render(
            output,
            toBitmap: &pixel,
            rowBytes: 4,
            bounds: CGRect(x: 0, y: 0, width: 1, height: 1),
            format: .RGBA8,
            colorSpace: CGColorSpaceCreateDeviceRGB()
        )

        let luma = (0.299 * Double(pixel[0]) + 0.587 * Double(pixel[1]) + 0.114 * Double(pixel[2])) / 255.0
        let distanceFromMid = abs(luma - 0.48)
        return max(10.0, min(100.0, 100.0 - (distanceFromMid * 155.0)))
    }

    // MARK: - Scene & Burst Clustering

    private func cluster(
        analyzed: [AnalyzedMedia],
        sceneWindowMinutes: Double,
        burstDistanceThreshold: Float
    ) -> CurationResult {
        let sorted = analyzed.sorted { $0.item.exif.timestamp < $1.item.exif.timestamp }
        let windowSec = sceneWindowMinutes * 60.0

        var rawScenes: [[AnalyzedMedia]] = []
        for entry in sorted {
            if let lastScene = rawScenes.last,
               let lastAsset = lastScene.last,
               entry.item.exif.timestamp.timeIntervalSince(lastAsset.item.exif.timestamp) <= windowSec {
                rawScenes[rawScenes.count - 1].append(entry)
            } else {
                rawScenes.append([entry])
            }
        }

        var scenes: [SceneCluster] = []
        var bursts: [BurstCluster] = []
        var finalItems: [PhotoItem] = []

        for (sceneIdx, sceneEntries) in rawScenes.enumerated() {
            let sceneID = UUID()
            var rawBursts: [[AnalyzedMedia]] = []

            for entry in sceneEntries {
                var matchedIndex: Int?
                if entry.item.mediaKind == .photo, let fp = entry.featurePrint {
                    for (bIdx, candidateBurst) in rawBursts.enumerated() {
                        if candidateBurst.first?.item.mediaKind == .photo,
                           let anchorFP = candidateBurst.first?.featurePrint {
                            var distance: Float = .greatestFiniteMagnitude
                            try? fp.computeDistance(&distance, to: anchorFP)
                            if distance <= burstDistanceThreshold {
                                matchedIndex = bIdx
                                break
                            }
                        }
                    }
                }

                if let idx = matchedIndex {
                    rawBursts[idx].append(entry)
                } else {
                    rawBursts.append([entry])
                }
            }

            var sceneBurstIDs: [UUID] = []
            for burstEntries in rawBursts {
                let burstID = UUID()
                sceneBurstIDs.append(burstID)

                let ranked = burstEntries
                    .map(\\.item)
                    .sorted { $0.quality.composite > $1.quality.composite }

                guard let hero = ranked.first else { continue }
                bursts.append(BurstCluster(
                    id: burstID,
                    sceneID: sceneID,
                    heroID: hero.id,
                    photoIDs: ranked.map(\\.id),
                    timestamp: hero.exif.timestamp
                ))

                for (rankIdx, var asset) in ranked.enumerated() {
                    asset.sceneID = sceneID
                    asset.burstID = burstID
                    asset.isHero = (rankIdx == 0)
                    asset.burstRank = rankIdx + 1
                    finalItems.append(asset)
                }
            }

            let start = sceneEntries.first?.item.exif.timestamp ?? Date()
            let end = sceneEntries.last?.item.exif.timestamp ?? start
            scenes.append(SceneCluster(
                id: sceneID,
                index: sceneIdx,
                label: Self.sceneLabel(index: sceneIdx, date: start),
                startTime: start,
                endTime: end,
                burstIDs: sceneBurstIDs,
                photoCount: sceneEntries.count
            ))
        }

        return CurationResult(photos: finalItems, scenes: scenes, bursts: bursts)
    }

    private static func sceneLabel(index: Int, date: Date) -> String {
        let hour = Calendar.current.component(.hour, from: date)
        let part: String
        switch hour {
        case 5..<10: part = "Early Morning"
        case 10..<14: part = "Midday"
        case 14..<17: part = "Afternoon"
        case 17..<20: part = "Golden Hour"
        default: part = "After Dark"
        }
        return "Scene \\(index + 1) · \\(part)"
    }
}
`,
  },
  {
    path: 'Sources/Dump2Reel/BeatDetector.swift',
    filename: 'BeatDetector.swift',
    category: 'Media',
    frameworks: ['Foundation', 'AVFoundation', 'Accelerate'],
    summary: 'Offline audio PCM decoding via AVAudioFile + Accelerate (vDSP) RMS energy-flux onset & beat timestamp detection.',
    code: `import Foundation
import AVFoundation
import Accelerate

public enum BeatDetectorError: LocalizedError {
    case unreadableAudio
    case emptyAudioBuffer

    public var errorDescription: String? {
        switch self {
        case .unreadableAudio: return "Could not decode local audio file."
        case .emptyAudioBuffer: return "The selected audio track contains no PCM samples."
        }
    }
}

public struct BeatDetector: Sendable {
    public init() {}

    /// Runs fast offline energy-flux onset detection using Accelerate (vDSP) on local .mp3, .m4a, or .wav files.
    public func analyze(url: URL) throws -> BeatAnalysisResult {
        let audioFile = try AVAudioFile(forReading: url)
        let format = audioFile.processingFormat
        let sampleRate = format.sampleRate
        let frameCapacity = AVAudioFrameCount(audioFile.length)

        guard frameCapacity > 0,
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frameCapacity) else {
            throw BeatDetectorError.unreadableAudio
        }

        try audioFile.read(into: buffer)
        guard let floatChannelData = buffer.floatChannelData else {
            throw BeatDetectorError.emptyAudioBuffer
        }

        let totalSamples = Int(buffer.frameLength)
        let samplesPtr = floatChannelData[0]
        let durationSec = Double(totalSamples) / sampleRate

        let hopSize = 1024
        let frameCount = totalSamples / hopSize
        guard frameCount > 8 else {
            return BeatAnalysisResult(
                audioURL: url,
                durationSec: durationSec,
                beatTimestamps: [0],
                bpm: 120,
                waveformPeaks: Array(repeating: 0.2, count: 120)
            )
        }

        var energies = [Float](repeating: 0, count: frameCount)
        for f in 0..<frameCount {
            var rms: Float = 0
            vDSP_rmsqv(samplesPtr.advanced(by: f * hopSize), 1, &rms, vDSP_Length(hopSize))
            energies[f] = rms
        }

        var flux = [Float](repeating: 0, count: frameCount)
        energies.withUnsafeBufferPointer { ePtr in
            flux.withUnsafeMutableBufferPointer { fPtr in
                vDSP_vsub(
                    ePtr.baseAddress!, 1,
                    ePtr.baseAddress!.advanced(by: 1), 1,
                    fPtr.baseAddress!.advanced(by: 1), 1,
                    vDSP_Length(frameCount - 1)
                )
            }
        }
        var zero: Float = 0
        vDSP_vthres(flux, 1, &zero, &flux, 1, vDSP_Length(frameCount))

        let radius = 16
        let minBeatInterval = 0.30
        var beats: [Double] = []
        var lastBeat: Double = -1.0

        for f in 2..<(frameCount - 2) {
            let val = flux[f]
            guard val > 0.014, val >= flux[f - 1], val >= flux[f + 1] else { continue }

            let winStart = max(0, f - radius)
            let winEnd = min(frameCount - 1, f + radius)
            let winLen = winEnd - winStart + 1

            var localMean: Float = 0
            flux.withUnsafeBufferPointer { ptr in
                vDSP_meanv(ptr.baseAddress!.advanced(by: winStart), 1, &localMean, vDSP_Length(winLen))
            }

            if val > localMean * 1.65 {
                let timestamp = Double(f * hopSize) / sampleRate
                if timestamp - lastBeat >= minBeatInterval {
                    beats.append((timestamp * 1000).rounded() / 1000)
                    lastBeat = timestamp
                }
            }
        }

        if beats.isEmpty || (beats.first ?? 1.0) > 0.4 {
            beats.insert(0.0, at: 0)
        }

        let bpm = estimateBPM(from: beats)

        let barCount = 120
        let step = max(1, frameCount / barCount)
        var peaks = [Float](repeating: 0.05, count: barCount)
        var globalMax: Float = 0.001

        energies.withUnsafeBufferPointer { ePtr in
            for b in 0..<barCount {
                let start = b * step
                let len = min(step, frameCount - start)
                guard len > 0 else { continue }
                var localMax: Float = 0
                vDSP_maxv(ePtr.baseAddress!.advanced(by: start), 1, &localMax, vDSP_Length(len))
                peaks[b] = localMax
                if localMax > globalMax { globalMax = localMax }
            }
        }

        var scale = 1.0 / globalMax
        vDSP_vsmul(peaks, 1, &scale, &peaks, 1, vDSP_Length(barCount))

        return BeatAnalysisResult(
            audioURL: url,
            durationSec: durationSec,
            beatTimestamps: beats,
            bpm: bpm,
            waveformPeaks: peaks
        )
    }

    private func estimateBPM(from beats: [Double]) -> Int {
        guard beats.count >= 3 else { return 118 }
        var intervals: [Double] = []
        for i in 1..<beats.count {
            let dt = beats[i] - beats[i - 1]
            if dt >= 0.28 && dt <= 1.25 {
                intervals.append(dt)
            }
        }
        guard !intervals.isEmpty else { return 118 }
        intervals.sort()
        let median = intervals[intervals.count / 2]
        var bpm = Int((60.0 / median).rounded())
        if bpm < 70 { bpm *= 2 }
        if bpm > 175 { bpm /= 2 }
        return bpm
    }
}
`,
  },
  {
    path: 'Sources/Dump2Reel/PresetManager.swift',
    filename: 'PresetManager.swift',
    category: 'Engine',
    frameworks: ['Foundation'],
    summary: 'Deterministic Vibe Preset JSON manager & Storyboard builder supporting Create Story (with 7 prebuilt layouts) and Create Reel (mixed photos & videos).',
    code: `import Foundation

public final class PresetManager: Sendable {
    public static let builtInPresets: [VibePreset] = [
        VibePreset(
            id: "film-dump",
            name: "Film Dump",
            subtitle: "8–12 Heroes · 2-Up Landscapes · EXIF Stamp",
            outputFormat: .stories,
            minShots: 6,
            maxShots: 12,
            defaultFraming: .blurBackdrop,
            stackLandscapePairs: true,
            filmGrain: 0.28,
            warmToneCurve: 0.42,
            vignette: 0.22,
            stampExif: true,
            beatSync: false,
            defaultSlideDurationSec: 2.5,
            captionTemplates: [],
            sceneWindowMinutes: 10,
            burstDistanceThreshold: 0.52
        ),
        VibePreset(
            id: "beat-sync-flashback",
            name: "Beat-Sync Flashback",
            subtitle: "Accelerate vDSP Onset Cuts · Photos & Videos",
            outputFormat: .reel,
            minShots: 12,
            maxShots: 30,
            defaultFraming: .saliencyCrop,
            stackLandscapePairs: false,
            filmGrain: 0.16,
            warmToneCurve: 0.24,
            vignette: 0.18,
            stampExif: false,
            beatSync: true,
            defaultSlideDurationSec: 0.50,
            captionTemplates: ["Flashback"],
            sceneWindowMinutes: 10,
            burstDistanceThreshold: 0.52
        ),
        VibePreset(
            id: "chronological-mini-vlog",
            name: "Chronological Mini-Vlog",
            subtitle: "1 Hero per Scene · Motion Clips · Hook Overlays",
            outputFormat: .reel,
            minShots: 4,
            maxShots: 14,
            defaultFraming: .saliencyCrop,
            stackLandscapePairs: false,
            filmGrain: 0.12,
            warmToneCurve: 0.18,
            vignette: 0.14,
            stampExif: true,
            beatSync: false,
            defaultSlideDurationSec: 1.9,
            captionTemplates: [
                "Day 1 · Early Light",
                "Morning Coffee",
                "Afternoon Coast",
                "Golden Hour",
                "Blue Hour Dusk",
                "Late Night Counter"
            ],
            sceneWindowMinutes: 10,
            burstDistanceThreshold: 0.52
        )
    ]

    public init() {}

    public func userPresetsURL() -> URL {
        let appSupport = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first!
        let dir = appSupport.appendingPathComponent("Dump2Reel", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("Presets.json")
    }

    public func loadPresets() -> [VibePreset] {
        let localURL = userPresetsURL()
        if let data = try? Data(contentsOf: localURL),
           let decoded = try? JSONDecoder().decode([VibePreset].self, from: data),
           !decoded.isEmpty {
            return decoded
        }

        if let bundledURL = Bundle.module.url(forResource: "Presets", withExtension: "json"),
           let data = try? Data(contentsOf: bundledURL),
           let decoded = try? JSONDecoder().decode([VibePreset].self, from: data),
           !decoded.isEmpty {
            return decoded
        }

        return Self.builtInPresets
    }

    public func savePresets(_ presets: [VibePreset]) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        let data = try encoder.encode(presets)
        try data.write(to: userPresetsURL(), options: .atomic)
    }

    /// Deterministically transforms curated scenes, bursts & video clips into a Story deck or Reel sequence.
    public func buildStoryboard(
        preset: VibePreset,
        curation: CurationResult,
        beatAnalysis: BeatAnalysisResult?,
        creationMode: CreationMode = .story,
        mediaFilter: MediaFilterMode = .all,
        storyLayoutOverride: FramingStyle? = nil
    ) -> [StoryboardSlide] {
        let photoMap = Dictionary(uniqueKeysWithValues: curation.photos.map { ($0.id, $0) })
        let burstMap = Dictionary(uniqueKeysWithValues: curation.bursts.map { ($0.id, $0) })

        func matches(_ item: PhotoItem) -> Bool {
            switch mediaFilter {
            case .all: return true
            case .photosOnly: return item.mediaKind == .photo
            case .videosOnly: return item.mediaKind == .video
            }
        }

        var heroes: [PhotoItem] = []

        if preset.id == "chronological-mini-vlog" {
            for scene in curation.scenes {
                let bestInScene = scene.burstIDs
                    .compactMap { burstMap[$0] }
                    .compactMap { photoMap[$0.heroID] }
                    .filter(matches)
                    .max { $0.quality.composite < $1.quality.composite }
                if let best = bestInScene {
                    heroes.append(best)
                }
            }
            heroes = Array(heroes.prefix(preset.maxShots))
        } else {
            let allHeroes = curation.bursts
                .compactMap { photoMap[$0.heroID] }
                .filter(matches)
                .sorted { $0.quality.composite > $1.quality.composite }
                .prefix(preset.maxShots)
                .sorted { $0.exif.timestamp < $1.exif.timestamp }
            heroes = Array(allHeroes)
        }

        guard !heroes.isEmpty else { return [] }
        let forcedLayout = (creationMode == .story) ? storyLayoutOverride : nil
        var slides: [StoryboardSlide] = []

        // 3-slot Prebuilt Story Layouts (3-Up Film Strip or Collage 1 + 2)
        if forcedLayout == .threeUpStrip || forcedLayout == .collageHeroTwo, let layout = forcedLayout {
            var idx = 0
            while idx < heroes.count {
                let a = heroes[idx]
                let b = heroes[(idx + 1) % heroes.count]
                let c = heroes[(idx + 2) % heroes.count]
                if let b1 = a.burstID {
                    slides.append(StoryboardSlide(
                        order: slides.count,
                        primaryPhotoID: a.id,
                        secondaryPhotoID: b.id,
                        tertiaryPhotoID: c.id,
                        burstID: b1,
                        secondaryBurstID: b.burstID,
                        tertiaryBurstID: c.burstID,
                        framingStyle: layout,
                        caption: slides.count < preset.captionTemplates.count ? preset.captionTemplates[slides.count] : "",
                        showExifStamp: preset.stampExif,
                        filmGrain: preset.filmGrain,
                        warmToneCurve: preset.warmToneCurve,
                        vignette: preset.vignette,
                        durationSec: preset.defaultSlideDurationSec,
                        trimStartSec: a.defaultTrimStartSec
                    ))
                }
                idx += 3
            }
            return slides
        }

        // Forced 2-Up Vertical Story Layout
        if forcedLayout == .twoUpStack {
            var idx = 0
            while idx < heroes.count {
                let a = heroes[idx]
                let b = heroes[(idx + 1) % heroes.count]
                if let b1 = a.burstID {
                    slides.append(StoryboardSlide(
                        order: slides.count,
                        primaryPhotoID: a.id,
                        secondaryPhotoID: b.id,
                        burstID: b1,
                        secondaryBurstID: b.burstID,
                        framingStyle: .twoUpStack,
                        caption: slides.count < preset.captionTemplates.count ? preset.captionTemplates[slides.count] : "",
                        showExifStamp: preset.stampExif,
                        filmGrain: preset.filmGrain,
                        warmToneCurve: preset.warmToneCurve,
                        vignette: preset.vignette,
                        durationSec: preset.defaultSlideDurationSec,
                        trimStartSec: a.defaultTrimStartSec
                    ))
                }
                idx += 2
            }
            return slides
        }

        if creationMode == .story && forcedLayout == nil && preset.stackLandscapePairs {
            var idx = 0
            while idx < heroes.count {
                let current = heroes[idx]
                let next = (idx + 1 < heroes.count) ? heroes[idx + 1] : nil

                if current.isLandscape, let second = next, second.isLandscape,
                   let b1 = current.burstID, let b2 = second.burstID {
                    slides.append(StoryboardSlide(
                        order: slides.count,
                        primaryPhotoID: current.id,
                        secondaryPhotoID: second.id,
                        burstID: b1,
                        secondaryBurstID: b2,
                        framingStyle: .twoUpStack,
                        caption: slides.count < preset.captionTemplates.count ? preset.captionTemplates[slides.count] : "",
                        showExifStamp: preset.stampExif,
                        filmGrain: preset.filmGrain,
                        warmToneCurve: preset.warmToneCurve,
                        vignette: preset.vignette,
                        durationSec: preset.defaultSlideDurationSec,
                        trimStartSec: current.defaultTrimStartSec
                    ))
                    idx += 2
                } else if let b1 = current.burstID {
                    slides.append(StoryboardSlide(
                        order: slides.count,
                        primaryPhotoID: current.id,
                        burstID: b1,
                        framingStyle: current.isLandscape ? preset.defaultFraming : .saliencyCrop,
                        caption: slides.count < preset.captionTemplates.count ? preset.captionTemplates[slides.count] : "",
                        showExifStamp: preset.stampExif,
                        filmGrain: preset.filmGrain,
                        warmToneCurve: preset.warmToneCurve,
                        vignette: preset.vignette,
                        durationSec: preset.defaultSlideDurationSec,
                        trimStartSec: current.defaultTrimStartSec
                    ))
                    idx += 1
                } else {
                    idx += 1
                }
            }
            return slides
        }

        for (idx, hero) in heroes.enumerated() {
            guard let burstID = hero.burstID else { continue }
            var duration = (hero.mediaKind == .video && creationMode == .reel)
                ? min(2.6, max(1.2, hero.videoDurationSec ?? 2.2))
                : preset.defaultSlideDurationSec
            var beatTime: Double? = nil

            if creationMode == .reel && preset.beatSync,
               let beats = beatAnalysis?.beatTimestamps,
               beats.count > 1 {
                let bIdx = idx % (beats.count - 1)
                beatTime = beats[bIdx]
                let endBeat = (hero.mediaKind == .video && bIdx + 2 < beats.count) ? beats[bIdx + 2] : beats[bIdx + 1]
                duration = max(0.30, min(2.4, endBeat - beats[bIdx]))
            }

            let style: FramingStyle = forcedLayout
                ?? (creationMode == .reel ? .saliencyCrop : (hero.isLandscape ? preset.defaultFraming : .saliencyCrop))

            slides.append(StoryboardSlide(
                order: idx,
                primaryPhotoID: hero.id,
                burstID: burstID,
                framingStyle: style,
                caption: idx < preset.captionTemplates.count ? preset.captionTemplates[idx] : "",
                showExifStamp: preset.stampExif,
                filmGrain: preset.filmGrain,
                warmToneCurve: preset.warmToneCurve,
                vignette: preset.vignette,
                durationSec: duration,
                trimStartSec: hero.defaultTrimStartSec,
                beatTimestampSec: beatTime
            ))
        }

        return slides
    }
}
`,
  },
  {
    path: 'Sources/Dump2Reel/Resources/Presets.json',
    filename: 'Presets.json',
    category: 'Engine',
    frameworks: ['Foundation'],
    summary: 'Editable deterministic JSON definitions for Film Dump, Beat-Sync Flashback, and Chronological Mini-Vlog.',
    code: `[
  {
    "id": "film-dump",
    "name": "Film Dump",
    "subtitle": "8–12 Heroes · 2-Up Landscapes · EXIF Stamp",
    "outputFormat": "stories",
    "minShots": 6,
    "maxShots": 12,
    "defaultFraming": "blurBackdrop",
    "stackLandscapePairs": true,
    "filmGrain": 0.28,
    "warmToneCurve": 0.42,
    "vignette": 0.22,
    "stampExif": true,
    "beatSync": false,
    "defaultSlideDurationSec": 2.5,
    "captionTemplates": [],
    "sceneWindowMinutes": 10,
    "burstDistanceThreshold": 0.52
  },
  {
    "id": "beat-sync-flashback",
    "name": "Beat-Sync Flashback",
    "subtitle": "Accelerate vDSP Onset Cuts · Photos & Videos",
    "outputFormat": "reel",
    "minShots": 12,
    "maxShots": 30,
    "defaultFraming": "saliencyCrop",
    "stackLandscapePairs": false,
    "filmGrain": 0.16,
    "warmToneCurve": 0.24,
    "vignette": 0.18,
    "stampExif": false,
    "beatSync": true,
    "defaultSlideDurationSec": 0.5,
    "captionTemplates": ["Flashback"],
    "sceneWindowMinutes": 10,
    "burstDistanceThreshold": 0.52
  },
  {
    "id": "chronological-mini-vlog",
    "name": "Chronological Mini-Vlog",
    "subtitle": "1 Hero per Scene · Motion Clips · Hook Overlays",
    "outputFormat": "reel",
    "minShots": 4,
    "maxShots": 14,
    "defaultFraming": "saliencyCrop",
    "stackLandscapePairs": false,
    "filmGrain": 0.12,
    "warmToneCurve": 0.18,
    "vignette": 0.14,
    "stampExif": true,
    "beatSync": false,
    "defaultSlideDurationSec": 1.9,
    "captionTemplates": [
      "Day 1 · Early Light",
      "Morning Coffee",
      "Afternoon Coast",
      "Golden Hour",
      "Blue Hour Dusk",
      "Late Night Counter"
    ],
    "sceneWindowMinutes": 10,
    "burstDistanceThreshold": 0.52
  }
]
`,
  },
];
