import { Upload } from 'lucide-react';

export type ActiveTab = 'workspace' | 'evaluation' | 'blueprint';

interface TopBarProps {
  activeTab: ActiveTab;
  onSelectTab: (tab: ActiveTab) => void;
  onTriggerUpload: () => void;
  isUploading: boolean;
}

export function TopBar({
  activeTab,
  onSelectTab,
  onTriggerUpload,
  isUploading,
}: TopBarProps) {
  const navItems: Array<{ id: ActiveTab; label: string }> = [
    { id: 'workspace', label: 'Workspace' },
    { id: 'evaluation', label: 'Evaluate' },
    { id: 'blueprint', label: 'Docs' },
  ];

  return (
    <header className="h-14 border-b border-slate-200 bg-white px-3 md:px-6 flex items-center justify-between gap-3 md:gap-8 shrink-0">
      {/* Zone 1: Single text element wordmark */}
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('workspace');
        }}
        className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 rounded"
      >
        DocuCite RAG
      </a>

      {/* Zone 2: Concise single-line text nav links */}
      <nav aria-label="Primary navigation" className="flex items-center gap-3 sm:gap-6">
        {navItems.map((item) => {
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative py-4 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 ${
                isActive
                  ? 'text-blue-700'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {item.label}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-700"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single primary action */}
      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onTriggerUpload}
          disabled={isUploading}
          className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="sm:hidden">{isUploading ? 'Indexing' : 'Upload'}</span>
          <span className="hidden sm:inline">{isUploading ? 'Indexing...' : 'Upload PDF'}</span>
        </button>
      </div>
    </header>
  );
}
