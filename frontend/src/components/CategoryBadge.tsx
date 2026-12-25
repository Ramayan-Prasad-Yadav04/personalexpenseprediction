import React from 'react';
import { CATEGORY_BADGE_STYLES } from '../lib/format';

export const CategoryBadge: React.FC<{ category: string; className?: string }> = ({
  category,
  className = '',
}) => {
  const style =
    CATEGORY_BADGE_STYLES[category] ??
    'bg-ivory-muted text-charcoal-muted border-ivory-border';
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${style} ${className}`}
    >
      {category}
    </span>
  );
};
