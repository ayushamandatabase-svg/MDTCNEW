import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import { compressImageBlob, normalizeImageKey, saveItemImagesBatch } from './imageStore';
import { normalizeItemCode, toSafeFirestoreId } from './format';
import type { CatalogItem } from './types';

export interface ExcelImportResult {
  sheetName: string;
  totalRows: number;
  validItems: CatalogItem[];
  skippedRows: number;
  duplicateCodes: number;
  sectionsFound: string[];
  priceColumnDetected: string;
  pricedCount: number;
  priceOnRequestCount: number;
}

export interface ZipImportResult {
  totalImages: number;
  matchedCount: number;
  unmatchedCount: number;
  unmatchedSamples: string[];
  matchedCodes: string[];
}

function normHeader(h: string): string {
  return String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

const CODE_CANDIDATES = [
  'Item Code', 'ItemCode', 'Code', 'SKU', 'Product Code', 'Model Code',
  'Model No', 'Art No', 'Article No', 'Catalog Code', 'Catalogue Code', 'Part No',
];

const DESC_CANDIDATES = [
  'Item Description', 'ItemDescription', 'Description', 'Product Description',
  'Product Name', 'Item Name', 'Name', 'Title', 'Particulars',
];

const PRICE_CANDIDATES = [
  'MRP', 'MRP (INR)', 'MRP INR', 'MRP (Rs)', 'MRP (Rs.)', 'MRP Rs', 'MRP (₹)',
  'MRP in INR', 'MRP in Rs', 'MRP Incl GST', 'MRP (Incl. GST)', 'MRP Incl. GST',
  'MRP Excl GST', 'MRP (Excl. GST)', 'MRP Excl. GST', 'MRP Price', 'Unit MRP',
  'List Price', 'List Rate', 'Unit Price', 'Unit Rate', 'Price', 'Rate',
  'Basic Price', 'Net Price', 'Dealer Price', 'Selling Price', 'Sale Price', 'DP', 'Cost',
];

function findColumnIndex(
  headers: string[],
  candidates: string[],
  fuzzyKeywords?: string[],
  excludeKeywords?: string[]
): number {
  const normHeaders = headers.map(normHeader);

  // 1. Exact normalized match
  for (const cand of candidates) {
    const target = normHeader(cand);
    const idx = normHeaders.findIndex((h) => h === target);
    if (idx !== -1) return idx;
  }

  // 2. Fuzzy substring match (useful for headers like "MRP W.E.F 01-Apr-2026 (Rs.)")
  if (fuzzyKeywords && fuzzyKeywords.length > 0) {
    for (const kw of fuzzyKeywords) {
      const idx = normHeaders.findIndex((h) => {
        if (!h || !h.includes(kw)) return false;
        if (excludeKeywords && excludeKeywords.some((ex) => h.includes(ex))) return false;
        return true;
      });
      if (idx !== -1) return idx;
    }
  }

  return -1;
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\u00a0/g, ' ').trim();
}

function parseMrpValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= 0) return null;
    return Math.round(raw * 100) / 100;
  }

  const text = String(raw).replace(/\u00a0/g, ' ').trim();
  if (!text || text === '-' || /^n\/?a$/i.test(text) || /por|on\s*request|tbd|call/i.test(text)) {
    return null;
  }

  // Strip currency markers, trailing "/-", and commas
  const direct = text
    .replace(/₹/g, '')
    .replace(/\/-\s*$/g, '')
    .replace(/^(rs\.?|inr)\s*/i, '')
    .replace(/,/g, '')
    .replace(/\s+/g, '')
    .trim();

  if (direct && /^\d+(\.\d+)?$/.test(direct)) {
    const num = Number(direct);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : null;
  }

  // Fallback: extract first numeric value from strings like "Rs. 6,250.00 (Incl. GST)"
  const match = text.replace(/,/g, '').match(/(\d+(?:\.\d{1,2})?)/);
  if (match) {
    const num = Number(match[1]);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) / 100 : null;
  }

  return null;
}

function detectHeaderRow(rows: unknown[][]): number {
  const maxScan = Math.min(rows.length, 15);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < maxScan; i++) {
    const row = (rows[i] || []).map(cellToString);
    const nonEmpty = row.filter(Boolean).length;
    if (nonEmpty < 2) continue;

    let score = 0;
    if (findColumnIndex(row, CODE_CANDIDATES, ['itemcode', 'code', 'sku']) !== -1) score += 5;
    if (findColumnIndex(row, DESC_CANDIDATES, ['description', 'particulars']) !== -1) score += 3;
    if (
      findColumnIndex(row, PRICE_CANDIDATES, ['mrp', 'price', 'rate'], ['gst', 'tax', 'disc', 'page']) !== -1
    ) {
      score += 4;
    }

    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

export async function parseItemsExcel(file: File, ownerId: string): Promise<ExcelImportResult> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });

  const sheetName =
    workbook.SheetNames.find((n) => n.trim().toLowerCase() === 'items') ||
    workbook.SheetNames.find((n) => /item|price|mrp|catalog|list/i.test(n)) ||
    workbook.SheetNames[0];

  if (!sheetName) {
    throw new Error('No readable worksheet found in this Excel file.');
  }

  const sheet = workbook.Sheets[sheetName];
  // Read as raw 2D matrix so numeric Excel prices remain exact numbers and banner rows are detected cleanly
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
    header: 1,
    defval: '',
    raw: true,
    blankrows: false,
  });

  if (matrix.length < 2) {
    throw new Error('The selected worksheet appears to be empty.');
  }

  const headerRowIdx = detectHeaderRow(matrix);
  const headers = (matrix[headerRowIdx] || []).map(cellToString);
  const dataRows = matrix.slice(headerRowIdx + 1);

  const codeCol = findColumnIndex(headers, CODE_CANDIDATES, ['itemcode', 'productcode', 'code', 'sku']);
  const descCol = findColumnIndex(headers, DESC_CANDIDATES, ['description', 'productname', 'particulars']);
  const priceCol = findColumnIndex(
    headers,
    PRICE_CANDIDATES,
    ['mrp', 'listprice', 'unitprice', 'price', 'rate'],
    ['gst', 'tax', 'disc', 'page', 'qty', 'quantity']
  );
  const brandCol = findColumnIndex(headers, ['Brand', 'Make'], ['brand']);
  const sectionCol = findColumnIndex(headers, ['Section', 'Category', 'Main Category', 'Group'], ['section', 'category']);
  const seriesCol = findColumnIndex(headers, ['Series', 'Range', 'Collection', 'Sub Category'], ['series', 'range', 'collection']);
  const finishCol = findColumnIndex(headers, ['Finish Code', 'FinishCode', 'Finish', 'Color', 'Colour'], ['finish']);
  const pageCol = findColumnIndex(headers, ['Catalogue Page', 'Catalog Page', 'Page', 'Page No'], ['page']);
  const noteCol = findColumnIndex(headers, ['Review Note', 'ReviewNote', 'Note', 'Notes', 'Remarks'], ['reviewnote', 'remark', 'note']);
  const imageCol = findColumnIndex(headers, ['Image', 'Image URL', 'ImageURL', 'Photo'], ['image', 'photo']);

  const effectiveCodeCol = codeCol !== -1 ? codeCol : 0;
  const priceColumnDetected = priceCol !== -1 ? headers[priceCol] || `Column ${priceCol + 1}` : 'Not found';

  const byCode = new Map<string, CatalogItem>();
  let skippedRows = 0;
  let duplicateCodes = 0;
  const nowIso = new Date().toISOString();

  for (const row of dataRows) {
    if (!Array.isArray(row)) {
      skippedRows++;
      continue;
    }
    const rawCode = cellToString(row[effectiveCodeCol]);
    const itemCode = normalizeItemCode(rawCode);
    if (!itemCode) {
      skippedRows++;
      continue;
    }

    const description = descCol !== -1 ? cellToString(row[descCol]) : '';
    const mrp = priceCol !== -1 ? parseMrpValue(row[priceCol]) : null;
    const brand = (brandCol !== -1 ? cellToString(row[brandCol]) : '') || 'Jaquar';
    const section = (sectionCol !== -1 ? cellToString(row[sectionCol]) : '') || 'Faucets';
    const series = (seriesCol !== -1 ? cellToString(row[seriesCol]) : '') || 'General';
    const finishCode = finishCol !== -1 ? cellToString(row[finishCol]) : '';
    const cataloguePage = pageCol !== -1 ? cellToString(row[pageCol]) : '';
    const reviewNote = noteCol !== -1 ? cellToString(row[noteCol]) : '';
    const imageUrl = imageCol !== -1 ? cellToString(row[imageCol]) : '';

    if (byCode.has(itemCode)) {
      duplicateCodes++;
    }

    byCode.set(itemCode, {
      id: toSafeFirestoreId(`${ownerId}_${itemCode}`).slice(0, 120),
      ownerId,
      itemCode: itemCode.slice(0, 100),
      itemDescription: (description || itemCode).slice(0, 600),
      mrp,
      priceOnRequest: mrp === null,
      brand: brand.slice(0, 100),
      section: section.slice(0, 120),
      series: series.slice(0, 120),
      finishCode: finishCode.slice(0, 60),
      cataloguePage: cataloguePage.slice(0, 40),
      reviewNote: reviewNote.slice(0, 400),
      imageUrl: /^https?:\/\//i.test(imageUrl) ? imageUrl.slice(0, 2048) : '',
      updatedAt: nowIso,
    });
  }

  const validItems = Array.from(byCode.values());
  const sectionsFound = Array.from(new Set(validItems.map((i) => i.section))).sort();
  const pricedCount = validItems.filter((i) => i.mrp !== null && i.mrp > 0).length;
  const priceOnRequestCount = validItems.length - pricedCount;

  return {
    sheetName,
    totalRows: dataRows.length,
    validItems,
    skippedRows,
    duplicateCodes,
    sectionsFound,
    priceColumnDetected,
    pricedCount,
    priceOnRequestCount,
  };
}

/** Generate a downloadable Excel template with exact expected headers */
export function downloadSampleExcelTemplate(): void {
  const sample = [
    {
      'Item Code': 'LAG-CHR-91011B',
      'Item Description': 'Single Lever Basin Mixer with 450mm Braided Hoses (Chrome)',
      MRP: 6250,
      Brand: 'Jaquar',
      Section: 'Faucets',
      Series: 'Laguna',
      'Finish Code': 'CHR',
      'Catalogue Page': '42',
      'Review Note': '',
      Image: '',
    },
    {
      'Item Code': 'ALI-CHR-85011B',
      'Item Description': 'Single Lever Basin Mixer Tall Body (Chrome)',
      MRP: 8450,
      Brand: 'Jaquar',
      Section: 'Faucets',
      Series: 'Alive',
      'Finish Code': 'CHR',
      'Catalogue Page': '68',
      'Review Note': '',
      Image: '',
    },
    {
      'Item Code': 'OHS-CHR-1623',
      'Item Description': 'Overhead Rain Shower 200x200mm Ultra Slim Square',
      MRP: '',
      Brand: 'Jaquar',
      Section: 'Showers',
      Series: 'Rain Showers',
      'Finish Code': 'CHR',
      'Catalogue Page': '184',
      'Review Note': 'Price on request sample',
      Image: '',
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sample);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Items');
  XLSX.writeFile(wb, 'Jaquar_Items_Template.xlsx');
}

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|bmp)$/i;

function stemFromZipPath(path: string): string {
  const base = path.split('/').pop() || path;
  return base.replace(/\.[^.]+$/, '').trim();
}

export async function processImagesZip(
  file: File,
  knownItemCodes: Set<string>,
  onProgress?: (processed: number, total: number, matched: number) => void
): Promise<ZipImportResult> {
  const zip = await JSZip.loadAsync(file);
  const imageEntries = Object.values(zip.files).filter((entry) => {
    if (entry.dir) return false;
    if (entry.name.includes('__MACOSX/')) return false;
    const base = entry.name.split('/').pop() || '';
    if (base.startsWith('.')) return false;
    return IMAGE_EXT_RE.test(base);
  });

  const normalizedKnown = new Map<string, string>();
  for (const code of knownItemCodes) {
    const upper = normalizeImageKey(code);
    normalizedKnown.set(upper, upper);
    // Also map stripped alphanumeric key for resilient matching
    const alnum = upper.replace(/[^A-Z0-9]/g, '');
    if (alnum && !normalizedKnown.has(alnum)) {
      normalizedKnown.set(alnum, upper);
    }
  }

  let matchedCount = 0;
  let unmatchedCount = 0;
  const unmatchedSamples: string[] = [];
  const matchedCodes: string[] = [];
  const batch: Array<{ code: string; dataUrl: string }> = [];

  for (let i = 0; i < imageEntries.length; i++) {
    const entry = imageEntries[i];
    const stem = stemFromZipPath(entry.name);
    const upperStem = normalizeImageKey(stem);
    const alnumStem = upperStem.replace(/[^A-Z0-9]/g, '');

    const targetCode =
      normalizedKnown.get(upperStem) ||
      normalizedKnown.get(alnumStem) ||
      (knownItemCodes.size === 0 ? upperStem : undefined);

    if (!targetCode) {
      unmatchedCount++;
      if (unmatchedSamples.length < 20) {
        unmatchedSamples.push(entry.name.split('/').pop() || entry.name);
      }
    } else {
      try {
        const blob = await entry.async('blob');
        const ext = entry.name.split('.').pop()?.toLowerCase();
        const mime =
          ext === 'png'
            ? 'image/png'
            : ext === 'webp'
              ? 'image/webp'
              : 'image/jpeg';
        const typedBlob = blob.type ? blob : new Blob([blob], { type: mime });
        const thumb = await compressImageBlob(typedBlob, {
          maxDim: 320,
          quality: 0.74,
          format: 'image/jpeg',
          fillWhite: true,
        });
        batch.push({ code: targetCode, dataUrl: thumb });
        matchedCodes.push(targetCode);
        matchedCount++;
      } catch {
        unmatchedCount++;
        if (unmatchedSamples.length < 20) {
          unmatchedSamples.push(entry.name.split('/').pop() || entry.name);
        }
      }
    }

    if (batch.length >= 40) {
      await saveItemImagesBatch(batch);
      batch.length = 0;
    }

    if (onProgress && (i % 10 === 0 || i === imageEntries.length - 1)) {
      onProgress(i + 1, imageEntries.length, matchedCount);
    }
  }

  if (batch.length > 0) {
    await saveItemImagesBatch(batch);
  }

  return {
    totalImages: imageEntries.length,
    matchedCount,
    unmatchedCount,
    unmatchedSamples,
    matchedCodes,
  };
}
