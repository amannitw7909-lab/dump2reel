import React, { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { VibePreset } from '../types';
import { BUILT_IN_PRESETS, validatePresetsJson } from '../engine/presets';

interface PresetsEditorViewProps {
  presets: VibePreset[];
  onApplyPresets: (nextPresets: VibePreset[]) => void;
}

export const PresetsEditorView: React.FC<PresetsEditorViewProps> = ({
  presets,
  onApplyPresets,
}) => {
  const [draft, setDraft] = useState(() => JSON.stringify(presets, null, 2));
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDraft(JSON.stringify(presets, null, 2));
  }, [presets]);

  const handleApply = () => {
    const result = validatePresetsJson(draft);
    if (result.error || !result.presets) {
      setError(result.error ?? 'Invalid JSON');
      return;
    }
    setError(null);
    onApplyPresets(result.presets);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2000);
  };

  const handleReset = () => {
    const formatted = JSON.stringify(BUILT_IN_PRESETS, null, 2);
    setDraft(formatted);
    setError(null);
    onApplyPresets(BUILT_IN_PRESETS);
  };

  return (
    <div className="flex-1 min-h-0 flex bg-[#0D0E10] overflow-hidden">
      {/* Left JSON Editor */}
      <div className="flex-1 flex flex-col border-r border-white/[0.08]">
        <div className="h-12 px-6 border-b border-white/[0.08] bg-[#101215] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-[13px]">
            <span className="font-mono font-medium text-white">Presets.json</span>
            <span className="text-[#6B7280]" aria-hidden="true">·</span>
            <span className="text-[#8C93A0]">Deterministic rule engine (zero LLMs)</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md bg-white/[0.06] hover:bg-white/[0.11] text-[#C8CDD6] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Built-ins</span>
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[12px] font-medium rounded-md bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{savedNotice ? 'Applied to Storyboard' : 'Apply Changes'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="px-6 py-2.5 bg-red-500/12 border-b border-red-500/30 text-[12px] font-mono text-red-300">
            Validation error: {error}
          </div>
        )}

        <textarea
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
          }}
          spellCheck={false}
          className="flex-1 w-full p-6 bg-[#0B0C0E] text-[#DCE1EA] font-mono text-[13px] leading-relaxed resize-none focus:outline-none"
        />
      </div>

      {/* Right Schema Documentation */}
      <aside className="w-[340px] shrink-0 bg-[#121418] p-6 overflow-y-auto space-y-6">
        <div>
          <h2 className="font-display text-[15px] font-semibold text-white">
            Rule-Based Preset Schema
          </h2>
          <p className="text-[13px] text-[#8C93A0] mt-1.5 leading-relaxed">
            Every visual and pacing decision in Dump2Reel is driven by deterministic JSON
            rules—identical across this browser studio and the native macOS SwiftUI app.
          </p>
        </div>

        <div className="border-t border-white/[0.07]" />

        <dl className="space-y-4 text-[12px]">
          {[
            {
              key: 'outputFormat',
              desc: '"stories" exports 1080×1920 PNG slides; "reel" renders a 30fps 1080×1920 video synced to audio.',
            },
            {
              key: 'stackLandscapePairs',
              desc: 'When true, pairs consecutive landscape Hero shots vertically into a 2-Up 9:16 slide.',
            },
            {
              key: 'beatSync',
              desc: 'Cuts each slide cleanly to local onset timestamps detected via Accelerate vDSP / Web Audio RMS flux.',
            },
            {
              key: 'defaultFraming',
              desc: 'Accepts "saliencyCrop", "blurBackdrop", "polaroid", or "twoUpStack".',
            },
            {
              key: 'filmGrain / warmToneCurve',
              desc: 'Controls CoreImage CIRandomGenerator grain intensity and CIToneCurve shadow lift + warmth (0.0 to 1.0).',
            },
            {
              key: 'stampExif',
              desc: 'Stamps minimalist HH:mm · focal length metadata in the bottom-right corner.',
            },
          ].map((item) => (
            <div key={item.key} className="space-y-1">
              <dt className="font-mono text-[#ECEEF2] font-medium">{item.key}</dt>
              <dd className="text-[#8C93A0] leading-relaxed">{item.desc}</dd>
            </div>
          ))}
        </dl>
      </aside>
    </div>
  );
};
