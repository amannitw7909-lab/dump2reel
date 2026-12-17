import React from 'react';
import { FramingMode } from '../types';
import { PREBUILT_STORY_LAYOUTS } from '../engine/presets';

interface StoryLayoutPickerProps {
  selectedLayout: FramingMode | null; // null = Auto Preset Layout
  onSelectLayout: (layout: FramingMode | null) => void;
}

const LayoutSchematicIcon: React.FC<{ mode: FramingMode | 'auto'; active: boolean }> = ({
  mode,
  active,
}) => {
  const stroke = active ? '#60A5FA' : '#7D8592';
  const fill = active ? 'rgba(59, 130, 246, 0.22)' : 'rgba(255, 255, 255, 0.08)';

  return (
    <svg
      width="22"
      height="36"
      viewBox="0 0 22 36"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="0.75"
        y="0.75"
        width="20.5"
        height="34.5"
        rx="3"
        stroke={stroke}
        strokeWidth="1.2"
        strokeOpacity="0.6"
      />
      {mode === 'auto' && (
        <>
          <rect x="3.5" y="4" width="15" height="12" rx="1.5" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <rect x="3.5" y="19" width="15" height="12" rx="1.5" fill={fill} stroke={stroke} strokeWidth="0.9" strokeDasharray="2 1.5" />
        </>
      )}
      {mode === 'saliencyCrop' && (
        <rect x="2" y="2" width="18" height="32" rx="2" fill={fill} stroke={stroke} strokeWidth="0.9" />
      )}
      {mode === 'blurBackdrop' && (
        <rect x="3.5" y="8" width="15" height="20" rx="2" fill={fill} stroke={stroke} strokeWidth="0.9" />
      )}
      {mode === 'twoUpStack' && (
        <>
          <rect x="3.5" y="4" width="15" height="13" rx="1.5" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <rect x="3.5" y="19" width="15" height="13" rx="1.5" fill={fill} stroke={stroke} strokeWidth="0.9" />
        </>
      )}
      {mode === 'threeUpStrip' && (
        <>
          <rect x="4" y="4" width="14" height="8" rx="1" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <rect x="4" y="14" width="14" height="8" rx="1" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <rect x="4" y="24" width="14" height="8" rx="1" fill={fill} stroke={stroke} strokeWidth="0.9" />
        </>
      )}
      {mode === 'collageHeroTwo' && (
        <>
          <rect x="3.5" y="4" width="15" height="16" rx="1.5" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <rect x="3.5" y="22" width="6.7" height="10" rx="1.2" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <rect x="11.8" y="22" width="6.7" height="10" rx="1.2" fill={fill} stroke={stroke} strokeWidth="0.9" />
        </>
      )}
      {mode === 'polaroid' && (
        <>
          <rect x="3.5" y="7" width="15" height="22" rx="1.5" fill="rgba(255,255,255,0.14)" stroke={stroke} strokeWidth="0.9" />
          <rect x="5" y="9" width="12" height="14" rx="0.8" fill={fill} />
        </>
      )}
      {mode === 'magazineCover' && (
        <>
          <line x1="4" y1="5.5" x2="14" y2="5.5" stroke={stroke} strokeWidth="1.4" strokeLinecap="round" />
          <rect x="3.5" y="8.5" width="15" height="20" rx="1.2" fill={fill} stroke={stroke} strokeWidth="0.9" />
          <line x1="4" y1="31.5" x2="18" y2="31.5" stroke={stroke} strokeWidth="0.9" strokeOpacity="0.6" />
        </>
      )}
    </svg>
  );
};

export const StoryLayoutPicker: React.FC<StoryLayoutPickerProps> = ({
  selectedLayout,
  onSelectLayout,
}) => {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-[12px] font-medium text-[#8C93A0]">Prebuilt Story Layouts</h2>
        {selectedLayout && (
          <button
            type="button"
            onClick={() => onSelectLayout(null)}
            className="text-[11px] text-[#3B82F6] hover:text-[#60A5FA] transition-colors cursor-pointer"
          >
            Auto Smart
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={() => onSelectLayout(null)}
          className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
            selectedLayout === null
              ? 'bg-[#3B82F6]/14 border-[#3B82F6]/70 text-white'
              : 'bg-[#181B20] border-white/[0.07] text-[#C8CDD6] hover:bg-white/[0.05]'
          }`}
        >
          <LayoutSchematicIcon mode="auto" active={selectedLayout === null} />
          <div className="min-w-0">
            <div className="text-[11.5px] font-medium truncate">Auto Smart</div>
            <div className="text-[10px] text-[#7D8592] truncate">Mix 1 &amp; 2-Up</div>
          </div>
        </button>

        {PREBUILT_STORY_LAYOUTS.map((tpl) => {
          const active = selectedLayout === tpl.id;
          return (
            <button
              key={tpl.id}
              type="button"
              onClick={() => onSelectLayout(tpl.id)}
              title={tpl.subtitle}
              className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#3B82F6]/14 border-[#3B82F6]/70 text-white'
                  : 'bg-[#181B20] border-white/[0.07] text-[#C8CDD6] hover:bg-white/[0.05]'
              }`}
            >
              <LayoutSchematicIcon mode={tpl.id} active={active} />
              <div className="min-w-0">
                <div className="text-[11.5px] font-medium truncate">{tpl.name}</div>
                <div className="text-[10px] text-[#7D8592] tabular-nums">
                  {tpl.slots} {tpl.slots === 1 ? 'photo' : 'photos'}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
