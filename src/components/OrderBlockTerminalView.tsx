import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  MarketQuote,
  ObChartResponse,
  ObJournalEntryRecord,
  ObJournalSetupType,
  ObScanCandidate,
  ObScanResponse,
  ObSetupStatus,
  ObTimeframe,
  SavedObSetupRecord,
} from '../types/market';
import { apiFetch, readApiError } from '../utils/apiClient';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import {
  buildObTradeStory,
  evaluateObSetupChecklist,
  pickTopBeginnerSetups,
} from '../utils/beginnerIntelligence';
import type { SmcLayerVisibility } from './OrderBlockChartCanvas';
import type {
  BoardQuickFilter,
  BoardSortKey,
  BookmarkCandidateInput,
  JournalPrefill,
  TerminalSubTab,
} from './orderBlocks/orderBlockHelpers';
import { OrderBlockHeaderAndBreadth } from './orderBlocks/OrderBlockHeaderAndBreadth';
import { OrderBlockScannerTab } from './orderBlocks/OrderBlockScannerTab';
import { OrderBlockChartTab } from './orderBlocks/OrderBlockChartTab';
import { OrderBlockSetupsTab } from './orderBlocks/OrderBlockSetupsTab';
import {
  OrderBlockJournalModal,
  OrderBlockJournalTab,
} from './orderBlocks/OrderBlockJournalTab';
import { OrderBlockQuickPopupModal } from './orderBlocks/OrderBlockQuickPopupModal';

interface OrderBlockTerminalViewProps {
  portfolioSymbols: string[];
  watchlistSymbols: string[];
  quotes: Record<string, MarketQuote>;
  savedSetups: SavedObSetupRecord[];
  journalEntries: ObJournalEntryRecord[];
  isGuestMode: boolean;
  onSaveSetup: (input: {
    symbol: string;
    ticker: string;
    companyName: string;
    sector: string;
    timeframe: ObTimeframe;
    bias: 'BULLISH' | 'BEARISH';
    zoneLow: number;
    zoneHigh: number;
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    riskReward: number;
    setupTag: string;
    notes?: string;
  }) => Promise<void>;
  onUpdateSetup: (
    setupId: string,
    patch: { status?: ObSetupStatus; notes?: string }
  ) => Promise<void>;
  onDeleteSetup: (setupId: string) => Promise<void>;
  onSaveJournalEntry: (input: {
    id?: string;
    symbol: string;
    ticker: string;
    companyName: string;
    direction: 'LONG' | 'SHORT';
    timeframe: ObTimeframe;
    setupType: ObJournalSetupType;
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    exitPrice: number | null;
    quantity: number;
    status: 'OPEN' | 'CLOSED';
    realizedPnl: number;
    rMultiple: number;
    entryDate: string;
    exitDate?: string;
    thesis?: string;
    lesson?: string;
  }) => Promise<void>;
  onDeleteJournalEntry: (entryId: string) => Promise<void>;
  onOpenLiveChart: (
    symbol: string,
    levels?: { avgBuyPrice?: number; stopLoss?: number; targetPrice?: number }
  ) => void;
  onAddToWatchlist: (symbol: string, companyName: string, sector: string, alertPrice?: number) => void;
  onSendToPaperAlgo: (setup: {
    symbol: string;
    ticker: string;
    companyName: string;
    timeframe: ObTimeframe;
    direction: 'LONG' | 'SHORT';
    entryPrice: number;
    stopLoss: number;
    targetPrice: number;
    setupLabel: string;
  }) => Promise<void>;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
  learnFilterPreset?: { filter: 'all' | 'in_zone' | 'near_zone' | 'trap' | 'bos'; nonce: number } | null;
  initialScanData?: ObScanResponse | null;
  onScanDataUpdated?: (data: ObScanResponse) => void;
  focusRequest?: {
    symbol: string;
    side?: 'BULLISH' | 'BEARISH' | 'ALL';
    subTab?: 'scanner' | 'chart' | 'setups' | 'journal';
    nonce: number;
  } | null;
}

export function OrderBlockTerminalView({
  portfolioSymbols,
  watchlistSymbols,
  quotes,
  savedSetups,
  journalEntries,
  isGuestMode,
  onSaveSetup,
  onUpdateSetup,
  onDeleteSetup,
  onSaveJournalEntry,
  onDeleteJournalEntry,
  onOpenLiveChart,
  onAddToWatchlist,
  onSendToPaperAlgo,
  onNotify,
  learnFilterPreset,
  initialScanData = null,
  onScanDataUpdated,
  focusRequest = null,
}: OrderBlockTerminalViewProps) {
  const { isBeginner, openLearnGuide } = useExperienceMode();
  const [subTab, setSubTab] = useState<TerminalSubTab>('scanner');
  const [timeframe, setTimeframe] = useState<ObTimeframe>('15m');
  const [universeScope, setUniverseScope] = useState<'all' | 'portfolio'>('all');
  const [sectorFilter, setSectorFilter] = useState<string>('All');
  const [autoRefresh, setAutoRefresh] = useState(false);
  const [chartSurface, setChartSurface] = useState<'dark' | 'light'>('dark');

  // Simplicity controls (applied to both Beginner and Pro modes)
  const [scannerViewMode, setScannerViewMode] = useState<'cards' | 'table'>(() => {
    try {
      return window.localStorage.getItem('stoxify_ob_view_mode') === 'table' ? 'table' : 'cards';
    } catch {
      return 'cards';
    }
  });
  const [showXrayMap, setShowXrayMap] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('stoxify_ob_show_xray') === '1';
    } catch {
      return false;
    }
  });
  const [cardSideFilter, setCardSideFilter] = useState<'all' | 'bullish' | 'bearish'>('all');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [visibleCardCount, setVisibleCardCount] = useState(12);
  const [showBreadthDetails, setShowBreadthDetails] = useState(false);

  // Scanner state (hydrates instantly from Home's shared scan cache when fresh)
  const [scanData, setScanData] = useState<ObScanResponse | null>(initialScanData);
  const [scanLoading, setScanLoading] = useState(!initialScanData);
  const [scanError, setScanError] = useState<string | null>(null);
  const scanReqIdRef = useRef(0);
  const hydratedInitialScanRef = useRef(Boolean(initialScanData));

  // Market X-Ray hover state
  const [hoveredDot, setHoveredDot] = useState<ObScanCandidate | null>(null);

  // Ranking board controls
  const [boardSearch, setBoardSearch] = useState('');
  const [boardQuickFilter, setBoardQuickFilter] = useState<BoardQuickFilter>('all');
  const [boardSort, setBoardSort] = useState<BoardSortKey>('score');

  // Selected SMC chart state + Instant Contextual Popup Modal (Order-Block.com signature)
  const [selectedSymbol, setSelectedSymbol] = useState<string>('RELIANCE.NS');
  const [popupSymbol, setPopupSymbol] = useState<string | null>(null);
  const [popupListSide, setPopupListSide] = useState<'BULLISH' | 'BEARISH' | 'ALL'>('ALL');
  const [chartData, setChartData] = useState<ObChartResponse | null>(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [chartError, setChartError] = useState<string | null>(null);
  const [visibleBars, setVisibleBars] = useState<number>(90);
  const [layers, setLayers] = useState<SmcLayerVisibility>({
    orderBlocks: true,
    liquidityTraps: true,
    fvg: true,
    structureBreaks: true,
    tradePlan: true,
  });

  // Client-side chart cache + in-flight dedupe + hover prefetch timer
  const chartCacheRef = useRef<Map<string, { data: ObChartResponse; ts: number }>>(new Map());
  const chartInFlightRef = useRef<Map<string, Promise<ObChartResponse | null>>>(new Map());
  const prefetchTimerRef = useRef<number | null>(null);
  const chartReqIdRef = useRef(0);

  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [journalPrefill, setJournalPrefill] = useState<JournalPrefill | null>(null);

  const portfolioKey = useMemo(() => [...portfolioSymbols].sort().join(','), [portfolioSymbols]);
  const watchlistKey = useMemo(() => [...watchlistSymbols].sort().join(','), [watchlistSymbols]);

  // Helper: fetch chart with client cache + in-flight deduplication
  const requestChartCached = useCallback(
    async (sym: string, tf: ObTimeframe, forceRefresh = false): Promise<ObChartResponse | null> => {
      const key = `${sym}:${tf}`;
      const now = Date.now();
      const cached = chartCacheRef.current.get(key);
      if (!forceRefresh && cached && now - cached.ts < 55_000) {
        return cached.data;
      }

      const existing = chartInFlightRef.current.get(key);
      if (!forceRefresh && existing) {
        return existing;
      }

      const job = (async (): Promise<ObChartResponse | null> => {
        const refreshParam = forceRefresh ? '&refresh=1' : '';
        const res = await apiFetch(
          `/api/order-blocks/chart/${encodeURIComponent(sym)}?timeframe=${encodeURIComponent(tf)}${refreshParam}`
        );
        if (!res.ok) {
          throw new Error(await readApiError(res, `Unable to load SMC chart for ${sym}.`));
        }
        const data = (await res.json()) as ObChartResponse;
        chartCacheRef.current.set(key, { data, ts: Date.now() });
        // Bound client cache size cleanly
        if (chartCacheRef.current.size > 60) {
          const oldestKey = chartCacheRef.current.keys().next().value;
          if (oldestKey) chartCacheRef.current.delete(oldestKey);
        }
        return data;
      })();

      chartInFlightRef.current.set(key, job);
      try {
        return await job;
      } finally {
        if (chartInFlightRef.current.get(key) === job) {
          chartInFlightRef.current.delete(key);
        }
      }
    },
    []
  );

  // Hover prefetch (hits server's <5ms pre-warmed chartResponseCache)
  const schedulePrefetch = useCallback(
    (sym: string) => {
      const key = `${sym}:${timeframe}`;
      const cached = chartCacheRef.current.get(key);
      if (cached && Date.now() - cached.ts < 55_000) return;
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current);
      }
      prefetchTimerRef.current = window.setTimeout(() => {
        void requestChartCached(sym, timeframe, false).catch(() => {});
      }, 150);
    },
    [timeframe, requestChartCached]
  );

  useEffect(() => {
    return () => {
      if (prefetchTimerRef.current !== null) {
        window.clearTimeout(prefetchTimerRef.current);
      }
    };
  }, []);

  // Fixed: selectedSymbol intentionally excluded so clicking stocks NEVER triggers a full 86-stock rescan
  const fetchScan = useCallback(
    async (tf: ObTimeframe, forceRefresh = false) => {
      const reqId = ++scanReqIdRef.current;
      setScanLoading(true);
      setScanError(null);
      try {
        const res = await apiFetch('/api/order-blocks/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeframe: tf,
            portfolioSymbols: portfolioKey ? portfolioKey.split(',') : [],
            watchlistSymbols: watchlistKey ? watchlistKey.split(',') : [],
            forceRefresh,
          }),
        });
        if (!res.ok) {
          throw new Error(await readApiError(res, 'Unable to scan NSE F&O Order Blocks.'));
        }
        const data = (await res.json()) as ObScanResponse;
        if (reqId !== scanReqIdRef.current) return;
        setScanData(data);
        if (tf === '15m') {
          onScanDataUpdated?.(data);
        }
        if (data.bullishBoard.length > 0) {
          setSelectedSymbol((prev) => prev || data.bullishBoard[0].symbol);
        }
        // Silently pre-warm top 3 bullish + top 3 bearish charts into browser cache
        const topPrefetch = [
          ...data.bullishBoard.slice(0, 3),
          ...data.bearishBoard.slice(0, 3),
        ].map((c) => c.symbol);
        for (const sym of topPrefetch) {
          void requestChartCached(sym, tf, false).catch(() => {});
        }
      } catch (err) {
        if (reqId !== scanReqIdRef.current) return;
        setScanError(err instanceof Error ? err.message : 'Order Block scanner failed.');
      } finally {
        if (reqId === scanReqIdRef.current) setScanLoading(false);
      }
    },
    [portfolioKey, watchlistKey, requestChartCached, onScanDataUpdated]
  );

  const loadActiveChart = useCallback(
    async (sym: string, tf: ObTimeframe, forceRefresh = false) => {
      const reqId = ++chartReqIdRef.current;
      const cacheKey = `${sym}:${tf}`;
      const cached = chartCacheRef.current.get(cacheKey);
      if (!forceRefresh && cached && Date.now() - cached.ts < 55_000) {
        setChartData(cached.data);
        setChartError(null);
        setChartLoading(false);
        return;
      }
      setChartLoading(true);
      setChartError(null);
      try {
        const data = await requestChartCached(sym, tf, forceRefresh);
        if (reqId !== chartReqIdRef.current) return;
        if (data) setChartData(data);
      } catch (err) {
        if (reqId !== chartReqIdRef.current) return;
        setChartError(err instanceof Error ? err.message : 'Failed to load SMC chart.');
      } finally {
        if (reqId === chartReqIdRef.current) setChartLoading(false);
      }
    },
    [requestChartCached]
  );

  // Persist simple view preferences
  useEffect(() => {
    try {
      window.localStorage.setItem('stoxify_ob_view_mode', scannerViewMode);
    } catch {
      // ignore
    }
  }, [scannerViewMode]);

  useEffect(() => {
    try {
      window.localStorage.setItem('stoxify_ob_show_xray', showXrayMap ? '1' : '0');
    } catch {
      // ignore
    }
  }, [showXrayMap]);

  // Initial & timeframe scan (skip redundant fetch when fresh Home snapshot matches 15m)
  useEffect(() => {
    if (
      hydratedInitialScanRef.current &&
      timeframe === '15m' &&
      initialScanData &&
      Date.now() - Date.parse(initialScanData.computedAt) < 120_000
    ) {
      hydratedInitialScanRef.current = false;
      setScanData(initialScanData);
      setScanLoading(false);
      return;
    }
    hydratedInitialScanRef.current = false;
    void fetchScan(timeframe, false);
  }, [fetchScan, timeframe, initialScanData]);

  // Auto-refresh every 60s when enabled
  useEffect(() => {
    if (!autoRefresh) return;
    const id = setInterval(() => {
      void fetchScan(timeframe, true);
      const activeSym = popupSymbol || (subTab === 'chart' ? selectedSymbol : null);
      if (activeSym) {
        void loadActiveChart(activeSym, timeframe, true);
      }
    }, 60_000);
    return () => clearInterval(id);
  }, [autoRefresh, fetchScan, loadActiveChart, timeframe, subTab, selectedSymbol, popupSymbol]);

  // Load chart whenever full chart tab or contextual popup modal is active
  const activeChartSymbol = popupSymbol || (subTab === 'chart' ? selectedSymbol : null);
  useEffect(() => {
    if (activeChartSymbol) {
      void loadActiveChart(activeChartSymbol, timeframe, false);
    }
  }, [activeChartSymbol, timeframe, loadActiveChart]);

  // Apply filter presets triggered from the Interactive Visual Learn Guide
  useEffect(() => {
    if (!learnFilterPreset) return;
    setSubTab('scanner');
    setPopupSymbol(null);
    setBoardQuickFilter(learnFilterPreset.filter);
    if (learnFilterPreset.filter !== 'all') {
      setShowAdvancedFilters(true);
    }
  }, [learnFilterPreset]);

  // Apply direct focus jumps triggered from Home's Daily Action Feed or Setup Cards
  useEffect(() => {
    if (!focusRequest) return;
    if (focusRequest.subTab) {
      setSubTab(focusRequest.subTab);
      setPopupSymbol(null);
      return;
    }
    if (focusRequest.symbol) {
      setSubTab('scanner');
      setSelectedSymbol(focusRequest.symbol);
      setPopupListSide(focusRequest.side ?? 'ALL');
      setPopupSymbol(focusRequest.symbol);
    }
  }, [focusRequest]);

  // Open instant Order-Block.com style contextual chart popup (keeps terminal context intact)
  const openQuickChartPopup = (
    symbol: string,
    side: 'BULLISH' | 'BEARISH' | 'ALL' = 'ALL'
  ) => {
    setSelectedSymbol(symbol);
    setPopupListSide(side);
    setPopupSymbol(symbol);
  };

  // Jump into full SMC Chart + Position Sizer view
  const openFullChartView = (symbol: string) => {
    setSelectedSymbol(symbol);
    setPopupSymbol(null);
    setSubTab('chart');
  };

  // Filtered candidate universe (applies scope + sector)
  const scopedCandidates = useMemo(() => {
    const all = scanData?.allCandidates ?? [];
    return all.filter((c) => {
      if (universeScope === 'portfolio' && !c.isPortfolioHolding && !c.isWatchlist) {
        return false;
      }
      if (sectorFilter !== 'All' && c.sector !== sectorFilter) {
        return false;
      }
      return true;
    });
  }, [scanData, universeScope, sectorFilter]);

  const availableSectors = useMemo(() => {
    const set = new Set<string>();
    for (const s of scanData?.sectorBreadth ?? []) {
      set.add(s.sector);
    }
    return ['All', ...Array.from(set)];
  }, [scanData]);

  // Market X-Ray grouped sector dots
  const xrayColumns = useMemo(() => {
    const bySector = new Map<string, ObScanCandidate[]>();
    for (const c of scopedCandidates) {
      const arr = bySector.get(c.sector) ?? [];
      arr.push(c);
      bySector.set(c.sector, arr);
    }
    return Array.from(bySector.entries())
      .map(([sector, items]) => {
        const avgMove =
          items.reduce((sum, x) => sum + x.dayChangePct, 0) / Math.max(1, items.length);
        const bullCount = items.filter((x) => x.dayChangePct > 0.15).length;
        const bearCount = items.filter((x) => x.dayChangePct < -0.15).length;
        return {
          sector,
          items: [...items].sort((a, b) => b.dayChangePct - a.dayChangePct),
          avgMove: Number(avgMove.toFixed(2)),
          bullCount,
          bearCount,
        };
      })
      .sort((a, b) => b.avgMove - a.avgMove)
      .slice(0, 10);
  }, [scopedCandidates]);

  const xrayMaxAbsMove = useMemo(() => {
    let maxAbs = 2.5;
    for (const c of scopedCandidates) {
      const m = Math.abs(c.dayChangePct);
      if (m > maxAbs) maxAbs = m;
    }
    return Math.min(8, Math.ceil(maxAbs * 2) / 2);
  }, [scopedCandidates]);

  // Ranking boards filtered & sorted
  const filterAndSortBoard = useCallback(
    (list: ObScanCandidate[], side: 'BULLISH' | 'BEARISH') => {
      const q = boardSearch.trim().toLowerCase();
      const filtered = list.filter((c) => {
        if (universeScope === 'portfolio' && !c.isPortfolioHolding && !c.isWatchlist) return false;
        if (sectorFilter !== 'All' && c.sector !== sectorFilter) return false;
        if (
          q &&
          !c.ticker.toLowerCase().includes(q) &&
          !c.companyName.toLowerCase().includes(q) &&
          !c.sector.toLowerCase().includes(q)
        ) {
          return false;
        }
        if (boardQuickFilter === 'in_zone' && !c.inZoneNow) return false;
        if (
          boardQuickFilter === 'near_zone' &&
          !(c.inZoneNow || (c.distanceToZonePct !== null && c.distanceToZonePct <= 1.5))
        ) {
          return false;
        }
        if (
          boardQuickFilter === 'trap' &&
          c.liquidityTrap !== 'BULL_TRAP_SWEEP' &&
          c.liquidityTrap !== 'BEAR_TRAP_SWEEP'
        ) {
          return false;
        }
        if (boardQuickFilter === 'bos' && c.lastStructureBreak === 'NONE') return false;
        return true;
      });

      return [...filtered].sort((a, b) => {
        if (boardSort === 'move') {
          return side === 'BULLISH'
            ? b.dayChangePct - a.dayChangePct
            : a.dayChangePct - b.dayChangePct;
        }
        if (boardSort === 'distance') {
          const da = a.distanceToZonePct ?? 999;
          const db = b.distanceToZonePct ?? 999;
          return da - db;
        }
        return b.institutionalScore - a.institutionalScore;
      });
    },
    [boardSearch, boardQuickFilter, boardSort, universeScope, sectorFilter]
  );

  const filteredBullBoard = useMemo(
    () => filterAndSortBoard(scanData?.bullishBoard ?? [], 'BULLISH'),
    [scanData, filterAndSortBoard]
  );
  const filteredBearBoard = useMemo(
    () => filterAndSortBoard(scanData?.bearishBoard ?? [], 'BEARISH'),
    [scanData, filterAndSortBoard]
  );

  // Unified Buy/Sell Setup Cards list for the default clean card view
  const unifiedCardCandidates = useMemo(() => {
    const pool =
      cardSideFilter === 'bullish'
        ? filteredBullBoard
        : cardSideFilter === 'bearish'
          ? filteredBearBoard
          : [...filteredBullBoard, ...filteredBearBoard];

    const seen = new Set<string>();
    const deduped = pool.filter((c) => {
      if (seen.has(c.symbol)) return false;
      seen.add(c.symbol);
      return true;
    });

    return deduped.sort((a, b) => {
      if (boardSort === 'move') {
        return Math.abs(b.dayChangePct) - Math.abs(a.dayChangePct);
      }
      if (boardSort === 'distance') {
        return (a.distanceToZonePct ?? 999) - (b.distanceToZonePct ?? 999);
      }
      // Prioritize in-zone / ready setups slightly when scores are close
      const scoreA = a.institutionalScore + (a.inZoneNow ? 5 : 0);
      const scoreB = b.institutionalScore + (b.inZoneNow ? 5 : 0);
      return scoreB - scoreA;
    });
  }, [cardSideFilter, filteredBullBoard, filteredBearBoard, boardSort]);

  const savedSymbolSet = useMemo(
    () => new Set(savedSetups.map((s) => s.symbol.toUpperCase())),
    [savedSetups]
  );

  const activeAdvancedFilterCount =
    (boardQuickFilter !== 'all' ? 1 : 0) +
    (sectorFilter !== 'All' ? 1 : 0) +
    (boardSort !== 'score' ? 1 : 0);

  // Beginner Mode: Top 3 clearest setups + plain-English story & 5-point pre-trade checklist
  const topBeginnerPicks = useMemo(
    () => pickTopBeginnerSetups(scopedCandidates),
    [scopedCandidates]
  );

  const activeTradeStory = useMemo(
    () => (chartData ? buildObTradeStory(chartData) : null),
    [chartData]
  );

  const activeChecklist = useMemo(
    () => (chartData ? evaluateObSetupChecklist(chartData) : null),
    [chartData]
  );

  // Ordered sequence for rapid Prev/Next keyboard navigation inside popup chart
  const popupNavSequence = useMemo(() => {
    if (popupListSide === 'BULLISH') return filteredBullBoard.map((c) => c.symbol);
    if (popupListSide === 'BEARISH') return filteredBearBoard.map((c) => c.symbol);
    return scopedCandidates.map((c) => c.symbol);
  }, [popupListSide, filteredBullBoard, filteredBearBoard, scopedCandidates]);

  const stepPopupSymbol = useCallback(
    (delta: number) => {
      if (!popupSymbol || popupNavSequence.length <= 1) return;
      const idx = popupNavSequence.indexOf(popupSymbol);
      if (idx === -1) return;
      const nextIdx = (idx + delta + popupNavSequence.length) % popupNavSequence.length;
      const nextSym = popupNavSequence[nextIdx];
      setPopupSymbol(nextSym);
      setSelectedSymbol(nextSym);
    },
    [popupSymbol, popupNavSequence]
  );

  // Keyboard shortcuts when quick chart popup is open: Esc, Left, Right
  useEffect(() => {
    if (!popupSymbol) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPopupSymbol(null);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepPopupSymbol(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepPopupSymbol(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [popupSymbol, stepPopupSymbol]);

  // Quick live LTP lookup for saved setups
  const candidateLtpMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of scanData?.allCandidates ?? []) {
      m.set(c.symbol, c.ltp);
    }
    for (const [sym, q] of Object.entries(quotes)) {
      if (q && q.price > 0 && !m.has(sym)) {
        m.set(sym, q.price);
      }
    }
    return m;
  }, [scanData, quotes]);

  // Actions
  const handleBookmarkCandidate = async (item: BookmarkCandidateInput) => {
    const tp = item.tradePlan;
    const ob = item.activeOrderBlock;
    if (!tp && !ob) {
      onNotify(`No active Order Block zone found for ${item.ticker} on ${timeframe}.`, 'error');
      return;
    }
    const key = `bm_${item.symbol}`;
    setBusyActionKey(key);
    try {
      const bias: 'BULLISH' | 'BEARISH' =
        tp?.direction === 'SHORT' || ob?.type === 'BEARISH' || item.bias === 'BEARISH'
          ? 'BEARISH'
          : 'BULLISH';
      const zLow = ob?.low ?? tp?.entryLow ?? 1;
      const zHigh = ob?.high ?? tp?.entryHigh ?? zLow;
      const entry = tp?.entryMid ?? ob?.midpoint ?? zLow;
      const stop = tp?.stopLoss ?? (bias === 'BULLISH' ? zLow * 0.98 : zHigh * 1.02);
      const target = tp?.target1 ?? (bias === 'BULLISH' ? entry * 1.04 : entry * 0.96);
      await onSaveSetup({
        symbol: item.symbol,
        ticker: item.ticker,
        companyName: item.companyName,
        sector: item.sector,
        timeframe,
        bias,
        zoneLow: zLow,
        zoneHigh: zHigh,
        entryPrice: entry,
        stopLoss: stop,
        targetPrice: target,
        riskReward: tp?.riskReward1 ?? 2.0,
        setupTag: tp?.basisLabel || `${bias === 'BULLISH' ? 'Bullish' : 'Bearish'} Order Block`,
        notes:
          item.liquidityTrapLabel && item.liquidityTrapLabel !== 'No active trap'
            ? item.liquidityTrapLabel
            : '',
      });
    } finally {
      setBusyActionKey(null);
    }
  };

  const openJournalModalFromSetup = (prefill?: JournalPrefill) => {
    setJournalPrefill(prefill ?? null);
    setJournalModalOpen(true);
  };

  // Breadth ratio for the unified Order-Block.com top flow bar
  const breadthSplit = useMemo(() => {
    const adv = scanData?.advancingCount ?? 0;
    const dec = scanData?.decliningCount ?? 0;
    const flat = scanData?.neutralCount ?? 0;
    const total = Math.max(1, adv + dec + flat);
    return {
      advPct: (adv / total) * 100,
      flatPct: (flat / total) * 100,
      decPct: (dec / total) * 100,
    };
  }, [scanData]);

  const isDarkSurface = chartSurface === 'dark';

  return (
    <div className="space-y-4">
      <OrderBlockHeaderAndBreadth
        subTab={subTab}
        onSetSubTab={setSubTab}
        selectedSymbol={selectedSymbol}
        savedSetupsCount={savedSetups.length}
        journalEntriesCount={journalEntries.length}
        timeframe={timeframe}
        onSetTimeframe={setTimeframe}
        universeScope={universeScope}
        onSetUniverseScope={setUniverseScope}
        autoRefresh={autoRefresh}
        onToggleAutoRefresh={() => setAutoRefresh((v) => !v)}
        scanLoading={scanLoading}
        onManualScan={() => {
          void fetchScan(timeframe, true);
          if (activeChartSymbol) {
            void loadActiveChart(activeChartSymbol, timeframe, true);
          }
        }}
        scanData={scanData}
        scanError={scanError}
        onRetryScan={() => void fetchScan(timeframe, true)}
        breadthSplit={breadthSplit}
        showBreadthDetails={showBreadthDetails}
        onToggleBreadthDetails={() => setShowBreadthDetails((prev) => !prev)}
        isBeginner={isBeginner}
        isGuestMode={isGuestMode}
      />

      {/* TAB 1: SIMPLE BUY/SELL SETUP CARDS (DEFAULT) + OPTIONAL X-RAY MAP & FULL TABLES */}
      {subTab === 'scanner' && (
        <OrderBlockScannerTab
          scannerViewMode={scannerViewMode}
          onSetScannerViewMode={setScannerViewMode}
          cardSideFilter={cardSideFilter}
          onSetCardSideFilter={setCardSideFilter}
          visibleCardCount={visibleCardCount}
          onResetVisibleCardCount={() => setVisibleCardCount(12)}
          onShowMoreCards={() => setVisibleCardCount((n) => n + 12)}
          boardSearch={boardSearch}
          onSetBoardSearch={setBoardSearch}
          showAdvancedFilters={showAdvancedFilters}
          onToggleAdvancedFilters={() => setShowAdvancedFilters((v) => !v)}
          activeAdvancedFilterCount={activeAdvancedFilterCount}
          boardQuickFilter={boardQuickFilter}
          onSetBoardQuickFilter={setBoardQuickFilter}
          sectorFilter={sectorFilter}
          onSetSectorFilter={setSectorFilter}
          availableSectors={availableSectors}
          boardSort={boardSort}
          onSetBoardSort={setBoardSort}
          onResetAdvancedFilters={() => {
            setBoardQuickFilter('all');
            setSectorFilter('All');
            setBoardSort('score');
          }}
          onResetAllFilters={() => {
            setCardSideFilter('all');
            setBoardSearch('');
            setBoardQuickFilter('all');
            setSectorFilter('All');
            setUniverseScope('all');
          }}
          onResetScopeAndSector={() => {
            setUniverseScope('all');
            setSectorFilter('All');
          }}
          showXrayMap={showXrayMap}
          onToggleXrayMap={() => setShowXrayMap((v) => !v)}
          xrayColumns={xrayColumns}
          xrayMaxAbsMove={xrayMaxAbsMove}
          hoveredDot={hoveredDot}
          onSetHoveredDot={setHoveredDot}
          isDarkSurface={isDarkSurface}
          onToggleSurface={() => setChartSurface((s) => (s === 'dark' ? 'light' : 'dark'))}
          scanLoading={scanLoading}
          hasScanData={Boolean(scanData)}
          filteredBullBoard={filteredBullBoard}
          filteredBearBoard={filteredBearBoard}
          unifiedCardCandidates={unifiedCardCandidates}
          topBeginnerPicksCount={topBeginnerPicks.length}
          savedSymbolSet={savedSymbolSet}
          busyActionKey={busyActionKey}
          isBeginner={isBeginner}
          openLearnGuide={openLearnGuide}
          onSchedulePrefetch={schedulePrefetch}
          onOpenQuickChartPopup={openQuickChartPopup}
          onBookmarkCandidate={handleBookmarkCandidate}
        />
      )}

      {/* TAB 2: FULL INTERACTIVE SMC CANDLESTICK CHART & INSTITUTIONAL TRADE PLANNER */}
      {subTab === 'chart' && (
        <OrderBlockChartTab
          selectedSymbol={selectedSymbol}
          onSelectSymbol={setSelectedSymbol}
          allCandidates={scanData?.allCandidates ?? []}
          timeframe={timeframe}
          chartData={chartData}
          chartLoading={chartLoading}
          chartError={chartError}
          onRetryChart={() => void loadActiveChart(selectedSymbol, timeframe, true)}
          visibleBars={visibleBars}
          onSetVisibleBars={setVisibleBars}
          layers={layers}
          onSetLayers={setLayers}
          chartSurface={chartSurface}
          isBeginner={isBeginner}
          openLearnGuide={openLearnGuide}
          activeTradeStory={activeTradeStory}
          activeChecklist={activeChecklist}
          busyActionKey={busyActionKey}
          onSetBusyActionKey={setBusyActionKey}
          onBookmarkCandidate={handleBookmarkCandidate}
          onOpenJournalModal={openJournalModalFromSetup}
          onSendToPaperAlgo={onSendToPaperAlgo}
          onOpenLiveChart={onOpenLiveChart}
          onAddToWatchlist={onAddToWatchlist}
        />
      )}

      {/* TAB 3: SAVED BOOKMARKED SETUPS WATCHBOOK */}
      {subTab === 'setups' && (
        <OrderBlockSetupsTab
          savedSetups={savedSetups}
          candidateLtpMap={candidateLtpMap}
          onBrowseScanner={() => setSubTab('scanner')}
          onUpdateSetup={onUpdateSetup}
          onDeleteSetup={onDeleteSetup}
          onInspectSetupChart={(sym, tf) => {
            setTimeframe(tf);
            openFullChartView(sym);
          }}
          onOpenJournalModal={openJournalModalFromSetup}
        />
      )}

      {/* TAB 4: SMC TRADE JOURNAL + INTEGRATED MONTHLY P&L CALENDAR */}
      {subTab === 'journal' && (
        <OrderBlockJournalTab
          journalEntries={journalEntries}
          onOpenJournalModal={openJournalModalFromSetup}
          onDeleteJournalEntry={onDeleteJournalEntry}
          onNotify={onNotify}
        />
      )}

      {/* ORDER-BLOCK.COM SIGNATURE: INSTANT CONTEXTUAL POPUP CHART MODAL */}
      {popupSymbol && (
        <OrderBlockQuickPopupModal
          popupSymbol={popupSymbol}
          timeframe={timeframe}
          chartData={chartData}
          chartLoading={chartLoading}
          visibleBars={visibleBars}
          layers={layers}
          onSetLayers={setLayers}
          chartSurface={chartSurface}
          isBeginner={isBeginner}
          openLearnGuide={openLearnGuide}
          activeTradeStory={activeTradeStory}
          activeChecklist={activeChecklist}
          busyActionKey={busyActionKey}
          onSetBusyActionKey={setBusyActionKey}
          onStepSymbol={stepPopupSymbol}
          onOpenFullChart={openFullChartView}
          onClose={() => setPopupSymbol(null)}
          onBookmarkCandidate={handleBookmarkCandidate}
          onSendToPaperAlgo={onSendToPaperAlgo}
          onOpenLiveChart={onOpenLiveChart}
          onAddToWatchlist={onAddToWatchlist}
        />
      )}

      {/* Log / Edit SMC Trade Journal Modal */}
      <OrderBlockJournalModal
        isOpen={journalModalOpen}
        prefill={journalPrefill}
        defaultSymbol={selectedSymbol}
        defaultCompanyName={chartData?.companyName || 'NSE Equity'}
        defaultLtp={chartData?.ltp ?? null}
        defaultTimeframe={timeframe}
        onClose={() => setJournalModalOpen(false)}
        onSaveJournalEntry={onSaveJournalEntry}
        onNotify={onNotify}
      />
    </div>
  );
}
