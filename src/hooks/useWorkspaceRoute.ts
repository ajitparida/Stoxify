import { useCallback, useEffect, useState } from 'react';

export type WorkspaceTab = 'overview' | 'wealth' | 'alerts' | 'markets' | 'lab';

export type WealthSubView = 'equities' | 'mutualFunds' | 'diagnostics';
export type MarketsSubView = 'zones' | 'charts' | 'screener' | 'signals' | 'strategies';
export type LabSubView = 'backtesting' | 'algo';
export type WorkspaceSubView = WealthSubView | MarketsSubView | LabSubView;

export const VALID_WORKSPACE_TABS: readonly WorkspaceTab[] = [
  'overview',
  'wealth',
  'alerts',
  'markets',
  'lab',
] as const;

const DEFAULT_SUBVIEW_BY_TAB: Partial<Record<WorkspaceTab, WorkspaceSubView>> = {
  wealth: 'equities',
  markets: 'zones',
  lab: 'backtesting',
};

const VALID_SUBVIEWS_BY_TAB: Record<WorkspaceTab, ReadonlySet<string>> = {
  overview: new Set(),
  wealth: new Set<WealthSubView>(['equities', 'mutualFunds', 'diagnostics']),
  alerts: new Set(),
  markets: new Set<MarketsSubView>(['zones', 'charts', 'screener', 'signals', 'strategies']),
  lab: new Set<LabSubView>(['backtesting', 'algo']),
};

/**
 * Maps legacy 10-tab URL parameters cleanly to the consolidated 5-workspace structure
 * so existing bookmarks and links continue to resolve to the exact intended screen.
 */
const LEGACY_TAB_MAP: Record<string, { tab: WorkspaceTab; view?: WorkspaceSubView }> = {
  portfolio: { tab: 'wealth', view: 'equities' },
  mutualFunds: { tab: 'wealth', view: 'mutualFunds' },
  diagnostics: { tab: 'wealth', view: 'diagnostics' },
  orderBlocks: { tab: 'markets', view: 'zones' },
  charts: { tab: 'markets', view: 'charts' },
  discovery: { tab: 'markets', view: 'screener' },
  backtesting: { tab: 'lab', view: 'backtesting' },
  algo: { tab: 'lab', view: 'algo' },
};

const TAB_SET = new Set<string>(VALID_WORKSPACE_TABS);

export interface ParsedWorkspaceRoute {
  tab: WorkspaceTab;
  view: WorkspaceSubView | null;
  symbol: string | null;
}

export function parseSymbolFromSearch(search: string): string | null {
  try {
    const params = new URLSearchParams(search);
    const raw = (params.get('symbol') || '').trim().toUpperCase();
    if (raw && /^[A-Z0-9^._-]{1,24}$/.test(raw)) {
      return raw;
    }
  } catch {
    // ignore malformed query strings
  }
  return null;
}

export function parseRouteFromSearch(search: string): ParsedWorkspaceRoute {
  const symbol = parseSymbolFromSearch(search);
  try {
    const params = new URLSearchParams(search);
    const rawTab = (params.get('tab') || '').trim();
    const rawView = (params.get('view') || '').trim();

    if (rawTab && LEGACY_TAB_MAP[rawTab]) {
      const mapped = LEGACY_TAB_MAP[rawTab];
      const allowed = VALID_SUBVIEWS_BY_TAB[mapped.tab];
      const view =
        rawView && allowed.has(rawView)
          ? (rawView as WorkspaceSubView)
          : (mapped.view ?? DEFAULT_SUBVIEW_BY_TAB[mapped.tab] ?? null);
      return { tab: mapped.tab, view, symbol };
    }

    if (TAB_SET.has(rawTab)) {
      const tab = rawTab as WorkspaceTab;
      const allowed = VALID_SUBVIEWS_BY_TAB[tab];
      const view =
        rawView && allowed.has(rawView)
          ? (rawView as WorkspaceSubView)
          : (DEFAULT_SUBVIEW_BY_TAB[tab] ?? null);
      return { tab, view, symbol };
    }
  } catch {
    // ignore malformed query strings
  }
  return { tab: 'overview', view: null, symbol };
}

export function parseTabFromSearch(search: string): WorkspaceTab {
  return parseRouteFromSearch(search).tab;
}

export function buildWorkspaceSearch(
  tab: WorkspaceTab,
  options?: { view?: WorkspaceSubView | null; symbol?: string | null }
): string {
  const params = new URLSearchParams();
  if (tab !== 'overview') {
    params.set('tab', tab);
  }
  const defaultView = DEFAULT_SUBVIEW_BY_TAB[tab];
  if (options?.view && options.view !== defaultView && VALID_SUBVIEWS_BY_TAB[tab].has(options.view)) {
    params.set('view', options.view);
  }
  if (tab === 'markets' && options?.view === 'charts' && options?.symbol) {
    params.set('symbol', options.symbol.toUpperCase());
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function useWorkspaceRoute() {
  const initial =
    typeof window !== 'undefined'
      ? parseRouteFromSearch(window.location.search)
      : { tab: 'overview' as WorkspaceTab, view: null, symbol: null };

  const [activeTab, setActiveTabState] = useState<WorkspaceTab>(initial.tab);
  const [wealthView, setWealthViewState] = useState<WealthSubView>(
    initial.tab === 'wealth' && initial.view ? (initial.view as WealthSubView) : 'equities'
  );
  const [marketsView, setMarketsViewState] = useState<MarketsSubView>(
    initial.tab === 'markets' && initial.view ? (initial.view as MarketsSubView) : 'zones'
  );
  const [labView, setLabViewState] = useState<LabSubView>(
    initial.tab === 'lab' && initial.view ? (initial.view as LabSubView) : 'backtesting'
  );
  const [selectedChartSymbol, setSelectedChartSymbolState] = useState<string>(
    initial.symbol ?? '^NSEI'
  );

  const syncHistory = useCallback(
    (tab: WorkspaceTab, view?: WorkspaceSubView | null, symbol?: string | null) => {
      if (typeof window === 'undefined' || !window.history?.pushState) return;
      try {
        const nextSearch = buildWorkspaceSearch(tab, { view, symbol });
        const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
        const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
        if (nextUrl !== currentUrl) {
          window.history.pushState({ tab, view: view ?? null, symbol: symbol ?? null }, '', nextUrl);
        }
      } catch {
        // ignore restricted history API errors inside sandboxed iframes
      }
    },
    []
  );

  const navigate = useCallback(
    (tab: WorkspaceTab, view?: WorkspaceSubView | null, symbol?: string | null) => {
      let resolvedView: WorkspaceSubView | null = view ?? null;
      if (tab === 'wealth') {
        const v: WealthSubView =
          view && VALID_SUBVIEWS_BY_TAB.wealth.has(view) ? (view as WealthSubView) : wealthView;
        setWealthViewState(v);
        resolvedView = v;
      } else if (tab === 'markets') {
        const v: MarketsSubView =
          view && VALID_SUBVIEWS_BY_TAB.markets.has(view) ? (view as MarketsSubView) : marketsView;
        setMarketsViewState(v);
        resolvedView = v;
      } else if (tab === 'lab') {
        const v: LabSubView =
          view && VALID_SUBVIEWS_BY_TAB.lab.has(view) ? (view as LabSubView) : labView;
        setLabViewState(v);
        resolvedView = v;
      } else {
        resolvedView = null;
      }

      const resolvedSymbol =
        tab === 'markets' && resolvedView === 'charts'
          ? (symbol?.trim().toUpperCase() || selectedChartSymbol)
          : null;
      if (resolvedSymbol) {
        setSelectedChartSymbolState(resolvedSymbol);
      }

      setActiveTabState(tab);
      syncHistory(tab, resolvedView, resolvedSymbol);
    },
    [wealthView, marketsView, labView, selectedChartSymbol, syncHistory]
  );

  const setActiveTab = useCallback(
    (next: WorkspaceTab) => {
      navigate(next);
    },
    [navigate]
  );

  const setWealthView = useCallback(
    (view: WealthSubView) => {
      setWealthViewState(view);
      setActiveTabState('wealth');
      syncHistory('wealth', view, null);
    },
    [syncHistory]
  );

  const setMarketsView = useCallback(
    (view: MarketsSubView) => {
      setMarketsViewState(view);
      setActiveTabState('markets');
      syncHistory('markets', view, view === 'charts' ? selectedChartSymbol : null);
    },
    [selectedChartSymbol, syncHistory]
  );

  const setLabView = useCallback(
    (view: LabSubView) => {
      setLabViewState(view);
      setActiveTabState('lab');
      syncHistory('lab', view, null);
    },
    [syncHistory]
  );

  const setSelectedChartSymbol = useCallback(
    (symbol: string) => {
      const normalized = symbol.trim().toUpperCase() || '^NSEI';
      setSelectedChartSymbolState(normalized);
      if (activeTab === 'markets' && marketsView === 'charts') {
        syncHistory('markets', 'charts', normalized);
      }
    },
    [activeTab, marketsView, syncHistory]
  );

  const navigateToChart = useCallback(
    (symbol: string) => {
      const normalized = symbol.trim().toUpperCase() || '^NSEI';
      setSelectedChartSymbolState(normalized);
      setMarketsViewState('charts');
      setActiveTabState('markets');
      syncHistory('markets', 'charts', normalized);
    },
    [syncHistory]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePopState = () => {
      const parsed = parseRouteFromSearch(window.location.search);
      setActiveTabState(parsed.tab);
      if (parsed.tab === 'wealth' && parsed.view) {
        setWealthViewState(parsed.view as WealthSubView);
      } else if (parsed.tab === 'markets' && parsed.view) {
        setMarketsViewState(parsed.view as MarketsSubView);
      } else if (parsed.tab === 'lab' && parsed.view) {
        setLabViewState(parsed.view as LabSubView);
      }
      if (parsed.symbol) {
        setSelectedChartSymbolState(parsed.symbol);
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  return {
    activeTab,
    setActiveTab,
    wealthView,
    setWealthView,
    marketsView,
    setMarketsView,
    labView,
    setLabView,
    navigate,
    selectedChartSymbol,
    setSelectedChartSymbol,
    navigateToChart,
  };
}
