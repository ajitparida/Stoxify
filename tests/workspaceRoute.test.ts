import { describe, expect, it } from 'vitest';
import {
  buildWorkspaceSearch,
  parseRouteFromSearch,
  parseSymbolFromSearch,
  parseTabFromSearch,
} from '../src/hooks/useWorkspaceRoute';

describe('useWorkspaceRoute URL helpers', () => {
  it('parses canonical 5-workspace routes and sub-views cleanly', () => {
    expect(parseRouteFromSearch('')).toEqual({ tab: 'overview', view: null, symbol: null });
    expect(parseRouteFromSearch('?tab=wealth')).toEqual({
      tab: 'wealth',
      view: 'equities',
      symbol: null,
    });
    expect(parseRouteFromSearch('?tab=wealth&view=mutualFunds')).toEqual({
      tab: 'wealth',
      view: 'mutualFunds',
      symbol: null,
    });
    expect(parseRouteFromSearch('?tab=alerts')).toEqual({
      tab: 'alerts',
      view: null,
      symbol: null,
    });
    expect(parseRouteFromSearch('?tab=markets&view=charts&symbol=RELIANCE.NS')).toEqual({
      tab: 'markets',
      view: 'charts',
      symbol: 'RELIANCE.NS',
    });
    expect(parseRouteFromSearch('?tab=lab&view=algo')).toEqual({
      tab: 'lab',
      view: 'algo',
      symbol: null,
    });
    expect(parseTabFromSearch('?tab=unknown_tab')).toBe('overview');
  });

  it('resolves legacy 10-tab URL bookmarks seamlessly into the 5-workspace structure', () => {
    expect(parseRouteFromSearch('?tab=portfolio')).toEqual({
      tab: 'wealth',
      view: 'equities',
      symbol: null,
    });
    expect(parseRouteFromSearch('?tab=mutualFunds')).toEqual({
      tab: 'wealth',
      view: 'mutualFunds',
      symbol: null,
    });
    expect(parseRouteFromSearch('?tab=diagnostics')).toEqual({
      tab: 'wealth',
      view: 'diagnostics',
      symbol: null,
    });
    expect(parseRouteFromSearch('?tab=orderBlocks')).toEqual({
      tab: 'markets',
      view: 'zones',
      symbol: null,
    });
    expect(parseRouteFromSearch('?tab=charts&symbol=TCS.NS')).toEqual({
      tab: 'markets',
      view: 'charts',
      symbol: 'TCS.NS',
    });
    expect(parseRouteFromSearch('?tab=algo')).toEqual({
      tab: 'lab',
      view: 'algo',
      symbol: null,
    });
  });

  it('parses valid ticker symbols and rejects unsafe query characters', () => {
    expect(parseSymbolFromSearch('?tab=markets&view=charts&symbol=tcs.ns')).toBe('TCS.NS');
    expect(parseSymbolFromSearch('?tab=markets&view=charts&symbol=%5ENSEI')).toBe('^NSEI');
    expect(parseSymbolFromSearch('?tab=markets&view=charts&symbol=<script>')).toBeNull();
    expect(parseSymbolFromSearch('')).toBeNull();
  });

  it('builds clean shareable search query strings omitting default sub-views', () => {
    expect(buildWorkspaceSearch('overview')).toBe('');
    expect(buildWorkspaceSearch('wealth', { view: 'equities' })).toBe('?tab=wealth');
    expect(buildWorkspaceSearch('wealth', { view: 'mutualFunds' })).toBe(
      '?tab=wealth&view=mutualFunds'
    );
    expect(buildWorkspaceSearch('markets', { view: 'charts', symbol: 'infy.ns' })).toBe(
      '?tab=markets&view=charts&symbol=INFY.NS'
    );
  });
});
