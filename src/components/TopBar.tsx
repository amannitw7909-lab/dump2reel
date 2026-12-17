import React from 'react';
import { Download } from 'lucide-react';
import { CreationMode } from '../types';

export type WorkspaceTab = 'storyboard' | 'presets' | 'swift';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  creationMode: CreationMode;
  canExport: boolean;
  isExporting: boolean;
  onPrimaryAction: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  onSelectTab,
  creationMode,
  canExport,
  isExporting,
  onPrimaryAction,
}) => {
  const navItems: { id: WorkspaceTab; label: string }[] = [
    { id: 'storyboard', label: 'Storyboard' },
    { id: 'presets', label: 'Presets JSON' },
    { id: 'swift', label: 'macOS Swift Source' },
  ];

  const primaryLabel =
    activeTab === 'swift'
      ? 'Download Xcode Project'
      : creationMode === 'reel'
        ? 'Export 1080×1920 Reel'
        : 'Export 1080×1920 Stories';

  const primaryDisabled = activeTab !== 'swift' && (!canExport || isExporting);

  return (
    <header className="h-14 shrink-0 border-b border-white/[0.08] bg-[#111316] px-6 flex items-center justify-between gap-8">
      {/* Zone 1: Single text element wordmark */}
      <span className="font-display text-[17px] font-semibold tracking-tight text-white whitespace-nowrap shrink-0">
        Dump2Reel
      </span>

      {/* Zone 2: Clean single-line text navigation links */}
      <nav aria-label="Workspace views" className="flex items-center gap-7">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-4 text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:text-white ${
                isActive ? 'text-white' : 'text-[#8C93A0] hover:text-[#D5D9E0]'
              }`}
            >
              {item.label}
              {isActive && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#3B82F6]" />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="shrink-0">
        <button
          type="button"
          onClick={onPrimaryAction}
          disabled={primaryDisabled}
          className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium rounded-lg bg-[#3B82F6] text-white hover:bg-[#2563EB] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6]/60"
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span>{primaryLabel}</span>
        </button>
      </div>
    </header>
  );
};
