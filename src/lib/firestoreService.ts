import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  clearCatalogCache,
  getCatalogCache,
  saveCatalogCache,
} from './imageStore';
import { toSafeFirestoreId } from './format';
import {
  type BrandAssets,
  type CatalogItem,
  type CatalogMeta,
  type CompanySettings,
  createDefaultSettings,
  type Customer,
  type PublicQuoteSnapshot,
  type Quotation,
  type QuotationLine,
  type QuoteStatus,
} from './types';

function clampStr(val: string | undefined | null, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

// ---------------------------------------------------------------------------
// Settings & Brand Assets
// ---------------------------------------------------------------------------

export async function fetchCompanySettings(ownerId: string): Promise<CompanySettings> {
  const path = `settings/${ownerId}`;
  try {
    const snap = await getDoc(doc(db, 'settings', ownerId));
    if (snap.exists()) {
      return {
        ...createDefaultSettings(ownerId),
        ...(snap.data() as Partial<CompanySettings>),
        ownerId,
      };
    }
    return createDefaultSettings(ownerId);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveCompanySettings(settings: CompanySettings): Promise<void> {
  const path = `settings/${settings.ownerId}`;
  const payload = {
    ownerId: settings.ownerId,
    appTitle: clampStr(settings.appTitle, 160),
    firmName: clampStr(settings.firmName || 'Mathura Dass Trading Company', 160),
    address: clampStr(settings.address, 400),
    mobile: clampStr(settings.mobile, 40),
    email: clampStr(settings.email, 160),
    gstNumber: clampStr(settings.gstNumber, 40),
    bankName: clampStr(settings.bankName, 140),
    accountName: clampStr(settings.accountName, 160),
    accountNumber: clampStr(settings.accountNumber, 60),
    ifscCode: clampStr(settings.ifscCode, 30),
    branchName: clampStr(settings.branchName, 140),
    termsAndConditions: clampStr(settings.termsAndConditions, 4000),
    defaultValidityDays: Math.max(1, Math.min(365, Number(settings.defaultValidityDays) || 15)),
    defaultGstPercent: Math.max(0, Math.min(50, Number(settings.defaultGstPercent) || 0)),
    pricesIncludeGst: Boolean(settings.pricesIncludeGst),
    quotePrefix: clampStr(settings.quotePrefix || 'MDT', 20).toUpperCase(),
    quoteYear: clampStr(settings.quoteYear || String(new Date().getFullYear()), 10),
    nextQuoteSeq: Math.max(1, Math.floor(Number(settings.nextQuoteSeq) || 1)),
    preparedByDefault: clampStr(settings.preparedByDefault, 120),
    hasSellerLogo: Boolean(settings.hasSellerLogo),
    hasJaquarLogo: Boolean(settings.hasJaquarLogo),
    hasCoverImage: Boolean(settings.hasCoverImage),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'settings', settings.ownerId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchBrandAssets(ownerId: string): Promise<BrandAssets> {
  const result: BrandAssets = { sellerLogo: '', jaquarLogo: '', coverImage: '' };
  const keys: Array<keyof BrandAssets> = ['sellerLogo', 'jaquarLogo', 'coverImage'];
  await Promise.all(
    keys.map(async (key) => {
      const id = toSafeFirestoreId(`${ownerId}_${key}`);
      try {
        const snap = await getDoc(doc(db, 'brandAssets', id));
        if (snap.exists()) {
          const data = snap.data();
          if (typeof data.dataUrl === 'string') {
            result[key] = data.dataUrl;
          }
        }
      } catch (err) {
        console.warn(`Could not load brand asset ${key}:`, err);
      }
    })
  );
  return result;
}

export async function saveBrandAsset(
  ownerId: string,
  assetType: keyof BrandAssets,
  dataUrl: string
): Promise<void> {
  const id = toSafeFirestoreId(`${ownerId}_${assetType}`);
  const path = `brandAssets/${id}`;
  try {
    if (!dataUrl) {
      await deleteDoc(doc(db, 'brandAssets', id));
      return;
    }
    await setDoc(doc(db, 'brandAssets', id), {
      ownerId,
      assetType,
      dataUrl: dataUrl.slice(0, 540000),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// ---------------------------------------------------------------------------
// Catalog Items & Meta (IndexedDB cached + Firestore synced)
// ---------------------------------------------------------------------------

export async function fetchCatalogMeta(ownerId: string): Promise<CatalogMeta | null> {
  try {
    const snap = await getDoc(doc(db, 'catalogMeta', ownerId));
    if (!snap.exists()) return null;
    return snap.data() as CatalogMeta;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `catalogMeta/${ownerId}`);
  }
}

export async function fetchCatalogItems(ownerId: string, forceCloud = false): Promise<{
  items: CatalogItem[];
  meta: CatalogMeta | null;
}> {
  const [meta, cache] = await Promise.all([
    fetchCatalogMeta(ownerId).catch(() => null),
    getCatalogCache(ownerId),
  ]);

  if (
    !forceCloud &&
    cache &&
    cache.items.length > 0 &&
    (!meta || cache.version >= (meta.catalogVersion || 0))
  ) {
    return { items: cache.items, meta };
  }

  try {
    const q = query(
      collection(db, 'catalogItems'),
      where('ownerId', '==', ownerId),
      limit(3000)
    );
    const snap = await getDocs(q);
    const items: CatalogItem[] = snap.docs.map((d) => {
      const data = d.data();
      return {
        id: d.id,
        ownerId: String(data.ownerId || ownerId),
        itemCode: String(data.itemCode || ''),
        itemDescription: String(data.itemDescription || ''),
        mrp: typeof data.mrp === 'number' && data.mrp > 0 ? data.mrp : null,
        priceOnRequest: Boolean(data.priceOnRequest || !(typeof data.mrp === 'number' && data.mrp > 0)),
        brand: String(data.brand || 'Jaquar'),
        section: String(data.section || 'Faucets'),
        series: String(data.series || 'General'),
        finishCode: String(data.finishCode || ''),
        cataloguePage: String(data.cataloguePage || ''),
        reviewNote: String(data.reviewNote || ''),
        imageUrl: String(data.imageUrl || ''),
      };
    });

    items.sort((a, b) => a.itemCode.localeCompare(b.itemCode));

    if (items.length > 0 || (meta && meta.itemCount === 0)) {
      await saveCatalogCache({
        ownerId,
        version: meta?.catalogVersion || 1,
        items,
        savedAt: Date.now(),
      });
    }

    return { items, meta };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'catalogItems');
  }
}

export async function bulkUpsertCatalogItems(
  ownerId: string,
  incomingItems: CatalogItem[],
  existingItems: CatalogItem[],
  sourceName: string,
  onProgress?: (saved: number, total: number) => void
): Promise<{ items: CatalogItem[]; meta: CatalogMeta }> {
  // Merge by itemCode so existing prices/fields refresh cleanly without losing untouched items
  const merged = new Map<string, CatalogItem>();
  for (const item of existingItems) {
    merged.set(item.itemCode.toUpperCase(), item);
  }
  for (const item of incomingItems) {
    merged.set(item.itemCode.toUpperCase(), item);
  }

  const allItems = Array.from(merged.values()).sort((a, b) => a.itemCode.localeCompare(b.itemCode));
  const nextVersion = Date.now();

  // Save locally first for instant usability
  await saveCatalogCache({
    ownerId,
    version: nextVersion,
    items: allItems,
    savedAt: Date.now(),
  });

  // Batch write only the incoming/updated rows to Firestore (efficient on write quota!)
  const CHUNK_SIZE = 350;
  for (let i = 0; i < incomingItems.length; i += CHUNK_SIZE) {
    const chunk = incomingItems.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of chunk) {
      const safeId = toSafeFirestoreId(`${ownerId}_${item.itemCode}`);
      const ref = doc(db, 'catalogItems', safeId);
      const data: Record<string, unknown> = {
        ownerId,
        itemCode: clampStr(item.itemCode, 100),
        itemDescription: clampStr(item.itemDescription, 600),
        priceOnRequest: item.mrp === null || item.mrp <= 0,
        brand: clampStr(item.brand || 'Jaquar', 100),
        section: clampStr(item.section || 'Faucets', 120),
        series: clampStr(item.series || 'General', 120),
        finishCode: clampStr(item.finishCode, 60),
        cataloguePage: clampStr(item.cataloguePage, 40),
        reviewNote: clampStr(item.reviewNote, 400),
        imageUrl: clampStr(item.imageUrl, 2048),
        updatedAt: serverTimestamp(),
      };
      if (item.mrp !== null && Number.isFinite(item.mrp) && item.mrp > 0) {
        data.mrp = item.mrp;
      } else {
        data.mrp = 0;
        data.priceOnRequest = true;
      }
      batch.set(ref, data);
    }
    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'catalogItems');
    }
    onProgress?.(Math.min(i + chunk.length, incomingItems.length), incomingItems.length);
  }

  const meta: CatalogMeta = {
    ownerId,
    itemCount: allItems.length,
    lastImportSource: clampStr(sourceName, 200),
    catalogVersion: nextVersion,
  };
  try {
    await setDoc(doc(db, 'catalogMeta', ownerId), {
      ...meta,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `catalogMeta/${ownerId}`);
  }

  return { items: allItems, meta };
}

export async function upsertSingleCatalogItem(
  ownerId: string,
  item: CatalogItem,
  currentItems: CatalogItem[]
): Promise<CatalogItem[]> {
  const safeId = toSafeFirestoreId(`${ownerId}_${item.itemCode}`);
  const cleanItem: CatalogItem = {
    ...item,
    id: safeId,
    ownerId,
    itemCode: clampStr(item.itemCode.toUpperCase(), 100),
    itemDescription: clampStr(item.itemDescription, 600),
    mrp: item.mrp && item.mrp > 0 ? item.mrp : null,
    priceOnRequest: !(item.mrp && item.mrp > 0),
    brand: clampStr(item.brand || 'Jaquar', 100),
    section: clampStr(item.section || 'Faucets', 120),
    series: clampStr(item.series || 'General', 120),
    finishCode: clampStr(item.finishCode, 60),
    cataloguePage: clampStr(item.cataloguePage, 40),
    reviewNote: clampStr(item.reviewNote, 400),
    imageUrl: clampStr(item.imageUrl, 2048),
  };

  try {
    await setDoc(doc(db, 'catalogItems', safeId), {
      ownerId,
      itemCode: cleanItem.itemCode,
      itemDescription: cleanItem.itemDescription,
      mrp: cleanItem.mrp ?? 0,
      priceOnRequest: cleanItem.priceOnRequest,
      brand: cleanItem.brand,
      section: cleanItem.section,
      series: cleanItem.series,
      finishCode: cleanItem.finishCode,
      cataloguePage: cleanItem.cataloguePage,
      reviewNote: cleanItem.reviewNote,
      imageUrl: cleanItem.imageUrl,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `catalogItems/${safeId}`);
  }

  const nextList = [
    ...currentItems.filter((i) => i.id !== safeId && i.itemCode.toUpperCase() !== cleanItem.itemCode),
    cleanItem,
  ].sort((a, b) => a.itemCode.localeCompare(b.itemCode));

  const version = Date.now();
  await saveCatalogCache({ ownerId, version, items: nextList, savedAt: version });
  await setDoc(doc(db, 'catalogMeta', ownerId), {
    ownerId,
    itemCount: nextList.length,
    lastImportSource: 'Manual Edit',
    catalogVersion: version,
    updatedAt: serverTimestamp(),
  }).catch(() => {});

  return nextList;
}

export async function deleteCatalogItem(
  ownerId: string,
  item: CatalogItem,
  currentItems: CatalogItem[]
): Promise<CatalogItem[]> {
  try {
    await deleteDoc(doc(db, 'catalogItems', item.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `catalogItems/${item.id}`);
  }
  const nextList = currentItems.filter((i) => i.id !== item.id);
  const version = Date.now();
  await saveCatalogCache({ ownerId, version, items: nextList, savedAt: version });
  await setDoc(doc(db, 'catalogMeta', ownerId), {
    ownerId,
    itemCount: nextList.length,
    lastImportSource: 'Item Deleted',
    catalogVersion: version,
    updatedAt: serverTimestamp(),
  }).catch(() => {});
  return nextList;
}

export async function refreshCatalogFromCloud(ownerId: string): Promise<CatalogItem[]> {
  await clearCatalogCache(ownerId);
  const res = await fetchCatalogItems(ownerId, true);
  return res.items;
}

// ---------------------------------------------------------------------------
// Customers
// ---------------------------------------------------------------------------

export async function fetchCustomers(ownerId: string): Promise<Customer[]> {
  try {
    const q = query(
      collection(db, 'customers'),
      where('ownerId', '==', ownerId),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Customer, 'id'>) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'customers');
  }
}

export async function saveCustomer(
  ownerId: string,
  customer: Omit<Customer, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<Customer> {
  const id = customer.id || toSafeFirestoreId(`cust_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const isNew = !customer.id;
  const payload: Record<string, unknown> = {
    ownerId,
    name: clampStr(customer.name, 160),
    phone: clampStr(customer.phone, 40),
    email: clampStr(customer.email, 160),
    projectName: clampStr(customer.projectName, 200),
    address: clampStr(customer.address, 400),
    gstNumber: clampStr(customer.gstNumber, 40).toUpperCase(),
    updatedAt: serverTimestamp(),
  };
  if (isNew) {
    payload.createdAt = serverTimestamp();
  }
  try {
    if (isNew) {
      await setDoc(doc(db, 'customers', id), payload);
    } else {
      await updateDoc(doc(db, 'customers', id), payload);
    }
    return {
      id,
      ownerId,
      name: payload.name as string,
      phone: payload.phone as string,
      email: payload.email as string,
      projectName: payload.projectName as string,
      address: payload.address as string,
      gstNumber: payload.gstNumber as string,
    };
  } catch (err) {
    handleFirestoreError(err, isNew ? OperationType.CREATE : OperationType.UPDATE, `customers/${id}`);
  }
}

export async function deleteCustomer(customerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customers', customerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `customers/${customerId}`);
  }
}

// ---------------------------------------------------------------------------
// Quotations & Lines
// ---------------------------------------------------------------------------

export async function fetchQuotations(ownerId: string): Promise<Quotation[]> {
  try {
    const q = query(
      collection(db, 'quotations'),
      where('ownerId', '==', ownerId),
      limit(300)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Quotation, 'id'>) }))
      .sort((a, b) => (b.quoteDate || '').localeCompare(a.quoteDate || '') || b.quoteNumber.localeCompare(a.quoteNumber));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quotations');
  }
}

export async function fetchQuotationLines(quoteId: string): Promise<QuotationLine[]> {
  const path = `quotations/${quoteId}/lines`;
  try {
    const q = query(collection(db, path), orderBy('sortOrder', 'asc'), limit(300));
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<QuotationLine, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

function sanitizeLineForDb(ownerId: string, line: QuotationLine, sortOrder: number) {
  return {
    ownerId,
    sortOrder,
    itemCode: clampStr(line.itemCode, 100),
    itemDescription: clampStr(line.itemDescription, 600),
    brand: clampStr(line.brand || 'Jaquar', 100),
    section: clampStr(line.section, 120),
    series: clampStr(line.series, 120),
    finishCode: clampStr(line.finishCode, 60),
    mrp: typeof line.mrp === 'number' && Number.isFinite(line.mrp) ? line.mrp : 0,
    unitRate: Math.max(0, Number(line.unitRate) || 0),
    isManualPrice: Boolean(line.isManualPrice),
    qty: Math.max(0, Number(line.qty) || 0),
    discountType: line.discountType === 'flat' ? 'flat' : 'percent',
    discountValue: Math.max(0, Number(line.discountValue) || 0),
    netRate: Math.max(0, Number(line.netRate) || 0),
    lineAmount: Math.max(0, Number(line.lineAmount) || 0),
    note: clampStr(line.note, 400),
    imageThumb: line.imageThumb ? line.imageThumb.slice(0, 64000) : '',
  };
}

export async function saveQuotationWithLines(
  ownerId: string,
  quotation: Quotation,
  lines: QuotationLine[],
  options: {
    isNew: boolean;
    incrementSeqSettings?: CompanySettings;
    publishPublic?: { settings: CompanySettings; brandAssets: BrandAssets };
  }
): Promise<Quotation> {
  const quoteId = quotation.id || toSafeFirestoreId(`qt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const shareId = quotation.shareId || toSafeFirestoreId(`pub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`);

  const quotePayload: Record<string, unknown> = {
    ownerId,
    quoteNumber: clampStr(quotation.quoteNumber, 60),
    quoteDate: clampStr(quotation.quoteDate, 30),
    validityDays: Math.max(1, Math.min(365, Number(quotation.validityDays) || 15)),
    preparedBy: clampStr(quotation.preparedBy, 120),
    status: quotation.status,
    customerId: clampStr(quotation.customerId, 128),
    customerName: clampStr(quotation.customerName || 'Walk-in Customer', 160),
    customerPhone: clampStr(quotation.customerPhone, 40),
    customerEmail: clampStr(quotation.customerEmail, 160),
    projectName: clampStr(quotation.projectName, 200),
    customerAddress: clampStr(quotation.customerAddress, 400),
    customerGst: clampStr(quotation.customerGst, 40).toUpperCase(),
    extraDiscountType: quotation.extraDiscountType === 'flat' ? 'flat' : 'percent',
    extraDiscountValue: Math.max(0, Number(quotation.extraDiscountValue) || 0),
    transportCharges: Math.max(0, Number(quotation.transportCharges) || 0),
    installationCharges: Math.max(0, Number(quotation.installationCharges) || 0),
    notes: clampStr(quotation.notes, 2000),
    pricesIncludeGst: Boolean(quotation.pricesIncludeGst),
    gstPercent: Math.max(0, Math.min(50, Number(quotation.gstPercent) || 0)),
    mrpSubtotal: Math.max(0, Number(quotation.mrpSubtotal) || 0),
    itemDiscountTotal: Math.max(0, Number(quotation.itemDiscountTotal) || 0),
    extraDiscountAmount: Math.max(0, Number(quotation.extraDiscountAmount) || 0),
    taxableAmount: Math.max(0, Number(quotation.taxableAmount) || 0),
    gstAmount: Math.max(0, Number(quotation.gstAmount) || 0),
    grandTotal: Math.max(0, Number(quotation.grandTotal) || 0),
    lineCount: lines.length,
    shareId,
    isPublished: Boolean(options.publishPublic || quotation.isPublished),
    updatedAt: serverTimestamp(),
  };

  if (options.isNew) {
    quotePayload.createdAt = serverTimestamp();
  }

  try {
    if (options.isNew) {
      await setDoc(doc(db, 'quotations', quoteId), quotePayload);
    } else {
      await updateDoc(doc(db, 'quotations', quoteId), quotePayload);
    }
  } catch (err) {
    handleFirestoreError(err, options.isNew ? OperationType.CREATE : OperationType.UPDATE, `quotations/${quoteId}`);
  }

  // Replace line items cleanly
  try {
    const existingSnap = await getDocs(collection(db, `quotations/${quoteId}/lines`));
    const newIds = new Set(lines.map((l) => toSafeFirestoreId(l.id)));
    const batch = writeBatch(db);
    existingSnap.docs.forEach((d) => {
      if (!newIds.has(d.id)) {
        batch.delete(d.ref);
      }
    });
    lines.forEach((line, idx) => {
      const lineId = toSafeFirestoreId(line.id || `ln_${idx}`);
      batch.set(doc(db, `quotations/${quoteId}/lines`, lineId), sanitizeLineForDb(ownerId, line, idx));
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quotations/${quoteId}/lines`);
  }

  // Increment quote number sequence if newly generated
  if (options.isNew && options.incrementSeqSettings) {
    await saveCompanySettings({
      ...options.incrementSeqSettings,
      nextQuoteSeq: Math.max(1, (options.incrementSeqSettings.nextQuoteSeq || 1) + 1),
    }).catch(() => {});
  }

  const savedQuote: Quotation = {
    ...quotation,
    id: quoteId,
    ownerId,
    shareId,
    lineCount: lines.length,
    isPublished: Boolean(options.publishPublic || quotation.isPublished),
  };

  // Publish public read-only snapshot when requested (Generate Estimate / Share)
  if (options.publishPublic) {
    await publishPublicQuotation(
      savedQuote,
      lines,
      options.publishPublic.settings,
      options.publishPublic.brandAssets
    );
  }

  return savedQuote;
}

export async function publishPublicQuotation(
  quote: Quotation,
  lines: QuotationLine[],
  settings: CompanySettings,
  brandAssets: BrandAssets
): Promise<void> {
  const shareId = quote.shareId;
  const pubPayload: Record<string, unknown> = {
    ownerId: quote.ownerId,
    shareId,
    quoteNumber: clampStr(quote.quoteNumber, 60),
    quoteDate: clampStr(quote.quoteDate, 30),
    validityDays: Math.max(1, Number(quote.validityDays) || 15),
    preparedBy: clampStr(quote.preparedBy, 120),
    status: quote.status,
    customerName: clampStr(quote.customerName, 160),
    customerPhone: clampStr(quote.customerPhone, 40),
    customerEmail: clampStr(quote.customerEmail, 160),
    projectName: clampStr(quote.projectName, 200),
    customerAddress: clampStr(quote.customerAddress, 400),
    customerGst: clampStr(quote.customerGst, 40),
    sellerFirmName: clampStr(settings.firmName, 160),
    sellerAddress: clampStr(settings.address, 400),
    sellerMobile: clampStr(settings.mobile, 40),
    sellerEmail: clampStr(settings.email, 160),
    sellerGst: clampStr(settings.gstNumber, 40),
    bankName: clampStr(settings.bankName, 140),
    accountName: clampStr(settings.accountName, 160),
    accountNumber: clampStr(settings.accountNumber, 60),
    ifscCode: clampStr(settings.ifscCode, 30),
    branchName: clampStr(settings.branchName, 140),
    termsAndConditions: clampStr(settings.termsAndConditions, 4000),
    notes: clampStr(quote.notes, 2000),
    extraDiscountType: quote.extraDiscountType,
    extraDiscountValue: Number(quote.extraDiscountValue) || 0,
    transportCharges: Number(quote.transportCharges) || 0,
    installationCharges: Number(quote.installationCharges) || 0,
    pricesIncludeGst: Boolean(quote.pricesIncludeGst),
    gstPercent: Number(quote.gstPercent) || 0,
    mrpSubtotal: Number(quote.mrpSubtotal) || 0,
    itemDiscountTotal: Number(quote.itemDiscountTotal) || 0,
    extraDiscountAmount: Number(quote.extraDiscountAmount) || 0,
    taxableAmount: Number(quote.taxableAmount) || 0,
    gstAmount: Number(quote.gstAmount) || 0,
    grandTotal: Number(quote.grandTotal) || 0,
    lineCount: lines.length,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'publicQuotes', shareId), pubPayload);

    const existingSnap = await getDocs(collection(db, `publicQuotes/${shareId}/lines`));
    const newIds = new Set(lines.map((l, idx) => toSafeFirestoreId(l.id || `ln_${idx}`)));
    const batch = writeBatch(db);
    existingSnap.docs.forEach((d) => {
      if (!newIds.has(d.id)) batch.delete(d.ref);
    });
    lines.forEach((line, idx) => {
      const lineId = toSafeFirestoreId(line.id || `ln_${idx}`);
      batch.set(
        doc(db, `publicQuotes/${shareId}/lines`, lineId),
        sanitizeLineForDb(quote.ownerId, line, idx)
      );
    });
    await batch.commit();

    // Save uploaded logos/cover snapshot for public view
    const assetKeys: Array<keyof BrandAssets> = ['sellerLogo', 'jaquarLogo', 'coverImage'];
    for (const key of assetKeys) {
      if (brandAssets[key] && brandAssets[key].startsWith('data:image/')) {
        await setDoc(doc(db, `publicQuotes/${shareId}/assets`, key), {
          ownerId: quote.ownerId,
          assetType: key,
          dataUrl: brandAssets[key].slice(0, 540000),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `publicQuotes/${shareId}`);
  }
}

export async function updateQuotationStatus(
  quote: Quotation,
  status: QuoteStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'quotations', quote.id), {
      status,
      updatedAt: serverTimestamp(),
    });
    if (quote.isPublished && quote.shareId) {
      await updateDoc(doc(db, 'publicQuotes', quote.shareId), {
        status,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `quotations/${quote.id}`);
  }
}

export async function deleteQuotationAndLines(quote: Quotation): Promise<void> {
  try {
    const linesSnap = await getDocs(collection(db, `quotations/${quote.id}/lines`));
    const batch = writeBatch(db);
    linesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'quotations', quote.id));
    await batch.commit();

    if (quote.shareId) {
      const pubLines = await getDocs(collection(db, `publicQuotes/${quote.shareId}/lines`)).catch(() => null);
      const pubAssets = await getDocs(collection(db, `publicQuotes/${quote.shareId}/assets`)).catch(() => null);
      const pubBatch = writeBatch(db);
      pubLines?.docs.forEach((d) => pubBatch.delete(d.ref));
      pubAssets?.docs.forEach((d) => pubBatch.delete(d.ref));
      pubBatch.delete(doc(db, 'publicQuotes', quote.shareId));
      await pubBatch.commit().catch(() => {});
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `quotations/${quote.id}`);
  }
}

// ---------------------------------------------------------------------------
// Public Read-Only Fetch (No Login Required!)
// ---------------------------------------------------------------------------

export async function fetchPublicQuoteBundle(shareId: string): Promise<{
  snapshot: PublicQuoteSnapshot;
  lines: QuotationLine[];
  brandAssets: BrandAssets;
} | null> {
  try {
    const snap = await getDoc(doc(db, 'publicQuotes', shareId));
    if (!snap.exists()) return null;
    const snapshot = snap.data() as PublicQuoteSnapshot;

    const [linesSnap, assetsSnap] = await Promise.all([
      getDocs(query(collection(db, `publicQuotes/${shareId}/lines`), orderBy('sortOrder', 'asc'), limit(300))),
      getDocs(query(collection(db, `publicQuotes/${shareId}/assets`), limit(10))).catch(() => null),
    ]);

    const lines: QuotationLine[] = linesSnap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<QuotationLine, 'id'>),
    }));

    const brandAssets: BrandAssets = { sellerLogo: '', jaquarLogo: '', coverImage: '' };
    assetsSnap?.docs.forEach((d) => {
      const data = d.data();
      if (data.assetType === 'sellerLogo' && typeof data.dataUrl === 'string') {
        brandAssets.sellerLogo = data.dataUrl;
      } else if (data.assetType === 'jaquarLogo' && typeof data.dataUrl === 'string') {
        brandAssets.jaquarLogo = data.dataUrl;
      } else if (data.assetType === 'coverImage' && typeof data.dataUrl === 'string') {
        brandAssets.coverImage = data.dataUrl;
      }
    });

    return { snapshot, lines, brandAssets };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `publicQuotes/${shareId}`);
  }
}
