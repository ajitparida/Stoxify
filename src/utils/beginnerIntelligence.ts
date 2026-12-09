import type {
  AiStrategyBasket,
  LiveResearchSignal,
  MarketQuote,
  ObChartResponse,
  ObScanCandidate,
  ObStructureBreakType,
  SymbolAiOutlook,
} from '../types/market';

export type LearnChapterId =
  | 'order_blocks'
  | 'liquidity_traps'
  | 'price_gaps'
  | 'trend_structure'
  | 'risk_reward'
  | 'chart_fundamentals';

export type TermKey =
  | 'bull_ob'
  | 'bear_ob'
  | 'ob_zone'
  | 'fvg'
  | 'bos'
  | 'choch'
  | 'liquidity_trap'
  | 'pdh_pdl'
  | 'rr_ratio'
  | 'atr'
  | 'clean_move'
  | 'ob_score'
  | 'ema_20'
  | 'sma_50'
  | 'sma_200'
  | 'rsi_14'
  | 'vol_ratio'
  | 'roce'
  | 'pe_ratio'
  | 'debt_equity'
  | 'confidence'
  | 'sharpe'
  | 'max_drawdown'
  | 'walk_forward'
  | 'win_rate'
  | 'expectancy';

export interface GlossaryEntry {
  plainLabel: string;
  proTerm: string;
  shortTip: string;
  example: string;
  chapterId: LearnChapterId;
}

export const TRADING_GLOSSARY: Record<TermKey, GlossaryEntry> = {
  bull_ob: {
    plainLabel: 'Big Buyer Zone',
    proTerm: 'Bullish Order Block (Bull OB)',
    shortTip:
      'A price band where large institutions stepped in heavily and pushed the stock sharply higher. When price dips back into this band, buyers often defend it again.',
    example: 'Wait for price to pull back into the green zone instead of chasing after a big jump.',
    chapterId: 'order_blocks',
  },
  bear_ob: {
    plainLabel: 'Big Seller Zone',
    proTerm: 'Bearish Order Block (Bear OB)',
    shortTip:
      'A price band where large institutions sold aggressively and pushed the stock sharply lower. Bounces back up into this zone often meet fresh selling pressure.',
    example: 'Avoid buying right underneath a fresh red seller zone—wait for it to clear first.',
    chapterId: 'order_blocks',
  },
  ob_zone: {
    plainLabel: 'Key Action Zone',
    proTerm: 'Order Block (OB) Zone',
    shortTip:
      'The exact price range left behind by the last opposing candle before a strong institutional breakout move.',
    example: 'Fresh (untested) zones tend to react more cleanly than zones touched many times.',
    chapterId: 'order_blocks',
  },
  fvg: {
    plainLabel: 'Price Gap',
    proTerm: 'Fair Value Gap (FVG)',
    shortTip:
      'A fast 3-candle price imbalance where buying or selling moved so quickly it left an unfilled gap. Markets frequently revisit these gaps like a magnet.',
    example: 'A Price Gap right next to a Big Buyer Zone adds extra confidence that price may bounce there.',
    chapterId: 'price_gaps',
  },
  bos: {
    plainLabel: 'Trend Confirmed',
    proTerm: 'Break of Structure (BOS)',
    shortTip:
      'Price closed cleanly beyond a previous swing high (in an uptrend) or swing low (in a downtrend), proving the current trend is still in control.',
    example: 'Bullish Trend Confirmed means buyers just proved they can push to a new high.',
    chapterId: 'trend_structure',
  },
  choch: {
    plainLabel: 'Trend Reversal',
    proTerm: 'Change of Character (CHoCH)',
    shortTip:
      'The very first structural clue that a trend may be flipping direction—breaking the last swing point against the prior trend.',
    example: 'Treat a Trend Reversal as an early heads-up to wait for a clean retest rather than guessing.',
    chapterId: 'trend_structure',
  },
  liquidity_trap: {
    plainLabel: 'Fake Breakout Trap',
    proTerm: 'Liquidity Sweep / Stop-Hunt',
    shortTip:
      'Price briefly spikes above an obvious high or below an obvious low to trigger stop-losses, then snaps right back inside—trapping late breakout traders.',
    example: 'A wick below Yesterday’s Low that closes back above it often fuels a sharp upward bounce.',
    chapterId: 'liquidity_traps',
  },
  pdh_pdl: {
    plainLabel: "Yesterday's High / Low",
    proTerm: 'PDH / PDL & Equal Highs/Lows (EQH/EQL)',
    shortTip:
      'Obvious price levels from the prior session or twin peaks/bottoms where many retail traders place stop-loss orders.',
    example: 'Watch how price behaves when it touches Yesterday’s High or Low—clean breakout or quick rejection?',
    chapterId: 'liquidity_traps',
  },
  rr_ratio: {
    plainLabel: 'Reward vs Risk',
    proTerm: 'Risk-to-Reward Ratio (R:R)',
    shortTip:
      'Compares how much you aim to gain at your Profit Goal versus how much you risk if your Safety Stop is hit.',
    example: '2.0R means aiming to make ₹2 for every ₹1 risked—so even winning half your trades is profitable.',
    chapterId: 'risk_reward',
  },
  atr: {
    plainLabel: 'Typical Swing Size',
    proTerm: 'ATR (14) — Average True Range',
    shortTip:
      'Measures how many rupees the stock normally moves per bar. Helps place a Safety Stop wide enough to avoid random noise.',
    example: 'If Typical Swing Size is ₹15, putting a stop ₹3 away will almost always get knocked out by noise.',
    chapterId: 'risk_reward',
  },
  clean_move: {
    plainLabel: 'Move Smoothness',
    proTerm: 'Clean Move Efficiency',
    shortTip:
      'Shows how much of today’s price range moved cleanly in one direction instead of chopping back and forth.',
    example: 'Above 65% indicates steady institutional conviction rather than messy sideways whipsaw.',
    chapterId: 'order_blocks',
  },
  ob_score: {
    plainLabel: 'Setup Clarity',
    proTerm: 'Institutional Quality Score (0–100)',
    shortTip:
      'A 0–100 blend of breakout strength, volume surge, trend break confirmation, and zone freshness.',
    example: 'Beginners should focus on setups scoring 72+ that are still close to their entry zone.',
    chapterId: 'order_blocks',
  },
  ema_20: {
    plainLabel: '20-Day Fast Trend Line',
    proTerm: 'EMA 20 (20-Period Exponential Moving Average)',
    shortTip:
      'Tracks the short-term average price while reacting quickly to recent sessions. Acts as a dynamic floor in healthy uptrends.',
    example: 'Price staying above the 20-Day Trend Line signals active short-term buyer control.',
    chapterId: 'chart_fundamentals',
  },
  sma_50: {
    plainLabel: '50-Day Medium Trend Line',
    proTerm: 'SMA 50 (50-Day Simple Moving Average)',
    shortTip:
      'The medium-term institutional trend gauge. Fund managers frequently watch pullbacks toward the 50-day average.',
    example: '20-Day above 50-Day trend line confirms aligned short- and medium-term momentum.',
    chapterId: 'chart_fundamentals',
  },
  sma_200: {
    plainLabel: '200-Day Long-Term Trend',
    proTerm: 'SMA 200 (200-Day Simple Moving Average)',
    shortTip:
      'The classic dividing line between a long-term bull trend (above) and a long-term downtrend (below).',
    example: 'Beginners generally get smoother results buying stocks trading above their 200-Day trend.',
    chapterId: 'chart_fundamentals',
  },
  rsi_14: {
    plainLabel: 'Momentum Meter',
    proTerm: 'RSI (14) — Relative Strength Index',
    shortTip:
      'A 0–100 speed gauge showing whether a stock is stretched too high (above 70 = overheated) or beaten down (below 35 = oversold).',
    example: 'Sweet spot for steady uptrends is typically 45–65—strong without being overheated.',
    chapterId: 'chart_fundamentals',
  },
  vol_ratio: {
    plainLabel: 'Trading Activity',
    proTerm: 'Volume Ratio vs. 20-Day Avg',
    shortTip:
      'Shows whether today’s share volume is quieter or busier than the past 20 trading days.',
    example: '1.5x or higher means unusually strong participation—confirming real interest behind a move.',
    chapterId: 'chart_fundamentals',
  },
  roce: {
    plainLabel: 'Business Efficiency',
    proTerm: 'ROCE — Return on Capital Employed (%)',
    shortTip:
      'Measures how effectively a company turns invested money into operating profit each year.',
    example: 'Above 15%–20% generally signals a high-quality, capital-efficient Indian business.',
    chapterId: 'chart_fundamentals',
  },
  pe_ratio: {
    plainLabel: 'Price vs Earnings',
    proTerm: 'P/E Ratio (Price-to-Earnings)',
    shortTip:
      'How many rupees investors pay for ₹1 of the company’s annual profit. Lower can mean better value; high expects rapid growth.',
    example: 'Compare a stock’s P/E against peers in the same sector rather than in isolation.',
    chapterId: 'chart_fundamentals',
  },
  debt_equity: {
    plainLabel: 'Debt Load',
    proTerm: 'Debt-to-Equity (D/E)',
    shortTip:
      'Compares a company’s borrowings against shareholders’ equity. Lower debt gives safer cushion during market downturns.',
    example: 'Below 0.5 is conservative for non-banking businesses.',
    chapterId: 'chart_fundamentals',
  },
  confidence: {
    plainLabel: 'Overall Setup Score',
    proTerm: 'Calibrated 4-Pillar Confidence (0–100%)',
    shortTip:
      'Combines trend health, live fundamentals, valuation safety, and historical pattern reliability into one transparent score.',
    example: 'Higher confidence means more independent pillars agree—not a guarantee of profit.',
    chapterId: 'chart_fundamentals',
  },
  sharpe: {
    plainLabel: 'Return Smoothness',
    proTerm: 'Sharpe Ratio',
    shortTip:
      'Measures how much return a strategy earned for each unit of bumpy volatility it put you through.',
    example: 'Above 1.0 is solid; above 1.5 means strong returns with relatively smooth equity curves.',
    chapterId: 'risk_reward',
  },
  max_drawdown: {
    plainLabel: 'Worst Peak-to-Drop',
    proTerm: 'Max Drawdown (%)',
    shortTip:
      'The largest historical fall from a peak balance to a trough before recovering—shows the emotional pain you would have felt.',
    example: 'A -12% worst drop is much easier for a beginner to stick with than a -35% drop.',
    chapterId: 'risk_reward',
  },
  walk_forward: {
    plainLabel: 'Real-World Past Test',
    proTerm: 'Walk-Forward Out-of-Sample Backtest',
    shortTip:
      'Tests the rule step-by-step on unseen historical months (without peeking into the future) to measure honest past performance.',
    example: 'Prevents misleading "hindsight" strategies that only worked by cherry-picking past data.',
    chapterId: 'risk_reward',
  },
  win_rate: {
    plainLabel: 'Winning Trade %',
    proTerm: 'Historical Win Rate (%)',
    shortTip:
      'Percentage of past test trades that ended in profit. Always read Win Rate together with Reward vs Risk.',
    example: 'Even a 45% win rate makes steady money if average wins are 2× bigger than average losses.',
    chapterId: 'risk_reward',
  },
  expectancy: {
    plainLabel: 'Average Gain per Trade',
    proTerm: 'Expectancy (Avg R / Avg Return)',
    shortTip:
      'The average profit or R-multiple earned per trade across both winners and losers combined.',
    example: 'Positive expectancy means repeating the disciplined rule has a mathematical edge over time.',
    chapterId: 'risk_reward',
  },
};

export function plainStructureLabel(kind: ObStructureBreakType | string, isBeginner: boolean): string {
  if (!isBeginner) {
    switch (kind) {
      case 'BOS_BULL':
        return 'Bull BOS';
      case 'BOS_BEAR':
        return 'Bear BOS';
      case 'CHOCH_BULL':
        return 'Bull CHoCH';
      case 'CHOCH_BEAR':
        return 'Bear CHoCH';
      default:
        return 'Consolidating';
    }
  }
  switch (kind) {
    case 'BOS_BULL':
      return 'Uptrend Confirmed';
    case 'BOS_BEAR':
      return 'Downtrend Confirmed';
    case 'CHOCH_BULL':
      return 'Flipping Upward';
    case 'CHOCH_BEAR':
      return 'Flipping Downward';
    default:
      return 'Moving Sideways';
  }
}

export interface ObTradeStory {
  headline: string;
  whatHappened: string;
  whereOrdersSit: string;
  actionPlan: string;
}

export function buildObTradeStory(
  source: Pick<
    ObChartResponse,
    | 'ticker'
    | 'ltp'
    | 'dayChangePct'
    | 'bias'
    | 'timeframe'
    | 'lastStructureBreak'
    | 'liquidityTrap'
    | 'liquidityTrapLabel'
    | 'tradePlan'
    | 'orderBlocks'
  >
): ObTradeStory {
  const tp = source.tradePlan;
  const activeOb = source.orderBlocks.find((o) => o.status !== 'MITIGATED') ?? null;
  const moveDir = source.dayChangePct >= 0 ? 'up' : 'down';
  const moveAbs = Math.abs(source.dayChangePct).toFixed(2);
  const trendText = plainStructureLabel(source.lastStructureBreak, true).toLowerCase();

  const hasTrap =
    source.liquidityTrap === 'BULL_TRAP_SWEEP' || source.liquidityTrap === 'BEAR_TRAP_SWEEP';

  const whatHappened = `${source.ticker} is trading at ₹${source.ltp.toFixed(1)} (${moveDir} ${moveAbs}% today) on the ${source.timeframe} chart with price ${trendText}.${
    hasTrap ? ` A fake breakout trap recently triggered (${source.liquidityTrapLabel}), shaking out early traders.` : ''
  }`;

  let whereOrdersSit = `No fresh institutional buyer or seller footprint is active on the ${source.timeframe} chart right now—try switching to 15m, 1H, or Daily.`;
  if (activeOb) {
    const zoneKind = activeOb.type === 'BULLISH' ? 'Big Buyer Zone' : 'Big Seller Zone';
    const freshness = activeOb.status === 'UNMITIGATED' ? 'still fresh (untouched)' : 'already tested once';
    const distPct =
      source.ltp >= activeOb.low && source.ltp <= activeOb.high
        ? 0
        : Math.min(
            Math.abs(source.ltp - activeOb.high),
            Math.abs(source.ltp - activeOb.low)
          ) /
          Math.max(1, source.ltp) *
          100;
    const locText =
      distPct === 0
        ? 'Price is sitting right inside this zone now.'
        : `Price is currently ${distPct.toFixed(2)}% away from this zone.`;
    whereOrdersSit = `There is a ${zoneKind} at ₹${activeOb.low.toFixed(1)}–₹${activeOb.high.toFixed(1)} that is ${freshness}. ${locText}`;
  }

  let headline = `${source.ticker}: Wait for a clearer footprint`;
  let actionPlan =
    'Patience is a position. Switch timeframes or check the Top 3 Clearest Setups for stocks sitting closer to an active zone.';

  if (tp) {
    const isLong = tp.direction === 'LONG';
    const distFromEntry = (Math.abs(source.ltp - tp.entryMid) / Math.max(1, source.ltp)) * 100;
    const inEntry = source.ltp >= tp.entryLow && source.ltp <= tp.entryHigh;

    headline = isLong
      ? inEntry
        ? `${source.ticker}: Price is at the Big Buyer Zone — watch for bounce`
        : `${source.ticker}: Buy setup — wait for a calm pullback to ₹${tp.entryMid.toFixed(1)}`
      : inEntry
        ? `${source.ticker}: Price is at the Big Seller Zone — caution / sell setup`
        : `${source.ticker}: Sell setup — watch for rejection near ₹${tp.entryMid.toFixed(1)}`;

    actionPlan = isLong
      ? `Instead of chasing at ₹${source.ltp.toFixed(1)}${distFromEntry > 1.8 ? ' (currently stretched away)' : ''}, watch for a calm entry near ₹${tp.entryLow.toFixed(1)}–₹${tp.entryHigh.toFixed(1)}. Place a Safety Stop at ₹${tp.stopLoss.toFixed(1)} (${tp.riskPct.toFixed(1)}% max risk) and aim for Profit Goal ₹${tp.target1.toFixed(1)} (${tp.riskReward1}× your risk).`
      : `Watch for price to stall near the Big Seller Zone at ₹${tp.entryLow.toFixed(1)}–₹${tp.entryHigh.toFixed(1)}. Protect downside/short risk with a Safety Stop at ₹${tp.stopLoss.toFixed(1)} (${tp.riskPct.toFixed(1)}% risk) and Profit Goal ₹${tp.target1.toFixed(1)} (${tp.riskReward1}× risk).`;
  }

  return { headline, whatHappened, whereOrdersSit, actionPlan };
}

export interface SetupChecklistItem {
  id: string;
  label: string;
  status: 'pass' | 'caution' | 'wait';
  detail: string;
}

export interface SetupValidityChecklist {
  passedCount: number;
  total: number;
  readinessLabel: 'Ready to Watch' | 'Wait for Pullback' | 'Skip / Chasing';
  readinessTone: 'emerald' | 'amber' | 'slate';
  checks: SetupChecklistItem[];
}

export function evaluateObSetupChecklist(
  source: Pick<
    ObChartResponse,
    | 'ltp'
    | 'bias'
    | 'institutionalScore'
    | 'cleanMoveRatio'
    | 'lastStructureBreak'
    | 'liquidityTrap'
    | 'tradePlan'
    | 'orderBlocks'
  >
): SetupValidityChecklist {
  const tp = source.tradePlan;
  const activeOb = source.orderBlocks.find((o) => o.status !== 'MITIGATED') ?? null;

  // 1. Clear Trend Direction
  const wantsLong = tp ? tp.direction === 'LONG' : source.bias !== 'BEARISH';
  const trendMatches = wantsLong
    ? source.lastStructureBreak === 'BOS_BULL' || source.lastStructureBreak === 'CHOCH_BULL'
    : source.lastStructureBreak === 'BOS_BEAR' || source.lastStructureBreak === 'CHOCH_BEAR';

  // 2. Fresh Zone
  const zoneFresh = activeOb !== null && activeOb.status === 'UNMITIGATED';
  const zoneTested = activeOb !== null && activeOb.status === 'TESTED';

  // 3. Good Entry Location (not chasing)
  let distPct: number | null = null;
  let inZone = false;
  if (activeOb) {
    inZone = source.ltp >= activeOb.low && source.ltp <= activeOb.high;
    distPct = inZone
      ? 0
      : (Math.min(Math.abs(source.ltp - activeOb.low), Math.abs(source.ltp - activeOb.high)) /
          Math.max(1, source.ltp)) *
        100;
  }
  const goodLocation = inZone || (distPct !== null && distPct <= 1.6);

  // 4. Healthy Reward vs Risk (>= 1.8R)
  const rr = tp?.riskReward1 ?? 0;
  const healthyRR = rr >= 1.8;

  // 5. Clean Move / No Conflicting Trap
  const trapSupports =
    (wantsLong && source.liquidityTrap === 'BEAR_TRAP_SWEEP') ||
    (!wantsLong && source.liquidityTrap === 'BULL_TRAP_SWEEP');
  const trapConflicts =
    (wantsLong && source.liquidityTrap === 'BULL_TRAP_SWEEP') ||
    (!wantsLong && source.liquidityTrap === 'BEAR_TRAP_SWEEP');
  const cleanMomentum = !trapConflicts && (source.cleanMoveRatio >= 0.45 || trapSupports);

  const checks: SetupChecklistItem[] = [
    {
      id: 'trend',
      label: '1. Clear Trend Direction',
      status: trendMatches ? 'pass' : 'wait',
      detail: trendMatches
        ? `${plainStructureLabel(source.lastStructureBreak, true)} supports this ${wantsLong ? 'buy' : 'sell'} idea.`
        : 'Structure is sideways or counter-trend—wait for a clearer break.',
    },
    {
      id: 'zone',
      label: '2. Active Buyer/Seller Zone',
      status: zoneFresh ? 'pass' : zoneTested ? 'caution' : 'wait',
      detail: zoneFresh
        ? 'Fresh (untouched) zone—first retests tend to react cleanest.'
        : zoneTested
          ? 'Zone was already tested once—still valid, watch reaction carefully.'
          : 'No active unmitigated zone detected on this timeframe.',
    },
    {
      id: 'location',
      label: '3. Good Price Location (Not Chasing)',
      status: goodLocation ? 'pass' : distPct !== null && distPct <= 3.0 ? 'caution' : 'wait',
      detail: inZone
        ? 'Price is right inside the entry zone now.'
        : distPct !== null
          ? `Price is ${distPct.toFixed(2)}% away—${distPct <= 1.6 ? 'close enough to watch closely.' : 'wait for price to come back instead of chasing.'}`
          : 'No entry zone level to anchor against.',
    },
    {
      id: 'rr',
      label: '4. Reward Is At Least 2× Risk',
      status: healthyRR ? 'pass' : rr > 0 ? 'caution' : 'wait',
      detail:
        rr > 0
          ? `Profit Goal offers ${rr.toFixed(1)}× the Safety Stop risk.`
          : 'No active trade plan to calculate Reward vs Risk.',
    },
    {
      id: 'quality',
      label: '5. Clean Price Action & No Conflict',
      status: cleanMomentum ? 'pass' : trapConflicts ? 'caution' : 'wait',
      detail: trapConflicts
        ? 'Caution: an opposing fakeout trap recently triggered nearby.'
        : trapSupports
          ? 'Bonus: a fakeout trap already shook out weak hands in your favor.'
          : source.cleanMoveRatio >= 0.45
            ? `Smooth directional flow (${Math.round(source.cleanMoveRatio * 100)}% clean move).`
            : 'Price action is choppy today—keep position size small or wait.',
    },
  ];

  const passedCount = checks.filter((c) => c.status === 'pass').length;
  let readinessLabel: SetupValidityChecklist['readinessLabel'] = 'Skip / Chasing';
  let readinessTone: SetupValidityChecklist['readinessTone'] = 'slate';

  if (passedCount >= 4 && tp && goodLocation) {
    readinessLabel = 'Ready to Watch';
    readinessTone = 'emerald';
  } else if (passedCount >= 3 && tp) {
    readinessLabel = 'Wait for Pullback';
    readinessTone = 'amber';
  }

  return {
    passedCount,
    total: 5,
    readinessLabel,
    readinessTone,
    checks,
  };
}

export interface BeginnerTopPick {
  candidate: ObScanCandidate;
  directionLabel: 'Buy Setup' | 'Sell Setup';
  readinessLabel: string;
  oneLineReason: string;
}

export function pickTopBeginnerSetups(candidates: ObScanCandidate[]): BeginnerTopPick[] {
  const eligible = candidates.filter(
    (c) =>
      c.activeOrderBlock &&
      c.activeOrderBlock.status !== 'MITIGATED' &&
      c.tradePlan &&
      c.tradePlan.riskReward1 >= 1.5
  );

  const scored = eligible
    .map((c) => {
      const dist = c.inZoneNow ? 0 : (c.distanceToZonePct ?? 5);
      const proximityBonus = c.inZoneNow ? 26 : dist <= 1.2 ? 20 : dist <= 2.5 ? 10 : 0;
      const freshBonus = c.activeOrderBlock?.status === 'UNMITIGATED' ? 8 : 3;
      const rrBonus = Math.min(12, ((c.tradePlan?.riskReward1 ?? 1.5) - 1) * 8);
      const clarityRank = c.institutionalScore * 0.7 + proximityBonus + freshBonus + rrBonus;
      return { candidate: c, clarityRank };
    })
    .sort((a, b) => b.clarityRank - a.clarityRank);

  // Try to give a balanced mix (at least 1 buy and 1 sell if available)
  const picks: ObScanCandidate[] = [];
  const topBuy = scored.find((s) => s.candidate.tradePlan?.direction === 'LONG')?.candidate;
  const topSell = scored.find((s) => s.candidate.tradePlan?.direction === 'SHORT')?.candidate;
  if (topBuy) picks.push(topBuy);
  if (topSell && picks.length < 3) picks.push(topSell);
  for (const s of scored) {
    if (picks.length >= 3) break;
    if (!picks.some((p) => p.symbol === s.candidate.symbol)) {
      picks.push(s.candidate);
    }
  }

  return picks.map((c) => {
    const isBuy = c.tradePlan?.direction === 'LONG';
    const zoneName = isBuy ? 'Big Buyer Zone' : 'Big Seller Zone';
    const loc = c.inZoneNow
      ? `Price is inside the ${zoneName} right now`
      : c.distanceToZonePct !== null
        ? `${zoneName} is ${c.distanceToZonePct.toFixed(1)}% away`
        : `Active ${zoneName} detected`;
    const trendHint =
      c.lastStructureBreak !== 'NONE'
        ? ` · ${plainStructureLabel(c.lastStructureBreak, true)}`
        : '';

    return {
      candidate: c,
      directionLabel: isBuy ? 'Buy Setup' : 'Sell Setup',
      readinessLabel: c.inZoneNow
        ? 'At Entry Zone'
        : c.distanceToZonePct !== null && c.distanceToZonePct <= 1.5
          ? 'Very Close'
          : 'Wait for Pullback',
      oneLineReason: `${loc}${trendHint}.`,
    };
  });
}

export function buildLiveChartBeginnerSummary(
  quote: MarketQuote,
  outlook?: SymbolAiOutlook | null
): {
  trendVerdict: string;
  momentumVerdict: string;
  plainSummary: string;
} {
  const above50 = quote.sma50 !== null && quote.price >= quote.sma50;
  const above200 = quote.sma200 !== null && quote.price >= quote.sma200;

  let trendVerdict = 'Sideways / Mixed Trend';
  if (above50 && above200) trendVerdict = 'Healthy Uptrend (above 50D & 200D lines)';
  else if (!above50 && above200) trendVerdict = 'Short-Term Pullback inside Long-Term Uptrend';
  else if (above50 && !above200) trendVerdict = 'Early Recovery (reclaiming 50D line)';
  else if (quote.sma50 !== null && quote.sma200 !== null) {
    trendVerdict = 'Downtrend (below 50D & 200D lines)';
  }

  let momentumVerdict = 'Calm / Balanced';
  if (quote.rsi14 !== null) {
    if (quote.rsi14 >= 70) momentumVerdict = `Overheated (Momentum ${quote.rsi14.toFixed(0)} — avoid chasing)`;
    else if (quote.rsi14 <= 35) momentumVerdict = `Oversold (Momentum ${quote.rsi14.toFixed(0)} — watch for stabilization)`;
    else if (quote.rsi14 >= 52) momentumVerdict = `Positive Buying Energy (Momentum ${quote.rsi14.toFixed(0)})`;
    else momentumVerdict = `Soft Momentum (${quote.rsi14.toFixed(0)})`;
  }

  const outlookHint = outlook
    ? ` Research model leans "${outlook.rating}" with a ${outlook.conviction.toLowerCase()}-conviction view and Safety Stop near ₹${outlook.suggestedStopLoss.toFixed(0)}.`
    : '';

  const plainSummary = `${quote.ticker} is ${quote.changePercent >= 0 ? 'up' : 'down'} ${Math.abs(quote.changePercent).toFixed(2)}% today at ₹${quote.price.toFixed(1)}. Trend check: ${trendVerdict.toLowerCase()}. Momentum: ${momentumVerdict.toLowerCase()}.${outlookHint}`;

  return { trendVerdict, momentumVerdict, plainSummary };
}

export function buildSignalBeginnerStory(signal: LiveResearchSignal): string {
  const livePrice = signal.liveQuote?.price ?? (signal.entryLow + signal.entryHigh) / 2;
  const upside =
    livePrice > 0 ? (((signal.targetPrice - livePrice) / livePrice) * 100).toFixed(1) : '0';
  const risk =
    livePrice > 0 ? (((livePrice - signal.stopLoss) / livePrice) * 100).toFixed(1) : '0';
  const inEntry = livePrice >= signal.entryLow && livePrice <= signal.entryHigh;

  return `${signal.ticker} is a ${signal.segment.toLowerCase()} idea ${
    inEntry
      ? 'trading inside its planned buy zone now'
      : `with planned entry near ₹${signal.entryLow.toFixed(0)}–₹${signal.entryHigh.toFixed(0)}`
  }. Profit Goal is ₹${signal.targetPrice.toFixed(0)} (+${upside}%) with a Safety Stop at ₹${signal.stopLoss.toFixed(0)} (-${Math.abs(Number(risk))}% max downside).`;
}

export function buildStrategyBeginnerSummary(strategy: AiStrategyBasket): string {
  const riskNote =
    strategy.riskProfile === 'Low'
      ? 'Steadier, lower-swing basket designed for calmer compounding.'
      : strategy.riskProfile === 'Moderate'
        ? 'Balanced mix of quality earnings and healthy price momentum for medium-term investors.'
        : 'Faster-moving basket targeting stronger trends—expect larger short-term swings.';
  return `${riskNote} Holds ${strategy.constituents.length} liquid NSE stocks and rebalances ${strategy.rebalanceCadence.toLowerCase()} so weak stocks rotate out automatically.`;
}
