import { useEffect, useRef, useState } from 'react';
import { BookOpen } from 'lucide-react';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import { TRADING_GLOSSARY, type TermKey } from '../utils/beginnerIntelligence';

interface TermExplainerProps {
  term: TermKey;
  /** Optional override text when rendered inside a specific UI slot */
  customBeginnerLabel?: string;
  customProLabel?: string;
  /** Alignment of floating popover relative to the trigger */
  align?: 'left' | 'right' | 'center';
  className?: string;
  /** Render cleanly on dark surfaces like dark chart headers */
  darkSurface?: boolean;
}

export function TermExplainer({
  term,
  customBeginnerLabel,
  customProLabel,
  align = 'left',
  className = '',
  darkSurface = false,
}: TermExplainerProps) {
  const { isBeginner, openLearnGuide } = useExperienceMode();
  const entry = TRADING_GLOSSARY[term];
  const [open, setOpen] = useState(false);
  const closeTimerRef = useRef<number | null>(null);
  const wrapRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  // Close popover on outside click (useful for touch / keyboard users)
  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const label = isBeginner
    ? customBeginnerLabel || entry.plainLabel
    : customProLabel || entry.proTerm.split(' (')[0].split(' —')[0];

  // In Pro Mode, render crisp unboxed text without visual clutter
  if (!isBeginner) {
    return <span className={className}>{label}</span>;
  }

  const handleEnter = () => {
    if (closeTimerRef.current !== null) window.clearTimeout(closeTimerRef.current);
    setOpen(true);
  };

  const handleLeave = () => {
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 140);
  };

  const alignClass =
    align === 'right'
      ? 'right-0'
      : align === 'center'
        ? 'left-1/2 -translate-x-1/2'
        : 'left-0';

  return (
    <span
      ref={wrapRef}
      className="relative inline-flex items-center"
      onMouseEnter={handleEnter}
      onMouseLeave={handleLeave}
    >
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        onFocus={handleEnter}
        className={`inline-flex items-center gap-0.5 text-left underline decoration-dotted underline-offset-[3px] cursor-help focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 rounded-xs ${
          darkSurface
            ? 'decoration-slate-500 hover:decoration-sky-400'
            : 'decoration-slate-400 hover:decoration-blue-600'
        } ${className}`}
      >
        {label}
      </button>

      {open && (
        <div
          role="tooltip"
          onClick={(e) => e.stopPropagation()}
          className={`absolute top-full mt-1.5 z-50 w-72 max-w-[85vw] p-3 rounded-xl bg-slate-900 text-slate-100 border border-slate-700 shadow-xl text-left font-sans font-normal normal-case tracking-normal ${alignClass}`}
        >
          <div className="flex items-baseline justify-between gap-2 pb-1.5 mb-1.5 border-b border-slate-800">
            <span className="text-xs font-semibold text-white">{entry.plainLabel}</span>
            <span className="text-[10.5px] font-mono-tabular text-sky-300 shrink-0">
              Pro: {entry.proTerm.split(' —')[0]}
            </span>
          </div>
          <p className="text-[11.5px] leading-relaxed text-slate-200">{entry.shortTip}</p>
          <p className="text-[11px] leading-relaxed text-emerald-300 mt-1.5">{entry.example}</p>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              openLearnGuide(entry.chapterId);
            }}
            className="mt-2 pt-1.5 border-t border-slate-800 w-full flex items-center justify-between text-[11px] font-medium text-sky-300 hover:text-sky-200 transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-3 h-3" /> Open visual diagram
            </span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </span>
  );
}
