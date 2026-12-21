import React, { useMemo, useState } from 'react';
import { Copy, Edit3, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { formatDateIndian, formatINR } from '../lib/format';
import type { Quotation, QuoteStatus } from '../lib/types';

interface QuotationsListViewProps {
  quotations: Quotation[];
  onCreateNew: () => void;
  onOpenQuote: (quote: Quotation) => void;
  onPreviewQuote: (quote: Quotation) => void;
  onDuplicateQuote: (quote: Quotation) => void;
  onStatusChange: (quote: Quotation, status: QuoteStatus) => Promise<void>;
  onDeleteQuote: (quote: Quotation) => Promise<void>;
}

const STATUS_OPTIONS: QuoteStatus[] = ['Draft', 'Sent', 'Accepted', 'Rejected'];

const STATUS_TEXT_COLOR: Record<QuoteStatus, string> = {
  Draft: 'text-slate-600',
  Sent: 'text-blue-700',
  Accepted: 'text-emerald-700',
  Rejected: 'text-red-700',
};

export function QuotationsListView({
  quotations,
  onCreateNew,
  onOpenQuote,
  onPreviewQuote,
  onDuplicateQuote,
  onStatusChange,
  onDeleteQuote,
}: QuotationsListViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | QuoteStatus>('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Quotation | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return quotations.filter((qt) => {
      if (statusFilter !== 'All' && qt.status !== statusFilter) return false;
      if (dateFrom && qt.quoteDate < dateFrom) return false;
      if (dateTo && qt.quoteDate > dateTo) return false;
      if (q) {
        return (
          qt.quoteNumber.toLowerCase().includes(q) ||
          qt.customerName.toLowerCase().includes(q) ||
          qt.projectName.toLowerCase().includes(q) ||
          qt.customerPhone.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [quotations, search, statusFilter, dateFrom, dateTo]);

  const kpis = useMemo(() => {
    let totalValue = 0;
    let acceptedValue = 0;
    let drafts = 0;
    for (const q of quotations) {
      totalValue += Number(q.grandTotal) || 0;
      if (q.status === 'Accepted') acceptedValue += Number(q.grandTotal) || 0;
      if (q.status === 'Draft') drafts++;
    }
    return { count: quotations.length, totalValue, acceptedValue, drafts };
  }, [quotations]);

  return (
    <div className="space-y-6 pb-24 lg:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F1B2D]">
            Saved Quotations
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Track estimates, update statuses, duplicate past quotes, and share A4 PDFs.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreateNew}
          className="min-h-[44px] px-4 py-2.5 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4 text-[#CCA96B]" />
          New Quotation
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 bg-white border border-slate-200 rounded-xl p-4">
        <div className="pr-3">
          <p className="text-[11px] text-slate-500">Total Quotes</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F1B2D] tabular-nums">{kpis.count}</p>
        </div>
        <div className="lg:border-l border-slate-100 lg:pl-4">
          <p className="text-[11px] text-slate-500">Total Quoted Value</p>
          <p className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-[#0F1B2D] tabular-nums truncate">
            {formatINR(kpis.totalValue)}
          </p>
        </div>
        <div className="pt-3 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-100 lg:pl-4">
          <p className="text-[11px] text-slate-500">Accepted Value</p>
          <p className="mt-1 font-mono text-xl sm:text-2xl font-semibold text-emerald-700 tabular-nums truncate">
            {formatINR(kpis.acceptedValue)}
          </p>
        </div>
        <div className="pt-3 lg:pt-0 border-t lg:border-t-0 lg:border-l border-slate-100 lg:pl-4">
          <p className="text-[11px] text-slate-500">Open Drafts</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#9C7838] tabular-nums">{kpis.drafts}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="relative md:col-span-5">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search quote number, customer, phone, or project..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F1B2D]"
            />
          </div>
          <div className="md:col-span-3 flex items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              aria-label="From date"
            />
          </div>
          <div className="md:col-span-3 flex items-center gap-2">
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-full min-h-[42px] px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              aria-label="To date"
            />
          </div>
          <div className="md:col-span-1 flex items-center justify-end">
            {(search || dateFrom || dateTo || statusFilter !== 'All') && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDateFrom('');
                  setDateTo('');
                  setStatusFilter('All');
                }}
                className="text-xs font-medium text-[#9C7838] hover:text-[#0F1B2D] whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(['All', ...STATUS_OPTIONS] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                statusFilter === st
                  ? 'bg-[#0F1B2D] text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Table / Cards */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-sm font-medium text-[#0F1B2D]">
              {quotations.length === 0 ? 'No quotations saved yet' : 'No quotations match your filters'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {quotations.length === 0
                ? 'Start a new quotation from the Create Quote screen and save or generate an estimate.'
                : 'Try adjusting the search term, status, or date range.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4">Quote No.</th>
                    <th className="py-3 px-3">Customer / Project</th>
                    <th className="py-3 px-3">Date</th>
                    <th className="py-3 px-3 text-center">Items</th>
                    <th className="py-3 px-3 text-right">Grand Total</th>
                    <th className="py-3 px-3">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filtered.map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono font-semibold text-[#0F1B2D] whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPreviewQuote(q)}
                          className="hover:underline"
                        >
                          {q.quoteNumber}
                        </button>
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-[#0F1B2D]">{q.customerName}</p>
                        <p className="text-[11px] text-slate-500">
                          {[q.projectName, q.customerPhone].filter(Boolean).join(' · ') || '—'}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-slate-600 whitespace-nowrap tabular-nums">
                        {formatDateIndian(q.quoteDate)}
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-slate-600 tabular-nums">
                        {q.lineCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-[#0F1B2D] tabular-nums whitespace-nowrap">
                        {formatINR(q.grandTotal)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <select
                          value={q.status}
                          onChange={(e) => onStatusChange(q, e.target.value as QuoteStatus)}
                          className={`min-h-[34px] px-2 py-1 text-xs font-medium border border-slate-200 rounded-md bg-white ${STATUS_TEXT_COLOR[q.status]}`}
                        >
                          {STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st} className="text-slate-900">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onPreviewQuote(q)}
                          className="p-2 text-slate-500 hover:text-[#0F1B2D]"
                          title="Preview & Share PDF"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenQuote(q)}
                          className="p-2 text-slate-500 hover:text-[#0F1B2D]"
                          title="Edit"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateQuote(q)}
                          className="p-2 text-slate-500 hover:text-[#0F1B2D]"
                          title="Duplicate"
                        >
                          <Copy className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(q)}
                          className="p-2 text-slate-400 hover:text-red-600"
                          title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100">
              {filtered.map((q) => (
                <div key={q.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold text-[#9C7838]">{q.quoteNumber}</p>
                      <p className="text-sm font-semibold text-[#0F1B2D]">{q.customerName}</p>
                      <p className="text-[11px] text-slate-500">
                        {formatDateIndian(q.quoteDate)} · {q.lineCount} item{q.lineCount === 1 ? '' : 's'}
                        {q.projectName ? ` · ${q.projectName}` : ''}
                      </p>
                    </div>
                    <p className="font-mono text-sm font-semibold text-[#0F1B2D] tabular-nums shrink-0">
                      {formatINR(q.grandTotal)}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                    <select
                      value={q.status}
                      onChange={(e) => onStatusChange(q, e.target.value as QuoteStatus)}
                      className={`min-h-[38px] px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-md bg-white ${STATUS_TEXT_COLOR[q.status]}`}
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st} className="text-slate-900">
                          {st}
                        </option>
                      ))}
                    </select>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onPreviewQuote(q)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-[#0F1B2D]"
                        title="Preview"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenQuote(q)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDuplicateQuote(q)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-slate-700"
                        title="Duplicate"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(q)}
                        className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 text-red-600"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </div>

      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6">
            <h3 className="font-serif text-lg font-semibold text-[#0F1B2D]">Delete Quotation?</h3>
            <p className="mt-2 text-xs text-slate-600">
              Delete <span className="font-mono font-medium">{deleteTarget.quoteNumber}</span> for {deleteTarget.customerName}?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const t = deleteTarget;
                  setDeleteTarget(null);
                  await onDeleteQuote(t);
                }}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
