import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  Edit3,
  MessageCircle,
  Printer,
  Share2,
} from 'lucide-react';
import { getDealerBrandLogos } from '../lib/brandLogos';
import {
  addDaysFormatted,
  amountInWordsINR,
  cleanWhatsAppPhone,
  discountLabel,
  formatDateIndian,
  formatINR,
} from '../lib/format';
import { type GeneratedPdfResult, generateEstimatePdf } from '../lib/pdfGenerator';
import {
  DEFAULT_COVER_IMAGE,
  type BrandAssets,
  type PublicQuoteSnapshot,
  type QuotationLine,
} from '../lib/types';
import { ProductThumb } from './ProductThumb';

interface EstimatePreviewViewProps {
  estimate: PublicQuoteSnapshot;
  lines: QuotationLine[];
  brandAssets: BrandAssets;
  imageMap?: Record<string, string>;
  isPublicView?: boolean;
  onBack?: () => void;
  onEdit?: () => void;
  onNotify?: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function EstimatePreviewView({
  estimate,
  lines,
  brandAssets,
  imageMap = {},
  isPublicView = false,
  onBack,
  onEdit,
  onNotify,
}: EstimatePreviewViewProps) {
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [sharingWa, setSharingWa] = useState(false);
  const [cachedPdf, setCachedPdf] = useState<GeneratedPdfResult | null>(null);
  const [preparingCache, setPreparingCache] = useState(true);
  const [shareHint, setShareHint] = useState<string>('');

  const dealerLogos = useMemo(() => getDealerBrandLogos(), []);
  const jaquarLogoSrc = brandAssets.jaquarLogo || dealerLogos.jaquar;
  const coverSrc = brandAssets.coverImage || DEFAULT_COVER_IMAGE;
  const validUntil = addDaysFormatted(estimate.quoteDate, estimate.validityDays);
  const waPhone = cleanWhatsAppPhone(estimate.customerPhone);
  const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

  // Pre-build the PDF in the background so navigator.share({ files }) fires
  // instantaneously inside the user tap gesture (required by Android/iOS browsers).
  useEffect(() => {
    let cancelled = false;
    setPreparingCache(true);
    generateEstimatePdf(estimate, lines, brandAssets, imageMap)
      .then((res) => {
        if (!cancelled) setCachedPdf(res);
      })
      .catch(() => {
        if (!cancelled) setCachedPdf(null);
      })
      .finally(() => {
        if (!cancelled) setPreparingCache(false);
      });
    return () => {
      cancelled = true;
    };
  }, [estimate, lines, brandAssets, imageMap]);

  const supportsFileShare = useMemo(() => {
    if (
      isInIframe ||
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function' ||
      typeof navigator.canShare !== 'function'
    ) {
      return false;
    }
    try {
      const probe = cachedPdf?.file || new File(['pdf'], 'estimate.pdf', { type: 'application/pdf' });
      return navigator.canShare({ files: [probe] });
    } catch {
      return false;
    }
  }, [cachedPdf, isInIframe]);

  const notify = (msg: string, tone: 'info' | 'success' | 'error' = 'info') => {
    if (onNotify) onNotify(msg, tone);
  };

  const triggerPdfDownload = (blob: Blob, filename: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  const buildWaSummaryText = () =>
    [
      `Namaste ${estimate.customerName || 'Sir/Madam'},`,
      '',
      `Please find your Jaquar quotation from *${estimate.sellerFirmName}*:`,
      `• Quotation No: *${estimate.quoteNumber}*`,
      estimate.projectName ? `• Project: ${estimate.projectName}` : '',
      `• Grand Total: *${formatINR(estimate.grandTotal)}*`,
      `• Valid Until: ${validUntil}`,
      '',
      `For any query, call us at ${estimate.sellerMobile}.`,
    ]
      .filter((line) => line !== '')
      .join('\n');

  const getOrBuildPdf = async (): Promise<GeneratedPdfResult> => {
    if (cachedPdf) return cachedPdf;
    const built = await generateEstimatePdf(estimate, lines, brandAssets, imageMap);
    setCachedPdf(built);
    return built;
  };

  const handleDownloadPdf = async () => {
    setGeneratingPdf(true);
    try {
      const pdf = await getOrBuildPdf();
      triggerPdfDownload(pdf.blob, pdf.filename);
      notify(`Downloaded ${pdf.filename}`, 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'PDF generation failed.', 'error');
    } finally {
      setGeneratingPdf(false);
    }
  };

  // Primary: Shares ONLY the real PDF file via Web Share API so WhatsApp never drops the PDF!
  const handleSharePdf = async () => {
    setShareHint('');
    if (isInIframe) {
      try {
        const pdf = await getOrBuildPdf();
        triggerPdfDownload(pdf.blob, pdf.filename);
      } catch {
        // ignore
      }
      setShareHint(
        'Preview window ke andar browser PDF share block karta hai. PDF download ho gayi hai — direct WhatsApp PDF share ke liye Vercel link phone ke Chrome mein kholen.'
      );
      notify('PDF downloaded. Direct share ke liye live Vercel link Chrome mein kholen.', 'info');
      return;
    }

    // Best-effort: copy summary text so user can optionally paste it right after attaching PDF
    const waText = buildWaSummaryText();
    navigator.clipboard?.writeText(waText).catch(() => {});

    // Instant synchronous share using pre-built PDF file (files ONLY — no competing text field!)
    if (cachedPdf && supportsFileShare) {
      setSharingWa(true);
      try {
        await navigator.share({
          files: [cachedPdf.file],
        });
        notify('PDF shared successfully!', 'success');
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        setShareHint(
          'Is browser ne direct PDF share reject kiya — neeche PDF download ho gayi hai. WhatsApp khol kar 📎 → Document se bhej dein.'
        );
      } finally {
        setSharingWa(false);
      }
    }

    // Honest fallback: download PDF ONLY (never silently open text-only wa.me and fool the user)
    setSharingWa(true);
    try {
      const pdf = await getOrBuildPdf();
      if (!isInIframe && supportsFileShare) {
        try {
          await navigator.share({ files: [pdf.file] });
          notify('PDF shared successfully!', 'success');
          return;
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') {
            return;
          }
        }
      }
      triggerPdfDownload(pdf.blob, pdf.filename);
      setShareHint(
        'PDF file download ho gayi hai! Is browser/device par direct PDF attach allow nahi hai — WhatsApp kholen → 📎 → Document mein jaakar "' +
          pdf.filename +
          '" bhej dein.'
      );
      notify(`Downloaded ${pdf.filename} — WhatsApp mein 📎 Document se bhejein.`, 'info');
    } catch {
      notify('Could not generate PDF. Please try again.', 'error');
    } finally {
      setSharingWa(false);
    }
  };

  // Secondary: Opens exact unsaved customer WhatsApp chat directly & downloads PDF ready to attach
  const handleDirectWhatsAppChat = async () => {
    setSharingWa(true);
    const waText = buildWaSummaryText();
    try {
      const pdf = await getOrBuildPdf();
      triggerPdfDownload(pdf.blob, pdf.filename);
    } catch {
      // still open chat
    }

    const waUrl = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(waText)}`
      : `https://wa.me/?text=${encodeURIComponent(waText)}`;
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setShareHint(
      'Customer chat khul gaya hai (bina number save kiye) aur PDF download ho gayi hai. Chat mein 📎 → Document se PDF attach kar dein.'
    );
    notify('PDF downloaded & WhatsApp chat opened — attach PDF via 📎 Document.', 'success');
    setSharingWa(false);
  };

  const hasBank = Boolean(
    estimate.bankName || estimate.accountNumber || estimate.ifscCode
  );

  return (
    <div className={`min-h-screen ${isPublicView ? 'bg-[#EAEAE5] py-4 sm:py-8 px-2 sm:px-6' : 'pb-24 lg:pb-12'}`}>
      {/* Action Toolbar */}
      <div className="no-print max-w-[210mm] mx-auto mb-4 bg-white border border-slate-200 rounded-xl p-3 space-y-2 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2">
            {!isPublicView && onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            {!isPublicView && onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit
              </button>
            )}
            {isPublicView && (
              <div className="px-1">
                <p className="font-mono text-xs font-semibold text-[#0F1B2D]">{estimate.quoteNumber}</p>
                <p className="text-[11px] text-slate-500">Read-only estimate view</p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 items-center gap-1.5 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={generatingPdf}
              className="min-h-[40px] px-3.5 py-1.5 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              <Download className="w-3.5 h-3.5 text-[#CCA96B]" />
              {generatingPdf ? 'Saving...' : 'Download PDF'}
            </button>
            {waPhone && (
              <button
                type="button"
                onClick={handleDirectWhatsAppChat}
                disabled={sharingWa}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-[#16A34A]/50 bg-[#16A34A]/5 text-[#15803D] text-xs font-medium hover:bg-[#16A34A]/10 inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                title="Open customer WhatsApp chat directly without saving contact"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                Open Chat
              </button>
            )}
            <button
              type="button"
              onClick={handleSharePdf}
              disabled={sharingWa || preparingCache}
              className="min-h-[40px] px-4 py-1.5 rounded-lg bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60"
            >
              <Share2 className="w-3.5 h-3.5" />
              {preparingCache
                ? 'Preparing PDF...'
                : sharingWa
                  ? 'Sharing...'
                  : 'Share PDF'}
            </button>
          </div>
        </div>

        {shareHint ? (
          <p className="text-[11px] font-medium text-[#7C4A03] bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {shareHint}
          </p>
        ) : (
          <p className="text-[11px] text-slate-500 pt-1.5 border-t border-slate-100">
            {supportsFileShare
              ? 'Share PDF dabayein → WhatsApp chunein → sirf actual PDF document seedha WhatsApp mein attach hoga (message clipboard par copy ho jayega).'
              : isInIframe
                ? 'Direct PDF share AI Studio preview mein block hota hai — apna Vercel link phone Chrome mein khol kar Share PDF dabayein.'
                : 'Desktop par direct file share allow nahi hota — PDF download hogi, bas WhatsApp mein 📎 → Document se attach kar dein.'}
          </p>
        )}
      </div>

      {/* ------------------------------------------------------------------- */}
      {/* A4 PAGE 1: FULL-BLEED LIGHT ARCHITECTURAL COVER PAGE                */}
      {/* ------------------------------------------------------------------- */}
      <article className="print-sheet relative mx-auto w-full max-w-[210mm] aspect-[210/297] bg-[#FAF9F6] shadow-lg overflow-hidden text-[#0F1B2D] flex flex-col justify-between border border-slate-200">
        {/* Full-bleed edge-to-edge bright sunlit luxury bathroom photograph */}
        <img
          src={coverSrc}
          alt="Luxury sunlit bathware showroom cover"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />

        {/* Delicate light frosted scrims keeping the image bright & text crystal clear */}
        <div className="absolute inset-0 bg-gradient-to-b from-[#FCFBF8]/88 via-[#FCFBF8]/10 to-[#FCFBF8]/94" />

        {/* Top Navy + Gold Hairline */}
        <div className="relative z-20">
          <div className="h-1.5 bg-[#0F1B2D]" />
          <div className="h-[3px] bg-[#B89352]" />
        </div>

        {/* Gold Architectural Frame Inset */}
        <div className="absolute inset-3 sm:inset-4 border border-[#B89352]/85 pointer-events-none z-10" />
        <div className="absolute inset-[15px] sm:inset-[21px] border border-[#D4C6AA]/70 pointer-events-none z-10" />

        {/* Top Header Logos */}
        <div className="relative z-20 mx-5 sm:mx-8 mt-2 px-2 sm:px-3 py-3 sm:py-4 border-b border-[#DDD6C7]/90 flex items-center justify-between gap-4">
          {jaquarLogoSrc ? (
            <img
              src={jaquarLogoSrc}
              alt="Jaquar"
              referrerPolicy="no-referrer"
              className="h-9 sm:h-12 w-auto object-contain rounded-sm"
            />
          ) : (
            <div>
              <p className="font-serif text-2xl sm:text-3xl font-bold leading-none text-[#0F1B2D]">Jaquar</p>
              <p className="mt-1 text-[8px] sm:text-[9px] tracking-[0.2em] text-slate-600">
                COMPLETE BATHROOM SOLUTIONS
              </p>
            </div>
          )}

          {brandAssets.sellerLogo ? (
            <img
              src={brandAssets.sellerLogo}
              alt={estimate.sellerFirmName}
              referrerPolicy="no-referrer"
              className="h-9 sm:h-12 w-auto object-contain rounded-sm"
            />
          ) : (
            <div className="text-right">
              <p className="text-[8px] sm:text-[9px] font-semibold tracking-[0.18em] text-[#9C7838]">
                AUTHORISED DEALER
              </p>
              <p className="font-serif text-sm sm:text-lg font-semibold text-[#0F1B2D] leading-tight">
                {estimate.sellerFirmName}
              </p>
            </div>
          )}
        </div>

        {/* Center Open Breathing Space showing the bright bathroom showcase */}
        <div className="flex-1" />

        {/* Lower Editorial Title & Client Block on Bright Frosted Surface */}
        <div className="relative z-20 px-7 sm:px-10 pb-7 sm:pb-10 pt-6 space-y-4 sm:space-y-5">
          <div>
            <p className="text-[9px] sm:text-[11px] font-semibold tracking-[0.22em] text-[#9C7838]">
              OFFICIAL BATHWARE ESTIMATE
            </p>
            <div className="w-12 h-[2px] bg-[#B89352] mt-1.5 mb-2.5" />
            <h1 className="font-serif text-3xl sm:text-5xl font-semibold leading-tight text-[#0F1B2D]">
              Quotation / Estimate
            </h1>
            {estimate.projectName && (
              <p className="mt-1.5 text-sm sm:text-base text-[#7C602E] font-medium">
                Project: {estimate.projectName}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 p-4 sm:p-5 rounded-lg bg-white/95 border border-[#DAD6CD] shadow-xs">
            <div className="col-span-2 sm:col-span-1">
              <p className="text-[9px] sm:text-[10px] font-semibold tracking-[0.16em] text-[#9C7838]">
                PREPARED FOR
              </p>
              <p className="mt-1 text-sm sm:text-base font-semibold text-[#0F1B2D]">
                {estimate.customerName || 'Valued Customer'}
              </p>
              {estimate.customerPhone && (
                <p className="text-[11px] text-slate-600 font-mono">Ph: {estimate.customerPhone}</p>
              )}
            </div>
            <div>
              <p className="text-[9px] sm:text-[10px] font-semibold tracking-[0.16em] text-[#9C7838]">
                QUOTATION NO.
              </p>
              <p className="mt-1 font-mono text-xs sm:text-sm font-semibold text-[#0F1B2D]">
                {estimate.quoteNumber}
              </p>
            </div>
            <div>
              <p className="text-[9px] sm:text-[10px] font-semibold tracking-[0.16em] text-[#9C7838]">
                DATE
              </p>
              <p className="mt-1 font-mono text-xs sm:text-sm font-semibold text-[#0F1B2D]">
                {formatDateIndian(estimate.quoteDate)}
              </p>
            </div>
          </div>

          <div className="pt-3.5 border-t border-[#B89352]/70">
            <p className="text-[9px] sm:text-[10px] font-semibold tracking-[0.16em] text-[#9C7838]">
              PREPARED BY
            </p>
            <p className="mt-0.5 font-serif text-lg sm:text-xl font-semibold text-[#0F1B2D]">
              {estimate.sellerFirmName}
            </p>
            <p className="mt-0.5 text-[11px] sm:text-xs text-slate-700">
              {estimate.sellerAddress} · Mobile: {estimate.sellerMobile}
              {estimate.sellerGst ? ` · GSTIN: ${estimate.sellerGst}` : ''}
            </p>
          </div>
        </div>
      </article>

      {/* ------------------------------------------------------------------- */}
      {/* A4 PAGE 2+: ITEMIZED ESTIMATE BODY                                  */}
      {/* ------------------------------------------------------------------- */}
      <article className="print-sheet print-page-break mx-auto mt-6 w-full max-w-[210mm] min-h-[297mm] bg-white shadow-lg border border-slate-200 flex flex-col justify-between">
        <div>
          <div className="h-1.5 bg-[#0F1B2D]" />

          {/* Header with Both Logos */}
          <div className="px-5 sm:px-9 py-5 flex items-center justify-between gap-4 border-b border-[#B89352]/70">
            <div className="flex items-center gap-3 min-w-0">
              {brandAssets.sellerLogo && (
                <img
                  src={brandAssets.sellerLogo}
                  alt={estimate.sellerFirmName}
                  referrerPolicy="no-referrer"
                  className="h-9 w-auto object-contain shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="font-serif text-base sm:text-lg font-semibold text-[#0F1B2D] truncate">
                  {estimate.sellerFirmName}
                </p>
                <p className="text-[11px] text-slate-500">
                  Mobile: {estimate.sellerMobile}
                  {estimate.sellerGst ? ` · GSTIN: ${estimate.sellerGst}` : ''}
                </p>
              </div>
            </div>

            <div className="text-right shrink-0">
              {jaquarLogoSrc ? (
                <img
                  src={jaquarLogoSrc}
                  alt="Jaquar"
                  referrerPolicy="no-referrer"
                  className="h-8 w-auto object-contain ml-auto"
                />
              ) : (
                <p className="font-serif text-xl font-semibold text-[#0F1B2D]">Jaquar</p>
              )}
              <p className="text-[11px] font-mono text-slate-500 mt-0.5">
                {estimate.quoteNumber} · {formatDateIndian(estimate.quoteDate)}
              </p>
            </div>
          </div>

          <div className="px-5 sm:px-9 py-5 space-y-5">
            {/* Customer & Quote Details Block */}
            <div className="grid sm:grid-cols-12 gap-4 bg-[#F7F7F4] border border-slate-200 rounded-lg p-4 text-xs">
              <div className="sm:col-span-7 space-y-0.5">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-[#9C7838]">
                  BILL TO / CUSTOMER
                </p>
                <p className="text-sm font-semibold text-[#0F1B2D]">
                  {estimate.customerName || 'Valued Customer'}
                </p>
                {estimate.projectName && (
                  <p className="text-slate-700 font-medium">Project: {estimate.projectName}</p>
                )}
                {estimate.customerAddress && (
                  <p className="text-slate-600">{estimate.customerAddress}</p>
                )}
                <p className="text-slate-600 font-mono text-[11px]">
                  {[
                    estimate.customerPhone ? `Ph: ${estimate.customerPhone}` : '',
                    estimate.customerEmail || '',
                    estimate.customerGst ? `GST: ${estimate.customerGst}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <div className="sm:col-span-5 space-y-1 sm:border-l border-slate-200 sm:pl-4">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-[#9C7838]">
                  ESTIMATE DETAILS
                </p>
                <p className="text-slate-700">
                  No: <strong className="font-mono text-[#0F1B2D]">{estimate.quoteNumber}</strong>
                </p>
                <p className="text-slate-700">
                  Date: <span className="font-mono">{formatDateIndian(estimate.quoteDate)}</span>
                </p>
                <p className="text-slate-700">
                  Valid Until: <span className="font-mono">{validUntil}</span> ({estimate.validityDays} days)
                </p>
                <p className="text-slate-700">
                  Prepared By: {estimate.preparedBy || estimate.sellerFirmName}
                </p>
              </div>
            </div>

            {/* Line Items Table */}
            <div className="overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#0F1B2D] text-white text-[11px]">
                    <th className="py-2.5 px-2.5 w-8 text-center">#</th>
                    <th className="py-2.5 px-2 w-14 text-center">Image</th>
                    <th className="py-2.5 px-2.5">Code</th>
                    <th className="py-2.5 px-2.5">Description</th>
                    <th className="py-2.5 px-2 text-center">Qty</th>
                    <th className="py-2.5 px-2.5 text-right">Rate</th>
                    <th className="py-2.5 px-2 text-right">Disc.</th>
                    <th className="py-2.5 px-2.5 text-right">Net</th>
                    <th className="py-2.5 px-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {lines.map((line, idx) => {
                    const imgSrc = line.imageThumb || imageMap[line.itemCode.toUpperCase()];
                    return (
                      <tr key={line.id} className={idx % 2 === 1 ? 'bg-[#F8F9FA]' : 'bg-white'}>
                        <td className="py-2.5 px-2.5 text-center font-mono text-slate-500 tabular-nums">
                          {idx + 1}
                        </td>
                        <td className="py-2 px-2">
                          <ProductThumb
                            src={imgSrc}
                            alt={line.itemCode}
                            className="w-11 h-11 rounded mx-auto"
                          />
                        </td>
                        <td className="py-2.5 px-2.5 font-mono text-[11px] font-semibold text-[#0F1B2D] whitespace-nowrap">
                          {line.itemCode}
                        </td>
                        <td className="py-2.5 px-2.5 text-slate-700 min-w-[160px]">
                          <p className="leading-snug">{line.itemDescription}</p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            {[
                              line.series ? `Series: ${line.series}` : '',
                              line.finishCode ? `Finish: ${line.finishCode}` : '',
                              line.isManualPrice ? 'Manual Rate' : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          {line.note && (
                            <p className="text-[10px] text-[#9C7838] mt-0.5">Note: {line.note}</p>
                          )}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono tabular-nums">{line.qty}</td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatINR(line.unitRate)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-600">
                          {discountLabel(line.discountType, line.discountValue)}
                        </td>
                        <td className="py-2.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {formatINR(line.netRate)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-semibold text-[#0F1B2D] tabular-nums whitespace-nowrap">
                          {formatINR(line.lineAmount)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Totals & Amount in Words */}
            <div className="grid sm:grid-cols-12 gap-4 items-start pt-2">
              <div className="sm:col-span-6 space-y-3">
                <div className="p-3.5 rounded-lg bg-[#F7F1E3]/70 border border-[#B89352]/50">
                  <p className="text-[10px] font-semibold tracking-[0.14em] text-[#9C7838]">
                    AMOUNT IN WORDS
                  </p>
                  <p className="mt-1 font-serif italic text-sm text-[#0F1B2D] leading-snug">
                    {amountInWordsINR(estimate.grandTotal)}
                  </p>
                </div>

                {estimate.notes && (
                  <div className="text-xs text-slate-600">
                    <p className="text-[10px] font-semibold tracking-[0.12em] text-[#0F1B2D] mb-1">
                      NOTES
                    </p>
                    <p className="whitespace-pre-line leading-relaxed">{estimate.notes}</p>
                  </div>
                )}
              </div>

              <div className="sm:col-span-6 border border-slate-200 rounded-lg overflow-hidden text-xs tabular-nums">
                <div className="divide-y divide-slate-200 bg-white">
                  <div className="px-3.5 py-2 flex justify-between text-slate-600">
                    <span>Subtotal at MRP / List Rate</span>
                    <span className="font-mono text-[#0F1B2D]">{formatINR(estimate.mrpSubtotal)}</span>
                  </div>
                  {estimate.itemDiscountTotal > 0 && (
                    <div className="px-3.5 py-2 flex justify-between text-emerald-700">
                      <span>Less: Item Discounts</span>
                      <span className="font-mono">− {formatINR(estimate.itemDiscountTotal)}</span>
                    </div>
                  )}
                  {estimate.extraDiscountAmount > 0 && (
                    <div className="px-3.5 py-2 flex justify-between text-emerald-700">
                      <span>
                        Less: Extra Discount
                        {estimate.extraDiscountType === 'percent' ? ` (${estimate.extraDiscountValue}%)` : ''}
                      </span>
                      <span className="font-mono">− {formatINR(estimate.extraDiscountAmount)}</span>
                    </div>
                  )}
                  {estimate.transportCharges > 0 && (
                    <div className="px-3.5 py-2 flex justify-between text-slate-600">
                      <span>Transport / Freight Charges</span>
                      <span className="font-mono text-[#0F1B2D]">{formatINR(estimate.transportCharges)}</span>
                    </div>
                  )}
                  {estimate.installationCharges > 0 && (
                    <div className="px-3.5 py-2 flex justify-between text-slate-600">
                      <span>Installation Charges</span>
                      <span className="font-mono text-[#0F1B2D]">{formatINR(estimate.installationCharges)}</span>
                    </div>
                  )}
                  {estimate.gstPercent > 0 && (
                    <>
                      <div className="px-3.5 py-2 flex justify-between text-slate-600">
                        <span>{estimate.pricesIncludeGst ? 'Taxable Value (Excl. GST)' : 'Taxable Amount'}</span>
                        <span className="font-mono text-[#0F1B2D]">{formatINR(estimate.taxableAmount, true)}</span>
                      </div>
                      <div className="px-3.5 py-2 flex justify-between text-slate-600">
                        <span>
                          GST @ {estimate.gstPercent}% ({estimate.pricesIncludeGst ? 'Included' : 'Extra'})
                        </span>
                        <span className="font-mono text-[#0F1B2D]">{formatINR(estimate.gstAmount, true)}</span>
                      </div>
                    </>
                  )}
                </div>
                <div className="px-3.5 py-3 bg-[#0F1B2D] text-white flex items-baseline justify-between">
                  <span className="text-xs font-semibold tracking-wider text-[#CCA96B]">GRAND TOTAL</span>
                  <span className="font-mono text-lg font-semibold">{formatINR(estimate.grandTotal)}</span>
                </div>
              </div>
            </div>

            {/* Terms, Bank Details & Signature */}
            <div className="pt-5 border-t border-slate-200 grid sm:grid-cols-12 gap-6 text-[11px]">
              <div className="sm:col-span-7 space-y-1.5">
                <p className="text-[10px] font-semibold tracking-[0.14em] text-[#0F1B2D]">
                  TERMS &amp; CONDITIONS
                </p>
                <p className="text-slate-600 whitespace-pre-line leading-relaxed">
                  {estimate.termsAndConditions}
                </p>
              </div>
              <div className="sm:col-span-5 flex flex-col justify-between gap-6">
                {hasBank && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold tracking-[0.14em] text-[#0F1B2D]">
                      BANK DETAILS
                    </p>
                    <div className="text-slate-600 space-y-0.5 font-mono text-[11px]">
                      {estimate.accountName && <p>A/c: {estimate.accountName}</p>}
                      {estimate.bankName && <p>Bank: {estimate.bankName}</p>}
                      {estimate.accountNumber && <p>No: {estimate.accountNumber}</p>}
                      {estimate.ifscCode && <p>IFSC: {estimate.ifscCode}</p>}
                      {estimate.branchName && <p>Branch: {estimate.branchName}</p>}
                    </div>
                  </div>
                )}

                <div className="text-right pt-4">
                  <p className="text-slate-500">For {estimate.sellerFirmName}</p>
                  <div className="mt-10 ml-auto w-44 border-t border-[#0F1B2D]/60 pt-1.5">
                    <p className="font-semibold text-[#0F1B2D]">Authorised Signatory</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Authorised Dealer For Brands Section (Last Page) */}
            <div className="mt-5 p-4 rounded-lg bg-[#F8F7F3] border border-[#DCD6C8] space-y-2.5">
              <p className="text-center text-[10px] font-semibold tracking-[0.2em] text-[#9C7838]">
                AUTHORISED DEALER FOR
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {[
                  { name: 'Jaquar', img: jaquarLogoSrc },
                  { name: 'Orient Tiles', img: dealerLogos.orientTiles },
                  { name: 'Varmora Tiles', img: dealerLogos.varmora },
                  { name: 'Hindware', img: dealerLogos.hindware },
                ].map((brand) => (
                  <div
                    key={brand.name}
                    className="bg-white border border-slate-200 rounded-md px-2 py-2 flex items-center justify-center h-14"
                  >
                    {brand.img ? (
                      <img
                        src={brand.img}
                        alt={brand.name}
                        className="max-h-10 w-auto object-contain"
                      />
                    ) : (
                      <span className="text-xs font-semibold text-[#0F1B2D]">{brand.name}</span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Print Footer */}
        <div className="px-5 sm:px-9 py-3 border-t border-slate-200 flex items-center justify-between text-[10px] text-slate-400">
          <span>{estimate.sellerFirmName} · {estimate.quoteNumber}</span>
          <span>Valid until {validUntil}</span>
        </div>
      </article>
    </div>
  );
}
