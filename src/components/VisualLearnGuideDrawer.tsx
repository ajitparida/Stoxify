import { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Eye,
  X,
} from 'lucide-react';
import { useExperienceMode } from '../contexts/ExperienceModeContext';
import type { LearnChapterId } from '../utils/beginnerIntelligence';

interface VisualLearnGuideDrawerProps {
  onShowLiveExample: (chapter: LearnChapterId) => void;
}

interface GuideChapter {
  id: LearnChapterId;
  shortTitle: string;
  plainTitle: string;
  proTitle: string;
  summary: string;
  howToSpot: string[];
  beginnerRule: string;
  commonMistake: string;
  liveActionLabel: string;
}

const CHAPTERS: GuideChapter[] = [
  {
    id: 'order_blocks',
    shortTitle: 'Buyer & Seller Zones',
    plainTitle: 'Big Buyer & Seller Zones',
    proTitle: 'Bullish & Bearish Order Blocks (OB)',
    summary:
      'When large institutions buy or sell thousands of shares, they leave behind a visible price footprint—the last opposite candle right before a sharp breakout. When price calmly revisits that zone later, unfilled big orders often defend it.',
    howToSpot: [
      'Look for a green shaded Buyer Zone (below price) or red Seller Zone (above price).',
      '"Fresh" zones have never been retested yet and usually react more cleanly than old tested zones.',
      'The dashed middle line marks the 50% sweet-spot entry inside the zone.',
    ],
    beginnerRule:
      'Never chase a stock that already jumped 3% away from its Buyer Zone. Wait patiently for price to pull back near the zone first.',
    commonMistake:
      'Buying right underneath a fresh Red Seller Zone—even if the stock looks strong today, big sellers often wait there.',
    liveActionLabel: 'Open Smart Money Zones Live',
  },
  {
    id: 'liquidity_traps',
    shortTitle: 'Fakeout Traps',
    plainTitle: 'Fake Breakout Traps',
    proTitle: 'Liquidity Sweeps & Stop-Hunts (PDH / PDL / EQH / EQL)',
    summary:
      'Retail traders put stop-losses just above Yesterday’s High or just below Yesterday’s Low. Price often pokes briefly past that line, triggers those stops, and snaps right back inside—fueling a strong move the opposite way.',
    howToSpot: [
      'Watch the amber dashed horizontal lines labeled Yesterday’s High / Low or Equal Highs / Lows.',
      'An amber dot marks a candle wick that poked past the level but closed back inside.',
      'Combine a downward Fakeout Trap with a nearby Big Buyer Zone for high-clarity bounce ideas.',
    ],
    beginnerRule:
      'Wait for the candle to close before reacting to a breakout above Yesterday’s High. If it closes back below, it is a trap.',
    commonMistake:
      'Jumping into a breakout the instant price touches Yesterday’s High without waiting for confirmation.',
    liveActionLabel: 'Filter Live Fakeout Traps',
  },
  {
    id: 'price_gaps',
    shortTitle: 'Price Gaps',
    plainTitle: 'Price Gaps (Imbalance Magnets)',
    proTitle: 'Fair Value Gaps (FVG)',
    summary:
      'When buying or selling happens so urgently that candle 1 and candle 3 do not overlap, it leaves an unfilled price vacuum in the middle. Markets behave like magnets and frequently drift back to fill that gap.',
    howToSpot: [
      'Shown as subtle purple/indigo shaded bands extending to the right until price fills them.',
      'When an unfilled Price Gap sits right above a Big Buyer Zone, both zones act together as a stronger landing pad.',
    ],
    beginnerRule:
      'Use Price Gaps as confirmation alongside a Buyer/Seller Zone—not as a standalone buy button.',
    commonMistake:
      'Expecting every tiny gap to reverse price; focus on gaps created by strong high-volume breakout candles.',
    liveActionLabel: 'Inspect Price Gaps on Chart',
  },
  {
    id: 'trend_structure',
    shortTitle: 'Trend Breaks',
    plainTitle: 'Trend Confirmed vs. Trend Reversal',
    proTitle: 'Break of Structure (BOS) & Change of Character (CHoCH)',
    summary:
      'Price moves in zig-zag swings. Closing above a prior peak confirms buyers are still winning (Trend Confirmed). Closing below the last upward swing floor is the very first clue that control may be flipping (Trend Reversal).',
    howToSpot: [
      'Teal horizontal connectors mark upward breaks; rose connectors mark downward breaks.',
      'Trend Confirmed (BOS) means trade with the existing direction.',
      'Trend Reversal (CHoCH) warns you to stop chasing the old trend and wait for a new zone.',
    ],
    beginnerRule:
      'Stick to setups where Trend Confirmed and the Big Buyer/Seller Zone point in the same direction.',
    commonMistake:
      'Trying to catch a falling knife before even a single upward Trend Reversal appears.',
    liveActionLabel: 'See Live Trend Breaks',
  },
  {
    id: 'risk_reward',
    shortTitle: 'Safety & Risk',
    plainTitle: 'Safety Stop, Profit Goal & 1% Rule',
    proTitle: 'Risk-to-Reward (R:R), ATR & Position Sizing',
    summary:
      'Every Stoxify setup automatically draws a red Safety Stop (where the idea is proven wrong) and a green Profit Goal (at least 2× your risk). Sizing your shares so a stop-out costs only 1% of your capital protects you from any single bad trade.',
    howToSpot: [
      'Check the red/green R:R box on the right side of the chart—the green box should be at least twice as tall as the red box.',
      'Use the built-in Position Sizing calculator: enter your capital and 1% risk to get the exact safe share quantity.',
    ],
    beginnerRule:
      'Never risk more than 1% of your trading capital on one trade, and skip any setup offering less than 2× reward vs. risk.',
    commonMistake:
      'Buying a random round number of shares (like 100 shares) without checking how many rupees you lose if the Safety Stop hits.',
    liveActionLabel: 'Open Trade Blueprint & Sizer',
  },
  {
    id: 'chart_fundamentals',
    shortTitle: 'Charts & Screener',
    plainTitle: 'Trend Lines, Momentum & Business Quality',
    proTitle: 'EMA 20, SMA 50/200, RSI(14), ROCE & Confidence',
    summary:
      'Across Live Charts, Stock Screener, and Research Signals, combine price health with business strength: Moving Averages show the trend direction, Momentum Meter (RSI) warns if price is overheated, and Business Efficiency (ROCE) shows company quality.',
    howToSpot: [
      'Healthy Uptrend: Price sits above both the 50-Day and 200-Day trend lines.',
      'Balanced Momentum: RSI between 45 and 65 shows strength without overheating (>70 = stretched).',
      'Strong Business: ROCE above 15%–20% and low Debt-to-Equity (<0.5) flag durable Indian leaders.',
    ],
    beginnerRule:
      'Look for stocks where Price Trend, Momentum, and Business Quality all agree instead of relying on a single indicator.',
    commonMistake:
      'Buying a stock purely because RSI is low (<30) while the company is in a steep downtrend below its 200-Day line.',
    liveActionLabel: 'Explore Live Charts',
  },
];

function ChapterDiagram({ id }: { id: LearnChapterId }) {
  if (id === 'order_blocks') {
    return (
      <svg viewBox="0 0 520 210" className="w-full h-auto block rounded-lg bg-[#0b1220]">
        {/* Grid */}
        <line x1="20" y1="50" x2="500" y2="50" stroke="rgba(148,163,184,0.12)" />
        <line x1="20" y1="105" x2="500" y2="105" stroke="rgba(148,163,184,0.12)" />
        <line x1="20" y1="160" x2="500" y2="160" stroke="rgba(148,163,184,0.12)" />

        {/* Big Buyer Zone Band */}
        <rect
          x="95"
          y="132"
          width="385"
          height="36"
          fill="rgba(16,185,129,0.16)"
          stroke="rgba(52,211,153,0.8)"
          strokeWidth="1.2"
        />
        <line
          x1="95"
          y1="150"
          x2="480"
          y2="150"
          stroke="rgba(52,211,153,0.65)"
          strokeDasharray="4 3"
        />
        <text x="336" y="126" fill="#6ee7b7" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          Big Buyer Zone (Bull OB)
        </text>
        <text x="372" y="147" fill="#a7f3d0" fontSize="9" fontFamily="JetBrains Mono, monospace">
          50% Sweet Spot
        </text>

        {/* Candles leading down into OB */}
        <line x1="65" y1="98" x2="65" y2="132" stroke="#f43f5e" strokeWidth="1.5" />
        <rect x="59" y="104" width="12" height="22" fill="#f43f5e" rx="1" />
        {/* Last red candle = OB origin */}
        <line x1="108" y1="128" x2="108" y2="170" stroke="#f43f5e" strokeWidth="1.5" />
        <rect x="101" y="134" width="14" height="32" fill="#f43f5e" rx="1" />
        {/* Big green institutional impulse */}
        <line x1="150" y1="74" x2="150" y2="146" stroke="#10b981" strokeWidth="1.5" />
        <rect x="143" y="82" width="14" height="58" fill="#10b981" rx="1" />
        <line x1="190" y1="42" x2="190" y2="90" stroke="#10b981" strokeWidth="1.5" />
        <rect x="183" y="48" width="14" height="36" fill="#10b981" rx="1" />
        {/* Calm pullback into zone */}
        <line x1="230" y1="54" x2="230" y2="96" stroke="#f43f5e" strokeWidth="1.5" />
        <rect x="223" y="60" width="14" height="30" fill="#f43f5e" rx="1" />
        <line x1="270" y1="86" x2="270" y2="128" stroke="#f43f5e" strokeWidth="1.5" />
        <rect x="263" y="92" width="14" height="28" fill="#f43f5e" rx="1" />
        {/* Retest bounce inside Buyer Zone */}
        <line x1="312" y1="110" x2="312" y2="154" stroke="#10b981" strokeWidth="1.5" />
        <rect x="305" y="116" width="14" height="28" fill="#10b981" rx="1" />
        <circle cx="312" cy="148" r="5" fill="#38bdf8" stroke="#0b1220" strokeWidth="2" />
        <text x="275" y="192" fill="#7dd3fc" fontSize="10" fontWeight="600" fontFamily="sans-serif">
          Calm Entry on Retest
        </text>
        {/* Follow-through rally */}
        <line x1="355" y1="62" x2="355" y2="122" stroke="#10b981" strokeWidth="1.5" />
        <rect x="348" y="70" width="14" height="46" fill="#10b981" rx="1" />
        <line x1="398" y1="30" x2="398" y2="78" stroke="#10b981" strokeWidth="1.5" />
        <rect x="391" y="36" width="14" height="36" fill="#10b981" rx="1" />

        {/* Labels */}
        <text x="128" y="34" fill="#cbd5e1" fontSize="10" fontFamily="sans-serif">
          1. Sharp Institutional Jump
        </text>
        <text x="225" y="42" fill="#cbd5e1" fontSize="10" fontFamily="sans-serif">
          2. Wait for Dip
        </text>
        <text x="364" y="24" fill="#6ee7b7" fontSize="10" fontWeight="600" fontFamily="sans-serif">
          3. Bounce Away
        </text>
      </svg>
    );
  }

  if (id === 'liquidity_traps') {
    return (
      <svg viewBox="0 0 520 210" className="w-full h-auto block rounded-lg bg-[#0b1220]">
        {/* PDL dashed line */}
        <line x1="26" y1="138" x2="494" y2="138" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="6 4" />
        <text x="30" y="131" fill="#fbbf24" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          Yesterday&apos;s Low (PDL) — Retail Stops Sit Below Here
        </text>

        {/* Prior swings */}
        <path
          d="M 40 76 L 105 134 L 165 88 L 220 135 L 265 104"
          fill="none"
          stroke="#94a3b8"
          strokeWidth="2"
        />
        {/* Stop hunt wick below PDL */}
        <line x1="305" y1="106" x2="305" y2="174" stroke="#10b981" strokeWidth="2" />
        <rect x="297" y="112" width="16" height="22" fill="#10b981" rx="1" />
        <circle cx="305" cy="138" r="5.5" fill="#fbbf24" stroke="#0b1220" strokeWidth="2" />

        {/* Reversal rally */}
        <path
          d="M 313 114 L 365 74 L 415 86 L 475 34"
          fill="none"
          stroke="#10b981"
          strokeWidth="2.5"
        />
        <text x="242" y="192" fill="#fcd34d" fontSize="10.5" fontWeight="600" fontFamily="sans-serif">
          Fakeout Wick Sweeps Stops &amp; Closes Back Inside
        </text>
        <text x="380" y="54" fill="#6ee7b7" fontSize="10.5" fontWeight="600" fontFamily="sans-serif">
          Real Move Launches Upward
        </text>
      </svg>
    );
  }

  if (id === 'price_gaps') {
    return (
      <svg viewBox="0 0 520 210" className="w-full h-auto block rounded-lg bg-[#0b1220]">
        {/* Candle 1 */}
        <line x1="110" y1="132" x2="110" y2="180" stroke="#10b981" strokeWidth="1.5" />
        <rect x="102" y="142" width="16" height="30" fill="#10b981" rx="1" />
        <text x="95" y="196" fill="#94a3b8" fontSize="10" fontFamily="sans-serif">Bar 1</text>

        {/* Candle 2 - giant displacement */}
        <line x1="168" y1="54" x2="168" y2="152" stroke="#10b981" strokeWidth="1.5" />
        <rect x="160" y="62" width="16" height="82" fill="#10b981" rx="1" />
        <text x="153" y="196" fill="#94a3b8" fontSize="10" fontFamily="sans-serif">Bar 2</text>

        {/* Candle 3 */}
        <line x1="226" y1="28" x2="226" y2="86" stroke="#10b981" strokeWidth="1.5" />
        <rect x="218" y="38" width="16" height="40" fill="#10b981" rx="1" />
        <text x="211" y="196" fill="#94a3b8" fontSize="10" fontFamily="sans-serif">Bar 3</text>

        {/* FVG Band between Bar 1 high (132) and Bar 3 low (86) */}
        <rect
          x="168"
          y="86"
          width="310"
          height="46"
          fill="rgba(99,102,241,0.18)"
          stroke="rgba(129,140,248,0.7)"
          strokeWidth="1.2"
        />
        <text x="315" y="106" fill="#a5b4fc" fontSize="10.5" fontWeight="600" fontFamily="JetBrains Mono, monospace">
          Unfilled Price Gap (FVG)
        </text>
        <text x="315" y="122" fill="#c7d2fe" fontSize="9.5" fontFamily="sans-serif">
          No overlap between Bar 1 high &amp; Bar 3 low
        </text>

        {/* Pullback arrow into gap */}
        <path
          d="M 244 58 Q 290 72 308 108 Q 332 118 395 44"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="2"
          strokeDasharray="4 3"
        />
        <text x="355" y="34" fill="#7dd3fc" fontSize="10" fontWeight="600" fontFamily="sans-serif">
          Price dips to fill gap, then resumes
        </text>
      </svg>
    );
  }

  if (id === 'trend_structure') {
    return (
      <svg viewBox="0 0 520 210" className="w-full h-auto block rounded-lg bg-[#0b1220]">
        {/* Uptrend + BOS */}
        <path
          d="M 35 168 L 95 112 L 138 140 L 210 64 L 258 104 L 315 48"
          fill="none"
          stroke="#10b981"
          strokeWidth="2.3"
        />
        <line x1="95" y1="112" x2="180" y2="112" stroke="#2dd4bf" strokeWidth="1.4" strokeDasharray="4 2" />
        <text x="112" y="104" fill="#2dd4bf" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Trend Confirmed (BOS)
        </text>

        {/* Reversal CHoCH */}
        <path
          d="M 315 48 L 368 136 L 408 100 L 468 172"
          fill="none"
          stroke="#f43f5e"
          strokeWidth="2.3"
        />
        <line x1="258" y1="104" x2="364" y2="104" stroke="#fb7185" strokeWidth="1.5" strokeDasharray="2 2" />
        <text x="275" y="122" fill="#fb7185" fontSize="9.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Trend Reversal (CHoCH)
        </text>
        <text x="352" y="188" fill="#fda4af" fontSize="10" fontFamily="sans-serif">
          First break below prior floor warns of flip
        </text>
      </svg>
    );
  }

  if (id === 'risk_reward') {
    return (
      <svg viewBox="0 0 520 210" className="w-full h-auto block rounded-lg bg-[#0b1220]">
        {/* Reward Box (2R) */}
        <rect
          x="180"
          y="30"
          width="240"
          height="96"
          fill="rgba(16,185,129,0.16)"
          stroke="rgba(52,211,153,0.75)"
          strokeWidth="1.2"
        />
        {/* Risk Box (1R) */}
        <rect
          x="180"
          y="126"
          width="240"
          height="48"
          fill="rgba(244,63,94,0.16)"
          stroke="rgba(251,113,133,0.75)"
          strokeWidth="1.2"
        />
        {/* Entry Line */}
        <line x1="80" y1="126" x2="460" y2="126" stroke="#60a5fa" strokeWidth="2" />

        <text x="28" y="130" fill="#93c5fd" fontSize="10.5" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Entry ₹1,000
        </text>
        <text x="196" y="76" fill="#6ee7b7" fontSize="12" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Profit Goal: ₹1,040 (+2R)
        </text>
        <text x="196" y="94" fill="#a7f3d0" fontSize="10" fontFamily="sans-serif">
          Aim to make ₹2,000 if setup works
        </text>
        <text x="196" y="150" fill="#fda4af" fontSize="11" fontWeight="700" fontFamily="JetBrains Mono, monospace">
          Safety Stop: ₹980 (-1R)
        </text>
        <text x="196" y="166" fill="#fecdd3" fontSize="9.5" fontFamily="sans-serif">
          Max loss capped at ₹1,000 (1% of ₹1L capital = 50 shares)
        </text>
      </svg>
    );
  }

  // chart_fundamentals
  return (
    <svg viewBox="0 0 520 210" className="w-full h-auto block rounded-lg bg-[#0b1220]">
      {/* Price line */}
      <path
        d="M 35 162 L 95 142 L 155 148 L 220 112 L 290 118 L 365 78 L 430 84 L 485 46"
        fill="none"
        stroke="#f8fafc"
        strokeWidth="2.2"
      />
      {/* 20-Day Fast Trend Line */}
      <path
        d="M 35 168 Q 160 144 275 114 T 485 62"
        fill="none"
        stroke="#38bdf8"
        strokeWidth="1.8"
      />
      {/* 50-Day Medium Trend Line */}
      <path
        d="M 35 178 Q 190 162 315 138 T 485 96"
        fill="none"
        stroke="#f59e0b"
        strokeWidth="1.8"
        strokeDasharray="5 3"
      />
      <text x="345" y="42" fill="#f8fafc" fontSize="10" fontWeight="600" fontFamily="sans-serif">
        Live Price (Healthy Uptrend)
      </text>
      <text x="355" y="74" fill="#38bdf8" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
        20-Day Fast Line (EMA 20)
      </text>
      <text x="340" y="114" fill="#fbbf24" fontSize="10" fontWeight="600" fontFamily="JetBrains Mono, monospace">
        50-Day Medium Line (SMA 50)
      </text>
      <text x="34" y="198" fill="#94a3b8" fontSize="10" fontFamily="sans-serif">
        Sweet Spot: Price above both trend lines + Momentum (RSI) 45–65 + High Business Efficiency (ROCE)
      </text>
    </svg>
  );
}

export function VisualLearnGuideDrawer({ onShowLiveExample }: VisualLearnGuideDrawerProps) {
  const { learnGuideOpen, learnGuideChapter, openLearnGuide, closeLearnGuide } = useExperienceMode();

  useEffect(() => {
    if (!learnGuideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLearnGuide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [learnGuideOpen, closeLearnGuide]);

  if (!learnGuideOpen) return null;

  const activeChapter =
    CHAPTERS.find((c) => c.id === learnGuideChapter) ?? CHAPTERS[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/55 flex justify-end"
      onClick={closeLearnGuide}
    >
      <aside
        className="w-full max-w-2xl bg-white h-full border-l border-slate-200 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BookOpen className="w-4 h-4 text-blue-700 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 truncate">
                Stoxify Visual Learn Guide
              </h2>
              <p className="text-xs text-slate-500 truncate">
                Plain-English guide to Smart Money zones, traps, risk rules, and chart indicators
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeLearnGuide}
            aria-label="Close Learn Guide"
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Chapter Switcher Strip */}
        <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/70 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {CHAPTERS.map((chap, idx) => {
              const active = chap.id === activeChapter.id;
              return (
                <button
                  key={chap.id}
                  type="button"
                  onClick={() => openLearnGuide(chap.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-slate-900 text-white font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                  }`}
                >
                  {idx + 1}. {chap.shortTitle}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Chapter Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div>
            <div className="text-xs font-mono-tabular text-blue-700 font-medium">
              Pro term: {activeChapter.proTitle}
            </div>
            <h3 className="text-lg font-bold text-slate-900 mt-0.5">
              {activeChapter.plainTitle}
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 mt-1.5">
              {activeChapter.summary}
            </p>
          </div>

          {/* Crisp Visual Diagram */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <ChapterDiagram id={activeChapter.id} />
          </div>

          {/* How to Spot It */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Eye className="w-3.5 h-3.5 text-blue-700" />
              How to Spot It on Stoxify
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700">
              {activeChapter.howToSpot.map((point, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="font-mono-tabular text-slate-400 shrink-0">0{i + 1}.</span>
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Beginner Rule vs Common Mistake */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 pt-1">
            <div className="p-3.5 bg-emerald-50/60 border border-emerald-200/80 rounded-xl space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                Beginner Action Rule
              </div>
              <p className="text-xs leading-relaxed text-emerald-900/90">
                {activeChapter.beginnerRule}
              </p>
            </div>

            <div className="p-3.5 bg-amber-50/70 border border-amber-200/80 rounded-xl space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-950">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                Common Mistake to Avoid
              </div>
              <p className="text-xs leading-relaxed text-amber-950/90">
                {activeChapter.commonMistake}
              </p>
            </div>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-500">
            Educational guide · Not SEBI investment advice
          </span>
          <button
            type="button"
            onClick={() => {
              closeLearnGuide();
              onShowLiveExample(activeChapter.id);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            {activeChapter.liveActionLabel}
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>
    </div>
  );
}
