import React from 'react';
import { CheckCircle2, HelpCircle } from 'lucide-react';

export const ConfidencePill: React.FC<{
  confidence: number;
  needsConfirmation: boolean;
  userConfirmed: boolean;
}> = ({ confidence, needsConfirmation, userConfirmed }) => {
  const pct = Math.round(confidence * 100);
  if (userConfirmed) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sage-light px-2 py-0.5 text-[11px] font-medium text-sage">
        <CheckCircle2 className="h-3 w-3" />
        Verified
      </span>
    );
  }
  if (needsConfirmation) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-terracotta-light px-2 py-0.5 text-[11px] font-semibold text-terracotta-dark">
        <HelpCircle className="h-3 w-3" />
        {pct}% Review
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full bg-apricot-light px-2 py-0.5 text-[11px] font-medium text-apricot-dark">
      {pct}% NLP
    </span>
  );
};
