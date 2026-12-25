import React from 'react';
import type { LucideIcon } from 'lucide-react';

export const EmptyState: React.FC<{
  icon: LucideIcon;
  title: string;
  description: string;
  action?: React.ReactNode;
}> = ({ icon: Icon, title, description, action }) => (
  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ivory-border bg-ivory-light/60 px-6 py-14 text-center">
    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-apricot-light text-terracotta">
      <Icon className="h-6 w-6" />
    </div>
    <h3 className="mt-4 font-display text-lg font-semibold text-charcoal">{title}</h3>
    <p className="mt-1.5 max-w-md text-sm text-charcoal-muted">{description}</p>
    {action && <div className="mt-5">{action}</div>}
  </div>
);
