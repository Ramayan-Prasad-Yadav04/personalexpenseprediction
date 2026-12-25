import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { CategoryBadge } from '../components/CategoryBadge';
import { ConfidencePill } from '../components/ConfidencePill';
import { apiRequest } from '../lib/api';
import { CATEGORIES, formatDate, formatINR } from '../lib/format';
import type { Transaction, TransactionListResponse } from '../types';

export const TransactionsPage: React.FC<{ onDataMutated: () => void }> = ({ onDataMutated }) => {
  const [items, setItems] = useState<Transaction[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [txType, setTxType] = useState('all');
  const [onlyReview, setOnlyReview] = useState(false);
  const [onlyAnomalies, setOnlyAnomalies] = useState(false);
  const [loading, setLoading] = useState(true);

  const [showAdd, setShowAdd] = useState(false);
  const [newDate, setNewDate] = useState(new Date().toISOString().slice(0, 10));
  const [newNarr, setNewNarr] = useState('');
  const [newAmount, setNewAmount] = useState('');
  const [newType, setNewType] = useState<'debit' | 'credit'>('debit');
  const [newCat, setNewCat] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formErr, setFormErr] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize),
      });
      if (search.trim()) qs.set('search', search.trim());
      if (category !== 'All') qs.set('category', category);
      if (txType !== 'all') qs.set('tx_type', txType);
      if (onlyReview) qs.set('needs_confirmation', 'true');
      if (onlyAnomalies) qs.set('only_anomalies', 'true');

      const res = await apiRequest<TransactionListResponse>(`/api/transactions?${qs.toString()}`);
      setItems(res.items);
      setTotal(res.total);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [page, category, txType, onlyReview, onlyAnomalies]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    load();
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErr(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/transactions', {
        method: 'POST',
        body: JSON.stringify({
          tx_date: newDate,
          raw_narration: newNarr,
          amount: Number(newAmount),
          tx_type: newType,
          category: newType === 'debit' && newCat ? newCat : undefined,
        }),
      });
      setNewNarr('');
      setNewAmount('');
      setNewCat('');
      setShowAdd(false);
      await load();
      onDataMutated();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Failed to add transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCategoryChange = async (txId: number, cat: string) => {
    await apiRequest(`/api/transactions/${txId}/confirm?category=${encodeURIComponent(cat)}`, {
      method: 'POST',
    });
    await load();
    onDataMutated();
  };

  const handleDelete = async (txId: number) => {
    if (!window.confirm('Delete this transaction permanently?')) return;
    await apiRequest(`/api/transactions/${txId}`, { method: 'DELETE' });
    await load();
    onDataMutated();
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-terracotta">
            Normalized Ledger
          </p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-charcoal">
            Transactions
          </h1>
          <p className="mt-1 text-sm text-charcoal-muted">
            {total.toLocaleString('en-IN')} matching records · Change any category inline to train
            your NLP model
          </p>
        </div>
        <button onClick={() => setShowAdd(true)} className="btn-primary">
          <Plus className="h-4 w-4" />
          Add Transaction
        </button>
      </div>

      {/* Filters Card */}
      <div className="card p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <form onSubmit={handleSearchSubmit} className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-subtle" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, UPI narration, or category…"
              className="input-field pl-10"
            />
          </form>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="input-field w-auto min-w-[165px]"
            >
              <option value="All">All Categories</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
              <option value="Income">Income</option>
            </select>

            <select
              value={txType}
              onChange={(e) => {
                setTxType(e.target.value);
                setPage(1);
              }}
              className="input-field w-auto min-w-[125px]"
            >
              <option value="all">Debit & Credit</option>
              <option value="debit">Debits only</option>
              <option value="credit">Credits only</option>
            </select>

            <button
              type="button"
              onClick={() => {
                setOnlyReview((v) => !v);
                setPage(1);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                onlyReview
                  ? 'border-apricot bg-apricot text-charcoal'
                  : 'border-ivory-border bg-ivory-light text-charcoal-muted hover:bg-ivory-muted'
              }`}
            >
              Needs Review
            </button>

            <button
              type="button"
              onClick={() => {
                setOnlyAnomalies((v) => !v);
                setPage(1);
              }}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                onlyAnomalies
                  ? 'border-terracotta bg-terracotta text-white'
                  : 'border-ivory-border bg-ivory-light text-charcoal-muted hover:bg-ivory-muted'
              }`}
            >
              Anomalies
            </button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead>
              <tr className="border-b border-ivory-border bg-ivory-muted/60 text-[11px] font-bold uppercase tracking-wider text-charcoal-muted">
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5">Narration & Cleaned Token</th>
                <th className="px-5 py-3.5">Category</th>
                <th className="px-5 py-3.5">Confidence</th>
                <th className="px-5 py-3.5 text-right">Amount</th>
                <th className="px-5 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ivory-border/70">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-charcoal-muted">
                    Loading transactions…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-charcoal-muted">
                    No transactions match your current filters.
                  </td>
                </tr>
              ) : (
                items.map((tx) => (
                  <tr
                    key={tx.id}
                    className={`transition hover:bg-ivory/70 ${
                      tx.is_anomaly ? 'bg-terracotta-light/25' : ''
                    }`}
                  >
                    <td className="whitespace-nowrap px-5 py-3.5 text-xs font-medium text-charcoal-muted">
                      {formatDate(tx.tx_date)}
                    </td>
                    <td className="max-w-xs px-5 py-3.5">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-charcoal">
                          {tx.raw_narration}
                        </span>
                        {tx.is_anomaly && (
                          <span
                            title="Flagged as anomaly"
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-terracotta px-2 py-0.5 text-[10px] font-bold text-white"
                          >
                            <AlertTriangle className="h-2.5 w-2.5" />
                            Outlier
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-charcoal-subtle">
                        cleaned → <span className="font-mono text-charcoal-muted">{tx.cleaned_narration}</span>
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      {tx.tx_type === 'credit' ? (
                        <CategoryBadge category="Income" />
                      ) : (
                        <select
                          value={tx.category}
                          onChange={(e) => handleCategoryChange(tx.id, e.target.value)}
                          className="rounded-lg border border-ivory-border bg-ivory-light px-2.5 py-1 text-xs font-medium text-charcoal focus:border-terracotta focus:outline-none"
                        >
                          {CATEGORIES.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {tx.tx_type === 'credit' ? (
                        <span className="text-xs font-medium text-sage">Credit</span>
                      ) : (
                        <ConfidencePill
                          confidence={tx.confidence}
                          needsConfirmation={tx.needs_confirmation}
                          userConfirmed={tx.user_confirmed}
                        />
                      )}
                    </td>
                    <td
                      className={`whitespace-nowrap px-5 py-3.5 text-right font-semibold ${
                        tx.tx_type === 'credit' ? 'text-sage' : 'text-charcoal'
                      }`}
                    >
                      {tx.tx_type === 'credit' ? '+' : '−'}
                      {formatINR(tx.amount)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => handleDelete(tx.id)}
                        title="Delete transaction"
                        className="rounded-lg p-1.5 text-charcoal-subtle transition hover:bg-terracotta-light hover:text-terracotta-dark"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-ivory-border bg-ivory/40 px-5 py-3 text-xs text-charcoal-muted">
          <span>
            Page <strong className="text-charcoal">{page}</strong> of{' '}
            <strong className="text-charcoal">{totalPages}</strong> ({total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="btn-ghost px-3 py-1.5 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="btn-ghost px-3 py-1.5 text-xs"
            >
              Next <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Add Transaction Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal/55 p-4 backdrop-blur-[2px]">
          <div className="card w-full max-w-md p-6">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="font-display text-xl font-semibold text-charcoal">
                Add Transaction
              </h2>
              <button
                onClick={() => setShowAdd(false)}
                className="rounded-lg p-1.5 text-charcoal-subtle hover:bg-ivory-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAdd} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-text">Date</label>
                  <input
                    type="date"
                    required
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="label-text">Type</label>
                  <select
                    value={newType}
                    onChange={(e) => setNewType(e.target.value as 'debit' | 'credit')}
                    className="input-field"
                  >
                    <option value="debit">Debit (Expense)</option>
                    <option value="credit">Credit (Income)</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="label-text">UPI / Bank Narration</label>
                <input
                  required
                  value={newNarr}
                  onChange={(e) => setNewNarr(e.target.value)}
                  placeholder="e.g., UPI/329104/ZOMATO@OKAXIS/ORDER"
                  className="input-field"
                />
                <p className="mt-1 text-[11px] text-charcoal-subtle">
                  Leave category blank to let our NLP model auto-tag it.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="label-text">Amount (₹)</label>
                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={newAmount}
                    onChange={(e) => setNewAmount(e.target.value)}
                    placeholder="450"
                    className="input-field"
                  />
                </div>
                {newType === 'debit' && (
                  <div>
                    <label className="label-text">Category (Optional)</label>
                    <select
                      value={newCat}
                      onChange={(e) => setNewCat(e.target.value)}
                      className="input-field"
                    >
                      <option value="">Auto-detect (NLP)</option>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {formErr && (
                <div className="rounded-xl bg-terracotta-light px-3 py-2 text-xs font-medium text-terracotta-dark">
                  {formErr}
                </div>
              )}

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="btn-ghost"
                >
                  Cancel
                </button>
                <button type="submit" disabled={submitting} className="btn-primary">
                  {submitting ? 'Saving…' : 'Save Transaction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
