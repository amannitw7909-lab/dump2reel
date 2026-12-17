import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AudioTrackState,
  BurstCluster,
  CreationMode,
  CurationProgress,
  ExportProgress,
  FramingMode,
  MediaFilterMode,
  PhotoAsset,
  SceneCluster,
  StoryboardSlide,
  VibePreset,
} from './types';
import { ingestUserFiles, loadDemoKyotoTrip } from './engine/curationEngine';
import { BUILT_IN_PRESETS, generateStoryboardFromPreset } from './engine/presets';
import {
  decodeAudioFileAndDetectBeats,
  generateOfflineDemoBeatTrack,
} from './engine/beatDetector';
import { exportAllStoriesZip, exportReelVideo } from './engine/imageComposer';
import { downloadNativeMacOSProjectZip } from './swift';
import { TopBar, WorkspaceTab } from './components/TopBar';
import { Sidebar } from './components/Sidebar';
import { StoryboardCanvas } from './components/StoryboardCanvas';
import { SlideInspector } from './components/SlideInspector';
import { ReelPreviewModal } from './components/ReelPreviewModal';
import { PresetsEditorView } from './components/PresetsEditorView';
import { SwiftSourceExplorer } from './components/SwiftSourceExplorer';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('storyboard');
  const [creationMode, setCreationMode] = useState<CreationMode>('story');
  const [mediaFilter, setMediaFilter] = useState<MediaFilterMode>('all');
  const [selectedStoryLayout, setSelectedStoryLayout] = useState<FramingMode | null>(null);

  const [presets, setPresets] = useState<VibePreset[]>(BUILT_IN_PRESETS);
  const [selectedPresetId, setSelectedPresetId] = useState<string>(BUILT_IN_PRESETS[0].id);

  const [photos, setPhotos] = useState<PhotoAsset[]>([]);
  const [scenes, setScenes] = useState<SceneCluster[]>([]);
  const [bursts, setBursts] = useState<BurstCluster[]>([]);
  const [slides, setSlides] = useState<StoryboardSlide[]>([]);
  const [selectedSlideId, setSelectedSlideId] = useState<string | null>(null);
  const [audioTrack, setAudioTrack] = useState<AudioTrackState | null>(null);

  const [curationProgress, setCurationProgress] = useState<CurationProgress>({
    active: false,
    processed: 0,
    total: 0,
    stage: '',
  });
  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    active: false,
    progress: 0,
    label: '',
  });
  const [previewOpen, setPreviewOpen] = useState(false);

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === selectedPresetId) ?? presets[0],
    [presets, selectedPresetId]
  );

  const photoById = useMemo(
    () => new Map(photos.map((p) => [p.id, p])),
    [photos]
  );

  const burstById = useMemo(
    () => new Map(bursts.map((b) => [b.id, b])),
    [bursts]
  );

  const photoOnlyCount = useMemo(
    () => photos.filter((p) => p.mediaType === 'photo').length,
    [photos]
  );
  const videoOnlyCount = useMemo(
    () => photos.filter((p) => p.mediaType === 'video').length,
    [photos]
  );

  const rebuildStoryboard = useCallback(
    (
      nextPreset: VibePreset,
      nextPhotos: PhotoAsset[],
      nextScenes: SceneCluster[],
      nextBursts: BurstCluster[],
      nextAudio: AudioTrackState | null,
      nextCreationMode: CreationMode,
      nextMediaFilter: MediaFilterMode,
      nextStoryLayout: FramingMode | null
    ) => {
      const nextSlides = generateStoryboardFromPreset(
        nextPreset,
        nextPhotos,
        nextScenes,
        nextBursts,
        nextAudio,
        {
          creationMode: nextCreationMode,
          mediaFilter: nextMediaFilter,
          storyLayoutOverride: nextStoryLayout,
        }
      );
      setSlides(nextSlides);
      setSelectedSlideId((prev) =>
        prev && nextSlides.some((s) => s.id === prev) ? prev : (nextSlides[0]?.id ?? null)
      );
    },
    []
  );

  const handleLoadDemoTrip = useCallback(async () => {
    const result = await loadDemoKyotoTrip(
      setCurationProgress,
      selectedPreset.sceneWindowMinutes,
      selectedPreset.burstDistanceThreshold
    );
    setPhotos(result.photos);
    setScenes(result.scenes);
    setBursts(result.bursts);
    rebuildStoryboard(
      selectedPreset,
      result.photos,
      result.scenes,
      result.bursts,
      audioTrack,
      creationMode,
      mediaFilter,
      selectedStoryLayout
    );
  }, [
    selectedPreset,
    audioTrack,
    creationMode,
    mediaFilter,
    selectedStoryLayout,
    rebuildStoryboard,
  ]);

  const handleLoadDemoAudio = useCallback(async () => {
    const track = await generateOfflineDemoBeatTrack();
    setAudioTrack(track);
    if (creationMode === 'reel' && selectedPreset.beatSync && photos.length > 0) {
      rebuildStoryboard(
        selectedPreset,
        photos,
        scenes,
        bursts,
        track,
        creationMode,
        mediaFilter,
        selectedStoryLayout
      );
    }
  }, [
    creationMode,
    selectedPreset,
    photos,
    scenes,
    bursts,
    mediaFilter,
    selectedStoryLayout,
    rebuildStoryboard,
  ]);

  // Auto-load Kyoto Autumn Demo Trip (photos + video clips) + Offline 118 BPM Beat Track on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      const [tripResult, demoAudio] = await Promise.all([
        loadDemoKyotoTrip(
          (p) => {
            if (mounted) setCurationProgress(p);
          },
          BUILT_IN_PRESETS[0].sceneWindowMinutes,
          BUILT_IN_PRESETS[0].burstDistanceThreshold
        ),
        generateOfflineDemoBeatTrack(),
      ]);
      if (!mounted) return;
      setPhotos(tripResult.photos);
      setScenes(tripResult.scenes);
      setBursts(tripResult.bursts);
      setAudioTrack(demoAudio);
      const initialSlides = generateStoryboardFromPreset(
        BUILT_IN_PRESETS[0],
        tripResult.photos,
        tripResult.scenes,
        tripResult.bursts,
        demoAudio,
        {
          creationMode: 'story',
          mediaFilter: 'photosOnly',
          storyLayoutOverride: null,
        }
      );
      setMediaFilter('photosOnly');
      setSlides(initialSlides);
      setSelectedSlideId(initialSlides[0]?.id ?? null);
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const handleSelectCreationMode = (nextMode: CreationMode) => {
    setCreationMode(nextMode);
    // Smart defaults: Story highlights pictures (with layouts); Reel includes both pictures & video clips
    const nextFilter: MediaFilterMode = nextMode === 'story' ? 'photosOnly' : 'all';
    setMediaFilter(nextFilter);

    const matchingPreset =
      nextMode === 'reel'
        ? presets.find((p) => p.id === 'beat-sync-flashback') ?? selectedPreset
        : presets.find((p) => p.id === 'film-dump') ?? selectedPreset;
    setSelectedPresetId(matchingPreset.id);

    rebuildStoryboard(
      matchingPreset,
      photos,
      scenes,
      bursts,
      audioTrack,
      nextMode,
      nextFilter,
      nextMode === 'story' ? selectedStoryLayout : null
    );
  };

  const handleSelectMediaFilter = (nextFilter: MediaFilterMode) => {
    setMediaFilter(nextFilter);
    rebuildStoryboard(
      selectedPreset,
      photos,
      scenes,
      bursts,
      audioTrack,
      creationMode,
      nextFilter,
      selectedStoryLayout
    );
  };

  const handleSelectStoryLayout = (nextLayout: FramingMode | null) => {
    setSelectedStoryLayout(nextLayout);
    rebuildStoryboard(
      selectedPreset,
      photos,
      scenes,
      bursts,
      audioTrack,
      creationMode,
      mediaFilter,
      nextLayout
    );
  };

  const handleFilesDropped = async (files: File[]) => {
    const result = await ingestUserFiles(
      files,
      setCurationProgress,
      selectedPreset.sceneWindowMinutes,
      selectedPreset.burstDistanceThreshold
    );
    if (result.photos.length === 0) return;
    setPhotos(result.photos);
    setScenes(result.scenes);
    setBursts(result.bursts);

    // If user dropped videos and current filter is photosOnly in Story mode, keep photosOnly unless no photos exist
    const hasPhotos = result.photos.some((p) => p.mediaType === 'photo');
    const nextFilter: MediaFilterMode = !hasPhotos ? 'all' : mediaFilter;
    setMediaFilter(nextFilter);

    rebuildStoryboard(
      selectedPreset,
      result.photos,
      result.scenes,
      result.bursts,
      audioTrack,
      creationMode,
      nextFilter,
      selectedStoryLayout
    );
  };

  const handleAudioSelected = async (file: File) => {
    try {
      const track = await decodeAudioFileAndDetectBeats(file);
      setAudioTrack(track);
      if (creationMode === 'reel' && selectedPreset.beatSync && photos.length > 0) {
        rebuildStoryboard(
          selectedPreset,
          photos,
          scenes,
          bursts,
          track,
          creationMode,
          mediaFilter,
          selectedStoryLayout
        );
      }
    } catch {
      // Ignore unreadable audio file cleanly
    }
  };

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const nextPreset = presets.find((p) => p.id === presetId) ?? presets[0];
    rebuildStoryboard(
      nextPreset,
      photos,
      scenes,
      bursts,
      audioTrack,
      creationMode,
      mediaFilter,
      selectedStoryLayout
    );
  };

  const handleApplyPresetsJson = (nextPresets: VibePreset[]) => {
    setPresets(nextPresets);
    const matching = nextPresets.find((p) => p.id === selectedPresetId) ?? nextPresets[0];
    setSelectedPresetId(matching.id);
    rebuildStoryboard(
      matching,
      photos,
      scenes,
      bursts,
      audioTrack,
      creationMode,
      mediaFilter,
      selectedStoryLayout
    );
  };

  const handleReorderSlides = (fromIdx: number, toIdx: number) => {
    setSlides((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(fromIdx, 1);
      copy.splice(toIdx, 0, moved);
      return copy.map((slide, idx) => ({ ...slide, order: idx }));
    });
  };

  const handleSwapBurstHero = (slideId: string, newPhotoId: string) => {
    const targetSlide = slides.find((s) => s.id === slideId);
    if (!targetSlide) return;

    setSlides((prev) =>
      prev.map((s) =>
        s.id === slideId ? { ...s, primaryPhotoId: newPhotoId } : s
      )
    );
    setBursts((prev) =>
      prev.map((b) =>
        b.id === targetSlide.burstId ? { ...b, heroId: newPhotoId } : b
      )
    );
    setPhotos((prev) =>
      prev.map((p) =>
        p.burstId === targetSlide.burstId
          ? { ...p, isHero: p.id === newPhotoId }
          : p
      )
    );
  };

  const handleUpdateSlide = (slideId: string, patch: Partial<StoryboardSlide>) => {
    setSlides((prev) =>
      prev.map((s) => (s.id === slideId ? { ...s, ...patch } : s))
    );
  };

  const handleExportOutput = async () => {
    if (slides.length === 0 || exportProgress.active) return;
    if (creationMode === 'reel') {
      await exportReelVideo(slides, photoById, audioTrack, setExportProgress);
    } else {
      await exportAllStoriesZip(slides, photoById, setExportProgress);
    }
  };

  const handlePrimaryTopAction = () => {
    if (activeTab === 'swift') {
      downloadNativeMacOSProjectZip();
    } else {
      void handleExportOutput();
    }
  };

  const selectedSlideIndex = slides.findIndex((s) => s.id === selectedSlideId);
  const selectedSlide = selectedSlideIndex >= 0 ? slides[selectedSlideIndex] : null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0D0E10] text-[#ECEEF2]">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        creationMode={creationMode}
        canExport={slides.length > 0}
        isExporting={exportProgress.active}
        onPrimaryAction={handlePrimaryTopAction}
      />

      {activeTab === 'storyboard' && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <Sidebar
            creationMode={creationMode}
            onSelectCreationMode={handleSelectCreationMode}
            mediaFilter={mediaFilter}
            onSelectMediaFilter={handleSelectMediaFilter}
            selectedStoryLayout={selectedStoryLayout}
            onSelectStoryLayout={handleSelectStoryLayout}
            photoCount={photoOnlyCount}
            videoCount={videoOnlyCount}
            heroCount={bursts.length}
            sceneCount={scenes.length}
            presets={presets}
            selectedPresetId={selectedPreset.id}
            onSelectPreset={handleSelectPreset}
            onFilesDropped={(files) => void handleFilesDropped(files)}
            onLoadDemoTrip={() => void handleLoadDemoTrip()}
            audioTrack={audioTrack}
            onAudioFileSelected={(file) => void handleAudioSelected(file)}
            onLoadDemoAudio={() => void handleLoadDemoAudio()}
            curationProgress={curationProgress}
            exportProgress={exportProgress}
            onExportOutput={() => void handleExportOutput()}
            canExport={slides.length > 0}
          />

          <StoryboardCanvas
            creationMode={creationMode}
            slides={slides}
            photoById={photoById}
            burstById={burstById}
            selectedSlideId={selectedSlideId}
            onSelectSlide={setSelectedSlideId}
            onReorderSlides={handleReorderSlides}
            onSwapBurstHero={handleSwapBurstHero}
            onOpenPreview={() => setPreviewOpen(true)}
            onLoadDemoTrip={() => void handleLoadDemoTrip()}
            presetName={selectedPreset.name}
          />

          <SlideInspector
            slide={selectedSlide}
            slideIndex={selectedSlideIndex}
            photoById={photoById}
            onUpdateSlide={handleUpdateSlide}
          />
        </div>
      )}

      {activeTab === 'presets' && (
        <PresetsEditorView
          presets={presets}
          onApplyPresets={handleApplyPresetsJson}
        />
      )}

      {activeTab === 'swift' && <SwiftSourceExplorer />}

      <ReelPreviewModal
        isOpen={previewOpen}
        creationMode={creationMode}
        onClose={() => setPreviewOpen(false)}
        slides={slides}
        photoById={photoById}
        audioTrack={audioTrack}
        onExportPrimary={() => void handleExportOutput()}
      />
    </div>
  );
}
