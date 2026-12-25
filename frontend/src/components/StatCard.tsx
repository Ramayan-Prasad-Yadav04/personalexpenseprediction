import React from 'react';
import type { LucideIcon } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'terracotta' | 'apricot' | 'sage' | 'charcoal';
  icon: LucideIcon;
  highlight?: boolean;
}

const BADGE_CLASSES = {
  terracotta: 'bg-terracotta-light text-terracotta-dark',
  apricot: 'bg-apricot-light text-apricot-dark',
  sage: 'bg-sage-light text-sage',
  charcoal: 'bg-ivory-muted text-charcoal-muted',
};

export const StatCard: React.FC<StatCardProps> = ({
  label,
  value,
  subtitle,
  badge,
  badgeTone = 'charcoal',
  icon: Icon,
  highlight = false,
}) => {
  return (
    <div
      className={`rounded-2xl border p-5 transition-all hover:-translate-y-0.5 ${
        highlight
          ? 'bg-charcoal border-charcoal text-ivory shadow-soft'
          : 'bg-ivory-light border-ivory-border text-charcoal shadow-card'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          className={`text-xs font-semibold uppercase tracking-wider ${
            highlight ? 'text-ivory/65' : 'text-charcoal-muted'
          }`}
        >
          {label}
        </span>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
            highlight
              ? 'bg-terracotta text-white'
              : 'bg-ivory-muted text-terracotta'
          }`}
        >
          <Icon className="h-4 w-4" />
        </span>
      </div>
      <div
        className={`mt-3 font-display text-2xl font-semibold tracking-tight sm:text-[28px] ${
          highlight ? 'text-ivory' : 'text-charcoal'
        }`}
      >
        {value}
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {badge && (
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              highlight
                ? 'bg-apricot/20 text-apricot-light'
                : BADGE_CLASSES[badgeTone]
            }`}
          >
            {badge}
          </span>
        )}
        {subtitle && (
          <span
            className={`text-xs ${
              highlight ? 'text-ivory/65' : 'text-charcoal-subtle'
            }`}
          >
            {subtitle}
          </span>
        )}
      </div>
    </div>
  );
};
