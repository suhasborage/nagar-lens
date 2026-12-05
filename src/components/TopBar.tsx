import { Accessibility, Camera, FileText, Home } from 'lucide-react';
import { NagarLensLogo } from './NagarLensLogo.tsx';

export type AppView = 'home' | 'report' | 'accessibility' | 'reports';

interface TopBarProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  sessionReportCount: number;
}

export function TopBar({ activeView, onNavigate, sessionReportCount }: TopBarProps) {
  const navItems: Array<{ id: AppView; label: string; mobileLabel: string }> = [
    { id: 'home', label: 'Overview', mobileLabel: 'Home' },
    { id: 'report', label: 'Report Issue', mobileLabel: 'Report' },
    { id: 'accessibility', label: 'Accessibility', mobileLabel: 'Access' },
    { id: 'reports', label: 'My Reports', mobileLabel: 'Reports' },
  ];

  return (
    <>
      {/* Desktop & Mobile Top Navigation — strict 3-zone contract */}
      <header className="bg-white border-b border-slate-200 md:sticky md:top-0 md:z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element brand emblem + wordmark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-label="NagarLens — See Better. Build Better Cities."
            className="whitespace-nowrap shrink-0 min-h-[44px] flex items-center hover:opacity-90 transition-opacity"
          >
            <NagarLensLogo size="md" />
          </button>

          {/* Zone 2: 4 clean single-line text links (desktop) */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600"
          >
            {navItems.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`py-2 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    isActive
                      ? 'text-blue-800 border-blue-800'
                      : 'text-slate-600 border-transparent hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  {item.label}
                  {item.id === 'reports' && sessionReportCount > 0 ? (
                    <span className="ml-1.5 font-mono text-xs tabular-nums text-slate-500">
                      ({sessionReportCount})
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('report')}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-white bg-blue-800 rounded-lg hover:bg-blue-900 active:scale-[0.99] transition-all whitespace-nowrap shrink-0"
            >
              Report issue
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Thumb-Zone Navigation (< 10% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200"
      >
        <div className="grid grid-cols-4 h-16">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            aria-current={activeView === 'home' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
              activeView === 'home' ? 'text-blue-800 font-semibold' : 'text-slate-600'
            }`}
          >
            <Home className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] leading-none whitespace-nowrap">Home</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('report')}
            aria-current={activeView === 'report' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
              activeView === 'report' ? 'text-blue-800 font-semibold' : 'text-slate-600'
            }`}
          >
            <Camera className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] leading-none whitespace-nowrap">Report</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('accessibility')}
            aria-current={activeView === 'accessibility' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
              activeView === 'accessibility' ? 'text-blue-800 font-semibold' : 'text-slate-600'
            }`}
          >
            <Accessibility className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] leading-none whitespace-nowrap">Access</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            aria-current={activeView === 'reports' ? 'page' : undefined}
            className={`flex flex-col items-center justify-center gap-1 min-h-[44px] transition-colors ${
              activeView === 'reports' ? 'text-blue-800 font-semibold' : 'text-slate-600'
            }`}
          >
            <FileText className="w-5 h-5" aria-hidden="true" />
            <span className="text-[11px] leading-none whitespace-nowrap">
              Reports{sessionReportCount > 0 ? ` (${sessionReportCount})` : ''}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
}
