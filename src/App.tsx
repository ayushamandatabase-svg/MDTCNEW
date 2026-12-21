import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  FilePlus2,
  Files,
  LogOut,
  Package,
  Plus,
  Settings,
  Users,
} from 'lucide-react';
import { CustomersView } from './components/CustomersView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { EstimatePreviewView } from './components/EstimatePreviewView';
import { ItemsAdminView } from './components/ItemsAdminView';
import { LoginView } from './components/LoginView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { QuotationBuilderView } from './components/QuotationBuilderView';
import { QuotationsListView } from './components/QuotationsListView';
import { SettingsView } from './components/SettingsView';
import { auth } from './lib/firebase';
import {
  deleteQuotationAndLines,
  fetchBrandAssets,
  fetchCatalogItems,
  fetchCompanySettings,
  fetchCustomers,
  fetchPublicQuoteBundle,
  fetchQuotationLines,
  fetchQuotations,
  saveQuotationWithLines,
  updateQuotationStatus,
} from './lib/firestoreService';
import {
  calculateQuoteTotals,
  formatQuoteNumber,
  generateShareId,
  todayIsoDate,
} from './lib/format';
import { getAllImageKeys, loadImageMapForCodes } from './lib/imageStore';
import {
  createDefaultSettings,
  type AppRoute,
  type BrandAssets,
  type CatalogItem,
  type CatalogMeta,
  type CompanySettings,
  type Customer,
  type PublicQuoteSnapshot,
  type Quotation,
  type QuotationLine,
  type QuoteStatus,
} from './lib/types';

function makeEmptyQuote(ownerId: string, settings: CompanySettings): Quotation {
  return {
    id: '',
    ownerId,
    quoteNumber: formatQuoteNumber(settings.quotePrefix, settings.quoteYear, settings.nextQuoteSeq),
    quoteDate: todayIsoDate(),
    validityDays: settings.defaultValidityDays || 15,
    preparedBy: settings.preparedByDefault || settings.firmName,
    status: 'Draft',
    customerId: '',
    customerName: '',
    customerPhone: '',
    customerEmail: '',
    projectName: '',
    customerAddress: '',
    customerGst: '',
    extraDiscountType: 'percent',
    extraDiscountValue: 0,
    transportCharges: 0,
    installationCharges: 0,
    notes: '',
    pricesIncludeGst: settings.pricesIncludeGst,
    gstPercent: settings.defaultGstPercent ?? 18,
    mrpSubtotal: 0,
    itemDiscountTotal: 0,
    extraDiscountAmount: 0,
    taxableAmount: 0,
    gstAmount: 0,
    grandTotal: 0,
    lineCount: 0,
    shareId: generateShareId(),
    isPublished: false,
  };
}

function buildPublicSnapshot(
  quote: Quotation,
  settings: CompanySettings,
  totals: ReturnType<typeof calculateQuoteTotals>,
  lineCount: number
): PublicQuoteSnapshot {
  return {
    ownerId: quote.ownerId,
    shareId: quote.shareId,
    quoteNumber: quote.quoteNumber,
    quoteDate: quote.quoteDate,
    validityDays: quote.validityDays,
    preparedBy: quote.preparedBy,
    status: quote.status,
    customerName: quote.customerName || 'Valued Customer',
    customerPhone: quote.customerPhone,
    customerEmail: quote.customerEmail,
    projectName: quote.projectName,
    customerAddress: quote.customerAddress,
    customerGst: quote.customerGst,
    sellerFirmName: settings.firmName,
    sellerAddress: settings.address,
    sellerMobile: settings.mobile,
    sellerEmail: settings.email,
    sellerGst: settings.gstNumber,
    bankName: settings.bankName,
    accountName: settings.accountName,
    accountNumber: settings.accountNumber,
    ifscCode: settings.ifscCode,
    branchName: settings.branchName,
    termsAndConditions: settings.termsAndConditions,
    notes: quote.notes,
    extraDiscountType: quote.extraDiscountType,
    extraDiscountValue: quote.extraDiscountValue,
    transportCharges: quote.transportCharges,
    installationCharges: quote.installationCharges,
    pricesIncludeGst: quote.pricesIncludeGst,
    gstPercent: quote.gstPercent,
    mrpSubtotal: totals.mrpSubtotal,
    itemDiscountTotal: totals.itemDiscountTotal,
    extraDiscountAmount: totals.extraDiscountAmount,
    taxableAmount: totals.taxableAmount,
    gstAmount: totals.gstAmount,
    grandTotal: totals.grandTotal,
    lineCount,
  };
}

function AppContent() {
  // Check for public shareable quotation link (?quote=<shareId>)
  const [publicShareId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('quote');
    return id && /^[a-zA-Z0-9_-]{6,128}$/.test(id) ? id : null;
  });

  const [publicLoading, setPublicLoading] = useState<boolean>(Boolean(publicShareId));
  const [publicBundle, setPublicBundle] = useState<{
    snapshot: PublicQuoteSnapshot;
    lines: QuotationLine[];
    brandAssets: BrandAssets;
  } | null>(null);
  const [publicError, setPublicError] = useState('');

  // Authenticated owner state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [route, setRoute] = useState<AppRoute>('builder');
  const [settings, setSettings] = useState<CompanySettings>(() => createDefaultSettings('temp'));
  const [brandAssets, setBrandAssets] = useState<BrandAssets>({
    sellerLogo: '',
    jaquarLogo: '',
    coverImage: '',
  });
  const [catalogItems, setCatalogItems] = useState<CatalogItem[]>([]);
  const [catalogMeta, setCatalogMeta] = useState<CatalogMeta | null>(null);
  const [imageKeys, setImageKeys] = useState<Set<string>>(new Set());
  const [imageMap, setImageMap] = useState<Record<string, string>>({});
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [quotations, setQuotations] = useState<Quotation[]>([]);

  const [draftQuote, setDraftQuote] = useState<Quotation>(() =>
    makeEmptyQuote('temp', createDefaultSettings('temp'))
  );
  const [draftLines, setDraftLines] = useState<QuotationLine[]>([]);
  const [isExistingQuote, setIsExistingQuote] = useState(false);
  const [savingQuote, setSavingQuote] = useState(false);

  const [previewBundle, setPreviewBundle] = useState<{
    estimate: PublicQuoteSnapshot;
    lines: QuotationLine[];
    quoteRef?: Quotation;
  } | null>(null);

  const [toast, setToast] = useState<{ msg: string; tone: 'info' | 'success' | 'error' } | null>(null);

  const notify = useCallback((msg: string, tone: 'info' | 'success' | 'error' = 'info') => {
    setToast({ msg, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 3600);
  }, []);

  // Load Public Shareable Quotation (No Login Needed)
  useEffect(() => {
    if (!publicShareId) return;
    let cancelled = false;
    setPublicLoading(true);
    fetchPublicQuoteBundle(publicShareId)
      .then((bundle) => {
        if (cancelled) return;
        if (!bundle) {
          setPublicError('This quotation link is invalid or has been removed.');
        } else {
          setPublicBundle(bundle);
        }
      })
      .catch(() => {
        if (!cancelled) setPublicError('Unable to load this quotation right now.');
      })
      .finally(() => {
        if (!cancelled) setPublicLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [publicShareId]);

  // Auth listener
  useEffect(() => {
    if (publicShareId) return;
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, [publicShareId]);

  const refreshLocalImages = useCallback(async (itemsForKeys?: CatalogItem[]) => {
    const keys = await getAllImageKeys();
    setImageKeys(keys);
    const list = itemsForKeys || catalogItems;
    const codes = list.map((i) => i.itemCode).filter((c) => keys.has(c.toUpperCase()));
    if (codes.length > 0) {
      const map = await loadImageMapForCodes(codes);
      setImageMap(map);
    } else {
      setImageMap({});
    }
  }, [catalogItems]);

  // Load Owner Workspace Data once authenticated
  useEffect(() => {
    if (!authReady || !user || publicShareId) return;
    let cancelled = false;
    const ownerId = user.uid;

    const loadAll = async () => {
      setDataLoading(true);
      try {
        const [loadedSettings, loadedAssets, catRes, loadedCustomers, loadedQuotes, localKeys] =
          await Promise.all([
            fetchCompanySettings(ownerId),
            fetchBrandAssets(ownerId),
            fetchCatalogItems(ownerId),
            fetchCustomers(ownerId),
            fetchQuotations(ownerId),
            getAllImageKeys(),
          ]);

        if (cancelled) return;
        setSettings(loadedSettings);
        setBrandAssets(loadedAssets);
        setCatalogItems(catRes.items);
        setCatalogMeta(catRes.meta);
        setCustomers(loadedCustomers);
        setQuotations(loadedQuotes);
        setImageKeys(localKeys);
        setDraftQuote(makeEmptyQuote(ownerId, loadedSettings));
        setDraftLines([]);
        setIsExistingQuote(false);

        const codesWithImg = catRes.items
          .map((i) => i.itemCode)
          .filter((c) => localKeys.has(c.toUpperCase()));
        if (codesWithImg.length > 0) {
          const map = await loadImageMapForCodes(codesWithImg);
          if (!cancelled) setImageMap(map);
        }
      } catch (err) {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : 'Could not load workspace data.', 'error');
        }
      } finally {
        if (!cancelled) setDataLoading(false);
      }
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, publicShareId, notify]);

  // Keep document title in sync with Settings
  useEffect(() => {
    if (settings.appTitle) {
      document.title = settings.appTitle;
    }
  }, [settings.appTitle]);

  // PUBLIC READ-ONLY VIEW
  if (publicShareId) {
    if (publicLoading) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F6F3]">
          <div className="text-center space-y-2">
            <div className="w-8 h-8 border-2 border-[#0F1B2D] border-t-[#B89352] rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-600">Loading estimate...</p>
          </div>
        </div>
      );
    }
    if (publicError || !publicBundle) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F6F6F3] p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center">
            <h1 className="font-serif text-2xl font-semibold text-[#0F1B2D]">Estimate Unavailable</h1>
            <p className="mt-2 text-sm text-slate-600">{publicError || 'Link not found.'}</p>
          </div>
        </div>
      );
    }
    return (
      <>
        <EstimatePreviewView
          estimate={publicBundle.snapshot}
          lines={publicBundle.lines}
          brandAssets={publicBundle.brandAssets}
          isPublicView
          onNotify={notify}
        />
        {toast && (
          <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#0F1B2D] text-white text-xs shadow-lg">
            {toast.msg}
          </div>
        )}
        <OfflineIndicator />
      </>
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F6F3]">
        <div className="w-8 h-8 border-2 border-[#0F1B2D] border-t-[#B89352] rounded-full animate-spin" />
      </div>
    );
  }

  if (!user) {
    return <LoginView />;
  }

  const ownerId = user.uid;

  const startNewQuotation = () => {
    setDraftQuote(makeEmptyQuote(ownerId, settings));
    setDraftLines([]);
    setIsExistingQuote(false);
    setPreviewBundle(null);
    setRoute('builder');
  };

  const persistCurrentQuote = async (publishForEstimate: boolean): Promise<{
    saved: Quotation;
    lines: QuotationLine[];
  } | null> => {
    setSavingQuote(true);
    try {
      // Ensure every line carries its thumbnail for PDF & public share links
      const enrichedLines = draftLines.map((l, idx) => ({
        ...l,
        sortOrder: idx,
        imageThumb: (l.imageThumb || imageMap[l.itemCode.toUpperCase()] || '').slice(0, 64000),
      }));
      const totals = calculateQuoteTotals(
        enrichedLines,
        draftQuote.extraDiscountType,
        draftQuote.extraDiscountValue,
        draftQuote.transportCharges,
        draftQuote.installationCharges,
        draftQuote.gstPercent,
        draftQuote.pricesIncludeGst
      );
      const quoteToSave: Quotation = {
        ...draftQuote,
        ownerId,
        customerName: draftQuote.customerName.trim() || 'Walk-in Customer',
        mrpSubtotal: totals.mrpSubtotal,
        itemDiscountTotal: totals.itemDiscountTotal,
        extraDiscountAmount: totals.extraDiscountAmount,
        taxableAmount: totals.taxableAmount,
        gstAmount: totals.gstAmount,
        grandTotal: totals.grandTotal,
        lineCount: enrichedLines.length,
      };

      const saved = await saveQuotationWithLines(ownerId, quoteToSave, enrichedLines, {
        isNew: !isExistingQuote,
        incrementSeqSettings: !isExistingQuote ? settings : undefined,
        publishPublic: publishForEstimate ? { settings, brandAssets } : undefined,
      });

      if (!isExistingQuote) {
        setSettings((prev) => ({ ...prev, nextQuoteSeq: (prev.nextQuoteSeq || 1) + 1 }));
      }

      setDraftQuote(saved);
      setDraftLines(enrichedLines);
      setIsExistingQuote(true);
      setQuotations((prev) => {
        const rest = prev.filter((q) => q.id !== saved.id);
        return [saved, ...rest].sort(
          (a, b) =>
            (b.quoteDate || '').localeCompare(a.quoteDate || '') ||
            b.quoteNumber.localeCompare(a.quoteNumber)
        );
      });

      return { saved, lines: enrichedLines };
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save quotation.', 'error');
      return null;
    } finally {
      setSavingQuote(false);
    }
  };

  const handleSaveDraft = async () => {
    const res = await persistCurrentQuote(false);
    if (res) {
      notify(`Saved draft ${res.saved.quoteNumber}.`, 'success');
    }
  };

  const handleGenerateEstimate = async () => {
    const res = await persistCurrentQuote(true);
    if (!res) return;
    const totals = calculateQuoteTotals(
      res.lines,
      res.saved.extraDiscountType,
      res.saved.extraDiscountValue,
      res.saved.transportCharges,
      res.saved.installationCharges,
      res.saved.gstPercent,
      res.saved.pricesIncludeGst
    );
    setPreviewBundle({
      estimate: buildPublicSnapshot(res.saved, settings, totals, res.lines.length),
      lines: res.lines,
      quoteRef: res.saved,
    });
    setRoute('preview');
    notify(`Estimate ${res.saved.quoteNumber} ready to download or share.`, 'success');
  };

  const handleDuplicateFromBuilder = () => {
    setDraftQuote({
      ...draftQuote,
      id: '',
      quoteNumber: formatQuoteNumber(settings.quotePrefix, settings.quoteYear, settings.nextQuoteSeq),
      quoteDate: todayIsoDate(),
      status: 'Draft',
      shareId: generateShareId(),
      isPublished: false,
    });
    setIsExistingQuote(false);
    notify('Duplicated as a new unsaved draft.', 'info');
  };

  const handleOpenSavedQuote = async (quote: Quotation) => {
    try {
      const lines = await fetchQuotationLines(quote.id);
      setDraftQuote(quote);
      setDraftLines(lines);
      setIsExistingQuote(true);
      setRoute('builder');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not open quotation.', 'error');
    }
  };

  const handlePreviewSavedQuote = async (quote: Quotation) => {
    try {
      const lines = await fetchQuotationLines(quote.id);
      const totals = calculateQuoteTotals(
        lines,
        quote.extraDiscountType,
        quote.extraDiscountValue,
        quote.transportCharges,
        quote.installationCharges,
        quote.gstPercent,
        quote.pricesIncludeGst
      );
      setPreviewBundle({
        estimate: buildPublicSnapshot(quote, settings, totals, lines.length),
        lines,
        quoteRef: quote,
      });
      setRoute('preview');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load estimate preview.', 'error');
    }
  };

  const handleDuplicateSavedQuote = async (quote: Quotation) => {
    try {
      const lines = await fetchQuotationLines(quote.id);
      setDraftQuote({
        ...quote,
        id: '',
        quoteNumber: formatQuoteNumber(settings.quotePrefix, settings.quoteYear, settings.nextQuoteSeq),
        quoteDate: todayIsoDate(),
        status: 'Draft',
        shareId: generateShareId(),
        isPublished: false,
      });
      setDraftLines(
        lines.map((l, idx) => ({
          ...l,
          id: `ln_${Date.now()}_${idx}`,
        }))
      );
      setIsExistingQuote(false);
      setRoute('builder');
      notify(`Duplicated ${quote.quoteNumber} into a new draft.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not duplicate quotation.', 'error');
    }
  };

  const handleStatusChange = async (quote: Quotation, status: QuoteStatus) => {
    try {
      await updateQuotationStatus(quote, status);
      setQuotations((prev) => prev.map((q) => (q.id === quote.id ? { ...q, status } : q)));
      if (draftQuote.id === quote.id) {
        setDraftQuote((prev) => ({ ...prev, status }));
      }
      notify(`Marked ${quote.quoteNumber} as ${status}.`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Status update failed.', 'error');
    }
  };

  const handleDeleteSavedQuote = async (quote: Quotation) => {
    try {
      await deleteQuotationAndLines(quote);
      setQuotations((prev) => prev.filter((q) => q.id !== quote.id));
      if (draftQuote.id === quote.id) {
        startNewQuotation();
      }
      notify(`Deleted ${quote.quoteNumber}.`, 'info');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed.', 'error');
    }
  };

  const startQuoteForCustomer = (customer: Customer) => {
    const empty = makeEmptyQuote(ownerId, settings);
    setDraftQuote({
      ...empty,
      customerId: customer.id,
      customerName: customer.name,
      customerPhone: customer.phone,
      customerEmail: customer.email,
      projectName: customer.projectName,
      customerAddress: customer.address,
      customerGst: customer.gstNumber,
    });
    setDraftLines([]);
    setIsExistingQuote(false);
    setPreviewBundle(null);
    setRoute('builder');
    notify(`Started new quote for ${customer.name}.`, 'info');
  };

  const navItems: Array<{ id: AppRoute; label: string; shortLabel: string; icon: typeof FilePlus2 }> = [
    { id: 'builder', label: 'Create Quote', shortLabel: 'Quote', icon: FilePlus2 },
    { id: 'quotations', label: 'Quotations', shortLabel: 'Saved', icon: Files },
    { id: 'customers', label: 'Customers', shortLabel: 'Clients', icon: Users },
    { id: 'items', label: 'Items', shortLabel: 'Items', icon: Package },
    { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F6F3]">
      {/* TOP BAR (strict 3-zone contract on desktop, compact 52px on mobile) */}
      <header className="no-print sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-[56px] lg:h-[64px] flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={() => setRoute('builder')}
            className="font-serif text-lg sm:text-xl font-semibold tracking-tight text-[#0F1B2D] whitespace-nowrap shrink-0 truncate max-w-[230px] sm:max-w-none"
          >
            {settings.firmName || 'Mathura Dass'}
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-slate-600">
            {navItems.map((item) => {
              const active = route === item.id || (route === 'preview' && item.id === 'builder');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoute(item.id)}
                  className={`py-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors ${
                    active
                      ? 'text-[#0F1B2D] border-[#B89352]'
                      : 'border-transparent hover:text-[#0F1B2D]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action (+ conditional install icon & quiet sign out icon) */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="icon" />
            <button
              type="button"
              onClick={startNewQuotation}
              className="hidden sm:inline-flex min-h-[38px] px-4 py-2 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5 text-[#CCA96B]" />
              New Quote
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-[#0F1B2D]"
              title={`Sign out (${user.email || 'Owner'})`}
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 pt-4 sm:pt-6">
        {dataLoading ? (
          <div className="py-24 text-center space-y-3">
            <div className="w-8 h-8 border-2 border-[#0F1B2D] border-t-[#B89352] rounded-full animate-spin mx-auto" />
            <p className="text-xs text-slate-500">Loading catalogue and quotations...</p>
          </div>
        ) : route === 'builder' ? (
          <QuotationBuilderView
            ownerId={ownerId}
            items={catalogItems}
            imageMap={imageMap}
            customers={customers}
            settings={settings}
            draftQuote={draftQuote}
            draftLines={draftLines}
            isExistingQuote={isExistingQuote}
            saving={savingQuote}
            onUpdateDraftQuote={(patch) => setDraftQuote((prev) => ({ ...prev, ...patch }))}
            onUpdateDraftLines={setDraftLines}
            onCustomerSaved={(saved) =>
              setCustomers((prev) =>
                [...prev.filter((c) => c.id !== saved.id), saved].sort((a, b) =>
                  a.name.localeCompare(b.name)
                )
              )
            }
            onSaveDraft={handleSaveDraft}
            onGenerateEstimate={handleGenerateEstimate}
            onDuplicateQuote={handleDuplicateFromBuilder}
            onDeleteQuote={async () => {
              if (draftQuote.id) await handleDeleteSavedQuote(draftQuote);
            }}
            onGoToItems={() => setRoute('items')}
            onNotify={notify}
          />
        ) : route === 'quotations' ? (
          <QuotationsListView
            quotations={quotations}
            onCreateNew={startNewQuotation}
            onOpenQuote={handleOpenSavedQuote}
            onPreviewQuote={handlePreviewSavedQuote}
            onDuplicateQuote={handleDuplicateSavedQuote}
            onStatusChange={handleStatusChange}
            onDeleteQuote={handleDeleteSavedQuote}
          />
        ) : route === 'customers' ? (
          <CustomersView
            ownerId={ownerId}
            customers={customers}
            quotations={quotations}
            onCustomerSaved={(saved) =>
              setCustomers((prev) =>
                [...prev.filter((c) => c.id !== saved.id), saved].sort((a, b) =>
                  a.name.localeCompare(b.name)
                )
              )
            }
            onCustomerDeleted={(customerId) => {
              setCustomers((prev) => prev.filter((c) => c.id !== customerId));
              if (draftQuote.customerId === customerId) {
                setDraftQuote((prev) => ({ ...prev, customerId: '' }));
              }
            }}
            onStartQuoteForCustomer={startQuoteForCustomer}
            onNotify={notify}
          />
        ) : route === 'items' ? (
          <ItemsAdminView
            ownerId={ownerId}
            items={catalogItems}
            meta={catalogMeta}
            imageMap={imageMap}
            imageKeys={imageKeys}
            onItemsUpdated={(nextItems, nextMeta) => {
              setCatalogItems(nextItems);
              if (nextMeta !== undefined) setCatalogMeta(nextMeta);
              void refreshLocalImages(nextItems);
            }}
            onImageKeysUpdated={() => refreshLocalImages()}
            onNotify={notify}
          />
        ) : route === 'settings' ? (
          <SettingsView
            ownerId={ownerId}
            settings={settings}
            brandAssets={brandAssets}
            onSettingsSaved={(next) => {
              setSettings(next);
              if (!isExistingQuote) {
                setDraftQuote((prev) => ({
                  ...prev,
                  quoteNumber: formatQuoteNumber(next.quotePrefix, next.quoteYear, next.nextQuoteSeq),
                  validityDays: next.defaultValidityDays,
                  gstPercent: next.defaultGstPercent,
                  pricesIncludeGst: next.pricesIncludeGst,
                  preparedBy: prev.preparedBy || next.preparedByDefault,
                }));
              }
            }}
            onBrandAssetsSaved={setBrandAssets}
            onNotify={notify}
          />
        ) : route === 'preview' && previewBundle ? (
          <EstimatePreviewView
            estimate={previewBundle.estimate}
            lines={previewBundle.lines}
            brandAssets={brandAssets}
            imageMap={imageMap}
            onBack={() => setRoute('quotations')}
            onEdit={() => {
              if (previewBundle.quoteRef) {
                setDraftQuote(previewBundle.quoteRef);
                setDraftLines(previewBundle.lines);
                setIsExistingQuote(true);
              }
              setRoute('builder');
            }}
            onNotify={notify}
          />
        ) : null}
      </main>

      {/* MOBILE BOTTOM TAB NAVIGATION (compact 5-tab bar) */}
      <nav className="no-print lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe">
        <div className="grid grid-cols-5 h-[58px]">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.id || (route === 'preview' && item.id === 'builder');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setRoute(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors ${
                  active ? 'text-[#0F1B2D]' : 'text-slate-400'
                }`}
              >
                <Icon className={`w-5 h-5 ${active ? 'text-[#B89352]' : ''}`} />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div
          className={`no-print fixed top-[68px] right-4 z-50 max-w-sm px-4 py-2.5 rounded-lg shadow-lg text-xs font-medium border ${
            toast.tone === 'error'
              ? 'bg-red-700 text-white border-red-800'
              : toast.tone === 'success'
                ? 'bg-[#0F1B2D] text-white border-[#B89352]/60'
                : 'bg-white text-[#0F1B2D] border-slate-200'
          }`}
        >
          {toast.msg}
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
