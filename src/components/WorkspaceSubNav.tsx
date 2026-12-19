import type { LucideIcon } from 'lucide-react';

export interface WorkspaceSubNavItem<T extends string> {
  key: T;
  label: string;
  description: string;
  icon: LucideIcon;
  count?: number;
  alertCount?: number;
}

interface WorkspaceSubNavProps<T extends string> {
  items: Array<WorkspaceSubNavItem<T>>;
  activeKey: T;
  onChange: (key: T) => void;
}

export function WorkspaceSubNav<T extends string>({
  items,
  activeKey,
  onChange,
}: WorkspaceSubNavProps<T>) {
  const activeItem = items.find((item) => item.key === activeKey) ?? items[0];

  return (
    <div className="mb-4 sm:mb-5 bg-white border border-slate-200 rounded-xl px-3 py-2.5 sm:px-4 sm:py-3 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 sm:gap-3">
      <div
        className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-full lg:w-fit overflow-x-auto max-w-full"
        role="tablist"
      >
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onChange(item.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-white text-slate-900 shadow-xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span className="font-mono-tabular text-[11px] text-slate-400">
                  {item.count}
                </span>
              )}
              {typeof item.alertCount === 'number' && item.alertCount > 0 && (
                <span className="font-mono-tabular text-[11px] font-bold text-red-700">
                  {item.alertCount}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {activeItem && (
        <p className="text-xs text-slate-500 truncate">{activeItem.description}</p>
      )}
    </div>
  );
}
