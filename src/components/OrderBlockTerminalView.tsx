import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Bookmark,
  BookOpen,
  Bot,
  Calendar,
  CandlestickChart,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eye,
  FileSpreadsheet,
  Layers,
  LayoutGrid,
  Loader2,
  Maximize2,
  Moon,
  Plus,
  Radar,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Table2,
  Trash2,
  X,
} from 'lucide-react';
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
import { formatINR, formatPercent } from '../utils/portfolioAnalytics';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import {
  buildObTradeStory,
  evaluateObSetupChecklist,
  pickTopBeginnerSetups,
  plainStructureLabel,
} from '../utils/beginnerIntelligence';
import { TermExplainer } from './TermExplainer';
import { PreTradeValidityChecklist } from './PreTradeValidityChecklist';
import { BuySellSetupCard } from './BuySellSetupCard';
import { OrderBlockChartCanvas, type SmcLayerVisibility } from './OrderBlockChartCanvas';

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

type TerminalSubTab = 'scanner' | 'chart' | 'setups' | 'journal';
type BoardQuickFilter = 'all' | 'in_zone' | 'near_zone' | 'trap' | 'bos';
type BoardSortKey = 'score' | 'move' | 'distance';

interface JournalFormState {
  id?: string;
  symbol: string;
  ticker: string;
  companyName: string;
  direction: 'LONG' | 'SHORT';
  timeframe: ObTimeframe;
  setupType: ObJournalSetupType;
  entryPrice: string;
  stopLoss: string;
  targetPrice: string;
  exitPrice: string;
  quantity: string;
  status: 'OPEN' | 'CLOSED';
  entryDate: string;
  exitDate: string;
  thesis: string;
  lesson: string;
}

const TIMEFRAMES: Array<{ key: ObTimeframe; label: string }> = [
  { key: '5m', label: '5m' },
  { key: '15m', label: '15m' },
  { key: '1h', label: '1H' },
  { key: '1d', label: 'Daily' },
];

const SETUP_TYPE_LABELS: Record<ObJournalSetupType, string> = {
  BULLISH_OB: 'Bullish OB Retest',
  BEARISH_OB: 'Bearish OB Retest',
  LIQUIDITY_SWEEP: 'Liquidity Sweep Reversal',
  FVG_BOS: 'FVG Fill + BOS',
};

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function computePnlAndR(
  direction: 'LONG' | 'SHORT',
  entry: number,
  stop: number,
  exit: number | null,
  qty: number
): { realizedPnl: number; rMultiple: number } {
  if (exit === null || !Number.isFinite(exit) || exit <= 0 || !Number.isFinite(entry) || entry <= 0) {
    return { realizedPnl: 0, rMultiple: 0 };
  }
  const diff = direction === 'LONG' ? exit - entry : entry - exit;
  const realizedPnl = Number((diff * Math.max(1, qty)).toFixed(2));
  const riskPerShare = Math.abs(entry - stop);
  const rMultiple = riskPerShare > 0.001 ? Number((diff / riskPerShare).toFixed(2)) : 0;
  return { realizedPnl, rMultiple };
}

function formatCompactInr(val: number): string {
  const abs = Math.abs(val);
  const sign = val >= 0 ? '+' : '-';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${Math.round(abs)}`;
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

  // Position sizer inputs
  const [capitalInput, setCapitalInput] = useState('100000');
  const [riskPctInput, setRiskPctInput] = useState('1.0');
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);

  // Journal filters, Monthly P&L Calendar & modal
  const [journalStatusFilter, setJournalStatusFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [journalSetupFilter, setJournalSetupFilter] = useState<'ALL' | ObJournalSetupType>('ALL');
  const [journalSearch, setJournalSearch] = useState('');
  const [selectedCalendarDate, setSelectedCalendarDate] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [journalForm, setJournalForm] = useState<JournalFormState>({
    symbol: 'RELIANCE.NS',
    ticker: 'RELIANCE',
    companyName: 'Reliance Industries Ltd',
    direction: 'LONG',
    timeframe: '15m',
    setupType: 'BULLISH_OB',
    entryPrice: '',
    stopLoss: '',
    targetPrice: '',
    exitPrice: '',
    quantity: '10',
    status: 'OPEN',
    entryDate: todayIso(),
    exitDate: '',
    thesis: '',
    lesson: '',
  });
  const [journalSaving, setJournalSaving] = useState(false);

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
        const res = await fetch(
          `/api/order-blocks/chart/${encodeURIComponent(sym)}?timeframe=${encodeURIComponent(tf)}${refreshParam}`
        );
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || `Unable to load SMC chart for ${sym}.`);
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
        const res = await fetch('/api/order-blocks/scan', {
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
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(body.error || 'Unable to scan NSE F&O Order Blocks.');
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

  // Position sizer calculation for active chart trade plan
  const positionSizing = useMemo(() => {
    const tp = chartData?.tradePlan;
    const cap = Math.max(1000, Number(capitalInput) || 100000);
    const rPct = Math.max(0.1, Math.min(10, Number(riskPctInput) || 1));
    if (!tp) return null;
    const riskRupees = (cap * rPct) / 100;
    const riskPerShare = Math.max(0.05, Math.abs(tp.entryMid - tp.stopLoss));
    const maxQtyByRisk = Math.floor(riskRupees / riskPerShare);
    const maxQtyByCap = Math.floor(cap / Math.max(1, tp.entryMid));
    const qty = Math.max(1, Math.min(maxQtyByRisk, maxQtyByCap));
    const capitalUsed = qty * tp.entryMid;
    const actualRisk = qty * riskPerShare;
    const profitT1 = qty * Math.abs(tp.target1 - tp.entryMid);
    const profitT2 = qty * Math.abs(tp.target2 - tp.entryMid);
    return { qty, capitalUsed, actualRisk, profitT1, profitT2 };
  }, [chartData, capitalInput, riskPctInput]);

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

  // Journal stats
  const journalStats = useMemo(() => {
    const closed = journalEntries.filter((e) => e.status === 'CLOSED');
    const open = journalEntries.filter((e) => e.status === 'OPEN');
    const wins = closed.filter((e) => e.realizedPnl > 0);
    const losses = closed.filter((e) => e.realizedPnl < 0);
    const grossProfit = wins.reduce((s, e) => s + e.realizedPnl, 0);
    const grossLoss = Math.abs(losses.reduce((s, e) => s + e.realizedPnl, 0));
    const netPnl = closed.reduce((s, e) => s + e.realizedPnl, 0);
    const avgR =
      closed.length > 0 ? closed.reduce((s, e) => s + e.rMultiple, 0) / closed.length : 0;
    const winRate = closed.length > 0 ? (wins.length / closed.length) * 100 : null;
    const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 99 : null;

    const bySetup = new Map<ObJournalSetupType, { count: number; wins: number; totalR: number }>();
    for (const e of closed) {
      const cur = bySetup.get(e.setupType) ?? { count: 0, wins: 0, totalR: 0 };
      cur.count += 1;
      if (e.realizedPnl > 0) cur.wins += 1;
      cur.totalR += e.rMultiple;
      bySetup.set(e.setupType, cur);
    }
    let bestSetup: { type: ObJournalSetupType; avgR: number; winRate: number; count: number } | null =
      null;
    for (const [type, stats] of bySetup.entries()) {
      const ar = stats.totalR / stats.count;
      const wr = (stats.wins / stats.count) * 100;
      if (!bestSetup || ar > bestSetup.avgR) {
        bestSetup = { type, avgR: ar, winRate: wr, count: stats.count };
      }
    }

    return {
      total: journalEntries.length,
      openCount: open.length,
      closedCount: closed.length,
      winRate,
      avgR,
      netPnl,
      profitFactor,
      bestSetup,
    };
  }, [journalEntries]);

  // Order-Block.com style Monthly P&L Calendar aggregation
  const calendarGrid = useMemo(() => {
    const { year, month } = calendarMonth;
    const dailyMap = new Map<
      string,
      { pnl: number; count: number; closedCount: number; totalR: number }
    >();
    let monthPnl = 0;
    let monthTrades = 0;

    for (const e of journalEntries) {
      const key = e.status === 'CLOSED' && e.exitDate ? e.exitDate : e.entryDate;
      if (!key || key.length < 10) continue;
      const cur = dailyMap.get(key) ?? { pnl: 0, count: 0, closedCount: 0, totalR: 0 };
      cur.count += 1;
      if (e.status === 'CLOSED') {
        cur.closedCount += 1;
        cur.pnl += e.realizedPnl;
        cur.totalR += e.rMultiple;
      }
      dailyMap.set(key, cur);

      const [ey, em] = key.split('-').map(Number);
      if (ey === year && em - 1 === month) {
        monthTrades += 1;
        if (e.status === 'CLOSED') monthPnl += e.realizedPnl;
      }
    }

    const firstDay = new Date(year, month, 1);
    const startWeekday = (firstDay.getDay() + 6) % 7; // Mon = 0 .. Sun = 6
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const cells: Array<{
      iso: string | null;
      dayNum: number | null;
      pnl: number;
      count: number;
      closedCount: number;
      totalR: number;
    }> = [];

    for (let i = 0; i < startWeekday; i++) {
      cells.push({ iso: null, dayNum: null, pnl: 0, count: 0, closedCount: 0, totalR: 0 });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const stats = dailyMap.get(iso);
      cells.push({
        iso,
        dayNum: d,
        pnl: stats?.pnl ?? 0,
        count: stats?.count ?? 0,
        closedCount: stats?.closedCount ?? 0,
        totalR: stats?.totalR ?? 0,
      });
    }
    while (cells.length % 7 !== 0) {
      cells.push({ iso: null, dayNum: null, pnl: 0, count: 0, closedCount: 0, totalR: 0 });
    }

    return { cells, monthPnl, monthTrades };
  }, [calendarMonth, journalEntries]);

  const filteredJournal = useMemo(() => {
    const q = journalSearch.trim().toLowerCase();
    return journalEntries.filter((e) => {
      if (journalStatusFilter !== 'ALL' && e.status !== journalStatusFilter) return false;
      if (journalSetupFilter !== 'ALL' && e.setupType !== journalSetupFilter) return false;
      if (selectedCalendarDate) {
        const entryDay = e.status === 'CLOSED' && e.exitDate ? e.exitDate : e.entryDate;
        if (entryDay !== selectedCalendarDate && e.entryDate !== selectedCalendarDate) return false;
      }
      if (
        q &&
        !e.ticker.toLowerCase().includes(q) &&
        !e.companyName.toLowerCase().includes(q) &&
        !e.thesis.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [journalEntries, journalStatusFilter, journalSetupFilter, journalSearch, selectedCalendarDate]);

  // Actions
  const handleBookmarkCandidate = async (item: {
    symbol: string;
    ticker: string;
    companyName: string;
    sector: string;
    bias: 'BULLISH' | 'BEARISH' | 'NEUTRAL';
    activeOrderBlock?: {
      low: number;
      high: number;
      midpoint: number;
      type: 'BULLISH' | 'BEARISH';
    } | null;
    tradePlan?: ObChartResponse['tradePlan'];
    liquidityTrapLabel?: string;
  }) => {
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

  const openJournalModalFromSetup = (prefill?: {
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
    exitPrice?: number | null;
    quantity?: number;
    status?: 'OPEN' | 'CLOSED';
    entryDate?: string;
    exitDate?: string;
    thesis?: string;
    lesson?: string;
  }) => {
    if (prefill) {
      setJournalForm({
        id: prefill.id,
        symbol: prefill.symbol,
        ticker: prefill.ticker,
        companyName: prefill.companyName,
        direction: prefill.direction,
        timeframe: prefill.timeframe,
        setupType: prefill.setupType,
        entryPrice: String(prefill.entryPrice),
        stopLoss: String(prefill.stopLoss),
        targetPrice: String(prefill.targetPrice),
        exitPrice: prefill.exitPrice ? String(prefill.exitPrice) : '',
        quantity: String(prefill.quantity ?? positionSizing?.qty ?? 10),
        status: prefill.status ?? 'OPEN',
        entryDate: prefill.entryDate || todayIso(),
        exitDate: prefill.exitDate || '',
        thesis: prefill.thesis || '',
        lesson: prefill.lesson || '',
      });
    } else {
      setJournalForm({
        symbol: selectedSymbol || 'RELIANCE.NS',
        ticker: (selectedSymbol || 'RELIANCE.NS').replace(/\.(NS|BO)$/, ''),
        companyName: chartData?.companyName || 'NSE Equity',
        direction: 'LONG',
        timeframe,
        setupType: 'BULLISH_OB',
        entryPrice: chartData ? String(chartData.ltp) : '',
        stopLoss: chartData ? String(Number((chartData.ltp * 0.985).toFixed(2))) : '',
        targetPrice: chartData ? String(Number((chartData.ltp * 1.03).toFixed(2))) : '',
        exitPrice: '',
        quantity: '10',
        status: 'OPEN',
        entryDate: todayIso(),
        exitDate: '',
        thesis: '',
        lesson: '',
      });
    }
    setJournalModalOpen(true);
  };

  const handleSubmitJournalForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const entry = Number(journalForm.entryPrice);
    const stop = Number(journalForm.stopLoss);
    const target = Number(journalForm.targetPrice);
    const qty = Math.max(1, Number(journalForm.quantity) || 1);
    const exitVal = journalForm.exitPrice.trim() ? Number(journalForm.exitPrice) : null;

    if (!journalForm.symbol.trim() || !Number.isFinite(entry) || entry <= 0) {
      onNotify('Enter a valid symbol and positive entry price.', 'error');
      return;
    }
    if (!Number.isFinite(stop) || stop <= 0 || !Number.isFinite(target) || target <= 0) {
      onNotify('Stop-loss and target prices must be positive numbers.', 'error');
      return;
    }
    if (journalForm.status === 'CLOSED' && (!exitVal || exitVal <= 0)) {
      onNotify('Enter a valid exit price to mark the trade as CLOSED.', 'error');
      return;
    }

    const finalExit = journalForm.status === 'CLOSED' ? exitVal : null;
    const { realizedPnl, rMultiple } = computePnlAndR(
      journalForm.direction,
      entry,
      stop,
      finalExit,
      qty
    );

    const cleanSym = journalForm.symbol.trim().toUpperCase().includes('.')
      ? journalForm.symbol.trim().toUpperCase()
      : `${journalForm.symbol.trim().toUpperCase()}.NS`;

    setJournalSaving(true);
    try {
      await onSaveJournalEntry({
        id: journalForm.id,
        symbol: cleanSym,
        ticker: journalForm.ticker.trim().toUpperCase() || cleanSym.replace(/\.(NS|BO)$/, ''),
        companyName: journalForm.companyName.trim() || cleanSym.replace(/\.(NS|BO)$/, ''),
        direction: journalForm.direction,
        timeframe: journalForm.timeframe,
        setupType: journalForm.setupType,
        entryPrice: entry,
        stopLoss: stop,
        targetPrice: target,
        exitPrice: finalExit,
        quantity: qty,
        status: journalForm.status,
        realizedPnl,
        rMultiple,
        entryDate: journalForm.entryDate || todayIso(),
        exitDate: journalForm.status === 'CLOSED' ? journalForm.exitDate || todayIso() : '',
        thesis: journalForm.thesis.trim(),
        lesson: journalForm.lesson.trim(),
      });
      setJournalModalOpen(false);
    } finally {
      setJournalSaving(false);
    }
  };

  const handleExportJournalCsv = () => {
    if (journalEntries.length === 0) return;
    const headers = [
      'Entry Date',
      'Exit Date',
      'Ticker',
      'Direction',
      'Timeframe',
      'Setup Type',
      'Status',
      'Entry',
      'Stop Loss',
      'Target',
      'Exit',
      'Qty',
      'Realized PnL (INR)',
      'R-Multiple',
      'Thesis',
      'Lesson',
    ];
    const rows = journalEntries.map((j) => [
      j.entryDate,
      j.exitDate || '',
      j.ticker,
      j.direction,
      j.timeframe,
      SETUP_TYPE_LABELS[j.setupType],
      j.status,
      j.entryPrice,
      j.stopLoss,
      j.targetPrice,
      j.exitPrice ?? '',
      j.quantity,
      j.realizedPnl,
      j.rMultiple,
      `"${(j.thesis || '').replace(/"/g, '""')}"`,
      `"${(j.lesson || '').replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `stoxify_smc_journal_${todayIso()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify('SMC Trade Journal exported to CSV.');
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

  const renderRankingBoard = (
    title: string,
    side: 'BULLISH' | 'BEARISH',
    rows: ObScanCandidate[]
  ) => {
    const isBull = side === 'BULLISH';
    return (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isBull ? (
              <ArrowUpRight className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <ArrowDownRight className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <h3 className="text-sm font-semibold text-slate-900 truncate">{title}</h3>
          </div>
          <span className="text-xs font-mono-tabular text-slate-500 shrink-0">
            {rows.length} ranked
          </span>
        </div>

        <div className="overflow-x-auto max-h-[470px] overflow-y-auto">
          {rows.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs text-slate-500">
              No {isBull ? 'bullish' : 'bearish'} Order Block setups match your active filters.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="bg-slate-50/90 border-b border-slate-200 sticky top-0 z-10">
                <tr className="text-[11px] font-medium text-slate-500">
                  <th className="py-2 pl-4 pr-2">
                    {isBeginner ? 'Stock & Trend' : 'Stock & Structure'}
                  </th>
                  <th className="py-2 px-2 text-right">
                    {isBeginner ? 'Price / Today' : 'LTP / Move'}
                  </th>
                  <th className="py-2 px-2 text-right">
                    <TermExplainer
                      term="ob_score"
                      customProLabel="Quality"
                      align="right"
                    />
                  </th>
                  <th className="py-2 px-2 text-right">
                    <TermExplainer
                      term="ob_zone"
                      customBeginnerLabel="Action Zone"
                      customProLabel="Active OB Zone"
                      align="right"
                    />
                  </th>
                  <th className="py-2 pl-2 pr-4 text-right">Quick</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {rows.slice(0, 35).map((row) => {
                  const ob = row.activeOrderBlock;
                  const hasTrap =
                    row.liquidityTrap === 'BULL_TRAP_SWEEP' ||
                    row.liquidityTrap === 'BEAR_TRAP_SWEEP';
                  return (
                    <tr
                      key={row.symbol}
                      onMouseEnter={() => schedulePrefetch(row.symbol)}
                      onClick={() => openQuickChartPopup(row.symbol, side)}
                      className="hover:bg-slate-50/90 cursor-pointer transition-colors"
                    >
                      <td className="py-2 pl-4 pr-2 align-middle">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{row.ticker}</span>
                          {row.isPortfolioHolding && (
                            <span className="text-[10px] font-medium text-blue-700">· Held</span>
                          )}
                          {hasTrap && (
                            <span className="text-[10px] font-medium text-amber-700">
                              · {isBeginner ? 'Fakeout' : 'Trap'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[175px]">
                          {row.sector} · {plainStructureLabel(row.lastStructureBreak, isBeginner)}
                        </div>
                      </td>

                      <td className="py-2 px-2 text-right font-mono-tabular align-middle whitespace-nowrap">
                        <div className="font-medium text-slate-900">₹{row.ltp.toFixed(1)}</div>
                        <div
                          className={`text-[11px] font-medium ${
                            row.dayChangePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {formatPercent(row.dayChangePct)}
                        </div>
                      </td>

                      <td className="py-2 px-2 text-right font-mono-tabular align-middle whitespace-nowrap">
                        <div
                          className={`font-semibold ${
                            row.institutionalScore >= 75
                              ? isBull
                                ? 'text-emerald-700'
                                : 'text-rose-700'
                              : 'text-slate-800'
                          }`}
                        >
                          {row.institutionalScore}
                        </div>
                        {/* Subtle quality bar */}
                        <div className="w-12 h-1 bg-slate-100 rounded-full overflow-hidden ml-auto mt-1">
                          <div
                            className={`h-full ${isBull ? 'bg-emerald-500' : 'bg-rose-500'}`}
                            style={{ width: `${Math.min(100, row.institutionalScore)}%` }}
                          />
                        </div>
                      </td>

                      <td className="py-2 px-2 text-right font-mono-tabular align-middle whitespace-nowrap">
                        {ob ? (
                          <>
                            <div className="text-slate-900">
                              {ob.low.toFixed(1)}–{ob.high.toFixed(1)}
                            </div>
                            <div
                              className={`text-[10px] font-medium ${
                                row.inZoneNow
                                  ? 'text-blue-700 font-semibold'
                                  : row.distanceToZonePct !== null && row.distanceToZonePct <= 1.5
                                    ? 'text-emerald-700'
                                    : 'text-slate-500'
                              }`}
                            >
                              {row.inZoneNow
                                ? 'In Zone Now'
                                : row.distanceToZonePct !== null
                                  ? `${row.distanceToZonePct.toFixed(2)}% away`
                                  : ob.status}
                            </div>
                          </>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>

                      <td
                        className="py-2 pl-2 pr-4 text-right align-middle whitespace-nowrap"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-0.5">
                          <button
                            type="button"
                            title="Quick SMC Chart Popup"
                            onClick={() => openQuickChartPopup(row.symbol, side)}
                            className="p-1.5 text-slate-500 hover:text-blue-700 hover:bg-blue-50 rounded-md transition-colors"
                          >
                            <CandlestickChart className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Bookmark Order Block Setup"
                            disabled={busyActionKey === `bm_${row.symbol}`}
                            onClick={() => void handleBookmarkCandidate(row)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors disabled:opacity-40"
                          >
                            <Bookmark className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Streamlined Command Bar */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Left: Workspace Sub-Navigation */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
          <button
            type="button"
            onClick={() => setSubTab('scanner')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'scanner'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Setups
          </button>
          <button
            type="button"
            onClick={() => setSubTab('chart')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'chart'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Chart ({selectedSymbol.replace(/\.(NS|BO)$/, '')})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('setups')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'setups'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Watchbook ({savedSetups.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('journal')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'journal'
                ? 'bg-white text-slate-900 shadow-xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Journal ({journalEntries.length})
          </button>
        </div>

        {/* Right: Focused Timeframe, Scope & Scan Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf.key}
                type="button"
                onClick={() => setTimeframe(tf.key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeframe === tf.key
                    ? 'bg-white text-slate-900 shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tf.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setUniverseScope('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                universeScope === 'all'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All F&amp;O
            </button>
            <button
              type="button"
              onClick={() => setUniverseScope('portfolio')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                universeScope === 'portfolio'
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              My Stocks
            </button>
          </div>

          <button
            type="button"
            onClick={() => setAutoRefresh((v) => !v)}
            title="Auto-refresh every 60 seconds"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              autoRefresh
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${autoRefresh ? 'animate-spin' : ''}`} />
            {autoRefresh ? 'Auto On' : 'Auto'}
          </button>

          <button
            type="button"
            disabled={scanLoading}
            onClick={() => {
              void fetchScan(timeframe, true);
              if (activeChartSymbol) {
                void loadActiveChart(activeChartSymbol, timeframe, true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {scanLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            Scan
          </button>
        </div>
      </div>

      {/* Compact 1-Row Market Breadth Summary Bar — Expands Full Institutional Breakdown on Click */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
            <span className="text-xs font-semibold text-slate-900 whitespace-nowrap">
              {scanData
                ? scanData.marketBias === 'BULLISH'
                  ? isBeginner
                    ? 'Buyers in Control'
                    : 'Bullish Breadth'
                  : scanData.marketBias === 'BEARISH'
                    ? isBeginner
                      ? 'Sellers in Control'
                      : 'Bearish Breadth'
                    : 'Balanced Tape'
                : 'Scanning NSE F&O...'}
            </span>
            <div className="hidden sm:flex items-center gap-2">
              <div className="w-20 h-1.5 bg-slate-100 rounded-sm overflow-hidden flex">
                <div
                  className="bg-emerald-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.advPct}%` }}
                />
                <div
                  className="bg-slate-300 transition-all duration-300"
                  style={{ width: `${breadthSplit.flatPct}%` }}
                />
                <div
                  className="bg-rose-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.decPct}%` }}
                />
              </div>
              <span className="text-[11px] font-mono-tabular text-slate-500 whitespace-nowrap">
                <span className="text-emerald-700 font-medium">
                  {scanData?.advancingCount ?? 0}↑
                </span>{' '}
                /{' '}
                <span className="text-rose-700 font-medium">
                  {scanData?.decliningCount ?? 0}↓
                </span>
              </span>
            </div>
            <span className="text-slate-200 hidden sm:inline">|</span>
            <div className="flex items-center gap-3 text-[11px] font-mono-tabular text-slate-600">
              <span>
                Buy Zones:{' '}
                <strong className="text-emerald-700">
                  {scanData?.activeBullishObCount ?? '—'}
                </strong>
              </span>
              <span>
                Sell Zones:{' '}
                <strong className="text-rose-700">
                  {scanData?.activeBearishObCount ?? '—'}
                </strong>
              </span>
              <span className="hidden md:inline">
                Traps:{' '}
                <strong className="text-amber-700">
                  {scanData?.liquidityTrapsCount ?? '—'}
                </strong>
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowBreadthDetails((prev) => !prev)}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0"
          >
            {showBreadthDetails ? 'Hide Details' : 'Market Breadth'}
            {showBreadthDetails ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
        </div>

        {showBreadthDetails && (
          <div className="mt-3 pt-3 border-t border-slate-100 grid grid-cols-2 lg:grid-cols-5 gap-4 items-center divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
            <div className="col-span-2 lg:col-span-2 pr-0 lg:pr-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900">
                  {scanData
                    ? scanData.marketBias === 'BULLISH'
                      ? 'Bullish Institutional Breadth'
                      : scanData.marketBias === 'BEARISH'
                        ? 'Bearish Institutional Breadth'
                        : 'Balanced Market Tape'
                    : 'Scanning NSE F&O Tape...'}
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-500">
                  {scanData ? `${scanData.scannedCount} stocks · ${timeframe}` : '—'}
                </span>
              </div>
              <div className="w-full h-2 bg-slate-100 rounded-sm overflow-hidden flex">
                <div
                  className="bg-emerald-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.advPct}%` }}
                />
                <div
                  className="bg-slate-300 transition-all duration-300"
                  style={{ width: `${breadthSplit.flatPct}%` }}
                />
                <div
                  className="bg-rose-500 transition-all duration-300"
                  style={{ width: `${breadthSplit.decPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono-tabular text-slate-500">
                <span className="text-emerald-700 font-medium">
                  {scanData?.advancingCount ?? 0} Advancing
                </span>
                <span>{scanData?.neutralCount ?? 0} Flat</span>
                <span className="text-rose-700 font-medium">
                  {scanData?.decliningCount ?? 0} Declining
                </span>
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">
                <TermExplainer
                  term="bull_ob"
                  customBeginnerLabel="Big Buyer Zones"
                  customProLabel="Bullish Order Blocks"
                />
              </div>
              <div className="text-lg font-bold font-mono-tabular text-emerald-700 mt-0.5">
                {scanData?.activeBullishObCount ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isBeginner ? 'Where big buyers stepped in' : 'Fresh & tested demand'}
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">
                <TermExplainer
                  term="bear_ob"
                  customBeginnerLabel="Big Seller Zones"
                  customProLabel="Bearish Order Blocks"
                />
              </div>
              <div className="text-lg font-bold font-mono-tabular text-rose-700 mt-0.5">
                {scanData?.activeBearishObCount ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isBeginner ? 'Where big sellers stepped in' : 'Fresh & tested supply'}
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">
                <TermExplainer
                  term="liquidity_trap"
                  customBeginnerLabel="Fake Breakout Traps"
                  customProLabel="Liquidity Traps"
                  align="right"
                />
              </div>
              <div className="text-lg font-bold font-mono-tabular text-amber-700 mt-0.5">
                {scanData?.liquidityTrapsCount ?? '—'}
              </div>
              <div className="text-[11px] text-slate-500">
                {isGuestMode ? 'Guest mode · Local session' : 'Cloud synced'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Scan Error Banner */}
      {scanError && (
        <div className="flex items-center justify-between gap-3 px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{scanError}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchScan(timeframe, true)}
            className="px-3 py-1 bg-white border border-red-200 rounded-md font-medium hover:bg-red-100 whitespace-nowrap shrink-0"
          >
            Retry Scan
          </button>
        </div>
      )}

      {/* TAB 1: SIMPLE BUY/SELL SETUP CARDS (DEFAULT) + OPTIONAL X-RAY MAP & FULL TABLES */}
      {subTab === 'scanner' && (
        <div className="space-y-4">
          {/* Calm Unified Filter, View Switcher & X-Ray Toggle Bar */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
              {/* Left: Side Tabs + Search */}
              <div className="flex flex-wrap items-center gap-2.5">
                {scannerViewMode === 'cards' && (
                  <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { key: 'all', label: `All (${filteredBullBoard.length + filteredBearBoard.length})` },
                        { key: 'bullish', label: `Buy (${filteredBullBoard.length})` },
                        { key: 'bearish', label: `Sell (${filteredBearBoard.length})` },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setCardSideFilter(opt.key);
                          setVisibleCardCount(12);
                        }}
                        className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          cardSideFilter === opt.key
                            ? 'bg-white text-slate-900 shadow-xs font-semibold'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                )}

                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={boardSearch}
                    onChange={(e) => setBoardSearch(e.target.value)}
                    placeholder="Search ticker or sector..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>
              </div>

              {/* Right: Collapsible Filters, X-Ray Map Toggle, Cards|Table Switcher */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    showAdvancedFilters || activeAdvancedFilterCount > 0
                      ? 'bg-blue-50 border-blue-200 text-blue-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>
                    Filters{activeAdvancedFilterCount > 0 ? ` (${activeAdvancedFilterCount})` : ''}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowXrayMap((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    showXrayMap
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Radar className="w-3.5 h-3.5" />
                  <span>{showXrayMap ? 'Hide X-Ray' : 'Market X-Ray'}</span>
                </button>

                <div
                  className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
                  role="group"
                  aria-label="Setup layout"
                >
                  <button
                    type="button"
                    onClick={() => setScannerViewMode('cards')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      scannerViewMode === 'cards'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                    Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setScannerViewMode('table')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      scannerViewMode === 'table'
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Table2 className="w-3.5 h-3.5" />
                    Table
                  </button>
                </div>
              </div>
            </div>

            {/* Collapsible Advanced Filters Tray */}
            {showAdvancedFilters && (
              <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                  {(
                    [
                      { key: 'all', label: 'All Triggers' },
                      { key: 'in_zone', label: isBeginner ? 'Inside Zone' : 'In OB Zone' },
                      { key: 'near_zone', label: isBeginner ? 'Close ≤1.5%' : 'Near ≤1.5%' },
                      { key: 'trap', label: isBeginner ? 'Fakeout Trap' : 'Liquidity Trap' },
                      { key: 'bos', label: isBeginner ? 'Trend Break' : 'BOS / CHoCH' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setBoardQuickFilter(f.key)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        boardQuickFilter === f.key
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  aria-label="Filter sector"
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  {availableSectors.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec === 'All' ? 'All Sectors' : sec}
                    </option>
                  ))}
                </select>

                <select
                  value={boardSort}
                  onChange={(e) => setBoardSort(e.target.value as BoardSortKey)}
                  aria-label="Sort setups"
                  className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="score">
                    {isBeginner ? 'Sort: Setup Clarity' : 'Sort: OB Quality'}
                  </option>
                  <option value="move">
                    {isBeginner ? "Sort: Today's Move %" : 'Sort: Session Move %'}
                  </option>
                  <option value="distance">
                    {isBeginner ? 'Sort: Closest to Zone' : 'Sort: Nearest OB Zone'}
                  </option>
                </select>

                {activeAdvancedFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBoardQuickFilter('all');
                      setSectorFilter('All');
                      setBoardSort('score');
                    }}
                    className="text-xs font-medium text-blue-700 hover:underline ml-auto whitespace-nowrap shrink-0"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Optional Collapsible Market X-Ray Sector Dot Matrix */}
          {showXrayMap && (
            <div
              className={`rounded-xl border overflow-hidden ${
                isDarkSurface
                  ? 'bg-[#0b1220] border-slate-800 text-slate-100'
                  : 'bg-white border-slate-200 text-slate-900'
              }`}
            >
              {/* Header + Hover Live Readout */}
              <div
                className={`px-5 py-3 border-b flex flex-col lg:flex-row lg:items-center justify-between gap-2 ${
                  isDarkSurface ? 'border-slate-800 bg-[#0e172a]' : 'border-slate-100 bg-slate-50/70'
                }`}
              >
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-h-[22px]">
                <span className="font-semibold">Market X-Ray</span>
                <span className={isDarkSurface ? 'text-slate-600' : 'text-slate-300'}>·</span>
                {hoveredDot ? (
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono-tabular">
                    <span className="font-sans font-bold">{hoveredDot.ticker}</span>
                    <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-500'}>
                      {hoveredDot.sector}
                    </span>
                    <span className="font-semibold">₹{hoveredDot.ltp.toFixed(2)}</span>
                    <span
                      className={`font-semibold ${
                        hoveredDot.dayChangePct >= 0
                          ? isDarkSurface
                            ? 'text-emerald-400'
                            : 'text-emerald-700'
                          : isDarkSurface
                            ? 'text-rose-400'
                            : 'text-rose-700'
                      }`}
                    >
                      {formatPercent(hoveredDot.dayChangePct)}
                    </span>
                    <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-600'}>
                      {isBeginner ? 'Clarity' : 'Score'} {hoveredDot.institutionalScore}
                    </span>
                    {hoveredDot.activeOrderBlock && (
                      <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-600'}>
                        · {isBeginner ? 'Zone' : 'OB'} ₹{hoveredDot.activeOrderBlock.low.toFixed(1)}–
                        {hoveredDot.activeOrderBlock.high.toFixed(1)}
                      </span>
                    )}
                    <span
                      className={`font-sans text-[11px] font-medium ${
                        isDarkSurface ? 'text-sky-400' : 'text-blue-700'
                      }`}
                    >
                      {isBeginner ? 'Click dot for plain-English plan' : 'Click for instant SMC chart'}
                    </span>
                  </div>
                ) : (
                  <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-500'}>
                    {isBeginner
                      ? 'Green dots above the middle line are rising today; red dots below are falling · Bigger dots have clearer setups · Click any dot'
                      : 'Every F&O stock mapped above (bullish) or below (bearish) 0% baseline · Click any dot for instant chart'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3 text-[11px] shrink-0">
                <select
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  aria-label="Filter sector"
                  className={`px-2.5 py-1 text-xs rounded-md border focus:outline-none ${
                    isDarkSurface
                      ? 'bg-[#0b1220] border-slate-700 text-slate-200'
                      : 'bg-white border-slate-200 text-slate-700'
                  }`}
                >
                  {availableSectors.map((sec) => (
                    <option key={sec} value={sec}>
                      {sec === 'All' ? 'All Sectors' : sec}
                    </option>
                  ))}
                </select>
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" /> Bull
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" /> Bear
                </span>
                <span className="inline-flex items-center gap-1.5 text-slate-400">
                  <span className="w-2 h-2 rounded-full border-2 border-amber-400 inline-block" />{' '}
                  Trap
                </span>
                <button
                  type="button"
                  onClick={() => setChartSurface((s) => (s === 'dark' ? 'light' : 'dark'))}
                  title="Switch X-Ray surface theme"
                  className={`p-1 rounded border transition-colors ${
                    isDarkSurface
                      ? 'border-slate-700 text-slate-300 hover:bg-slate-800'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {isDarkSurface ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {scanLoading && !scanData ? (
              <div className="h-[270px] flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-emerald-500" />
                <span>Mapping NSE F&amp;O order blocks and sector flow...</span>
              </div>
            ) : xrayColumns.length === 0 ? (
              <div className="h-44 flex flex-col items-center justify-center gap-2 text-xs text-slate-400">
                <span>No stocks found in the selected scope.</span>
                <button
                  type="button"
                  onClick={() => {
                    setUniverseScope('all');
                    setSectorFilter('All');
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-900 bg-white rounded-md hover:bg-slate-100"
                >
                  Reset Filters
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto px-4 pt-4 pb-3">
                <div className="min-w-[780px] relative">
                  {/* Vertical Dot Field */}
                  <div className="relative h-[220px]">
                    {/* Center 0.0% Equilibrium Baseline */}
                    <div
                      className={`absolute left-14 right-0 border-t border-dashed z-0 ${
                        isDarkSurface ? 'border-slate-600' : 'border-slate-400'
                      }`}
                      style={{ top: '50%' }}
                    />
                    {/* +Half and -Half Guide Lines */}
                    <div
                      className={`absolute left-14 right-0 border-t z-0 ${
                        isDarkSurface ? 'border-slate-800/80' : 'border-slate-100'
                      }`}
                      style={{ top: '25%' }}
                    />
                    <div
                      className={`absolute left-14 right-0 border-t z-0 ${
                        isDarkSurface ? 'border-slate-800/80' : 'border-slate-100'
                      }`}
                      style={{ top: '75%' }}
                    />

                    {/* Y-Axis Scale Labels */}
                    <span
                      className={`absolute left-0 top-0 text-[10px] font-mono-tabular font-medium ${
                        isDarkSurface ? 'text-emerald-400' : 'text-emerald-700'
                      }`}
                    >
                      +{xrayMaxAbsMove.toFixed(1)}%
                    </span>
                    <span
                      className={`absolute left-0 -translate-y-1/2 text-[10px] font-mono-tabular ${
                        isDarkSurface ? 'text-slate-400' : 'text-slate-500'
                      }`}
                      style={{ top: '50%' }}
                    >
                      0.0%
                    </span>
                    <span
                      className={`absolute left-0 bottom-0 text-[10px] font-mono-tabular font-medium ${
                        isDarkSurface ? 'text-rose-400' : 'text-rose-700'
                      }`}
                    >
                      -{xrayMaxAbsMove.toFixed(1)}%
                    </span>

                    <div
                      className="grid h-full pl-14 gap-1.5"
                      style={{
                        gridTemplateColumns: `repeat(${xrayColumns.length}, minmax(68px, 1fr))`,
                      }}
                    >
                      {xrayColumns.map((col) => (
                        <div
                          key={col.sector}
                          className={`relative h-full border-l first:border-l-0 ${
                            isDarkSurface ? 'border-slate-800/70' : 'border-slate-200/70'
                          }`}
                        >
                          {col.items.map((item, idx) => {
                            const clamped = Math.max(
                              -xrayMaxAbsMove,
                              Math.min(xrayMaxAbsMove, item.dayChangePct)
                            );
                            const topPct = 50 - (clamped / xrayMaxAbsMove) * 44;
                            const spreadOffsets = [50, 32, 68, 22, 78, 41, 59, 28, 72];
                            const leftPct = spreadOffsets[idx % spreadOffsets.length];
                            const isBull = item.dayChangePct >= 0;
                            const isStrong = item.institutionalScore >= 72;
                            const hasTrap =
                              item.liquidityTrap === 'BULL_TRAP_SWEEP' ||
                              item.liquidityTrap === 'BEAR_TRAP_SWEEP';

                            return (
                              <button
                                key={item.symbol}
                                type="button"
                                onMouseEnter={() => {
                                  setHoveredDot(item);
                                  schedulePrefetch(item.symbol);
                                }}
                                onFocus={() => setHoveredDot(item)}
                                onClick={() =>
                                  openQuickChartPopup(item.symbol, isBull ? 'BULLISH' : 'BEARISH')
                                }
                                title={`${item.ticker}: ${formatPercent(item.dayChangePct)} (Score ${item.institutionalScore})`}
                                style={{ top: `${topPct}%`, left: `${leftPct}%` }}
                                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 hover:scale-150 focus:scale-150 focus:outline-none z-10 ${
                                  isStrong ? 'w-3.5 h-3.5' : 'w-2.5 h-2.5'
                                } ${
                                  isBull
                                    ? isDarkSurface
                                      ? 'bg-emerald-400 hover:bg-emerald-300'
                                      : 'bg-emerald-600 hover:bg-emerald-700'
                                    : isDarkSurface
                                      ? 'bg-rose-400 hover:bg-rose-300'
                                      : 'bg-rose-600 hover:bg-rose-700'
                                } ${
                                  item.isPortfolioHolding
                                    ? 'ring-2 ring-sky-400 ring-offset-1 ring-offset-transparent'
                                    : hasTrap
                                      ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-transparent'
                                      : ''
                                }`}
                              />
                            );
                          })}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Sector Footers with Directional Flow Ratio Bars */}
                  <div
                    className={`grid pl-14 gap-1.5 mt-3 pt-2.5 border-t ${
                      isDarkSurface ? 'border-slate-800' : 'border-slate-200'
                    }`}
                    style={{
                      gridTemplateColumns: `repeat(${xrayColumns.length}, minmax(68px, 1fr))`,
                    }}
                  >
                    {xrayColumns.map((col) => {
                      const total = Math.max(1, col.items.length);
                      const bullRatio = (col.bullCount / total) * 100;
                      const bearRatio = (col.bearCount / total) * 100;
                      const isSelected = sectorFilter === col.sector;
                      return (
                        <button
                          key={`foot_${col.sector}`}
                          type="button"
                          onClick={() =>
                            setSectorFilter((prev) => (prev === col.sector ? 'All' : col.sector))
                          }
                          className={`text-left px-1.5 py-1.5 rounded-md transition-colors ${
                            isSelected
                              ? isDarkSurface
                                ? 'bg-slate-800'
                                : 'bg-blue-50'
                              : isDarkSurface
                                ? 'hover:bg-slate-800/60'
                                : 'hover:bg-slate-100'
                          }`}
                        >
                          <div
                            className={`text-[11px] font-semibold truncate ${
                              isDarkSurface ? 'text-slate-100' : 'text-slate-900'
                            }`}
                          >
                            {col.sector}
                          </div>
                          <div className="flex items-center justify-between text-[10px] font-mono-tabular mt-0.5">
                            <span
                              className={`font-semibold ${
                                col.avgMove >= 0
                                  ? isDarkSurface
                                    ? 'text-emerald-400'
                                    : 'text-emerald-700'
                                  : isDarkSurface
                                    ? 'text-rose-400'
                                    : 'text-rose-700'
                              }`}
                            >
                              {formatPercent(col.avgMove)}
                            </span>
                            <span className={isDarkSurface ? 'text-slate-400' : 'text-slate-500'}>
                              {col.bullCount}/{col.bearCount}
                            </span>
                          </div>
                          <div
                            className={`w-full h-1 rounded-full overflow-hidden flex mt-1 ${
                              isDarkSurface ? 'bg-slate-800' : 'bg-slate-200'
                            }`}
                          >
                            <div className="bg-emerald-500" style={{ width: `${bullRatio}%` }} />
                            <div className="bg-rose-500 ml-auto" style={{ width: `${bearRatio}%` }} />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            </div>
          )}

          {/* DEFAULT VIEW: SIMPLE BUY / SELL SETUP CARDS */}
          {scannerViewMode === 'cards' ? (
            scanLoading && !scanData ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div
                    key={i}
                    className="bg-white border border-slate-200 rounded-xl p-4 h-52 animate-pulse space-y-3"
                  >
                    <div className="flex justify-between">
                      <div className="h-4 w-28 bg-slate-100 rounded" />
                      <div className="h-4 w-16 bg-slate-100 rounded" />
                    </div>
                    <div className="h-1.5 bg-slate-100 rounded-full" />
                    <div className="h-8 bg-slate-100 rounded" />
                    <div className="grid grid-cols-4 gap-2 pt-2">
                      <div className="h-8 bg-slate-100 rounded" />
                      <div className="h-8 bg-slate-100 rounded" />
                      <div className="h-8 bg-slate-100 rounded" />
                      <div className="h-8 bg-slate-100 rounded" />
                    </div>
                  </div>
                ))}
              </div>
            ) : unifiedCardCandidates.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl py-12 px-5 text-center space-y-2.5">
                <div className="text-sm font-semibold text-slate-900">
                  No Buy or Sell setups match your current filters
                </div>
                <p className="text-xs text-slate-500">
                  Try clearing your search, switching back to All F&amp;O, or resetting advanced filters.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setCardSideFilter('all');
                    setBoardSearch('');
                    setBoardQuickFilter('all');
                    setSectorFilter('All');
                    setUniverseScope('all');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {unifiedCardCandidates.slice(0, visibleCardCount).map((candidate) => (
                    <BuySellSetupCard
                      key={candidate.symbol}
                      candidate={candidate}
                      isBeginner={isBeginner}
                      isBookmarked={savedSymbolSet.has(candidate.symbol.toUpperCase())}
                      bookmarkBusy={busyActionKey === `bm_${candidate.symbol}`}
                      onHoverPrefetch={schedulePrefetch}
                      onInspect={(c) =>
                        openQuickChartPopup(c.symbol, c.bias === 'BEARISH' ? 'BEARISH' : 'BULLISH')
                      }
                      onBookmark={(c) => void handleBookmarkCandidate(c)}
                    />
                  ))}
                </div>

                {unifiedCardCandidates.length > visibleCardCount && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCardCount((n) => n + 12)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                    >
                      Show More Setups ({unifiedCardCandidates.length - visibleCardCount} remaining)
                    </button>
                  </div>
                )}
              </div>
            )
          ) : (
            /* PRO / FULL TABLE VIEW: DUAL BULLISH & BEARISH RANKING BOARDS */
            <div className="space-y-4">
              {isBeginner && topBeginnerPicks.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 text-slate-700">
                    <Sparkles className="w-4 h-4 text-blue-600 shrink-0" />
                    <span>
                      Prefer a calmer layout? Switch back to{' '}
                      <strong className="text-slate-900">Cards</strong> view above for clear Buy/Sell cards.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => openLearnGuide('order_blocks')}
                    className="text-xs font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                  >
                    Open Learn Guide →
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {renderRankingBoard(
                  isBeginner ? 'Top Buy Zones' : 'Bullish Order Block Leaders',
                  'BULLISH',
                  filteredBullBoard
                )}
                {renderRankingBoard(
                  isBeginner ? 'Top Sell Zones' : 'Bearish Order Block Leaders',
                  'BEARISH',
                  filteredBearBoard
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: FULL INTERACTIVE SMC CANDLESTICK CHART & INSTITUTIONAL TRADE PLANNER */}
      {subTab === 'chart' && (
        <div className="space-y-4">
          {/* Symbol Selector & Layer Controls */}
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={selectedSymbol}
                onChange={(e) => setSelectedSymbol(e.target.value)}
                aria-label="Select stock for SMC chart"
                className="px-3 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
              >
                {(scanData?.allCandidates ?? [])
                  .slice()
                  .sort((a, b) => a.ticker.localeCompare(b.ticker))
                  .map((c) => (
                    <option key={c.symbol} value={c.symbol}>
                      {c.ticker} — {c.companyName} ({formatPercent(c.dayChangePct)})
                    </option>
                  ))}
                {!(scanData?.allCandidates ?? []).some((c) => c.symbol === selectedSymbol) && (
                  <option value={selectedSymbol}>{selectedSymbol}</option>
                )}
              </select>

              {chartData && (
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
                  <span className="font-bold text-slate-900">₹{chartData.ltp.toFixed(2)}</span>
                  <span
                    className={`font-semibold ${
                      chartData.dayChangePct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {formatPercent(chartData.dayChangePct)}
                  </span>
                  <span className="text-slate-500 font-sans">
                    · Quality {chartData.institutionalScore} · ATR ₹{chartData.atr14.toFixed(1)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
                {[50, 90, 140].map((bars) => (
                  <button
                    key={bars}
                    type="button"
                    onClick={() => setVisibleBars(bars)}
                    className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      visibleBars === bars
                        ? 'bg-white text-slate-900 shadow-xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {bars}b
                  </button>
                ))}
              </div>

              {(
                [
                  { key: 'orderBlocks', label: isBeginner ? 'Buyer/Seller Zones' : 'OB Zones' },
                  { key: 'liquidityTraps', label: isBeginner ? 'Fakeout Traps' : 'Traps' },
                  { key: 'fvg', label: isBeginner ? 'Price Gaps' : 'FVG' },
                  { key: 'structureBreaks', label: isBeginner ? 'Trend Breaks' : 'BOS/CHoCH' },
                  { key: 'tradePlan', label: isBeginner ? 'Safety & Goal Box' : 'R:R Box' },
                ] as const
              ).map((item) => {
                const active = layers[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {chartError && (
            <div className="px-4 py-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-center justify-between">
              <span>{chartError}</span>
              <button
                type="button"
                onClick={() => void loadActiveChart(selectedSymbol, timeframe, true)}
                className="px-3 py-1 bg-white border border-red-200 rounded-md font-medium hover:bg-red-100 whitespace-nowrap shrink-0"
              >
                Retry Chart
              </button>
            </div>
          )}

          {chartLoading && !chartData ? (
            <div className="bg-white border border-slate-200 rounded-xl h-[460px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-slate-900" />
              <span>Loading Order Blocks &amp; Liquidity structure for {selectedSymbol}...</span>
            </div>
          ) : chartData ? (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
              {/* Left: Full Interactive 60fps SMC Candlestick Canvas */}
              <div className="xl:col-span-8 space-y-4">
                <OrderBlockChartCanvas
                  chart={chartData}
                  visibleBars={visibleBars}
                  layers={layers}
                  theme={chartSurface}
                  isBeginner={isBeginner}
                />

                {/* Beginner Mode: Plain-English Trade Story + Live 5-Point Pre-Trade Checklist */}
                {isBeginner && activeTradeStory && activeChecklist && (
                  <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          Plain-English Trade Story
                        </span>
                        <button
                          type="button"
                          onClick={() => openLearnGuide('order_blocks')}
                          className="text-[11px] font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                        >
                          Visual Guide →
                        </button>
                      </div>
                      <p className="text-xs font-semibold text-slate-900 leading-snug">
                        {activeTradeStory.headline}
                      </p>
                      <div className="space-y-1.5 text-xs text-slate-600 leading-relaxed">
                        <p>
                          <strong className="text-slate-800">What happened:</strong>{' '}
                          {activeTradeStory.whatHappened}
                        </p>
                        <p>
                          <strong className="text-slate-800">Where big orders sit:</strong>{' '}
                          {activeTradeStory.whereOrdersSit}
                        </p>
                        <p>
                          <strong className="text-slate-800">Beginner plan:</strong>{' '}
                          {activeTradeStory.actionPlan}
                        </p>
                      </div>
                    </div>

                    <PreTradeValidityChecklist
                      checklist={activeChecklist}
                      contextKey={`${chartData.symbol}:${chartData.timeframe}`}
                      className="lg:border-l lg:border-slate-100 lg:pl-5"
                    />
                  </div>
                )}

                {/* Detected Order Blocks & Liquidity Levels */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-2">
                      <TermExplainer
                        term="ob_zone"
                        customBeginnerLabel={`Buyer & Seller Zones (${chartData.orderBlocks.length})`}
                        customProLabel={`Order Block Zones (${chartData.orderBlocks.length})`}
                      />
                    </h4>
                    {chartData.orderBlocks.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No strong institutional Order Blocks detected in this window.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {chartData.orderBlocks
                          .slice()
                          .reverse()
                          .slice(0, 5)
                          .map((ob) => (
                            <div
                              key={ob.id}
                              className="flex items-center justify-between text-xs py-2"
                            >
                              <div>
                                <span
                                  className={`font-semibold ${
                                    ob.type === 'BULLISH' ? 'text-emerald-700' : 'text-rose-700'
                                  }`}
                                >
                                  {ob.type === 'BULLISH' ? 'Bullish OB' : 'Bearish OB'}
                                </span>
                                <span className="text-slate-500">
                                  {' '}
                                  · {ob.status === 'UNMITIGATED' ? 'Fresh' : ob.status === 'TESTED' ? 'Tested' : 'Mitigated'} · {ob.startLabel}
                                </span>
                              </div>
                              <div className="font-mono-tabular font-medium text-slate-900">
                                ₹{ob.low.toFixed(1)}–₹{ob.high.toFixed(1)}
                              </div>
                            </div>
                          ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold text-slate-900 mb-2">
                      Liquidity Pools &amp; Traps ({chartData.liquidityLevels.length})
                    </h4>
                    {chartData.liquidityLevels.length === 0 ? (
                      <p className="text-xs text-slate-500">
                        No equal highs/lows or session liquidity sweeps detected.
                      </p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {chartData.liquidityLevels.map((liq) => (
                          <div
                            key={liq.id}
                            className="flex items-center justify-between text-xs py-2"
                          >
                            <div>
                              <span
                                className={`font-semibold ${
                                  liq.isTrap ? 'text-amber-700' : 'text-sky-700'
                                }`}
                              >
                                {liq.label}
                              </span>
                              <span className="text-slate-500">
                                {' '}
                                · {liq.isTrap ? 'Stop-Hunt Trap' : liq.swept ? 'Swept' : 'Resting Pool'}
                              </span>
                            </div>
                            <span className="font-mono-tabular font-medium text-slate-900">
                              ₹{liq.price.toFixed(1)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Right: Institutional Trade Plan, Position Sizer & 5 Workspace Handoffs */}
              <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">Trade Blueprint</h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {chartData.tradePlan?.basisLabel || 'Awaiting fresh Order Block'}
                    </div>
                  </div>
                  {chartData.tradePlan && (
                    <span
                      className={`text-xs font-bold font-mono-tabular ${
                        chartData.tradePlan.direction === 'LONG'
                          ? 'text-emerald-700'
                          : 'text-rose-700'
                      }`}
                    >
                      {chartData.tradePlan.direction}
                    </span>
                  )}
                </div>

                {chartData.tradePlan ? (
                  <>
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 rounded-lg border border-slate-100">
                        <div className="text-slate-500">
                          <TermExplainer
                            term="ob_zone"
                            customBeginnerLabel="Wait Near Zone"
                            customProLabel="OB Entry Zone"
                          />
                        </div>
                        <div className="font-mono-tabular font-bold text-slate-900 mt-1">
                          ₹{chartData.tradePlan.entryLow.toFixed(1)} – ₹
                          {chartData.tradePlan.entryHigh.toFixed(1)}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-blue-700 mt-0.5">
                          Mid ₹{chartData.tradePlan.entryMid.toFixed(2)}
                        </div>
                      </div>

                      <div className="p-3 bg-rose-50/50 rounded-lg border border-rose-100">
                        <div className="text-rose-700">
                          {isBeginner ? 'Safety Stop' : 'Invalidation SL'}
                        </div>
                        <div className="font-mono-tabular font-bold text-rose-700 mt-1">
                          ₹{chartData.tradePlan.stopLoss.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-rose-600 mt-0.5">
                          Risk {chartData.tradePlan.riskPct.toFixed(2)}%
                        </div>
                      </div>

                      <div className="p-3 bg-emerald-50/50 rounded-lg border border-emerald-100">
                        <div className="text-emerald-800">
                          <TermExplainer
                            term="rr_ratio"
                            customBeginnerLabel={`Profit Goal 1 (${chartData.tradePlan.riskReward1}×)`}
                            customProLabel={`Target 1 (${chartData.tradePlan.riskReward1}R)`}
                          />
                        </div>
                        <div className="font-mono-tabular font-bold text-emerald-700 mt-1">
                          ₹{chartData.tradePlan.target1.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-emerald-700 mt-0.5">
                          +{chartData.tradePlan.reward1Pct.toFixed(2)}%
                        </div>
                      </div>

                      <div className="p-3 bg-emerald-50/50 rounded-lg border border-emerald-100">
                        <div className="text-emerald-800">
                          {isBeginner
                            ? `Profit Goal 2 (${chartData.tradePlan.riskReward2}×)`
                            : `Target 2 (${chartData.tradePlan.riskReward2}R)`}
                        </div>
                        <div className="font-mono-tabular font-bold text-emerald-700 mt-1">
                          ₹{chartData.tradePlan.target2.toFixed(2)}
                        </div>
                        <div className="text-[11px] font-mono-tabular text-emerald-700 mt-0.5">
                          {isBeginner ? 'Next Major Level' : 'Opposing Liquidity'}
                        </div>
                      </div>
                    </div>

                    <div className="text-xs space-y-1.5 py-2.5 border-y border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">
                          <TermExplainer
                            term="bos"
                            customBeginnerLabel="Trend Direction"
                            customProLabel="Market Structure"
                          />
                        </span>
                        <span className="font-medium text-slate-900">
                          {plainStructureLabel(chartData.lastStructureBreak, isBeginner)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">
                          <TermExplainer
                            term="liquidity_trap"
                            customBeginnerLabel="Fake Breakout Trap"
                            customProLabel="Liquidity Trap"
                          />
                        </span>
                        <span className="font-medium text-amber-800 text-right">
                          {chartData.liquidityTrapLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">
                          <TermExplainer
                            term="clean_move"
                            customBeginnerLabel="Move Smoothness"
                            customProLabel="Clean Move Efficiency"
                          />
                        </span>
                        <span className="font-mono-tabular font-medium text-slate-900">
                          {Math.round(chartData.cleanMoveRatio * 100)}%
                        </span>
                      </div>
                    </div>

                    {/* Position Size Calculator */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-slate-900">Position Sizing</div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="text-[11px] text-slate-600 space-y-1">
                          <span>Capital (₹)</span>
                          <input
                            type="number"
                            min={1000}
                            step={5000}
                            value={capitalInput}
                            onChange={(e) => setCapitalInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                        <label className="text-[11px] text-slate-600 space-y-1">
                          <span>Risk (%)</span>
                          <input
                            type="number"
                            min={0.1}
                            max={10}
                            step={0.25}
                            value={riskPctInput}
                            onChange={(e) => setRiskPctInput(e.target.value)}
                            className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                          />
                        </label>
                      </div>
                      {positionSizing && (
                        <div className="grid grid-cols-3 gap-2 text-[11px] font-mono-tabular bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                          <div>
                            <div className="text-slate-500 font-sans">Qty</div>
                            <div className="font-bold text-slate-900">{positionSizing.qty} sh</div>
                          </div>
                          <div>
                            <div className="text-slate-500 font-sans">Max Risk</div>
                            <div className="font-bold text-rose-700">
                              {formatINR(positionSizing.actualRisk)}
                            </div>
                          </div>
                          <div>
                            <div className="text-slate-500 font-sans">T1 Reward</div>
                            <div className="font-bold text-emerald-700">
                              +{formatINR(positionSizing.profitT1)}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* 5 Direct Workspace Handoffs */}
                    <div className="space-y-2 pt-1">
                      <button
                        type="button"
                        disabled={busyActionKey === `bm_${chartData.symbol}`}
                        onClick={() =>
                          void handleBookmarkCandidate({
                            symbol: chartData.symbol,
                            ticker: chartData.ticker,
                            companyName: chartData.companyName,
                            sector: chartData.sector,
                            bias: chartData.bias,
                            activeOrderBlock:
                              chartData.orderBlocks.find((o) => o.status !== 'MITIGATED') ?? null,
                            tradePlan: chartData.tradePlan,
                            liquidityTrapLabel: chartData.liquidityTrapLabel,
                          })
                        }
                        className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <Bookmark className="w-3.5 h-3.5" />
                        Bookmark Setup to Watchbook
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const tp = chartData.tradePlan!;
                            openJournalModalFromSetup({
                              symbol: chartData.symbol,
                              ticker: chartData.ticker,
                              companyName: chartData.companyName,
                              direction: tp.direction,
                              timeframe: chartData.timeframe,
                              setupType:
                                chartData.liquidityTrap === 'BULL_TRAP_SWEEP' ||
                                chartData.liquidityTrap === 'BEAR_TRAP_SWEEP'
                                  ? 'LIQUIDITY_SWEEP'
                                  : tp.direction === 'LONG'
                                    ? 'BULLISH_OB'
                                    : 'BEARISH_OB',
                              entryPrice: tp.entryMid,
                              stopLoss: tp.stopLoss,
                              targetPrice: tp.target1,
                              quantity: positionSizing?.qty ?? 10,
                              thesis: `${tp.basisLabel} · ${chartData.liquidityTrapLabel}`,
                            });
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 whitespace-nowrap shrink-0"
                        >
                          <BookOpen className="w-3.5 h-3.5" /> Log Journal
                        </button>

                        <button
                          type="button"
                          disabled={busyActionKey === `algo_${chartData.symbol}`}
                          onClick={async () => {
                            const tp = chartData.tradePlan!;
                            setBusyActionKey(`algo_${chartData.symbol}`);
                            try {
                              await onSendToPaperAlgo({
                                symbol: chartData.symbol,
                                ticker: chartData.ticker,
                                companyName: chartData.companyName,
                                timeframe: chartData.timeframe,
                                direction: tp.direction,
                                entryPrice: tp.entryMid,
                                stopLoss: tp.stopLoss,
                                targetPrice: tp.target1,
                                setupLabel: tp.basisLabel,
                              });
                            } finally {
                              setBusyActionKey(null);
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                        >
                          <Bot className="w-3.5 h-3.5" /> Paper Algo
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const tp = chartData.tradePlan!;
                            onOpenLiveChart(chartData.symbol, {
                              avgBuyPrice: tp.entryMid,
                              stopLoss: tp.stopLoss,
                              targetPrice: tp.target1,
                            });
                          }}
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          <CandlestickChart className="w-3.5 h-3.5" /> Live Charts
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            onAddToWatchlist(
                              chartData.symbol,
                              chartData.companyName,
                              chartData.sector,
                              chartData.tradePlan?.entryMid
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" /> Watchlist
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="py-8 text-center text-xs text-slate-500 space-y-2">
                    <p>
                      No unmitigated Order Block zone is currently active on the {timeframe} chart
                      for {chartData.ticker}.
                    </p>
                    <p>Switch timeframes (5m / 15m / 1H / Daily) to inspect other zones.</p>
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      )}

      {/* TAB 3: SAVED BOOKMARKED SETUPS WATCHBOOK */}
      {subTab === 'setups' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">
                Bookmarked Order Block Watchbook
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Live-monitored against current NSE quotes to flag zone entries, targets, or stop
                invalidations.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setSubTab('scanner')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 w-fit"
            >
              <Layers className="w-3.5 h-3.5" /> Browse X-Ray
            </button>
          </div>

          {savedSetups.length === 0 ? (
            <div className="py-16 px-6 text-center space-y-3">
              <h4 className="text-sm font-semibold text-slate-900">No saved Order Block setups yet</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Click the bookmark icon on any Bullish or Bearish setup from the Market X-Ray boards
                or quick chart popup to track zone entries and targets live.
              </p>
              <button
                type="button"
                onClick={() => setSubTab('scanner')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                Open Market X-Ray
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                  <tr>
                    <th className="py-2.5 pl-5 pr-3">Stock &amp; Setup</th>
                    <th className="py-2.5 px-3 text-right">Live LTP</th>
                    <th className="py-2.5 px-3 text-right">OB Zone</th>
                    <th className="py-2.5 px-3 text-right">Entry / SL / Target</th>
                    <th className="py-2.5 px-3">Live Zone Alert</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {savedSetups.map((setup) => {
                    const livePrice = candidateLtpMap.get(setup.symbol) ?? null;
                    let liveAlert = 'Awaiting quote';
                    let alertColor = 'text-slate-500';
                    if (livePrice !== null) {
                      const inZone = livePrice >= setup.zoneLow && livePrice <= setup.zoneHigh;
                      const hitTarget =
                        setup.bias === 'BULLISH'
                          ? livePrice >= setup.targetPrice
                          : livePrice <= setup.targetPrice;
                      const hitStop =
                        setup.bias === 'BULLISH'
                          ? livePrice <= setup.stopLoss
                          : livePrice >= setup.stopLoss;
                      if (hitTarget) {
                        liveAlert = 'Target Reached';
                        alertColor = 'text-emerald-700 font-semibold';
                      } else if (hitStop) {
                        liveAlert = 'Stop Breached';
                        alertColor = 'text-rose-700 font-semibold';
                      } else if (inZone) {
                        liveAlert = 'In OB Zone Now';
                        alertColor = 'text-blue-700 font-semibold';
                      } else {
                        const dist =
                          (Math.abs(livePrice - setup.entryPrice) / Math.max(1, livePrice)) * 100;
                        liveAlert = `${dist.toFixed(2)}% from entry`;
                        alertColor = dist <= 1.2 ? 'text-amber-700 font-medium' : 'text-slate-600';
                      }
                    }

                    return (
                      <tr key={setup.id} className="hover:bg-slate-50">
                        <td className="py-3 pl-5 pr-3">
                          <div className="font-semibold text-slate-900">
                            {setup.ticker}{' '}
                            <span
                              className={`font-medium ${
                                setup.bias === 'BULLISH' ? 'text-emerald-700' : 'text-rose-700'
                              }`}
                            >
                              · {setup.bias === 'BULLISH' ? 'Long' : 'Short'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            {setup.timeframe} · {setup.setupTag}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular font-semibold text-slate-900 whitespace-nowrap">
                          {livePrice !== null ? `₹${livePrice.toFixed(2)}` : '—'}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular text-slate-700 whitespace-nowrap">
                          ₹{setup.zoneLow.toFixed(1)}–{setup.zoneHigh.toFixed(1)}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                          <div className="text-slate-900">E ₹{setup.entryPrice.toFixed(1)}</div>
                          <div className="text-[11px] text-slate-500">
                            SL ₹{setup.stopLoss.toFixed(1)} · T ₹{setup.targetPrice.toFixed(1)} (
                            {setup.riskReward}R)
                          </div>
                        </td>
                        <td className={`py-3 px-3 whitespace-nowrap ${alertColor}`}>{liveAlert}</td>
                        <td className="py-3 px-3">
                          <select
                            value={setup.status}
                            onChange={(e) =>
                              void onUpdateSetup(setup.id, {
                                status: e.target.value as ObSetupStatus,
                              })
                            }
                            aria-label="Setup status"
                            className="px-2 py-1 text-xs bg-white border border-slate-200 rounded-md text-slate-800"
                          >
                            <option value="WATCHING">Watching</option>
                            <option value="TRIGGERED">Triggered</option>
                            <option value="COMPLETED">Completed</option>
                            <option value="INVALIDATED">Invalidated</option>
                          </select>
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              title="Inspect SMC Chart"
                              onClick={() => {
                                setTimeframe(setup.timeframe);
                                openFullChartView(setup.symbol);
                              }}
                              className="p-1.5 text-slate-600 hover:text-blue-700 hover:bg-blue-50 rounded-md"
                            >
                              <CandlestickChart className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Log Trade to Journal"
                              onClick={() =>
                                openJournalModalFromSetup({
                                  symbol: setup.symbol,
                                  ticker: setup.ticker,
                                  companyName: setup.companyName,
                                  direction: setup.bias === 'BULLISH' ? 'LONG' : 'SHORT',
                                  timeframe: setup.timeframe,
                                  setupType: setup.bias === 'BULLISH' ? 'BULLISH_OB' : 'BEARISH_OB',
                                  entryPrice: setup.entryPrice,
                                  stopLoss: setup.stopLoss,
                                  targetPrice: setup.targetPrice,
                                  thesis: setup.setupTag,
                                })
                              }
                              className="p-1.5 text-slate-600 hover:text-emerald-700 hover:bg-emerald-50 rounded-md"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              title="Delete Setup"
                              onClick={() => void onDeleteSetup(setup.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: SMC TRADE JOURNAL + INTEGRATED MONTHLY P&L CALENDAR */}
      {subTab === 'journal' && (
        <div className="space-y-4">
          {/* Unified Performance Summary Strip */}
          <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 grid grid-cols-2 lg:grid-cols-5 gap-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
            <div className="pt-1 lg:pt-0">
              <div className="text-[11px] text-slate-500">Logged Trades</div>
              <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
                {journalStats.total}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                {journalStats.openCount} Open · {journalStats.closedCount} Closed
              </div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">Closed Win Rate</div>
              <div className="text-lg font-bold font-mono-tabular text-slate-900 mt-0.5">
                {journalStats.winRate !== null ? `${journalStats.winRate.toFixed(1)}%` : '—'}
              </div>
              <div className="text-[11px] text-slate-500">Resolved SMC trades</div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">Avg R-Multiple</div>
              <div
                className={`text-lg font-bold font-mono-tabular mt-0.5 ${
                  journalStats.avgR > 0
                    ? 'text-emerald-700'
                    : journalStats.avgR < 0
                      ? 'text-rose-700'
                      : 'text-slate-900'
                }`}
              >
                {journalStats.closedCount > 0
                  ? `${journalStats.avgR >= 0 ? '+' : ''}${journalStats.avgR.toFixed(2)}R`
                  : '—'}
              </div>
              <div className="text-[11px] text-slate-500">Expectancy per 1R</div>
            </div>

            <div className="pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">Net Realized P&amp;L</div>
              <div
                className={`text-lg font-bold font-mono-tabular mt-0.5 ${
                  journalStats.netPnl > 0
                    ? 'text-emerald-700'
                    : journalStats.netPnl < 0
                      ? 'text-rose-700'
                      : 'text-slate-900'
                }`}
              >
                {formatINR(journalStats.netPnl)}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                PF{' '}
                {journalStats.profitFactor !== null
                  ? journalStats.profitFactor >= 99
                    ? '∞'
                    : journalStats.profitFactor.toFixed(2)
                  : '—'}
              </div>
            </div>

            <div className="col-span-2 lg:col-span-1 pt-2 lg:pt-0 lg:pl-4">
              <div className="text-[11px] text-slate-500">Top SMC Edge</div>
              <div className="text-sm font-bold text-slate-900 mt-1 truncate">
                {journalStats.bestSetup ? SETUP_TYPE_LABELS[journalStats.bestSetup.type] : '—'}
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                {journalStats.bestSetup
                  ? `${journalStats.bestSetup.winRate.toFixed(0)}% · ${journalStats.bestSetup.avgR >= 0 ? '+' : ''}${journalStats.bestSetup.avgR.toFixed(2)}R`
                  : 'Close trades to track'}
              </div>
            </div>
          </div>

          {/* Order-Block.com Integrated Monthly P&L Calendar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-500" />
                <h3 className="text-sm font-semibold text-slate-900">
                  {MONTH_NAMES[calendarMonth.month]} {calendarMonth.year} P&amp;L Calendar
                </h3>
                <span className="text-xs font-mono-tabular text-slate-500">
                  · {calendarGrid.monthTrades} trades ·{' '}
                  <strong
                    className={
                      calendarGrid.monthPnl > 0
                        ? 'text-emerald-700'
                        : calendarGrid.monthPnl < 0
                          ? 'text-rose-700'
                          : 'text-slate-700'
                    }
                  >
                    {formatINR(calendarGrid.monthPnl)}
                  </strong>
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                {selectedCalendarDate && (
                  <button
                    type="button"
                    onClick={() => setSelectedCalendarDate(null)}
                    className="px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
                  >
                    Clear {selectedCalendarDate}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() =>
                    setCalendarMonth((m) =>
                      m.month === 0
                        ? { year: m.year - 1, month: 11 }
                        : { year: m.year, month: m.month - 1 }
                    )
                  }
                  className="p-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() =>
                    setCalendarMonth((m) =>
                      m.month === 11
                        ? { year: m.year + 1, month: 0 }
                        : { year: m.year, month: m.month + 1 }
                    )
                  }
                  className="p-1.5 text-slate-600 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-slate-500">
              {WEEKDAYS.map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1.5">
              {calendarGrid.cells.map((cell, idx) => {
                if (!cell.iso || !cell.dayNum) {
                  return <div key={`empty_${idx}`} className="h-14 rounded-lg bg-slate-50/40" />;
                }
                const isSelected = selectedCalendarDate === cell.iso;
                const hasActivity = cell.count > 0;
                const isProfit = cell.closedCount > 0 && cell.pnl > 0;
                const isLoss = cell.closedCount > 0 && cell.pnl < 0;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    onClick={() =>
                      setSelectedCalendarDate((prev) => (prev === cell.iso ? null : cell.iso))
                    }
                    className={`h-14 px-2 py-1.5 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                      isSelected
                        ? 'border-blue-600 ring-1 ring-blue-600 bg-blue-50/40'
                        : isProfit
                          ? 'bg-emerald-50/70 border-emerald-200 hover:bg-emerald-50'
                          : isLoss
                            ? 'bg-rose-50/70 border-rose-200 hover:bg-rose-50'
                            : hasActivity
                              ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                              : 'bg-white border-slate-100 hover:border-slate-200'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="text-[11px] font-mono-tabular text-slate-500">
                        {cell.dayNum}
                      </span>
                      {hasActivity && (
                        <span className="text-[10px] font-mono-tabular text-slate-500">
                          {cell.count}t
                        </span>
                      )}
                    </div>
                    {cell.closedCount > 0 ? (
                      <div
                        className={`text-[11px] font-mono-tabular font-bold truncate ${
                          cell.pnl >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {formatCompactInr(cell.pnl)}
                      </div>
                    ) : hasActivity ? (
                      <div className="text-[10px] text-blue-700 font-medium truncate">Open</div>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Journal Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-56">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={journalSearch}
                    onChange={(e) => setJournalSearch(e.target.value)}
                    placeholder="Filter ticker or notes..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  />
                </div>

                <div className="flex items-center gap-0.5 p-1 bg-slate-100 rounded-lg">
                  {(['ALL', 'OPEN', 'CLOSED'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setJournalStatusFilter(st)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                        journalStatusFilter === st
                          ? 'bg-white text-slate-900 shadow-xs font-semibold'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {st === 'ALL' ? 'All' : st === 'OPEN' ? 'Open' : 'Closed'}
                    </button>
                  ))}
                </div>

                <select
                  value={journalSetupFilter}
                  onChange={(e) =>
                    setJournalSetupFilter(e.target.value as 'ALL' | ObJournalSetupType)
                  }
                  aria-label="Filter by setup type"
                  className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-700"
                >
                  <option value="ALL">All SMC Setups</option>
                  <option value="BULLISH_OB">Bullish OB Retest</option>
                  <option value="BEARISH_OB">Bearish OB Retest</option>
                  <option value="LIQUIDITY_SWEEP">Liquidity Sweep</option>
                  <option value="FVG_BOS">FVG Fill + BOS</option>
                </select>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={journalEntries.length === 0}
                  onClick={handleExportJournalCsv}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => openJournalModalFromSetup()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Log SMC Trade
                </button>
              </div>
            </div>

            {filteredJournal.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-3">
                <h4 className="text-sm font-semibold text-slate-900">
                  {journalEntries.length === 0
                    ? 'No SMC trades logged yet'
                    : 'No journal entries match your filters'}
                </h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  Log entries directly from any Order Block setup to track daily P&amp;L on the
                  calendar, Win Rate, and R-Multiple expectancy.
                </p>
                {journalEntries.length === 0 && (
                  <button
                    type="button"
                    onClick={() => openJournalModalFromSetup()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" /> Log First SMC Trade
                  </button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium text-slate-500">
                    <tr>
                      <th className="py-2.5 pl-5 pr-3">Date &amp; Stock</th>
                      <th className="py-2.5 px-3">SMC Setup</th>
                      <th className="py-2.5 px-3 text-right">Entry / SL / Target</th>
                      <th className="py-2.5 px-3 text-right">Exit / Qty</th>
                      <th className="py-2.5 px-3 text-right">P&amp;L / R-Multiple</th>
                      <th className="py-2.5 px-3">Thesis &amp; Lesson</th>
                      <th className="py-2.5 pl-3 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredJournal.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50">
                        <td className="py-3 pl-5 pr-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">
                            {entry.ticker}{' '}
                            <span
                              className={
                                entry.direction === 'LONG' ? 'text-emerald-700' : 'text-rose-700'
                              }
                            >
                              · {entry.direction}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-tabular mt-0.5">
                            {entry.entryDate} · {entry.timeframe} · {entry.status}
                          </div>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap text-slate-700 font-medium">
                          {SETUP_TYPE_LABELS[entry.setupType]}
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                          <div className="text-slate-900">E ₹{entry.entryPrice.toFixed(1)}</div>
                          <div className="text-[11px] text-slate-500">
                            SL ₹{entry.stopLoss.toFixed(1)} · T ₹{entry.targetPrice.toFixed(1)}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                          <div className="text-slate-900">
                            {entry.exitPrice ? `₹${entry.exitPrice.toFixed(1)}` : 'Open'}
                          </div>
                          <div className="text-[11px] text-slate-500">{entry.quantity} sh</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono-tabular whitespace-nowrap">
                          {entry.status === 'CLOSED' ? (
                            <>
                              <div
                                className={`font-semibold ${
                                  entry.realizedPnl >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                }`}
                              >
                                {entry.realizedPnl >= 0 ? '+' : ''}
                                {formatINR(entry.realizedPnl)}
                              </div>
                              <div className="text-[11px] text-slate-600">
                                {entry.rMultiple >= 0 ? '+' : ''}
                                {entry.rMultiple.toFixed(2)}R
                              </div>
                            </>
                          ) : (
                            <span className="text-blue-700 font-medium">Active</span>
                          )}
                        </td>
                        <td className="py-3 px-3 max-w-[240px]">
                          {entry.thesis && (
                            <div className="text-slate-700 truncate" title={entry.thesis}>
                              {entry.thesis}
                            </div>
                          )}
                          {entry.lesson && (
                            <div
                              className="text-[11px] text-slate-500 truncate mt-0.5"
                              title={entry.lesson}
                            >
                              Lesson: {entry.lesson}
                            </div>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                openJournalModalFromSetup({
                                  id: entry.id,
                                  symbol: entry.symbol,
                                  ticker: entry.ticker,
                                  companyName: entry.companyName,
                                  direction: entry.direction,
                                  timeframe: entry.timeframe,
                                  setupType: entry.setupType,
                                  entryPrice: entry.entryPrice,
                                  stopLoss: entry.stopLoss,
                                  targetPrice: entry.targetPrice,
                                  exitPrice: entry.exitPrice,
                                  quantity: entry.quantity,
                                  status: entry.status,
                                  entryDate: entry.entryDate,
                                  exitDate: entry.exitDate,
                                  thesis: entry.thesis,
                                  lesson: entry.lesson,
                                })
                              }
                              className="px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
                            >
                              {entry.status === 'OPEN' ? 'Close / Edit' : 'Edit'}
                            </button>
                            <button
                              type="button"
                              title="Delete Journal Entry"
                              onClick={() => void onDeleteJournalEntry(entry.id)}
                              className="p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDER-BLOCK.COM SIGNATURE: INSTANT CONTEXTUAL POPUP CHART MODAL */}
      {popupSymbol && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 flex items-center justify-center p-3 sm:p-5"
          onClick={() => setPopupSymbol(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl w-full max-w-5xl max-h-[92vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Popup Top Bar */}
            <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepPopupSymbol(-1)}
                    title="Previous setup (Left Arrow)"
                    className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => stepPopupSymbol(1)}
                    title="Next setup (Right Arrow)"
                    className="p-1 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">
                      {popupSymbol.replace(/\.(NS|BO)$/, '')}
                    </span>
                    <span className="text-xs text-slate-500">
                      {chartData?.companyName || ''} · {timeframe}
                    </span>
                  </div>
                  {chartData && (
                    <div className="flex items-center gap-2 text-xs font-mono-tabular">
                      <span className="font-semibold text-slate-900">
                        ₹{chartData.ltp.toFixed(2)}
                      </span>
                      <span
                        className={
                          chartData.dayChangePct >= 0
                            ? 'text-emerald-700 font-semibold'
                            : 'text-rose-700 font-semibold'
                        }
                      >
                        {formatPercent(chartData.dayChangePct)}
                      </span>
                      <span className="text-slate-500 font-sans">
                        · {isBeginner ? 'Clarity' : 'Quality'} {chartData.institutionalScore} ·{' '}
                        {plainStructureLabel(chartData.lastStructureBreak, isBeginner)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    { key: 'orderBlocks', label: isBeginner ? 'Zones' : 'OB' },
                    { key: 'liquidityTraps', label: isBeginner ? 'Traps' : 'Traps' },
                    { key: 'fvg', label: isBeginner ? 'Gaps' : 'FVG' },
                    { key: 'structureBreaks', label: isBeginner ? 'Trend' : 'BOS' },
                    { key: 'tradePlan', label: isBeginner ? 'Plan' : 'R:R' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() =>
                      setLayers((prev) => ({ ...prev, [item.key]: !prev[item.key] }))
                    }
                    className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                      layers[item.key]
                        ? 'bg-slate-900 border-slate-900 text-white'
                        : 'bg-white border-slate-200 text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => openFullChartView(popupSymbol)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0"
                >
                  <Maximize2 className="w-3.5 h-3.5" /> Full Blueprint
                </button>
                <button
                  type="button"
                  onClick={() => setPopupSymbol(null)}
                  aria-label="Close chart popup"
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Popup Body */}
            <div className="p-4 space-y-4">
              {chartLoading && (!chartData || chartData.symbol !== popupSymbol) ? (
                <div className="h-[340px] flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-slate-900" />
                  <span>Loading Order Block chart for {popupSymbol}...</span>
                </div>
              ) : chartData ? (
                <>
                  <OrderBlockChartCanvas
                    chart={chartData}
                    visibleBars={visibleBars}
                    layers={layers}
                    theme={chartSurface}
                    compact
                    isBeginner={isBeginner}
                  />

                  {/* Beginner Mode: Plain-English Trade Story & 5-Point Pre-Trade Checklist inside Quick Popup */}
                  {isBeginner && activeTradeStory && activeChecklist && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4">
                      <div className="lg:col-span-7 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-900">
                            {activeTradeStory.headline}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setPopupSymbol(null);
                              openLearnGuide('order_blocks');
                            }}
                            className="text-[11px] font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
                          >
                            Learn why →
                          </button>
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">
                          {activeTradeStory.whatHappened} {activeTradeStory.whereOrdersSit}
                        </p>
                        <p className="text-xs text-slate-800 leading-relaxed">
                          <strong>Plan:</strong> {activeTradeStory.actionPlan}
                        </p>
                      </div>

                      <PreTradeValidityChecklist
                        checklist={activeChecklist}
                        contextKey={`${chartData.symbol}:${chartData.timeframe}`}
                        compact
                        className="lg:col-span-5 lg:border-l lg:border-slate-200 lg:pl-4"
                      />
                    </div>
                  )}

                  {/* Compact Trade Plan + 1-Click Workspace Actions */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-1">
                    {chartData.tradePlan ? (
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono-tabular">
                        <span
                          className={`font-bold ${
                            chartData.tradePlan.direction === 'LONG'
                              ? 'text-emerald-700'
                              : 'text-rose-700'
                          }`}
                        >
                          {chartData.tradePlan.direction}
                        </span>
                        <span className="text-slate-700">
                          Entry{' '}
                          <strong className="text-slate-900">
                            ₹{chartData.tradePlan.entryLow.toFixed(1)}–
                            {chartData.tradePlan.entryHigh.toFixed(1)}
                          </strong>
                        </span>
                        <span className="text-rose-700">
                          SL <strong>₹{chartData.tradePlan.stopLoss.toFixed(1)}</strong>
                        </span>
                        <span className="text-emerald-700">
                          T1 <strong>₹{chartData.tradePlan.target1.toFixed(1)}</strong> (
                          {chartData.tradePlan.riskReward1}R)
                        </span>
                        <span className="text-slate-500 font-sans">
                          · {chartData.liquidityTrapLabel}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-slate-500">
                        No active unmitigated Order Block zone on {timeframe}.
                      </span>
                    )}

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {chartData.tradePlan && (
                        <>
                          <button
                            type="button"
                            disabled={busyActionKey === `bm_${chartData.symbol}`}
                            onClick={() =>
                              void handleBookmarkCandidate({
                                symbol: chartData.symbol,
                                ticker: chartData.ticker,
                                companyName: chartData.companyName,
                                sector: chartData.sector,
                                bias: chartData.bias,
                                activeOrderBlock:
                                  chartData.orderBlocks.find((o) => o.status !== 'MITIGATED') ??
                                  null,
                                tradePlan: chartData.tradePlan,
                                liquidityTrapLabel: chartData.liquidityTrapLabel,
                              })
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
                          >
                            <Bookmark className="w-3.5 h-3.5" /> Bookmark
                          </button>

                          <button
                            type="button"
                            disabled={busyActionKey === `algo_${chartData.symbol}`}
                            onClick={async () => {
                              const tp = chartData.tradePlan!;
                              setBusyActionKey(`algo_${chartData.symbol}`);
                              try {
                                await onSendToPaperAlgo({
                                  symbol: chartData.symbol,
                                  ticker: chartData.ticker,
                                  companyName: chartData.companyName,
                                  timeframe: chartData.timeframe,
                                  direction: tp.direction,
                                  entryPrice: tp.entryMid,
                                  stopLoss: tp.stopLoss,
                                  targetPrice: tp.target1,
                                  setupLabel: tp.basisLabel,
                                });
                                setPopupSymbol(null);
                              } finally {
                                setBusyActionKey(null);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 whitespace-nowrap shrink-0"
                          >
                            <Bot className="w-3.5 h-3.5" /> Paper Algo
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              const tp = chartData.tradePlan!;
                              setPopupSymbol(null);
                              onOpenLiveChart(chartData.symbol, {
                                avgBuyPrice: tp.entryMid,
                                stopLoss: tp.stopLoss,
                                targetPrice: tp.target1,
                              });
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                          >
                            <CandlestickChart className="w-3.5 h-3.5" /> Live Charts
                          </button>
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          onAddToWatchlist(
                            chartData.symbol,
                            chartData.companyName,
                            chartData.sector,
                            chartData.tradePlan?.entryMid
                          )
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                      >
                        <Eye className="w-3.5 h-3.5" /> Watchlist
                      </button>
                    </div>
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Log / Edit SMC Trade Journal Modal */}
      {journalModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {journalForm.id ? 'Update SMC Trade Journal Entry' : 'Log SMC Trade Entry'}
              </h3>
              <button
                type="button"
                onClick={() => setJournalModalOpen(false)}
                className="p-1 text-slate-500 hover:text-slate-800 rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitJournalForm(e)} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">NSE Symbol</span>
                  <input
                    type="text"
                    required
                    disabled={Boolean(journalForm.id)}
                    value={journalForm.symbol}
                    onChange={(e) =>
                      setJournalForm((f) => ({
                        ...f,
                        symbol: e.target.value.toUpperCase(),
                        ticker: e.target.value.toUpperCase().replace(/\.(NS|BO)$/, ''),
                      }))
                    }
                    placeholder="RELIANCE.NS"
                    className="w-full px-3 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-60"
                  />
                </label>

                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Direction</span>
                  <select
                    disabled={Boolean(journalForm.id)}
                    value={journalForm.direction}
                    onChange={(e) =>
                      setJournalForm((f) => ({
                        ...f,
                        direction: e.target.value as 'LONG' | 'SHORT',
                      }))
                    }
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg disabled:opacity-60"
                  >
                    <option value="LONG">LONG</option>
                    <option value="SHORT">SHORT</option>
                  </select>
                </label>

                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">SMC Setup Tag</span>
                  <select
                    disabled={Boolean(journalForm.id)}
                    value={journalForm.setupType}
                    onChange={(e) =>
                      setJournalForm((f) => ({
                        ...f,
                        setupType: e.target.value as ObJournalSetupType,
                      }))
                    }
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg disabled:opacity-60"
                  >
                    <option value="BULLISH_OB">Bullish OB Retest</option>
                    <option value="BEARISH_OB">Bearish OB Retest</option>
                    <option value="LIQUIDITY_SWEEP">Liquidity Sweep Reversal</option>
                    <option value="FVG_BOS">FVG Fill + BOS</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Entry (₹)</span>
                  <input
                    type="number"
                    step="0.05"
                    required
                    value={journalForm.entryPrice}
                    onChange={(e) => setJournalForm((f) => ({ ...f, entryPrice: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Stop-Loss (₹)</span>
                  <input
                    type="number"
                    step="0.05"
                    required
                    value={journalForm.stopLoss}
                    onChange={(e) => setJournalForm((f) => ({ ...f, stopLoss: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Target (₹)</span>
                  <input
                    type="number"
                    step="0.05"
                    required
                    value={journalForm.targetPrice}
                    onChange={(e) => setJournalForm((f) => ({ ...f, targetPrice: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </label>
                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Quantity</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={journalForm.quantity}
                    onChange={(e) => setJournalForm((f) => ({ ...f, quantity: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Trade Status</span>
                  <select
                    value={journalForm.status}
                    onChange={(e) =>
                      setJournalForm((f) => ({
                        ...f,
                        status: e.target.value as 'OPEN' | 'CLOSED',
                      }))
                    }
                    className="w-full px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </label>

                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Exit Price (₹)</span>
                  <input
                    type="number"
                    step="0.05"
                    disabled={journalForm.status !== 'CLOSED'}
                    value={journalForm.exitPrice}
                    onChange={(e) => setJournalForm((f) => ({ ...f, exitPrice: e.target.value }))}
                    placeholder={journalForm.status === 'CLOSED' ? 'Required' : 'When closed'}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-50"
                  />
                </label>

                <label className="text-xs text-slate-700 space-y-1">
                  <span className="font-medium">Entry Date</span>
                  <input
                    type="date"
                    required
                    value={journalForm.entryDate}
                    onChange={(e) => setJournalForm((f) => ({ ...f, entryDate: e.target.value }))}
                    className="w-full px-2.5 py-1.5 text-xs font-mono-tabular bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </label>
              </div>

              {journalForm.status === 'CLOSED' &&
                Number(journalForm.exitPrice) > 0 &&
                (() => {
                  const preview = computePnlAndR(
                    journalForm.direction,
                    Number(journalForm.entryPrice) || 0,
                    Number(journalForm.stopLoss) || 0,
                    Number(journalForm.exitPrice) || null,
                    Number(journalForm.quantity) || 1
                  );
                  return (
                    <div className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between text-xs font-mono-tabular">
                      <span className="font-sans text-slate-600">Calculated Outcome</span>
                      <span
                        className={`font-bold ${
                          preview.realizedPnl >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {preview.realizedPnl >= 0 ? '+' : ''}
                        {formatINR(preview.realizedPnl)} ({preview.rMultiple >= 0 ? '+' : ''}
                        {preview.rMultiple.toFixed(2)}R)
                      </span>
                    </div>
                  );
                })()}

              <label className="block text-xs text-slate-700 space-y-1">
                <span className="font-medium">
                  Pre-Trade Thesis (Order Block &amp; Liquidity Context)
                </span>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={journalForm.thesis}
                  onChange={(e) => setJournalForm((f) => ({ ...f, thesis: e.target.value }))}
                  placeholder="e.g. PDL swept on 15m, strong Bullish BOS left unmitigated OB with FVG..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </label>

              <label className="block text-xs text-slate-700 space-y-1">
                <span className="font-medium">Post-Trade Execution Lesson</span>
                <textarea
                  rows={2}
                  maxLength={600}
                  value={journalForm.lesson}
                  onChange={(e) => setJournalForm((f) => ({ ...f, lesson: e.target.value }))}
                  placeholder="e.g. Waited patiently for 50% OB equilibrium fill instead of chasing..."
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setJournalModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={journalSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {journalSaving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  {journalForm.id ? 'Save Changes' : 'Save to SMC Journal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
