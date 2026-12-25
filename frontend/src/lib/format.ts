export const CATEGORIES = [
  'Food & Dining',
  'Housing & Utilities',
  'Transport',
  'Shopping',
  'Subscriptions',
  'Others',
] as const;

export const CATEGORY_COLORS: Record<string, string> = {
  'Food & Dining': '#D46743',       // Terracotta Orange
  'Housing & Utilities': '#1A1A1A', // Deep Charcoal
  'Transport': '#E89B5B',           // Soft Apricot
  'Shopping': '#A65438',            // Burnt Terracotta
  'Subscriptions': '#6E665E',       // Warm Slate
  'Others': '#C8B8A6',              // Warm Sand
  'Income': '#486B59',              // Deep Sage
};

export const CATEGORY_BADGE_STYLES: Record<string, string> = {
  'Food & Dining': 'bg-terracotta-light text-terracotta-dark border-terracotta/20',
  'Housing & Utilities': 'bg-charcoal/10 text-charcoal border-charcoal/15',
  'Transport': 'bg-apricot-light text-apricot-dark border-apricot/30',
  'Shopping': 'bg-[#F0DDD5] text-[#8E3F25] border-[#D9B4A5]',
  'Subscriptions': 'bg-ivory-muted text-charcoal-muted border-ivory-border',
  'Others': 'bg-[#EFEBE5] text-charcoal-muted border-ivory-border',
  'Income': 'bg-sage-light text-sage border-sage/20',
};

export function formatINR(amount: number, decimals = 0): string {
  if (!Number.isFinite(amount)) return '₹0';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);
}

export function formatCompactINR(amount: number): string {
  const abs = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1)}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1)}k`;
  return `${sign}₹${Math.round(abs)}`;
}

export function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m) return ym;
  const d = new Date(y, m - 1, 1);
  return d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
}

export function formatDate(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatShortDate(iso: string): string {
  const d = new Date(iso.includes('T') ? iso : `${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}
