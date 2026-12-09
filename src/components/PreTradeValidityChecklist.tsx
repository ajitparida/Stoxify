import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertTriangle, Clock } from 'lucide-react';
import type { SetupChecklistItem, SetupValidityChecklist } from '../utils/beginnerIntelligence';

interface PreTradeValidityChecklistProps {
  checklist: SetupValidityChecklist;
  /** Changes when switching symbols or timeframes so checkmarks replay smoothly */
  contextKey: string;
  /** Compact variant used inside the quick chart popup modal */
  compact?: boolean;
  className?: string;
}

function AnimatedStatusIcon({
  status,
  delay,
  compact,
  reducedMotion,
}: {
  status: SetupChecklistItem['status'];
  delay: number;
  compact: boolean;
  reducedMotion: boolean;
}) {
  const sizeClass = compact ? 'w-3.5 h-3.5' : 'w-4 h-4';

  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${compact ? '' : 'mt-0.5'} ${sizeClass}`}>
      <AnimatePresence mode="wait" initial={true}>
        {status === 'pass' ? (
          <motion.span
            key="pass"
            initial={reducedMotion ? false : { scale: 0.65, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reducedMotion ? undefined : { scale: 0.7, opacity: 0 }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 26,
              delay: reducedMotion ? 0 : delay,
            }}
            className="relative inline-flex items-center justify-center w-full h-full"
          >
            {/* Subtle transient ripple ring on checkmark completion */}
            {!reducedMotion && (
              <motion.span
                aria-hidden="true"
                initial={{ scale: 0.75, opacity: 0.55 }}
                animate={{ scale: 1.55, opacity: 0 }}
                transition={{
                  duration: 0.55,
                  ease: [0.16, 1, 0.3, 1],
                  delay: delay + 0.08,
                }}
                className="absolute inset-0 rounded-full bg-emerald-400/45 pointer-events-none"
              />
            )}
            <svg
              viewBox="0 0 20 20"
              fill="none"
              className="w-full h-full text-emerald-600"
              aria-hidden="true"
            >
              <motion.circle
                cx="10"
                cy="10"
                r="8.25"
                stroke="currentColor"
                strokeWidth="1.75"
                fill="rgb(236 253 245)"
                initial={reducedMotion ? false : { pathLength: 0.25, opacity: 0.4 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{
                  duration: 0.32,
                  ease: [0.22, 1, 0.36, 1],
                  delay: reducedMotion ? 0 : delay,
                }}
              />
              <motion.path
                d="M6.4 10.35L8.9 12.85L13.9 7.55"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reducedMotion ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{
                  pathLength: {
                    duration: 0.32,
                    ease: [0.22, 1, 0.36, 1],
                    delay: reducedMotion ? 0 : delay + 0.1,
                  },
                  opacity: {
                    duration: 0.12,
                    delay: reducedMotion ? 0 : delay + 0.08,
                  },
                }}
              />
            </svg>
          </motion.span>
        ) : status === 'caution' ? (
          <motion.span
            key="caution"
            initial={reducedMotion ? false : { scale: 0.75, opacity: 0, rotate: -6 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={reducedMotion ? undefined : { scale: 0.75, opacity: 0 }}
            transition={{
              duration: 0.24,
              ease: [0.22, 1, 0.36, 1],
              delay: reducedMotion ? 0 : delay,
            }}
            className="inline-flex items-center justify-center w-full h-full"
          >
            <AlertTriangle className={compact ? 'w-3.5 h-3.5 text-amber-600' : 'w-4 h-4 text-amber-600'} />
          </motion.span>
        ) : (
          <motion.span
            key="wait"
            initial={reducedMotion ? false : { scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={reducedMotion ? undefined : { scale: 0.8, opacity: 0 }}
            transition={{
              duration: 0.22,
              ease: [0.22, 1, 0.36, 1],
              delay: reducedMotion ? 0 : delay,
            }}
            className="inline-flex items-center justify-center w-full h-full"
          >
            <Clock className={compact ? 'w-3.5 h-3.5 text-slate-400' : 'w-4 h-4 text-slate-400'} />
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
}

export function PreTradeValidityChecklist({
  checklist,
  contextKey,
  compact = false,
  className = '',
}: PreTradeValidityChecklistProps) {
  const reducedMotion = Boolean(useReducedMotion());
  const progressPct = Math.round((checklist.passedCount / Math.max(1, checklist.total)) * 100);

  const barColor =
    checklist.readinessTone === 'emerald'
      ? 'bg-emerald-500'
      : checklist.readinessTone === 'amber'
        ? 'bg-amber-500'
        : 'bg-slate-400';

  const toneTextColor =
    checklist.readinessTone === 'emerald'
      ? 'text-emerald-700'
      : checklist.readinessTone === 'amber'
        ? 'text-amber-700'
        : 'text-slate-600';

  return (
    <div className={`${compact ? 'space-y-2' : 'space-y-2.5'} ${className}`}>
      {/* Header + Animated Readiness Verdict */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span
            className={`${
              compact ? 'text-[11px] text-slate-800' : 'text-xs text-slate-900'
            } font-semibold`}
          >
            {compact ? 'Validity Check' : '5-Point Pre-Trade Validity Check'}{' '}
            <span className="font-mono-tabular">
              ({checklist.passedCount}/{checklist.total})
            </span>
          </span>

          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={`${contextKey}_${checklist.readinessLabel}`}
              initial={reducedMotion ? false : { opacity: 0, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: -3 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className={`${compact ? 'text-[11px]' : 'text-xs'} font-semibold shrink-0 ${toneTextColor}`}
            >
              {checklist.readinessLabel}
            </motion.span>
          </AnimatePresence>
        </div>

        {/* Smooth Spring Progress Strip */}
        <div className="w-full h-1 bg-slate-200/80 rounded-full overflow-hidden">
          <motion.div
            key={contextKey}
            initial={reducedMotion ? { width: `${progressPct}%` } : { width: '0%' }}
            animate={{ width: `${progressPct}%` }}
            transition={{
              type: 'spring',
              stiffness: 180,
              damping: 26,
              mass: 0.7,
            }}
            className={`h-full rounded-full transition-colors duration-300 ${barColor}`}
          />
        </div>
      </div>

      {/* Animated 5-Point Rows */}
      <div key={contextKey} className={compact ? 'space-y-1.5' : 'space-y-2'}>
        {checklist.checks.map((item, idx) => {
          const staggerDelay = idx * 0.055;
          return (
            <motion.div
              key={`${item.id}_${item.status}`}
              initial={reducedMotion ? false : { opacity: 0.45, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{
                duration: 0.24,
                ease: [0.22, 1, 0.36, 1],
                delay: reducedMotion ? 0 : staggerDelay,
              }}
              title={compact ? item.detail : undefined}
              className={`flex ${compact ? 'items-center gap-2 text-[11px]' : 'items-start gap-2 text-xs'} transition-colors`}
            >
              <AnimatedStatusIcon
                status={item.status}
                delay={staggerDelay}
                compact={compact}
                reducedMotion={reducedMotion}
              />
              {compact ? (
                <span
                  className={`truncate transition-colors duration-200 ${
                    item.status === 'pass'
                      ? 'text-slate-900 font-medium'
                      : 'text-slate-600'
                  }`}
                >
                  {item.label}
                </span>
              ) : (
                <div className="min-w-0 leading-relaxed">
                  <span
                    className={`font-medium transition-colors duration-200 ${
                      item.status === 'pass' ? 'text-slate-900' : 'text-slate-700'
                    }`}
                  >
                    {item.label}:
                  </span>{' '}
                  <span className="text-slate-600">{item.detail}</span>
                </div>
              )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
