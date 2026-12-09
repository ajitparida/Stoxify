import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { LearnChapterId } from '../utils/beginnerIntelligence';

export type ExperienceMode = 'beginner' | 'pro';

interface ExperienceModeContextValue {
  mode: ExperienceMode;
  isBeginner: boolean;
  setMode: (next: ExperienceMode) => void;
  toggleMode: () => void;
  learnGuideOpen: boolean;
  learnGuideChapter: LearnChapterId;
  openLearnGuide: (chapter?: LearnChapterId) => void;
  closeLearnGuide: () => void;
}

const STORAGE_KEY = 'stoxify_experience_mode';

const ExperienceModeContext = createContext<ExperienceModeContextValue | null>(null);

export function ExperienceModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ExperienceMode>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === 'pro' || saved === 'beginner') return saved;
    } catch {
      // ignore storage errors in restricted iframes
    }
    return 'beginner';
  });

  const [learnGuideOpen, setLearnGuideOpen] = useState(false);
  const [learnGuideChapter, setLearnGuideChapter] = useState<LearnChapterId>('order_blocks');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }, [mode]);

  const setMode = useCallback((next: ExperienceMode) => {
    setModeState(next);
  }, []);

  const toggleMode = useCallback(() => {
    setModeState((prev) => (prev === 'beginner' ? 'pro' : 'beginner'));
  }, []);

  const openLearnGuide = useCallback((chapter?: LearnChapterId) => {
    if (chapter) setLearnGuideChapter(chapter);
    setLearnGuideOpen(true);
  }, []);

  const closeLearnGuide = useCallback(() => {
    setLearnGuideOpen(false);
  }, []);

  return (
    <ExperienceModeContext.Provider
      value={{
        mode,
        isBeginner: mode === 'beginner',
        setMode,
        toggleMode,
        learnGuideOpen,
        learnGuideChapter,
        openLearnGuide,
        closeLearnGuide,
      }}
    >
      {children}
    </ExperienceModeContext.Provider>
  );
}

export function useExperienceMode(): ExperienceModeContextValue {
  const ctx = useContext(ExperienceModeContext);
  if (!ctx) {
    return {
      mode: 'pro',
      isBeginner: false,
      setMode: () => {},
      toggleMode: () => {},
      learnGuideOpen: false,
      learnGuideChapter: 'order_blocks',
      openLearnGuide: () => {},
      closeLearnGuide: () => {},
    };
  }
  return ctx;
}
