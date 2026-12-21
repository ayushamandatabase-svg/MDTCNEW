import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  FolderArchive,
  ImagePlus,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { formatINR, normalizeItemCode } from '../lib/format';
import {
  compressImageBlob,
  deleteItemImage,
  saveItemImage,
} from '../lib/imageStore';
import {
  downloadSampleExcelTemplate,
  parseItemsExcel,
  processImagesZip,
  type ExcelImportResult,
  type ZipImportResult,
} from '../lib/importUtils';
import {
  bulkUpsertCatalogItems,
  deleteCatalogItem,
  refreshCatalogFromCloud,
  upsertSingleCatalogItem,
} from '../lib/firestoreService';
import {
  STANDARD_SECTIONS,
  type CatalogItem,
  type CatalogMeta,
} from '../lib/types';
import { ProductThumb } from './ProductThumb';

interface ItemsAdminViewProps {
  ownerId: string;
  items: CatalogItem[];
  meta: CatalogMeta | null;
  imageMap: Record<string, string>;
  imageKeys: Set<string>;
  onItemsUpdated: (items: CatalogItem[], meta?: CatalogMeta | null) => void;
  onImageKeysUpdated: () => Promise<void>;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

const PAGE_SIZE = 40;

export function ItemsAdminView({
  ownerId,
  items,
  meta,
  imageMap,
  imageKeys,
  onItemsUpdated,
  onImageKeysUpdated,
  onNotify,
}: ItemsAdminViewProps) {
  const excelInputRef = useRef<HTMLInputElement>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);

  const [search, setSearch] = useState('');
  const [sectionFilter, setSectionFilter] = useState('All');
  const [seriesFilter, setSeriesFilter] = useState('All');
  const [priceFilter, setPriceFilter] = useState<'all' | 'mrp' | 'por'>('all');
  const [imageFilter, setImageFilter] = useState<'all' | 'with' | 'missing'>('all');
  const [page, setPage] = useState(1);

  const [importingExcel, setImportingExcel] = useState(false);
  const [excelProgress, setExcelProgress] = useState<{ saved: number; total: number } | null>(null);
  const [excelSummary, setExcelSummary] = useState<ExcelImportResult | null>(null);

  const [importingZip, setImportingZip] = useState(false);
  const [zipProgress, setZipProgress] = useState<{ done: number; total: number; matched: number } | null>(null);
  const [zipSummary, setZipSummary] = useState<ZipImportResult | null>(null);

  const [syncingCloud, setSyncingCloud] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);
  const [savingItem, setSavingItem] = useState(false);

  const [formCode, setFormCode] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formMrp, setFormMrp] = useState('');
  const [formBrand, setFormBrand] = useState('Jaquar');
  const [formSection, setFormSection] = useState('Faucets');
  const [formSeries, setFormSeries] = useState('');
  const [formFinish, setFormFinish] = useState('');
  const [formPage, setFormPage] = useState('');
  const [formNote, setFormNote] = useState('');
  const [formImageUrl, setFormImageUrl] = useState('');
  const [formPendingThumb, setFormPendingThumb] = useState<string | null>(null);

  const sections = useMemo(() => {
    const set = new Set<string>(items.map((i) => i.section).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [items]);

  const seriesList = useMemo(() => {
    const filteredBySection =
      sectionFilter === 'All' ? items : items.filter((i) => i.section === sectionFilter);
    const set = new Set<string>(filteredBySection.map((i) => i.series).filter(Boolean));
    return ['All', ...Array.from(set).sort()];
  }, [items, sectionFilter]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (sectionFilter !== 'All' && item.section !== sectionFilter) return false;
      if (seriesFilter !== 'All' && item.series !== seriesFilter) return false;
      if (priceFilter === 'mrp' && (item.priceOnRequest || !item.mrp)) return false;
      if (priceFilter === 'por' && !item.priceOnRequest && item.mrp) return false;

      const hasImg = imageKeys.has(item.itemCode.toUpperCase()) || Boolean(item.imageUrl);
      if (imageFilter === 'with' && !hasImg) return false;
      if (imageFilter === 'missing' && hasImg) return false;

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
  }, [items, search, sectionFilter, seriesFilter, priceFilter, imageFilter, imageKeys]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageItems = filteredItems.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const stats = useMemo(() => {
    let por = 0;
    let withImg = 0;
    for (const item of items) {
      if (item.priceOnRequest || !item.mrp) por++;
      if (imageKeys.has(item.itemCode.toUpperCase()) || item.imageUrl) withImg++;
    }
    return { total: items.length, por, withImg };
  }, [items, imageKeys]);

  const handleExcelUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingExcel(true);
    setExcelProgress({ saved: 0, total: 1 });
    setExcelSummary(null);
    try {
      const parsed = await parseItemsExcel(file, ownerId);
      if (parsed.validItems.length === 0) {
        throw new Error('No valid items with Item Code were found in the sheet.');
      }
      setExcelProgress({ saved: 0, total: parsed.validItems.length });
      const { items: merged, meta: newMeta } = await bulkUpsertCatalogItems(
        ownerId,
        parsed.validItems,
        items,
        file.name,
        (saved, total) => setExcelProgress({ saved, total })
      );
      setExcelSummary(parsed);
      onItemsUpdated(merged, newMeta);
      onNotify(`Imported ${parsed.validItems.length} items from "${parsed.sheetName}".`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Excel import failed.', 'error');
    } finally {
      setImportingExcel(false);
      setExcelProgress(null);
    }
  };

  const handleZipUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setImportingZip(true);
    setZipProgress({ done: 0, total: 1, matched: 0 });
    setZipSummary(null);
    try {
      const known = new Set(items.map((i) => i.itemCode.toUpperCase()));
      const result = await processImagesZip(file, known, (done, total, matched) => {
        setZipProgress({ done, total, matched });
      });
      setZipSummary(result);
      await onImageKeysUpdated();
      onNotify(`Matched ${result.matchedCount} of ${result.totalImages} product images.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'ZIP image processing failed.', 'error');
    } finally {
      setImportingZip(false);
      setZipProgress(null);
    }
  };

  const handleRefreshCloud = async () => {
    setSyncingCloud(true);
    try {
      const cloudItems = await refreshCatalogFromCloud(ownerId);
      onItemsUpdated(cloudItems);
      onNotify(`Synced ${cloudItems.length} items from cloud database.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Cloud sync failed.', 'error');
    } finally {
      setSyncingCloud(false);
    }
  };

  const openAddModal = () => {
    setIsNewItem(true);
    setEditingItem({
      id: '',
      ownerId,
      itemCode: '',
      itemDescription: '',
      mrp: null,
      priceOnRequest: true,
      brand: 'Jaquar',
      section: 'Faucets',
      series: 'Laguna',
      finishCode: 'CHR',
      cataloguePage: '',
      reviewNote: '',
      imageUrl: '',
    });
    setFormCode('');
    setFormDesc('');
    setFormMrp('');
    setFormBrand('Jaquar');
    setFormSection('Faucets');
    setFormSeries('');
    setFormFinish('CHR');
    setFormPage('');
    setFormNote('');
    setFormImageUrl('');
    setFormPendingThumb(null);
  };

  const openEditModal = (item: CatalogItem) => {
    setIsNewItem(false);
    setEditingItem(item);
    setFormCode(item.itemCode);
    setFormDesc(item.itemDescription);
    setFormMrp(item.mrp && item.mrp > 0 ? String(item.mrp) : '');
    setFormBrand(item.brand || 'Jaquar');
    setFormSection(item.section || 'Faucets');
    setFormSeries(item.series || '');
    setFormFinish(item.finishCode || '');
    setFormPage(item.cataloguePage || '');
    setFormNote(item.reviewNote || '');
    setFormImageUrl(item.imageUrl || '');
    setFormPendingThumb(null);
  };

  const handleSinglePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const thumb = await compressImageBlob(file, {
        maxDim: 320,
        quality: 0.78,
        format: 'image/jpeg',
        fillWhite: true,
      });
      setFormPendingThumb(thumb);
    } catch {
      onNotify('Could not read selected image file.', 'error');
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeItemCode(formCode);
    if (!code) {
      onNotify('Item Code is required.', 'error');
      return;
    }
    setSavingItem(true);
    try {
      const parsedMrp = formMrp.trim() ? Number(formMrp.replace(/,/g, '')) : null;
      const validMrp = parsedMrp && Number.isFinite(parsedMrp) && parsedMrp > 0 ? parsedMrp : null;
      const nextList = await upsertSingleCatalogItem(
        ownerId,
        {
          id: editingItem?.id || '',
          ownerId,
          itemCode: code,
          itemDescription: formDesc.trim() || code,
          mrp: validMrp,
          priceOnRequest: validMrp === null,
          brand: formBrand.trim() || 'Jaquar',
          section: formSection.trim() || 'Faucets',
          series: formSeries.trim() || 'General',
          finishCode: formFinish.trim().toUpperCase(),
          cataloguePage: formPage.trim(),
          reviewNote: formNote.trim(),
          imageUrl: formImageUrl.trim(),
        },
        items
      );
      if (formPendingThumb) {
        await saveItemImage(code, formPendingThumb);
        await onImageKeysUpdated();
      }
      onItemsUpdated(nextList);
      setEditingItem(null);
      onNotify(isNewItem ? `Added ${code}.` : `Updated ${code}.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save item.', 'error');
    } finally {
      setSavingItem(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    try {
      const nextList = await deleteCatalogItem(ownerId, deleteTarget, items);
      await deleteItemImage(deleteTarget.itemCode);
      await onImageKeysUpdated();
      onItemsUpdated(nextList);
      onNotify(`Deleted ${deleteTarget.itemCode}.`, 'info');
      setDeleteTarget(null);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete item.', 'error');
    }
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-12">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F1B2D]">
            Item Master
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600 tabular-nums">
            {stats.total.toLocaleString('en-IN')} items
            <span className="mx-2 text-slate-300">·</span>
            {stats.withImg.toLocaleString('en-IN')} with images
            <span className="mx-2 text-slate-300">·</span>
            {stats.por.toLocaleString('en-IN')} price on request
            {meta?.lastImportSource && (
              <>
                <span className="mx-2 text-slate-300">·</span>
                Last import: {meta.lastImportSource}
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleRefreshCloud}
            disabled={syncingCloud}
            className="min-h-[42px] px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingCloud ? 'animate-spin' : ''}`} />
            Sync Cloud
          </button>
          <button
            type="button"
            onClick={openAddModal}
            className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Item
          </button>
        </div>
      </div>

      {/* Upload Panels: Excel + ZIP */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-[#F7F1E3] text-[#9C7838] flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0F1B2D]">Import Excel Catalogue</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Upload your <span className="font-medium text-slate-700">.xlsx / .xls / .csv</span> file (sheet &ldquo;Items&rdquo;). Updates existing products by Item Code so prices can be refreshed anytime.
              </p>
            </div>
          </div>

          {importingExcel && excelProgress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>Saving items to database...</span>
                <span>
                  {excelProgress.saved} / {excelProgress.total}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-[#B89352] transition-all duration-150"
                  style={{ width: `${Math.round((excelProgress.saved / Math.max(1, excelProgress.total)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {excelSummary && !importingExcel && (
            <div className="p-3 rounded-lg bg-[#F7F1E3]/60 border border-[#B89352]/30 text-xs text-[#0F1B2D] space-y-1 tabular-nums">
              <p>
                Imported <strong>{excelSummary.validItems.length}</strong> items from sheet &ldquo;{excelSummary.sheetName}&rdquo;
                {excelSummary.skippedRows > 0 ? ` · ${excelSummary.skippedRows} skipped` : ''}
                {excelSummary.duplicateCodes > 0 ? ` · ${excelSummary.duplicateCodes} duplicate codes merged` : ''}.
              </p>
              <p className="text-[11px] text-slate-700">
                Price column: <strong>{excelSummary.priceColumnDetected}</strong> ·{' '}
                <strong>{excelSummary.pricedCount.toLocaleString('en-IN')}</strong> auto-priced ·{' '}
                <strong>{excelSummary.priceOnRequestCount.toLocaleString('en-IN')}</strong> price on request.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={excelInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleExcelUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => excelInputRef.current?.click()}
              disabled={importingExcel}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {importingExcel ? 'Importing...' : 'Upload Excel File'}
            </button>
            <button
              type="button"
              onClick={downloadSampleExcelTemplate}
              className="min-h-[42px] px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Sample Template
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-slate-100 text-[#0F1B2D] flex items-center justify-center shrink-0">
              <FolderArchive className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[#0F1B2D]">Match Product Images ZIP</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Upload a <span className="font-medium text-slate-700">.zip</span> containing images named by Item Code (e.g. <span className="font-mono text-[11px]">LAG-CHR-91011B.jpg</span>). Thumbnails compress automatically for instant browsing and PDFs.
              </p>
            </div>
          </div>

          {importingZip && zipProgress && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                <span>Matching & compressing images...</span>
                <span>
                  {zipProgress.done}/{zipProgress.total} ({zipProgress.matched} matched)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-[#0F1B2D] transition-all duration-150"
                  style={{ width: `${Math.round((zipProgress.done / Math.max(1, zipProgress.total)) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {zipSummary && !importingZip && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1 tabular-nums">
              <p>
                Processed <strong>{zipSummary.totalImages}</strong> files · Matched <strong>{zipSummary.matchedCount}</strong> · Unmatched <strong>{zipSummary.unmatchedCount}</strong>
              </p>
              {zipSummary.unmatchedSamples.length > 0 && (
                <p className="text-[11px] text-slate-500 truncate">
                  Unmatched samples: {zipSummary.unmatchedSamples.slice(0, 6).join(', ')}
                </p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip"
              onChange={handleZipUpload}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => zipInputRef.current?.click()}
              disabled={importingZip}
              className="min-h-[42px] px-4 py-2 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center gap-2 disabled:opacity-60 whitespace-nowrap"
            >
              <FolderArchive className="w-4 h-4" />
              {importingZip ? 'Matching ZIP...' : 'Upload Images ZIP'}
            </button>
            <span className="text-[11px] text-slate-500">
              {imageKeys.size.toLocaleString('en-IN')} cached locally
            </span>
          </div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search code, description, series, finish..."
              className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F1B2D]"
            />
          </div>
          <select
            value={sectionFilter}
            onChange={(e) => {
              setSectionFilter(e.target.value);
              setSeriesFilter('All');
              setPage(1);
            }}
            className="min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F1B2D]"
          >
            {sections.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Sections' : s}
              </option>
            ))}
          </select>
          <select
            value={seriesFilter}
            onChange={(e) => {
              setSeriesFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0F1B2D]"
          >
            {seriesList.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All Series' : s}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <select
              value={priceFilter}
              onChange={(e) => {
                setPriceFilter(e.target.value as 'all' | 'mrp' | 'por');
                setPage(1);
              }}
              className="w-1/2 min-h-[42px] px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Prices</option>
              <option value="mrp">Has MRP</option>
              <option value="por">On Request</option>
            </select>
            <select
              value={imageFilter}
              onChange={(e) => {
                setImageFilter(e.target.value as 'all' | 'with' | 'missing');
                setPage(1);
              }}
              className="w-1/2 min-h-[42px] px-2.5 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="all">All Images</option>
              <option value="with">With Image</option>
              <option value="missing">No Image</option>
            </select>
          </div>
        </div>
      </div>

      {/* Table / List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {pageItems.length === 0 ? (
          <div className="py-16 px-6 text-center">
            <p className="text-sm font-medium text-[#0F1B2D]">
              {items.length === 0 ? 'No products imported yet' : 'No items match your current filters'}
            </p>
            <p className="mt-1 text-xs text-slate-500 max-w-md mx-auto">
              {items.length === 0
                ? 'Upload your Jaquar Excel file (sheet "Items") above, then upload the ZIP of product images named by Item Code.'
                : 'Try clearing the search query or switching to All Sections.'}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                    <th className="py-3 px-4 w-16">Image</th>
                    <th className="py-3 px-3">Item Code</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3">Section · Series</th>
                    <th className="py-3 px-3">Finish</th>
                    <th className="py-3 px-3 text-right">MRP</th>
                    <th className="py-3 px-4 text-right w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {pageItems.map((item) => {
                    const thumb = imageMap[item.itemCode.toUpperCase()] || item.imageUrl;
                    return (
                      <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-2.5 px-4">
                          <ProductThumb src={thumb} alt={item.itemCode} className="w-11 h-11 rounded-md" />
                        </td>
                        <td className="py-2.5 px-3 font-mono font-medium text-[#0F1B2D] whitespace-nowrap">
                          {item.itemCode}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700 max-w-sm">
                          <p className="line-clamp-2">{item.itemDescription}</p>
                          {item.cataloguePage && (
                            <p className="text-[11px] text-slate-400 mt-0.5">Page {item.cataloguePage}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                          {item.section} <span className="text-slate-300">·</span> {item.series}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                          {item.finishCode || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          {item.mrp && item.mrp > 0 ? (
                            <span className="font-medium text-[#0F1B2D]">{formatINR(item.mrp)}</span>
                          ) : (
                            <span className="text-[#9C7838] font-sans text-[11px]">Price on request</span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="p-2 text-slate-500 hover:text-[#0F1B2D]"
                            aria-label={`Edit ${item.itemCode}`}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="p-2 text-slate-400 hover:text-red-600"
                            aria-label={`Delete ${item.itemCode}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Card Rows */}
            <div className="md:hidden divide-y divide-slate-100">
              {pageItems.map((item) => {
                const thumb = imageMap[item.itemCode.toUpperCase()] || item.imageUrl;
                return (
                  <div key={item.id} className="p-3.5 flex gap-3 items-start">
                    <ProductThumb src={thumb} alt={item.itemCode} className="w-14 h-14 rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-mono text-xs font-semibold text-[#0F1B2D] truncate">
                          {item.itemCode}
                        </p>
                        <p className="font-mono text-xs font-semibold text-[#0F1B2D] tabular-nums shrink-0">
                          {item.mrp && item.mrp > 0 ? formatINR(item.mrp) : 'On request'}
                        </p>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">{item.itemDescription}</p>
                      <div className="mt-2 flex items-center justify-between">
                        <span className="text-[11px] text-slate-500 truncate">
                          {item.section} · {item.series} {item.finishCode ? `· ${item.finishCode}` : ''}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-500 hover:text-[#0F1B2D]"
                            aria-label="Edit"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(item)}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-red-600"
                            aria-label="Delete"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Pagination Footer */}
            <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-between text-xs text-slate-600 tabular-nums">
              <span>
                Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, filteredItems.length)} of{' '}
                {filteredItems.length.toLocaleString('en-IN')}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="min-h-[36px] px-3 py-1 rounded-md bg-white border border-slate-200 disabled:opacity-40"
                >
                  Prev
                </button>
                <span>
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="min-h-[36px] px-3 py-1 rounded-md bg-white border border-slate-200 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold text-[#0F1B2D]">
                {isNewItem ? 'Add Catalogue Item' : `Edit ${editingItem.itemCode}`}
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveItem} className="p-5 space-y-4">
              <div className="flex items-center gap-4">
                <ProductThumb
                  src={formPendingThumb || imageMap[formCode.toUpperCase()] || formImageUrl}
                  alt={formCode || 'Preview'}
                  className="w-20 h-20 rounded-xl"
                />
                <div className="space-y-1.5">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer">
                    <ImagePlus className="w-4 h-4" />
                    Upload Photo
                    <input type="file" accept="image/*" onChange={handleSinglePhotoPick} className="hidden" />
                  </label>
                  <p className="text-[11px] text-slate-500">Stored locally for fast grid and PDF embedding.</p>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Item Code *</label>
                  <input
                    required
                    disabled={!isNewItem}
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="LAG-CHR-91011B"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">MRP (₹) — blank = Price on request</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={formMrp}
                    onChange={(e) => setFormMrp(e.target.value)}
                    placeholder="e.g. 6250"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Item Description *</label>
                <textarea
                  required
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Section</label>
                  <select
                    value={formSection}
                    onChange={(e) => setFormSection(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    {Array.from(new Set([...STANDARD_SECTIONS, formSection])).map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Series</label>
                  <input
                    value={formSeries}
                    onChange={(e) => setFormSeries(e.target.value)}
                    placeholder="Laguna, Alive, Continental..."
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Brand</label>
                  <input
                    value={formBrand}
                    onChange={(e) => setFormBrand(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Finish Code</label>
                  <input
                    value={formFinish}
                    onChange={(e) => setFormFinish(e.target.value)}
                    placeholder="CHR"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Page</label>
                  <input
                    value={formPage}
                    onChange={(e) => setFormPage(e.target.value)}
                    placeholder="42"
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Review Note</label>
                <input
                  value={formNote}
                  onChange={(e) => setFormNote(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingItem(null)}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-200 text-sm font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#0F1B2D] text-white text-sm font-medium hover:bg-[#182942] disabled:opacity-60"
                >
                  {savingItem ? 'Saving...' : isNewItem ? 'Add Item' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6">
            <h3 className="font-serif text-lg font-semibold text-[#0F1B2D]">Delete Item?</h3>
            <p className="mt-2 text-xs text-slate-600">
              Remove <span className="font-mono font-medium text-[#0F1B2D]">{deleteTarget.itemCode}</span> from your catalogue? Saved quotations referencing this item will keep their snapshot.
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
                onClick={handleDeleteConfirm}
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
