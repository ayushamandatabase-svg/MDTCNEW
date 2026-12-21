import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  Copy,
  Edit3,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Plus,
  Save,
  Search,
  ShoppingBag,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import {
  amountInWordsINR,
  calculateQuoteTotals,
  computeLineAmounts,
  discountLabel,
  formatINR,
} from '../lib/format';
import { saveCustomer } from '../lib/firestoreService';
import {
  STANDARD_SECTIONS,
  type CatalogItem,
  type CompanySettings,
  type Customer,
  type DiscountType,
  type Quotation,
  type QuotationLine,
} from '../lib/types';
import { ProductThumb } from './ProductThumb';

interface QuotationBuilderViewProps {
  ownerId: string;
  items: CatalogItem[];
  imageMap: Record<string, string>;
  customers: Customer[];
  settings: CompanySettings;
  draftQuote: Quotation;
  draftLines: QuotationLine[];
  isExistingQuote: boolean;
  saving: boolean;
  onUpdateDraftQuote: (patch: Partial<Quotation>) => void;
  onUpdateDraftLines: (lines: QuotationLine[]) => void;
  onCustomerSaved: (customer: Customer) => void;
  onSaveDraft: () => Promise<void>;
  onGenerateEstimate: () => Promise<void>;
  onDuplicateQuote: () => void;
  onDeleteQuote: () => Promise<void>;
  onGoToItems: () => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const GRID_PAGE_SIZE = 24;

export function QuotationBuilderView({
  ownerId,
  items,
  imageMap,
  customers,
  settings,
  draftQuote,
  draftLines,
  isExistingQuote,
  saving,
  onUpdateDraftQuote,
  onUpdateDraftLines,
  onCustomerSaved,
  onSaveDraft,
  onGenerateEstimate,
  onDuplicateQuote,
  onDeleteQuote,
  onGoToItems,
  onNotify,
}: QuotationBuilderViewProps) {
  const [search, setSearch] = useState('');
  const [selectedSection, setSelectedSection] = useState<string>('All');
  const [selectedSeries, setSelectedSeries] = useState<string>('All');
  const [selectedFinish, setSelectedFinish] = useState<string>('All');
  const [seriesMode, setSeriesMode] = useState<'grid' | 'accordion'>('accordion');
  const [expandedSeries, setExpandedSeries] = useState<Record<string, boolean>>({});
  const [visibleCount, setVisibleCount] = useState(GRID_PAGE_SIZE);

  // Mobile bottom sheet toggle for live quotation summary
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);

  // Add / Edit line item modal state
  const [modalItem, setModalItem] = useState<CatalogItem | null>(null);
  const [editingLineIndex, setEditingLineIndex] = useState<number | null>(null);
  const [modalQty, setModalQty] = useState('1');
  const [modalPrice, setModalPrice] = useState('');
  const [modalDiscType, setModalDiscType] = useState<DiscountType>('percent');
  const [modalDiscVal, setModalDiscVal] = useState('');
  const [modalNote, setModalNote] = useState('');

  // Quick customer save toggle
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showCustomerFields, setShowCustomerFields] = useState(true);
  const [savedGstPercent, setSavedGstPercent] = useState<number>(
    draftQuote.gstPercent > 0 ? draftQuote.gstPercent : settings.defaultGstPercent > 0 ? settings.defaultGstPercent : 18
  );
  const gstEnabled = Number(draftQuote.gstPercent) > 0;

  const availableSections = useMemo(() => {
    const present = new Set(items.map((i) => i.section).filter(Boolean));
    const ordered: string[] = ['All'];
    for (const std of STANDARD_SECTIONS) {
      if (present.has(std)) ordered.push(std);
    }
    for (const sec of Array.from(present).sort()) {
      if (!ordered.includes(sec)) ordered.push(sec);
    }
    return ordered;
  }, [items]);

  const seriesOptions = useMemo(() => {
    const scoped =
      selectedSection === 'All' ? items : items.filter((i) => i.section === selectedSection);
    return ['All', ...Array.from(new Set(scoped.map((i) => i.series).filter(Boolean))).sort()];
  }, [items, selectedSection]);

  const finishOptions = useMemo(() => {
    const scoped = items.filter((i) => {
      if (selectedSection !== 'All' && i.section !== selectedSection) return false;
      if (selectedSeries !== 'All' && i.series !== selectedSeries) return false;
      return true;
    });
    return ['All', ...Array.from(new Set(scoped.map((i) => i.finishCode).filter(Boolean))).sort()];
  }, [items, selectedSection, selectedSeries]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (selectedSection !== 'All' && item.section !== selectedSection) return false;
      if (selectedSeries !== 'All' && item.series !== selectedSeries) return false;
      if (selectedFinish !== 'All' && item.finishCode !== selectedFinish) return false;
      if (q) {
        return (
          item.itemCode.toLowerCase().includes(q) ||
          item.itemDescription.toLowerCase().includes(q) ||
          item.series.toLowerCase().includes(q) ||
          item.finishCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [items, search, selectedSection, selectedSeries, selectedFinish]);

  const groupedBySeries = useMemo(() => {
    const groups = new Map<string, CatalogItem[]>();
    for (const item of filteredItems.slice(0, Math.max(visibleCount, 60))) {
      const key = item.series || 'General';
      const arr = groups.get(key) || [];
      arr.push(item);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredItems, visibleCount]);

  const totals = useMemo(
    () =>
      calculateQuoteTotals(
        draftLines,
        draftQuote.extraDiscountType,
        draftQuote.extraDiscountValue,
        draftQuote.transportCharges,
        draftQuote.installationCharges,
        draftQuote.gstPercent,
        draftQuote.pricesIncludeGst
      ),
    [
      draftLines,
      draftQuote.extraDiscountType,
      draftQuote.extraDiscountValue,
      draftQuote.transportCharges,
      draftQuote.installationCharges,
      draftQuote.gstPercent,
      draftQuote.pricesIncludeGst,
    ]
  );

  const openAddModal = (item: CatalogItem) => {
    setEditingLineIndex(null);
    setModalItem(item);
    setModalQty('1');
    setModalPrice(item.mrp && item.mrp > 0 ? String(item.mrp) : '');
    setModalDiscType('percent');
    setModalDiscVal('');
    setModalNote('');
  };

  const openEditLineModal = (idx: number) => {
    const line = draftLines[idx];
    setEditingLineIndex(idx);
    setModalItem({
      id: line.id,
      ownerId,
      itemCode: line.itemCode,
      itemDescription: line.itemDescription,
      mrp: line.mrp,
      priceOnRequest: line.mrp === null || line.mrp <= 0,
      brand: line.brand,
      section: line.section,
      series: line.series,
      finishCode: line.finishCode,
      cataloguePage: '',
      reviewNote: '',
      imageUrl: '',
    });
    setModalQty(String(line.qty));
    setModalPrice(String(line.unitRate));
    setModalDiscType(line.discountType);
    setModalDiscVal(line.discountValue > 0 ? String(line.discountValue) : '');
    setModalNote(line.note);
  };

  const handleConfirmModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalItem) return;
    const qty = Math.max(1, Number(modalQty) || 1);
    const rate = Number(modalPrice.replace(/,/g, ''));
    if (!Number.isFinite(rate) || rate <= 0) {
      onNotify('Please enter a valid price before adding this item.', 'error');
      return;
    }
    const discVal = Math.max(0, Number(modalDiscVal) || 0);
    const { netRate, lineAmount } = computeLineAmounts(rate, qty, modalDiscType, discVal);
    const existingThumb =
      editingLineIndex !== null ? draftLines[editingLineIndex].imageThumb : '';
    const thumb =
      existingThumb ||
      imageMap[modalItem.itemCode.toUpperCase()] ||
      modalItem.imageUrl ||
      '';

    const newLine: QuotationLine = {
      id:
        editingLineIndex !== null
          ? draftLines[editingLineIndex].id
          : `ln_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId,
      sortOrder: editingLineIndex !== null ? editingLineIndex : draftLines.length,
      itemCode: modalItem.itemCode,
      itemDescription: modalItem.itemDescription,
      brand: modalItem.brand || 'Jaquar',
      section: modalItem.section || 'Faucets',
      series: modalItem.series || 'General',
      finishCode: modalItem.finishCode || '',
      mrp: modalItem.mrp,
      unitRate: rate,
      isManualPrice: !modalItem.mrp || modalItem.mrp <= 0 || Math.abs(rate - modalItem.mrp) > 0.01,
      qty,
      discountType: modalDiscType,
      discountValue: discVal,
      netRate,
      lineAmount,
      note: modalNote.trim(),
      imageThumb: thumb.startsWith('data:image/') ? thumb.slice(0, 64000) : '',
    };

    if (editingLineIndex !== null) {
      const next = [...draftLines];
      next[editingLineIndex] = newLine;
      onUpdateDraftLines(next);
      onNotify(`Updated ${newLine.itemCode}.`, 'info');
    } else {
      onUpdateDraftLines([...draftLines, newLine]);
      onNotify(`Added ${newLine.itemCode} to quotation.`, 'success');
    }
    setModalItem(null);
    setEditingLineIndex(null);
  };

  const updateLineDiscountInline = (
    idx: number,
    discountType: DiscountType,
    rawVal: string
  ) => {
    const val = Math.max(0, Number(rawVal) || 0);
    const next = [...draftLines];
    const line = next[idx];
    const { netRate, lineAmount } = computeLineAmounts(line.unitRate, line.qty, discountType, val);
    next[idx] = { ...line, discountType, discountValue: val, netRate, lineAmount };
    onUpdateDraftLines(next);
  };

  const updateLineQtyInline = (idx: number, qty: number) => {
    const safeQty = Math.max(1, qty);
    const next = [...draftLines];
    const line = next[idx];
    const { netRate, lineAmount } = computeLineAmounts(
      line.unitRate,
      safeQty,
      line.discountType,
      line.discountValue
    );
    next[idx] = { ...line, qty: safeQty, netRate, lineAmount };
    onUpdateDraftLines(next);
  };

  const moveLine = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= draftLines.length) return;
    const next = [...draftLines];
    const [removed] = next.splice(idx, 1);
    next.splice(target, 0, removed);
    onUpdateDraftLines(next.map((l, i) => ({ ...l, sortOrder: i })));
  };

  const removeLine = (idx: number) => {
    const next = draftLines.filter((_, i) => i !== idx).map((l, i) => ({ ...l, sortOrder: i }));
    onUpdateDraftLines(next);
  };

  const handleSelectCustomer = (customerId: string) => {
    const found = customers.find((c) => c.id === customerId);
    if (!found) {
      onUpdateDraftQuote({ customerId: '' });
      return;
    }
    onUpdateDraftQuote({
      customerId: found.id,
      customerName: found.name,
      customerPhone: found.phone,
      customerEmail: found.email,
      projectName: found.projectName,
      customerAddress: found.address,
      customerGst: found.gstNumber,
    });
  };

  const handleSaveCurrentCustomer = async () => {
    if (!draftQuote.customerName.trim()) {
      onNotify('Enter customer name first.', 'error');
      return;
    }
    setSavingCustomer(true);
    try {
      const saved = await saveCustomer(ownerId, {
        id: draftQuote.customerId || undefined,
        name: draftQuote.customerName,
        phone: draftQuote.customerPhone,
        email: draftQuote.customerEmail,
        projectName: draftQuote.projectName,
        address: draftQuote.customerAddress,
        gstNumber: draftQuote.customerGst,
      });
      onCustomerSaved(saved);
      onUpdateDraftQuote({ customerId: saved.id });
      onNotify(`Saved customer "${saved.name}".`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save customer.', 'error');
    } finally {
      setSavingCustomer(false);
    }
  };

  const renderItemCard = (item: CatalogItem) => {
    const thumb = imageMap[item.itemCode.toUpperCase()] || item.imageUrl;
    const isPor = item.priceOnRequest || !item.mrp || item.mrp <= 0;
    const inQuoteQty = draftLines
      .filter((l) => l.itemCode === item.itemCode)
      .reduce((s, l) => s + l.qty, 0);

    return (
      <div
        key={item.id}
        className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col justify-between gap-2.5 hover:border-[#B89352]/70 transition-colors"
      >
        <div className="flex gap-3 items-start">
          <ProductThumb
            src={thumb}
            section={item.section}
            alt={item.itemCode}
            className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-lg"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-1.5">
              <span className="font-mono text-[11px] font-semibold text-[#0F1B2D] truncate">
                {item.itemCode}
              </span>
              {item.finishCode && (
                <span className="font-mono text-[10px] text-slate-500 shrink-0">
                  {item.finishCode}
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-600 line-clamp-2 leading-snug">
              {item.itemDescription}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 truncate">
              {item.series}
              {item.cataloguePage ? ` · p.${item.cataloguePage}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <div>
            {isPor ? (
              <span className="text-xs font-medium text-[#9C7838]">Price on request</span>
            ) : (
              <span className="font-mono text-sm font-semibold text-[#0F1B2D] tabular-nums">
                {formatINR(item.mrp)}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => openAddModal(item)}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              inQuoteQty > 0
                ? 'bg-[#F7F1E3] text-[#0F1B2D] border border-[#B89352]/60 hover:bg-[#EFE6CE]'
                : 'bg-[#0F1B2D] text-white hover:bg-[#182942]'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            {inQuoteQty > 0 ? `Add (${inQuoteQty})` : 'Add'}
          </button>
        </div>
      </div>
    );
  };

  // Summary Panel body shared between Desktop right column & Mobile Bottom Sheet
  const summaryContent = (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Single Smooth Scrollable Body: Meta + Billing Details + Line Items + Charges & GST */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Quote Meta Bar */}
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold text-[#0F1B2D] truncate">{draftQuote.quoteNumber}</p>
              <p className="text-[11px] text-slate-500">
                {gstEnabled
                  ? `${draftQuote.pricesIncludeGst ? 'Incl. GST' : 'Excl. GST'} · GST ${draftQuote.gstPercent}%`
                  : 'No GST (Removed)'}
              </p>
            </div>
            <span className="text-xs font-medium text-[#9C7838] shrink-0">{draftQuote.status}</span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-500 mb-0.5">Date</label>
              <input
                type="date"
                value={draftQuote.quoteDate}
                onChange={(e) => onUpdateDraftQuote({ quoteDate: e.target.value })}
                className="w-full min-w-0 min-h-[36px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-500 mb-0.5">Valid (days)</label>
              <input
                type="number"
                min={1}
                value={draftQuote.validityDays}
                onChange={(e) => onUpdateDraftQuote({ validityDays: Math.max(1, Number(e.target.value) || 15) })}
                className="w-full min-w-0 min-h-[36px] px-2 py-1 text-xs font-mono border border-slate-200 rounded-md bg-white"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-[10px] text-slate-500 mb-0.5">Prepared by</label>
              <input
                value={draftQuote.preparedBy}
                onChange={(e) => onUpdateDraftQuote({ preparedBy: e.target.value })}
                className="w-full min-w-0 min-h-[36px] px-2 py-1 text-xs border border-slate-200 rounded-md bg-white"
              />
            </div>
          </div>
        </div>

        {/* Billing / Customer Details Block */}
        <div className="px-4 py-3 border-b border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowCustomerFields((v) => !v)}
              className="flex items-center gap-1.5 text-xs font-semibold text-[#0F1B2D] min-w-0 text-left"
            >
              {showCustomerFields ? (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#9C7838]" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" />
              )}
              <span className="truncate">
                Billing Details{draftQuote.customerName ? `: ${draftQuote.customerName}` : ''}
              </span>
            </button>
            <button
              type="button"
              onClick={handleSaveCurrentCustomer}
              disabled={savingCustomer}
              className="text-[11px] font-medium text-[#9C7838] hover:text-[#0F1B2D] inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3 h-3" />
              {savingCustomer ? 'Saving...' : 'Save'}
            </button>
          </div>

          {showCustomerFields && (
            <div className="mt-2.5 space-y-2">
              {customers.length > 0 && (
                <select
                  value={draftQuote.customerId}
                  onChange={(e) => handleSelectCustomer(e.target.value)}
                  className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-md bg-white"
                >
                  <option value="">Pick saved customer...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {c.phone ? `(${c.phone})` : ''}
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Customer Name *</label>
                  <input
                    value={draftQuote.customerName}
                    onChange={(e) => onUpdateDraftQuote({ customerName: e.target.value })}
                    placeholder="Full name"
                    className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Mobile (+91)</label>
                  <input
                    value={draftQuote.customerPhone}
                    onChange={(e) => onUpdateDraftQuote({ customerPhone: e.target.value })}
                    placeholder="10-digit number"
                    className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Site / Project Name</label>
                  <input
                    value={draftQuote.projectName}
                    onChange={(e) => onUpdateDraftQuote({ projectName: e.target.value })}
                    placeholder="e.g. Residence Khurja"
                    className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Customer GST No.</label>
                  <input
                    value={draftQuote.customerGst}
                    onChange={(e) => onUpdateDraftQuote({ customerGst: e.target.value.toUpperCase() })}
                    placeholder="Optional"
                    className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-md"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="min-w-0">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Email</label>
                  <input
                    type="email"
                    value={draftQuote.customerEmail}
                    onChange={(e) => onUpdateDraftQuote({ customerEmail: e.target.value })}
                    placeholder="Optional"
                    className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[10px] text-slate-500 mb-0.5">Billing Address</label>
                  <input
                    value={draftQuote.customerAddress}
                    onChange={(e) => onUpdateDraftQuote({ customerAddress: e.target.value })}
                    placeholder="Street, city, PIN"
                    className="w-full min-w-0 min-h-[38px] px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Line Items List */}
        <div className="px-4 py-3 space-y-2.5">
          {draftLines.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
            <ShoppingBag className="w-6 h-6 mx-auto text-slate-300 mb-2" />
            <p className="font-medium text-slate-700">No items added yet</p>
            <p className="mt-0.5 text-[11px]">Tap &ldquo;Add&rdquo; on any product to build this quotation.</p>
          </div>
        ) : (
          draftLines.map((line, idx) => (
            <div key={line.id} className="p-2.5 rounded-lg border border-slate-200 bg-white space-y-2">
              <div className="flex gap-2.5 items-start">
                <ProductThumb
                  src={line.imageThumb || imageMap[line.itemCode.toUpperCase()]}
                  alt={line.itemCode}
                  className="w-11 h-11 rounded-md"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-[#0F1B2D] truncate">
                      {line.itemCode}
                    </span>
                    <span className="font-mono text-xs font-semibold text-[#0F1B2D] tabular-nums shrink-0">
                      {formatINR(line.lineAmount)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 line-clamp-1">{line.itemDescription}</p>
                  <p className="text-[10px] text-slate-400 tabular-nums mt-0.5">
                    MRP/Rate {formatINR(line.unitRate)} · Disc {discountLabel(line.discountType, line.discountValue)} · Net {formatINR(line.netRate)}
                  </p>
                  {line.note && (
                    <p className="text-[10px] text-[#9C7838] mt-0.5 truncate">Note: {line.note}</p>
                  )}
                </div>
              </div>

              {/* Inline quick controls: qty, discount, reorder, edit, delete */}
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => updateLineQtyInline(idx, line.qty - 1)}
                    className="w-7 h-7 rounded border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                  >
                    −
                  </button>
                  <input
                    type="number"
                    min={1}
                    value={line.qty}
                    onChange={(e) => updateLineQtyInline(idx, Number(e.target.value) || 1)}
                    className="w-10 h-7 text-center text-xs font-mono border border-slate-200 rounded tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => updateLineQtyInline(idx, line.qty + 1)}
                    className="w-7 h-7 rounded border border-slate-200 text-xs font-semibold hover:bg-slate-50"
                  >
                    +
                  </button>
                </div>

                {/* Inline editable discount */}
                <div className="flex items-center border border-slate-200 rounded overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      updateLineDiscountInline(
                        idx,
                        line.discountType === 'percent' ? 'flat' : 'percent',
                        String(line.discountValue)
                      )
                    }
                    className="px-1.5 h-7 bg-slate-50 text-[10px] font-semibold text-slate-700 border-r border-slate-200"
                    title="Toggle % or ₹ discount"
                  >
                    {line.discountType === 'percent' ? '%' : '₹'}
                  </button>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={line.discountValue || ''}
                    placeholder="0"
                    onChange={(e) => updateLineDiscountInline(idx, line.discountType, e.target.value)}
                    className="w-12 h-7 px-1 text-right text-xs font-mono focus:outline-none tabular-nums"
                  />
                </div>

                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => moveLine(idx, -1)}
                    disabled={idx === 0}
                    className="p-1.5 text-slate-400 hover:text-[#0F1B2D] disabled:opacity-30"
                    title="Move up"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveLine(idx, 1)}
                    disabled={idx === draftLines.length - 1}
                    className="p-1.5 text-slate-400 hover:text-[#0F1B2D] disabled:opacity-30"
                    title="Move down"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditLineModal(idx)}
                    className="p-1.5 text-slate-500 hover:text-[#0F1B2D]"
                    title="Edit line"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeLine(idx)}
                    className="p-1.5 text-slate-400 hover:text-red-600"
                    title="Remove"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}

        {/* Optional Charges, Extra Discount & Notes */}
        {draftLines.length > 0 && (
          <div className="pt-2 space-y-2 border-t border-slate-100">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Extra Disc.</label>
                <div className="flex border border-slate-200 rounded-md overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateDraftQuote({
                        extraDiscountType: draftQuote.extraDiscountType === 'percent' ? 'flat' : 'percent',
                      })
                    }
                    className="px-1.5 bg-slate-50 text-[10px] font-semibold border-r border-slate-200"
                  >
                    {draftQuote.extraDiscountType === 'percent' ? '%' : '₹'}
                  </button>
                  <input
                    type="number"
                    min={0}
                    value={draftQuote.extraDiscountValue || ''}
                    onChange={(e) => onUpdateDraftQuote({ extraDiscountValue: Math.max(0, Number(e.target.value) || 0) })}
                    placeholder="0"
                    className="w-full min-h-[34px] px-1.5 text-xs font-mono text-right focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Transport (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={draftQuote.transportCharges || ''}
                  onChange={(e) => onUpdateDraftQuote({ transportCharges: Math.max(0, Number(e.target.value) || 0) })}
                  placeholder="0"
                  className="w-full min-h-[34px] px-2 text-xs font-mono text-right border border-slate-200 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[10px] text-slate-500 mb-0.5">Install (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={draftQuote.installationCharges || ''}
                  onChange={(e) => onUpdateDraftQuote({ installationCharges: Math.max(0, Number(e.target.value) || 0) })}
                  placeholder="0"
                  className="w-full min-h-[34px] px-2 text-xs font-mono text-right border border-slate-200 rounded-md"
                />
              </div>
            </div>
            <textarea
              rows={2}
              value={draftQuote.notes}
              onChange={(e) => onUpdateDraftQuote({ notes: e.target.value })}
              placeholder="Optional quotation notes (e.g. bathroom-wise breakup, delivery schedule)..."
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
            />
          </div>
        )}
          {/* GST Toggle & Rate Control (Always accessible so user can remove GST anytime) */}
          <div className="pt-2.5 space-y-2 border-t border-slate-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-[#0F1B2D]">GST Setting</span>
              <div className="inline-flex p-0.5 rounded-md bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    const restore = savedGstPercent > 0 ? savedGstPercent : settings.defaultGstPercent > 0 ? settings.defaultGstPercent : 18;
                    onUpdateDraftQuote({ gstPercent: restore });
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                    gstEnabled ? 'bg-[#0F1B2D] text-white' : 'text-slate-600 hover:text-[#0F1B2D]'
                  }`}
                >
                  With GST
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (draftQuote.gstPercent > 0) {
                      setSavedGstPercent(draftQuote.gstPercent);
                    }
                    onUpdateDraftQuote({ gstPercent: 0 });
                  }}
                  className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                    !gstEnabled ? 'bg-[#0F1B2D] text-white' : 'text-slate-600 hover:text-[#0F1B2D]'
                  }`}
                >
                  No GST
                </button>
              </div>
            </div>

            {gstEnabled && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1 flex-1 min-w-[140px]">
                  {[5, 12, 18, 28].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => {
                        setSavedGstPercent(rate);
                        onUpdateDraftQuote({ gstPercent: rate });
                      }}
                      className={`px-2 py-1 rounded border text-[11px] font-mono ${
                        draftQuote.gstPercent === rate
                          ? 'bg-[#F7F1E3] border-[#B89352] text-[#0F1B2D] font-semibold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {rate}%
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={50}
                    step="0.5"
                    value={draftQuote.gstPercent}
                    onChange={(e) => {
                      const next = Math.max(0, Math.min(50, Number(e.target.value) || 0));
                      if (next > 0) setSavedGstPercent(next);
                      onUpdateDraftQuote({ gstPercent: next });
                    }}
                    className="w-14 min-h-[30px] px-1.5 text-xs font-mono text-right border border-slate-200 rounded"
                    title="Custom GST %"
                  />
                </div>
                <div className="inline-flex rounded border border-slate-200 overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={() => onUpdateDraftQuote({ pricesIncludeGst: false })}
                    className={`px-2 py-1 text-[10px] font-medium ${
                      !draftQuote.pricesIncludeGst ? 'bg-[#0F1B2D] text-white' : 'text-slate-600'
                    }`}
                  >
                    Excl.
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateDraftQuote({ pricesIncludeGst: true })}
                    className={`px-2 py-1 text-[10px] font-medium ${
                      draftQuote.pricesIncludeGst ? 'bg-[#0F1B2D] text-white' : 'text-slate-600'
                    }`}
                  >
                    Incl.
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pinned Totals & Actions Footer */}
      <div className="shrink-0 p-4 border-t border-slate-200 bg-white space-y-3">
        <div className="space-y-1 text-xs tabular-nums">
          <div className="flex justify-between text-slate-600">
            <span>Subtotal at MRP ({draftLines.length} lines)</span>
            <span className="font-mono">{formatINR(totals.mrpSubtotal)}</span>
          </div>
          {(totals.itemDiscountTotal > 0 || totals.extraDiscountAmount > 0) && (
            <div className="flex justify-between text-emerald-700">
              <span>Total Discount</span>
              <span className="font-mono">
                − {formatINR(totals.itemDiscountTotal + totals.extraDiscountAmount)}
              </span>
            </div>
          )}
          {totals.chargesTotal > 0 && (
            <div className="flex justify-between text-slate-600">
              <span>Transport / Installation</span>
              <span className="font-mono">{formatINR(totals.chargesTotal)}</span>
            </div>
          )}
          {gstEnabled && (
            <>
              <div className="flex justify-between text-slate-600">
                <span>Taxable Amount</span>
                <span className="font-mono">{formatINR(totals.taxableAmount, true)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>
                  GST @ {draftQuote.gstPercent}% ({draftQuote.pricesIncludeGst ? 'Incl.' : 'Extra'})
                </span>
                <span className="font-mono">{formatINR(totals.gstAmount, true)}</span>
              </div>
            </>
          )}
          <div className="pt-2 border-t border-slate-200 flex items-baseline justify-between">
            <span className="text-sm font-semibold text-[#0F1B2D]">Grand Total</span>
            <span className="font-mono text-lg font-semibold text-[#0F1B2D]">
              {formatINR(totals.grandTotal)}
            </span>
          </div>
          {totals.grandTotal > 0 && (
            <p className="text-[10px] text-slate-500 italic leading-tight">
              {amountInWordsINR(totals.grandTotal)}
            </p>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onSaveDraft}
            className="min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-[#0F1B2D] hover:bg-slate-50 inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Draft'}
          </button>
          <button
            type="button"
            disabled={saving || draftLines.length === 0}
            onClick={onGenerateEstimate}
            className="min-h-[42px] px-3 py-2 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <FileText className="w-3.5 h-3.5 text-[#CCA96B]" />
            Generate Estimate
          </button>
        </div>

        <div className="flex items-center justify-between text-[11px] pt-0.5">
          <button
            type="button"
            onClick={onDuplicateQuote}
            disabled={draftLines.length === 0}
            className="text-slate-600 hover:text-[#0F1B2D] inline-flex items-center gap-1 disabled:opacity-40"
          >
            <Copy className="w-3 h-3" />
            Duplicate
          </button>
          {isExistingQuote && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              className="text-red-600 hover:text-red-700 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" />
              Delete Quotation
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="pb-28 lg:pb-8">
      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* LEFT: Series-Wise Item Browser */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-4 min-w-0">
          {/* Global Search & Filters */}
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setVisibleCount(GRID_PAGE_SIZE);
                  }}
                  placeholder="Search by item code, description, or series..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F1B2D]"
                />
              </div>
              <div className="flex gap-2">
                <select
                  value={selectedSeries}
                  onChange={(e) => {
                    setSelectedSeries(e.target.value);
                    setSelectedFinish('All');
                    setVisibleCount(GRID_PAGE_SIZE);
                  }}
                  className="min-h-[42px] px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white max-w-[160px]"
                >
                  {seriesOptions.map((s) => (
                    <option key={s} value={s}>
                      {s === 'All' ? 'All Series' : s}
                    </option>
                  ))}
                </select>
                <select
                  value={selectedFinish}
                  onChange={(e) => {
                    setSelectedFinish(e.target.value);
                    setVisibleCount(GRID_PAGE_SIZE);
                  }}
                  className="min-h-[42px] px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white max-w-[120px]"
                >
                  {finishOptions.map((f) => (
                    <option key={f} value={f}>
                      {f === 'All' ? 'All Finish' : f}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Section Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {availableSections.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    setSelectedSection(sec);
                    setSelectedSeries('All');
                    setSelectedFinish('All');
                    setVisibleCount(GRID_PAGE_SIZE);
                  }}
                  className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    selectedSection === sec
                      ? 'bg-[#0F1B2D] text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 hover:text-[#0F1B2D]'
                  }`}
                >
                  {sec}
                </button>
              ))}
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-100">
              <span className="tabular-nums">
                {filteredItems.length.toLocaleString('en-IN')} matching items
              </span>
              <div className="inline-flex rounded-md border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setSeriesMode('accordion')}
                  className={`px-2.5 py-1 text-[11px] font-medium ${
                    seriesMode === 'accordion' ? 'bg-[#0F1B2D] text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  Series View
                </button>
                <button
                  type="button"
                  onClick={() => setSeriesMode('grid')}
                  className={`px-2.5 py-1 text-[11px] font-medium ${
                    seriesMode === 'grid' ? 'bg-[#0F1B2D] text-white' : 'bg-white text-slate-600'
                  }`}
                >
                  Grid View
                </button>
              </div>
            </div>
          </div>

          {/* Empty Catalogue Onboarding Callout */}
          {items.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-[#F7F1E3] text-[#9C7838] flex items-center justify-center mx-auto">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div className="max-w-md mx-auto">
                <h2 className="font-serif text-2xl font-semibold text-[#0F1B2D]">
                  Upload your Jaquar catalogue
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-slate-600 leading-relaxed">
                  Import your Excel file (sheet &ldquo;Items&rdquo;, ~1,900 rows) and your product images ZIP named by Item Code to start building professional estimates in seconds.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onGoToItems}
                  className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center gap-2"
                >
                  <FileSpreadsheet className="w-4 h-4 text-[#CCA96B]" />
                  Import Excel &amp; Images ZIP
                </button>
                <button
                  type="button"
                  onClick={onGoToItems}
                  className="min-h-[44px] px-4 py-2.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2"
                >
                  <FolderArchive className="w-4 h-4" />
                  Manage Items
                </button>
              </div>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
              No items match your search or filters.
            </div>
          ) : seriesMode === 'accordion' ? (
            <div className="space-y-3">
              {groupedBySeries.map(([seriesName, groupItems]) => {
                const isOpen = expandedSeries[seriesName] ?? true;
                return (
                  <div key={seriesName} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedSeries((prev) => ({ ...prev, [seriesName]: !isOpen }))
                      }
                      className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {isOpen ? (
                          <ChevronDown className="w-4 h-4 text-[#9C7838] shrink-0" />
                        ) : (
                          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <span className="font-serif text-base font-semibold text-[#0F1B2D] truncate">
                          {seriesName}
                        </span>
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {groupItems.length} item{groupItems.length === 1 ? '' : 's'}
                      </span>
                    </button>
                    {isOpen && (
                      <div className="p-3 pt-0 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 border-t border-slate-100 bg-slate-50/40">
                        {groupItems.map(renderItemCard)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredItems.slice(0, visibleCount).map(renderItemCard)}
            </div>
          )}

          {filteredItems.length > visibleCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + GRID_PAGE_SIZE)}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-medium text-[#0F1B2D] hover:bg-slate-50"
              >
                Load More Items ({filteredItems.length - visibleCount} remaining)
              </button>
            </div>
          )}
        </div>

        {/* RIGHT: Desktop Live Quotation Summary */}
        <aside className="hidden lg:block lg:col-span-5 xl:col-span-4 sticky top-[76px] min-w-0">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[calc(100vh-92px)] h-[calc(100vh-92px)] flex flex-col">
            {summaryContent}
          </div>
        </aside>
      </div>

      {/* MOBILE: Compact Floating Summary Trigger (sits cleanly above bottom nav) */}
      <div className="lg:hidden fixed bottom-[64px] left-0 right-0 z-30 px-3 pb-2 pointer-events-none">
        <button
          type="button"
          onClick={() => setMobileSheetOpen(true)}
          className="pointer-events-auto w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0F1B2D] text-white shadow-lg flex items-center justify-between"
        >
          <div className="flex items-center gap-2.5 text-left">
            <ShoppingBag className="w-4 h-4 text-[#CCA96B]" />
            <div className="leading-tight">
              <p className="text-xs font-semibold">
                {draftLines.length} item{draftLines.length === 1 ? '' : 's'} · {draftQuote.quoteNumber}
              </p>
              <p className="text-[10px] text-slate-300">Tap to review summary &amp; export</p>
            </div>
          </div>
          <span className="font-mono text-sm font-semibold tabular-nums text-[#CCA96B]">
            {formatINR(totals.grandTotal)}
          </span>
        </button>
      </div>

      {/* MOBILE: Slide-up Quotation Summary Bottom Sheet */}
      {mobileSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-t-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 flex items-center justify-between bg-white">
              <div className="w-8 h-1 rounded-full bg-slate-200 mx-auto absolute left-1/2 -translate-x-1/2 top-2" />
              <span className="font-serif text-base font-semibold text-[#0F1B2D] pt-1">
                Quotation Summary
              </span>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden">{summaryContent}</div>
          </div>
        </div>
      )}

      {/* ADD / EDIT LINE ITEM MODAL */}
      {modalItem && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full sm:max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="min-w-0">
                <p className="font-mono text-xs font-semibold text-[#9C7838]">{modalItem.itemCode}</p>
                <h3 className="text-sm font-semibold text-[#0F1B2D] truncate">
                  {editingLineIndex !== null ? 'Edit Line Item' : 'Add to Quotation'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalItem(null)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmModal} className="p-5 space-y-4">
              <div className="flex gap-3 items-start">
                <ProductThumb
                  src={imageMap[modalItem.itemCode.toUpperCase()] || modalItem.imageUrl}
                  section={modalItem.section}
                  alt={modalItem.itemCode}
                  className="w-16 h-16 rounded-lg"
                />
                <div className="min-w-0">
                  <p className="text-xs text-slate-700 leading-snug">{modalItem.itemDescription}</p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {modalItem.section} · {modalItem.series}
                    {modalItem.finishCode ? ` · ${modalItem.finishCode}` : ''}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity *</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={modalQty}
                    onChange={(e) => setModalQty(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {!modalItem.mrp || modalItem.mrp <= 0 ? 'Manual Price (₹) *' : 'Unit Rate / Override (₹)'}
                  </label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    value={modalPrice}
                    onChange={(e) => setModalPrice(e.target.value)}
                    placeholder={!modalItem.mrp ? 'Required (Price on request)' : String(modalItem.mrp)}
                    className={`w-full min-h-[44px] px-3 py-2 text-sm font-mono border rounded-lg ${
                      !modalItem.mrp || modalItem.mrp <= 0
                        ? 'border-[#B89352] bg-[#F7F1E3]/40'
                        : 'border-slate-200'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Discount per Item</label>
                <div className="flex gap-2">
                  <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 shrink-0">
                    <button
                      type="button"
                      onClick={() => setModalDiscType('percent')}
                      className={`min-h-[36px] px-3.5 rounded-md text-xs font-semibold ${
                        modalDiscType === 'percent' ? 'bg-[#0F1B2D] text-white' : 'text-slate-600'
                      }`}
                    >
                      %
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalDiscType('flat')}
                      className={`min-h-[36px] px-3.5 rounded-md text-xs font-semibold ${
                        modalDiscType === 'flat' ? 'bg-[#0F1B2D] text-white' : 'text-slate-600'
                      }`}
                    >
                      ₹ Flat
                    </button>
                  </div>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={modalDiscVal}
                    onChange={(e) => setModalDiscVal(e.target.value)}
                    placeholder={modalDiscType === 'percent' ? 'e.g. 15' : 'e.g. 500'}
                    className="flex-1 min-h-[44px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Item Note (optional)</label>
                <input
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="e.g. Master Bathroom, 2nd Floor"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              {/* Live preview calculation */}
              {Number(modalPrice) > 0 && (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs tabular-nums">
                  <span className="text-slate-600">
                    Net Rate:{' '}
                    <strong className="font-mono text-[#0F1B2D]">
                      {formatINR(
                        computeLineAmounts(
                          Number(modalPrice) || 0,
                          Number(modalQty) || 1,
                          modalDiscType,
                          Number(modalDiscVal) || 0
                        ).netRate
                      )}
                    </strong>
                  </span>
                  <span className="text-slate-600">
                    Line Total:{' '}
                    <strong className="font-mono text-[#0F1B2D]">
                      {formatINR(
                        computeLineAmounts(
                          Number(modalPrice) || 0,
                          Number(modalQty) || 1,
                          modalDiscType,
                          Number(modalDiscVal) || 0
                        ).lineAmount
                      )}
                    </strong>
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalItem(null)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-lg bg-[#0F1B2D] text-white text-sm font-medium hover:bg-[#182942]"
                >
                  {editingLineIndex !== null ? 'Update Line' : 'Add Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Quotation Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6">
            <h3 className="font-serif text-lg font-semibold text-[#0F1B2D]">Delete Quotation?</h3>
            <p className="mt-2 text-xs text-slate-600">
              Permanently remove <span className="font-mono font-medium">{draftQuote.quoteNumber}</span> and its shared public link?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmDelete(false);
                  await onDeleteQuote();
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
