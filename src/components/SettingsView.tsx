import React, { useMemo, useState } from 'react';
import { Check, ImagePlus, RotateCcw, Save } from 'lucide-react';
import { getDefaultJaquarLogo } from '../lib/brandLogos';
import { formatQuoteNumber } from '../lib/format';
import { saveBrandAsset, saveCompanySettings } from '../lib/firestoreService';
import { compressForFirestore } from '../lib/imageStore';
import { PWAInstallButton } from './PWAInstallButton';
import {
  DEFAULT_COVER_IMAGE,
  type BrandAssets,
  type CompanySettings,
} from '../lib/types';

interface SettingsViewProps {
  ownerId: string;
  settings: CompanySettings;
  brandAssets: BrandAssets;
  onSettingsSaved: (next: CompanySettings) => void;
  onBrandAssetsSaved: (next: BrandAssets) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function SettingsView({
  ownerId,
  settings,
  brandAssets,
  onSettingsSaved,
  onBrandAssetsSaved,
  onNotify,
}: SettingsViewProps) {
  const [form, setForm] = useState<CompanySettings>(settings);
  const [saving, setSaving] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<keyof BrandAssets | null>(null);
  const defaultJaquarLogo = useMemo(() => getDefaultJaquarLogo(), []);

  const handleField = <K extends keyof CompanySettings>(key: K, value: CompanySettings[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveCompanySettings({ ...form, ownerId });
      onSettingsSaved({ ...form, ownerId });
      onNotify('Settings saved successfully.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAssetUpload = async (
    kind: keyof BrandAssets,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAsset(kind);
    try {
      const dataUrl = await compressForFirestore(file, kind);
      await saveBrandAsset(ownerId, kind, dataUrl);
      const nextAssets = { ...brandAssets, [kind]: dataUrl };
      onBrandAssetsSaved(nextAssets);

      const flagKey =
        kind === 'sellerLogo'
          ? 'hasSellerLogo'
          : kind === 'jaquarLogo'
            ? 'hasJaquarLogo'
            : 'hasCoverImage';
      const nextSettings = { ...form, [flagKey]: true };
      setForm(nextSettings);
      await saveCompanySettings(nextSettings);
      onSettingsSaved(nextSettings);
      onNotify('Image uploaded and saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Image upload failed.', 'error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleAssetClear = async (kind: keyof BrandAssets) => {
    setUploadingAsset(kind);
    try {
      await saveBrandAsset(ownerId, kind, '');
      onBrandAssetsSaved({ ...brandAssets, [kind]: '' });
      const flagKey =
        kind === 'sellerLogo'
          ? 'hasSellerLogo'
          : kind === 'jaquarLogo'
            ? 'hasJaquarLogo'
            : 'hasCoverImage';
      const nextSettings = { ...form, [flagKey]: false };
      setForm(nextSettings);
      await saveCompanySettings(nextSettings);
      onSettingsSaved(nextSettings);
      onNotify('Image removed.', 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not remove image.', 'error');
    } finally {
      setUploadingAsset(null);
    }
  };

  const previewQuoteNo = formatQuoteNumber(form.quotePrefix, form.quoteYear, form.nextQuoteSeq);

  return (
    <form onSubmit={handleSave} className="space-y-6 pb-28 lg:pb-12 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F1B2D]">
            Settings & Branding
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Configure firm details, quotation numbering, GST behaviour, bank details, and A4 PDF cover imagery.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0F1B2D] text-white text-sm font-medium hover:bg-[#182942] inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>

      {/* Install as Android / iPhone App */}
      <PWAInstallButton variant="card" />

      {/* Seller Details */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F1B2D] pb-2 border-b border-slate-100">
          Seller Details
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">App Display Name</label>
            <input
              value={form.appTitle}
              onChange={(e) => handleField('appTitle', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Firm Name *</label>
            <input
              required
              value={form.firmName}
              onChange={(e) => handleField('firmName', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mobile Number *</label>
            <input
              required
              value={form.mobile}
              onChange={(e) => handleField('mobile', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Address *</label>
            <input
              required
              value={form.address}
              onChange={(e) => handleField('address', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email (optional)</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => handleField('email', e.target.value)}
              placeholder="sales@example.com"
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">GST Number (GSTIN)</label>
            <input
              value={form.gstNumber}
              onChange={(e) => handleField('gstNumber', e.target.value.toUpperCase())}
              placeholder="09AAAAA0000A1Z5"
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-700 mb-1">Default &ldquo;Prepared by&rdquo;</label>
            <input
              value={form.preparedByDefault}
              onChange={(e) => handleField('preparedByDefault', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
        </div>
      </section>

      {/* Logos & Cover Page Background */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F1B2D] pb-2 border-b border-slate-100">
          Logos &amp; A4 Cover Page Imagery
        </h2>
        <div className="grid sm:grid-cols-3 gap-4">
          {(
            [
              {
                key: 'sellerLogo' as const,
                title: 'Firm Logo',
                desc: 'Shown on estimate header & cover.',
                preview: brandAssets.sellerLogo,
              },
              {
                key: 'jaquarLogo' as const,
                title: 'Jaquar Logo',
                desc: 'Default logo included. Upload to replace.',
                preview: brandAssets.jaquarLogo || defaultJaquarLogo,
              },
              {
                key: 'coverImage' as const,
                title: 'Cover Background',
                desc: 'Luxury A4 portrait photo.',
                preview: brandAssets.coverImage || DEFAULT_COVER_IMAGE,
              },
            ]
          ).map((asset) => (
            <div key={asset.key} className="border border-slate-200 rounded-xl p-3.5 flex flex-col gap-3">
              <div className="aspect-[4/3] rounded-lg overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
                {asset.preview ? (
                  <img
                    src={asset.preview}
                    alt={asset.title}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full ${asset.key === 'coverImage' ? 'object-cover' : 'object-contain p-2 bg-white'}`}
                  />
                ) : (
                  <span className="text-[11px] text-slate-400">No logo uploaded</span>
                )}
              </div>
              <div>
                <p className="text-xs font-semibold text-[#0F1B2D]">{asset.title}</p>
                <p className="text-[11px] text-slate-500">{asset.desc}</p>
              </div>
              <div className="flex items-center gap-2 mt-auto">
                <label className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#182942]">
                  <ImagePlus className="w-3.5 h-3.5" />
                  {uploadingAsset === asset.key ? 'Saving...' : 'Upload'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleAssetUpload(asset.key, e)}
                    className="hidden"
                  />
                </label>
                {brandAssets[asset.key] && (
                  <button
                    type="button"
                    onClick={() => handleAssetClear(asset.key)}
                    className="min-h-[38px] px-2.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600"
                    title="Reset"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Numbering, GST & Validity */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-[#0F1B2D]">Quotation Numbering &amp; GST Defaults</h2>
          <span className="font-mono text-xs text-[#9C7838] font-medium">Next: {previewQuoteNo}</span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Prefix</label>
            <input
              value={form.quotePrefix}
              onChange={(e) => handleField('quotePrefix', e.target.value.toUpperCase())}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Year</label>
            <input
              value={form.quoteYear}
              onChange={(e) => handleField('quoteYear', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Next #</label>
            <input
              type="number"
              min={1}
              value={form.nextQuoteSeq}
              onChange={(e) => handleField('nextQuoteSeq', Math.max(1, Number(e.target.value) || 1))}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-4 pt-1">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-medium text-slate-700">Default GST %</label>
              <button
                type="button"
                onClick={() =>
                  handleField('defaultGstPercent', form.defaultGstPercent > 0 ? 0 : 18)
                }
                className="text-[11px] font-medium text-[#9C7838] hover:text-[#0F1B2D]"
              >
                {form.defaultGstPercent > 0 ? 'Remove GST (0%)' : 'Enable GST (18%)'}
              </button>
            </div>
            <input
              type="number"
              min={0}
              max={50}
              step="0.5"
              value={form.defaultGstPercent}
              onChange={(e) => handleField('defaultGstPercent', Number(e.target.value) || 0)}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
            {form.defaultGstPercent === 0 && (
              <p className="mt-1 text-[11px] text-slate-500">GST removed by default — can still be added per quotation.</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Quotation Validity (Days)</label>
            <input
              type="number"
              min={1}
              max={365}
              value={form.defaultValidityDays}
              onChange={(e) => handleField('defaultValidityDays', Math.max(1, Number(e.target.value) || 15))}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-2">Catalogue Prices Are</label>
          <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => handleField('pricesIncludeGst', false)}
              className={`min-h-[40px] px-4 py-2 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                !form.pricesIncludeGst
                  ? 'bg-[#0F1B2D] text-white'
                  : 'text-slate-600 hover:text-[#0F1B2D]'
              }`}
            >
              {!form.pricesIncludeGst && <Check className="w-3.5 h-3.5" />}
              Exclusive of GST
            </button>
            <button
              type="button"
              onClick={() => handleField('pricesIncludeGst', true)}
              className={`min-h-[40px] px-4 py-2 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
                form.pricesIncludeGst
                  ? 'bg-[#0F1B2D] text-white'
                  : 'text-slate-600 hover:text-[#0F1B2D]'
              }`}
            >
              {form.pricesIncludeGst && <Check className="w-3.5 h-3.5" />}
              Inclusive of GST
            </button>
          </div>
        </div>
      </section>

      {/* Bank Details */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <h2 className="text-sm font-semibold text-[#0F1B2D] pb-2 border-b border-slate-100">
          Bank Details (Printed on Estimate)
        </h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Holder Name</label>
            <input
              value={form.accountName}
              onChange={(e) => handleField('accountName', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Bank Name</label>
            <input
              value={form.bankName}
              onChange={(e) => handleField('bankName', e.target.value)}
              placeholder="State Bank of India / HDFC Bank"
              className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Account Number</label>
            <input
              value={form.accountNumber}
              onChange={(e) => handleField('accountNumber', e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">IFSC Code</label>
              <input
                value={form.ifscCode}
                onChange={(e) => handleField('ifscCode', e.target.value.toUpperCase())}
                className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Branch</label>
              <input
                value={form.branchName}
                onChange={(e) => handleField('branchName', e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Default Terms */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3">
        <h2 className="text-sm font-semibold text-[#0F1B2D] pb-2 border-b border-slate-100">
          Default Terms &amp; Conditions
        </h2>
        <textarea
          rows={6}
          value={form.termsAndConditions}
          onChange={(e) => handleField('termsAndConditions', e.target.value)}
          className="w-full px-3 py-2.5 text-sm border border-slate-200 rounded-lg leading-relaxed"
        />
      </section>
    </form>
  );
}
