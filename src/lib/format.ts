import type { DiscountType, QuotationLine, QuoteTotals } from './types';

const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Format number in Indian numbering system (e.g. 1,66,000) */
export function formatINR(value: number | null | undefined, showDecimals = false): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) {
    return '₹0';
  }
  const num = Number(value);
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(num);
}

/** Format numeric amount in Indian format without currency symbol */
export function formatIndianNumber(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '0';
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Number(value));
}

/** Format currency safely for jsPDF (standard Helvetica lacks ₹ glyph) */
export function formatPdfINR(value: number | null | undefined, showDecimals = false): string {
  return `Rs. ${formatIndianNumber(value ?? 0, showDecimals ? 2 : 0)}`;
}

/** Format YYYY-MM-DD (or Date/ISO) into DD-MMM-YYYY */
export function formatDateIndian(input: string | Date | undefined | null): string {
  if (!input) return '—';
  let date: Date;
  if (typeof input === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (m) {
      date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    } else {
      date = new Date(input);
    }
  } else {
    date = input;
  }
  if (Number.isNaN(date.getTime())) return String(input);
  const dd = String(date.getDate()).padStart(2, '0');
  const mmm = MONTHS_SHORT[date.getMonth()];
  const yyyy = date.getFullYear();
  return `${dd}-${mmm}-${yyyy}`;
}

export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysFormatted(isoDate: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate || '');
  const d = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date();
  d.setDate(d.getDate() + Math.max(0, Number(days) || 0));
  return formatDateIndian(d);
}

export function formatQuoteNumber(prefix: string, year: string, seq: number): string {
  const cleanPrefix = (prefix || 'MDT').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '') || 'MDT';
  const cleanYear = (year || String(new Date().getFullYear())).trim().replace(/[^0-9]/g, '') || String(new Date().getFullYear());
  const padded = String(Math.max(1, Math.floor(seq || 1))).padStart(4, '0');
  return `${cleanPrefix}/${cleanYear}/${padded}`;
}

export function normalizeItemCode(raw: string): string {
  return String(raw || '').trim().toUpperCase();
}

export function toSafeFirestoreId(raw: string, prefix = ''): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '_');
  const full = prefix ? `${prefix}_${cleaned}` : cleaned;
  return full.slice(0, 120) || `id_${Date.now()}`;
}

export function generateShareId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '') + Math.random().toString(36).slice(2, 8);
  }
  return `q_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function computeLineAmounts(
  unitRate: number,
  qty: number,
  discountType: DiscountType,
  discountValue: number
): { netRate: number; lineAmount: number; discountPerUnit: number } {
  const rate = Math.max(0, Number(unitRate) || 0);
  const quantity = Math.max(0, Number(qty) || 0);
  const rawDisc = Math.max(0, Number(discountValue) || 0);
  let discountPerUnit = 0;
  if (discountType === 'percent') {
    const pct = Math.min(100, rawDisc);
    discountPerUnit = (rate * pct) / 100;
  } else {
    discountPerUnit = Math.min(rate, rawDisc);
  }
  const netRate = Math.round((rate - discountPerUnit) * 100) / 100;
  const lineAmount = Math.round(netRate * quantity * 100) / 100;
  return { netRate, lineAmount, discountPerUnit };
}

export function calculateQuoteTotals(
  lines: QuotationLine[],
  extraDiscountType: DiscountType,
  extraDiscountValue: number,
  transportCharges: number,
  installationCharges: number,
  gstPercent: number,
  pricesIncludeGst: boolean
): QuoteTotals {
  const mrpSubtotal = lines.reduce((sum, l) => sum + Math.max(0, Number(l.unitRate) || 0) * Math.max(0, Number(l.qty) || 0), 0);
  const afterItemDiscount = lines.reduce((sum, l) => sum + Math.max(0, Number(l.lineAmount) || 0), 0);
  const itemDiscountTotal = Math.max(0, mrpSubtotal - afterItemDiscount);

  const rawExtra = Math.max(0, Number(extraDiscountValue) || 0);
  const extraDiscountAmount =
    extraDiscountType === 'percent'
      ? Math.min(afterItemDiscount, (afterItemDiscount * Math.min(100, rawExtra)) / 100)
      : Math.min(afterItemDiscount, rawExtra);

  const chargesTotal = Math.max(0, Number(transportCharges) || 0) + Math.max(0, Number(installationCharges) || 0);
  const netAfterAll = Math.max(0, afterItemDiscount - extraDiscountAmount) + chargesTotal;
  const rate = Math.max(0, Number(gstPercent) || 0);

  let taxableAmount = 0;
  let gstAmount = 0;
  let grandTotal = 0;

  if (pricesIncludeGst) {
    grandTotal = netAfterAll;
    taxableAmount = rate > 0 ? netAfterAll / (1 + rate / 100) : netAfterAll;
    gstAmount = grandTotal - taxableAmount;
  } else {
    taxableAmount = netAfterAll;
    gstAmount = (taxableAmount * rate) / 100;
    grandTotal = taxableAmount + gstAmount;
  }

  return {
    mrpSubtotal: Math.round(mrpSubtotal * 100) / 100,
    itemDiscountTotal: Math.round(itemDiscountTotal * 100) / 100,
    afterItemDiscount: Math.round(afterItemDiscount * 100) / 100,
    extraDiscountAmount: Math.round(extraDiscountAmount * 100) / 100,
    chargesTotal: Math.round(chargesTotal * 100) / 100,
    taxableAmount: Math.round(taxableAmount * 100) / 100,
    gstAmount: Math.round(gstAmount * 100) / 100,
    grandTotal: Math.round(grandTotal),
  };
}

/** Convert INR amount into Indian numbering words (Crore, Lakh, Thousand, Hundred) */
export function amountInWordsINR(amount: number): string {
  const num = Math.round(Math.abs(Number(amount) || 0));
  if (num === 0) return 'Rupees Zero Only';

  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return tens[Math.floor(n / 10)] + (n % 10 ? ` ${ones[n % 10]}` : '');
  };

  const threeDigits = (n: number): string => {
    if (n >= 100) {
      const rem = n % 100;
      return `${ones[Math.floor(n / 100)]} Hundred${rem ? ` ${twoDigits(rem)}` : ''}`;
    }
    return twoDigits(n);
  };

  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  const lakh = Math.floor((num % 10000000) / 100000);
  const thousand = Math.floor((num % 100000) / 1000);
  const rest = num % 1000;

  if (crore > 0) parts.push(`${threeDigits(crore)} Crore`);
  if (lakh > 0) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand > 0) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest > 0) parts.push(threeDigits(rest));

  return `Rupees ${parts.join(' ')} Only`;
}

export function cleanWhatsAppPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function discountLabel(discountType: DiscountType, discountValue: number): string {
  if (!discountValue || Number(discountValue) <= 0) return '—';
  return discountType === 'percent'
    ? `${Number(discountValue)}%`
    : formatINR(discountValue);
}

export function discountPdfLabel(discountType: DiscountType, discountValue: number): string {
  if (!discountValue || Number(discountValue) <= 0) return '-';
  return discountType === 'percent'
    ? `${Number(discountValue)}%`
    : formatPdfINR(discountValue);
}
