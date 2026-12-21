export type DiscountType = 'percent' | 'flat';

export type QuoteStatus = 'Draft' | 'Sent' | 'Accepted' | 'Rejected';

export type AppRoute = 'builder' | 'quotations' | 'customers' | 'items' | 'settings' | 'preview';

export const STANDARD_SECTIONS = [
  'Faucets',
  'Showers',
  'Thermostatic Mixers',
  'Shower Panels',
  'Water Heaters',
  'Sanitaryware',
  'Wellness',
  'Shower Enclosures',
  'Flushing Systems',
  'Washroom Accessories',
] as const;

export interface CompanySettings {
  ownerId: string;
  appTitle: string;
  firmName: string;
  address: string;
  mobile: string;
  email: string;
  gstNumber: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifscCode: string;
  branchName: string;
  termsAndConditions: string;
  defaultValidityDays: number;
  defaultGstPercent: number;
  pricesIncludeGst: boolean;
  quotePrefix: string;
  quoteYear: string;
  nextQuoteSeq: number;
  preparedByDefault: string;
  hasSellerLogo: boolean;
  hasJaquarLogo: boolean;
  hasCoverImage: boolean;
  updatedAt?: unknown;
}

export interface BrandAssets {
  sellerLogo: string;
  jaquarLogo: string;
  coverImage: string;
}

export interface CatalogItem {
  id: string;
  ownerId: string;
  itemCode: string;
  itemDescription: string;
  mrp: number | null;
  priceOnRequest: boolean;
  brand: string;
  section: string;
  series: string;
  finishCode: string;
  cataloguePage: string;
  reviewNote: string;
  imageUrl: string;
  updatedAt?: string | number;
}

export interface CatalogMeta {
  ownerId: string;
  itemCount: number;
  lastImportSource: string;
  catalogVersion: number;
  updatedAt?: unknown;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email: string;
  projectName: string;
  address: string;
  gstNumber: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QuotationLine {
  id: string;
  ownerId: string;
  sortOrder: number;
  itemCode: string;
  itemDescription: string;
  brand: string;
  section: string;
  series: string;
  finishCode: string;
  mrp: number | null;
  unitRate: number;
  isManualPrice: boolean;
  qty: number;
  discountType: DiscountType;
  discountValue: number;
  netRate: number;
  lineAmount: number;
  note: string;
  imageThumb: string;
}

export interface Quotation {
  id: string;
  ownerId: string;
  quoteNumber: string;
  quoteDate: string; // YYYY-MM-DD
  validityDays: number;
  preparedBy: string;
  status: QuoteStatus;
  customerId: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  projectName: string;
  customerAddress: string;
  customerGst: string;
  extraDiscountType: DiscountType;
  extraDiscountValue: number;
  transportCharges: number;
  installationCharges: number;
  notes: string;
  pricesIncludeGst: boolean;
  gstPercent: number;
  mrpSubtotal: number;
  itemDiscountTotal: number;
  extraDiscountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  grandTotal: number;
  lineCount: number;
  shareId: string;
  isPublished: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicQuoteSnapshot {
  ownerId: string;
  shareId: string;
  quoteNumber: string;
  quoteDate: string;
  validityDays: number;
  preparedBy: string;
  status: QuoteStatus;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  projectName: string;
  customerAddress: string;
  customerGst: string;
  sellerFirmName: string;
  sellerAddress: string;
  sellerMobile: string;
  sellerEmail: string;
  sellerGst: string;
  bankName: string;
  accountName: string;
  accountNumber: string;
  ifscCode: string;
  branchName: string;
  termsAndConditions: string;
  notes: string;
  extraDiscountType: DiscountType;
  extraDiscountValue: number;
  transportCharges: number;
  installationCharges: number;
  pricesIncludeGst: boolean;
  gstPercent: number;
  mrpSubtotal: number;
  itemDiscountTotal: number;
  extraDiscountAmount: number;
  taxableAmount: number;
  gstAmount: number;
  grandTotal: number;
  lineCount: number;
  updatedAt?: unknown;
}

export interface QuoteTotals {
  mrpSubtotal: number;
  itemDiscountTotal: number;
  afterItemDiscount: number;
  extraDiscountAmount: number;
  chargesTotal: number;
  taxableAmount: number;
  gstAmount: number;
  grandTotal: number;
}

export const DEFAULT_COVER_IMAGE = '/src/assets/images/light_cover_bathware_1797859014705.jpg';
export const LOGIN_HERO_IMAGE = '/src/assets/images/showroom_login_hero_1797760158863.jpg';

export const SECTION_FALLBACK_IMAGES: Record<string, string> = {
  Faucets: '/src/assets/images/cat_faucets_1797760157554.jpg',
  Showers: '/src/assets/images/cat_showers_1797760156019.jpg',
  'Thermostatic Mixers': '/src/assets/images/cat_showers_1797760156019.jpg',
  'Shower Panels': '/src/assets/images/cat_showers_1797760156019.jpg',
  'Shower Enclosures': '/src/assets/images/cat_showers_1797760156019.jpg',
  Sanitaryware: '/src/assets/images/cat_sanitaryware_1797760158111.jpg',
  'Flushing Systems': '/src/assets/images/cat_sanitaryware_1797760158111.jpg',
  Wellness: '/src/assets/images/cat_sanitaryware_1797760158111.jpg',
  'Water Heaters': '/src/assets/images/cat_accessories_1797760160267.jpg',
  'Washroom Accessories': '/src/assets/images/cat_accessories_1797760160267.jpg',
};

export function createDefaultSettings(ownerId: string): CompanySettings {
  return {
    ownerId,
    appTitle: 'Mathura Dass Trading Company Quotation Manager',
    firmName: 'Mathura Dass Trading Company',
    address: 'Crossing, Kabari Bazar, Khurja 203131, Bulandshahr, Uttar Pradesh',
    mobile: '9897648915',
    email: '',
    gstNumber: '',
    bankName: '',
    accountName: 'Mathura Dass Trading Company',
    accountNumber: '',
    ifscCode: '',
    branchName: 'Khurja',
    termsAndConditions: [
      '1. Prices quoted are subject to revision in case of any change in company MRP or statutory taxes.',
      '2. Delivery within 7–14 working days from order confirmation and receipt of advance payment.',
      '3. Payment terms: 50% advance along with confirmed order and balance 50% before dispatch.',
      '4. Warranty strictly as per manufacturer (Jaquar) standard warranty policy.',
      '5. Goods once sold and delivered in good condition will not be taken back or exchanged.',
      '6. Subject to Khurja / Bulandshahr jurisdiction only.',
    ].join('\n'),
    defaultValidityDays: 15,
    defaultGstPercent: 18,
    pricesIncludeGst: false,
    quotePrefix: 'MDT',
    quoteYear: String(new Date().getFullYear()),
    nextQuoteSeq: 1,
    preparedByDefault: 'Mathura Dass Trading Company',
    hasSellerLogo: false,
    hasJaquarLogo: false,
    hasCoverImage: false,
  };
}
