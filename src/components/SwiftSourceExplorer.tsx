import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderOpen } from 'lucide-react';
import { ALL_SWIFT_PROJECT_FILES, downloadNativeMacOSProjectZip } from '../swift';

export const SwiftSourceExplorer: React.FC = () => {
  const [selectedPath, setSelectedPath] = useState(ALL_SWIFT_PROJECT_FILES[2].path); // CurationEngine.swift default
  const [copied, setCopied] = useState(false);

  const activeFile = useMemo(
    () =>
      ALL_SWIFT_PROJECT_FILES.find((f) => f.path === selectedPath) ??
      ALL_SWIFT_PROJECT_FILES[0],
    [selectedPath]
  );

  const lines = useMemo(() => activeFile.code.split('\n'), [activeFile]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored if restricted
    }
  };

  return (
    <div className="flex-1 min-h-0 flex bg-[#0D0E10] overflow-hidden">
      {/* Left Project File Tree */}
      <aside className="w-[296px] shrink-0 border-r border-white/[0.08] bg-[#121418] flex flex-col overflow-y-auto">
        <div className="p-4 border-b border-white/[0.08] space-y-2">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-white">
            <FolderOpen className="w-4 h-4 text-[#3B82F6]" />
            <span>Dump2Reel-macOS</span>
          </div>
          <p className="text-[12px] text-[#8C93A0] leading-relaxed">
            Complete Swift 5.9+ / macOS 14+ project. Zero third-party packages, zero
            placeholders—ready for Xcode 15+ on Apple Silicon.
          </p>
        </div>

        <div className="p-3 space-y-1 flex-1">
          {ALL_SWIFT_PROJECT_FILES.map((file) => {
            const active = file.path === activeFile.path;
            return (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full text-left px-3 py-2 rounded-lg transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                  active
                    ? 'bg-[#3B82F6]/16 text-white'
                    : 'text-[#9BA3B0] hover:bg-white/[0.05] hover:text-[#ECEEF2]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <FileCode2
                    className={`w-3.5 h-3.5 shrink-0 ${
                      active ? 'text-[#3B82F6]' : 'text-[#676F7D]'
                    }`}
                  />
                  <span className="text-[12.5px] font-mono truncate">{file.filename}</span>
                </div>
                <span className="text-[11px] font-mono tabular-nums text-[#676F7D] shrink-0">
                  {file.code.split('\n').length}L
                </span>
              </button>
            );
          })}
        </div>

        <div className="p-4 border-t border-white/[0.08] space-y-2.5 bg-[#101216]">
          <button
            type="button"
            onClick={downloadNativeMacOSProjectZip}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg text-[13px] font-medium bg-[#3B82F6] hover:bg-[#2563EB] text-white transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Download Xcode Project (.zip)</span>
          </button>
          <p className="text-[11px] text-[#7D8592] text-center">
            Unzip &amp; open Package.swift in Xcode 15+, then press ⌘R.
          </p>
        </div>
      </aside>

      {/* Right Code Viewer */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#0B0C0E]">
        {/* File Header */}
        <div className="px-6 py-3.5 border-b border-white/[0.08] bg-[#101215] flex items-center justify-between gap-4">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-2 text-[13px]">
              <span className="font-mono font-medium text-white truncate">
                {activeFile.path}
              </span>
              <span className="text-[#6B7280]" aria-hidden="true">·</span>
              <span className="text-[12px] text-[#8C93A0] truncate">
                {activeFile.frameworks.join(' · ')}
              </span>
            </div>
            <p className="text-[12px] text-[#7D8592] truncate">{activeFile.summary}</p>
          </div>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-md bg-white/[0.08] hover:bg-white/[0.14] text-[#ECEEF2] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#3B82F6]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy File'}</span>
          </button>
        </div>

        {/* Scrollable Code Listing */}
        <div className="flex-1 overflow-auto p-5">
          <table className="w-full border-collapse font-mono text-[12.5px] leading-[1.6]">
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="hover:bg-white/[0.025]">
                  <td className="select-none pr-5 text-right text-[#4E5563] w-11 align-top tabular-nums">
                    {i + 1}
                  </td>
                  <td className="text-[#DCE1EA] whitespace-pre">{line || ' '}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
