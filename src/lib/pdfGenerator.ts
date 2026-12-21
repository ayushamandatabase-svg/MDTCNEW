import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  addDaysFormatted,
  amountInWordsINR,
  discountPdfLabel,
  formatDateIndian,
  formatIndianNumber,
  formatPdfINR,
} from './format';
import { urlToDataUrl } from './imageStore';
import {
  DEFAULT_COVER_IMAGE,
  type BrandAssets,
  type PublicQuoteSnapshot,
  type QuotationLine,
} from './types';

const NAVY: [number, number, number] = [15, 27, 45];
const NAVY_LIGHT: [number, number, number] = [30, 48, 74];
const GOLD: [number, number, number] = [184, 147, 82];
const SLATE_TEXT: [number, number, number] = [68, 80, 96];
const INK: [number, number, number] = [22, 32, 47];
const BORDER_GREY: [number, number, number] = [222, 226, 232];
const ROW_ALT: [number, number, number] = [247, 248, 250];

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/png')) return 'PNG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'JPEG';
}

export interface GeneratedPdfResult {
  blob: Blob;
  filename: string;
  file: File;
}

export async function generateEstimatePdf(
  estimate: PublicQuoteSnapshot,
  lines: QuotationLine[],
  brandAssets: BrandAssets,
  itemImagesByCode: Record<string, string>
): Promise<GeneratedPdfResult> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = doc.internal.pageSize.getWidth(); // 210mm
  const pageH = doc.internal.pageSize.getHeight(); // 297mm
  const marginX = 12;

  // Resolve images safely for jsPDF embedding
  const [coverData, sellerLogoData, jaquarLogoData] = await Promise.all([
    urlToDataUrl(brandAssets.coverImage || DEFAULT_COVER_IMAGE, 1400, 0.82),
    brandAssets.sellerLogo ? urlToDataUrl(brandAssets.sellerLogo, 400, 0.85) : Promise.resolve(null),
    brandAssets.jaquarLogo ? urlToDataUrl(brandAssets.jaquarLogo, 400, 0.85) : Promise.resolve(null),
  ]);

  // -------------------------------------------------------------------------
  // PAGE 1: JAQUAR-THEMED ARCHITECTURAL COVER PAGE
  // -------------------------------------------------------------------------
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, pageW, pageH, 'F');

  if (coverData) {
    try {
      doc.addImage(coverData, detectImageFormat(coverData), 0, 0, pageW, pageH, undefined, 'FAST');
    } catch {
      // keep solid navy background
    }
  }

  // Dark editorial scrim bands for crisp legibility (using translucent GState)
  const drawOverlay = (y: number, h: number, opacity: number) => {
    doc.saveGraphicsState();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    doc.setGState(new (doc as any).GState({ opacity }));
    doc.setFillColor(9, 18, 31);
    doc.rect(0, y, pageW, h, 'F');
    doc.restoreGraphicsState();
  };

  drawOverlay(0, 62, 0.72);
  drawOverlay(62, 118, 0.32);
  drawOverlay(180, pageH - 180, 0.88);

  // Subtle gold architectural frame inset
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.35);
  doc.rect(10, 10, pageW - 20, pageH - 20);

  // Top Header: Jaquar Logo (left) & Seller Logo (right)
  if (jaquarLogoData) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(18, 18, 42, 16, 1.5, 1.5, 'F');
      doc.addImage(jaquarLogoData, detectImageFormat(jaquarLogoData), 20, 19.5, 38, 13, undefined, 'FAST');
    } catch {
      // fallback text below
    }
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('times', 'bold');
    doc.setFontSize(22);
    doc.text('Jaquar', 18, 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(220, 200, 155);
    doc.text('COMPLETE BATHROOM SOLUTIONS', 18, 35.5);
  }

  if (sellerLogoData) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(pageW - 58, 18, 40, 16, 1.5, 1.5, 'F');
      doc.addImage(sellerLogoData, detectImageFormat(sellerLogoData), pageW - 56, 19.5, 36, 13, undefined, 'FAST');
    } catch {
      // skip
    }
  }

  // Cover Center / Lower Title Block
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.6);
  doc.line(18, 196, 46, 196);

  doc.setTextColor(...GOLD);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('OFFICIAL BATHWARE ESTIMATE', 18, 192);

  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(34);
  doc.text('Quotation / Estimate', 18, 211);

  if (estimate.projectName) {
    doc.setTextColor(235, 224, 198);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(13);
    doc.text(estimate.projectName, 18, 221);
  }

  // Structured Client & Reference strip on Cover
  const refY = 234;
  doc.setDrawColor(90, 108, 130);
  doc.setLineWidth(0.25);
  doc.line(18, refY, pageW - 18, refY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(186, 198, 214);
  doc.text('PREPARED FOR', 18, refY + 7);
  doc.text('QUOTATION NO.', 112, refY + 7);
  doc.text('DATE', 158, refY + 7);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(255, 255, 255);
  doc.text(estimate.customerName || 'Valued Customer', 18, refY + 13.5, { maxWidth: 88 });
  doc.setFontSize(10.5);
  doc.text(estimate.quoteNumber, 112, refY + 13.5);
  doc.text(formatDateIndian(estimate.quoteDate), 158, refY + 13.5);

  if (estimate.customerPhone) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(210, 218, 228);
    doc.text(`Ph: ${estimate.customerPhone}`, 18, refY + 19.5);
  }

  // Bottom Seller Footer on Cover
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.25);
  doc.line(18, 261, pageW - 18, 261);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...GOLD);
  doc.text('PREPARED BY', 18, 267.5);

  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(255, 255, 255);
  doc.text(estimate.sellerFirmName, 18, 273.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(212, 220, 230);
  const addrLine = `${estimate.sellerAddress}  ·  Mobile: ${estimate.sellerMobile}`;
  doc.text(addrLine, 18, 279, { maxWidth: pageW - 36 });

  if (estimate.sellerGst) {
    doc.text(`GSTIN: ${estimate.sellerGst}`, 18, 283.5);
  }

  // -------------------------------------------------------------------------
  // PAGE 2+: ITEMS TABLE WITH REPEATED HEADERS & PRODUCT THUMBNAILS
  // -------------------------------------------------------------------------
  doc.addPage();

  const drawPageHeader = () => {
    doc.setFillColor(...NAVY);
    doc.rect(0, 0, pageW, 2.2, 'F');

    let leftX = marginX;
    if (sellerLogoData) {
      try {
        doc.addImage(sellerLogoData, detectImageFormat(sellerLogoData), leftX, 7, 24, 9.5, undefined, 'FAST');
        leftX += 27;
      } catch {
        // ignore
      }
    }

    doc.setFont('times', 'bold');
    doc.setFontSize(11.5);
    doc.setTextColor(...NAVY);
    doc.text(estimate.sellerFirmName, leftX, 11.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(`Mobile: ${estimate.sellerMobile}${estimate.sellerGst ? `  |  GSTIN: ${estimate.sellerGst}` : ''}`, leftX, 15.8);

    // Right side: Jaquar logo or Quote ref
    if (jaquarLogoData) {
      try {
        doc.addImage(jaquarLogoData, detectImageFormat(jaquarLogoData), pageW - marginX - 24, 7.5, 24, 9, undefined, 'FAST');
      } catch {
        // fallback text
      }
    } else {
      doc.setFont('times', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(...NAVY);
      doc.text('Jaquar', pageW - marginX, 12, { align: 'right' });
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(`${estimate.quoteNumber}  ·  ${formatDateIndian(estimate.quoteDate)}`, pageW - marginX, 19.5, { align: 'right' });

    doc.setDrawColor(...GOLD);
    doc.setLineWidth(0.35);
    doc.line(marginX, 22, pageW - marginX, 22);
  };

  drawPageHeader();

  // Customer & Estimate Meta block on Page 2
  doc.setFillColor(247, 247, 244);
  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, 26, pageW - marginX * 2, 24, 1.5, 1.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.8);
  doc.setTextColor(...GOLD);
  doc.text('BILL TO / CUSTOMER', marginX + 4, 31);
  doc.text('ESTIMATE DETAILS', 124, 31);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(...INK);
  doc.text(estimate.customerName || 'Valued Customer', marginX + 4, 35.8, { maxWidth: 96 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...SLATE_TEXT);
  const custMeta: string[] = [];
  if (estimate.projectName) custMeta.push(`Project: ${estimate.projectName}`);
  if (estimate.customerAddress) custMeta.push(estimate.customerAddress);
  const contactLine = [
    estimate.customerPhone ? `Ph: ${estimate.customerPhone}` : '',
    estimate.customerEmail ? `Email: ${estimate.customerEmail}` : '',
    estimate.customerGst ? `GST: ${estimate.customerGst}` : '',
  ]
    .filter(Boolean)
    .join('  ·  ');
  if (contactLine) custMeta.push(contactLine);
  doc.text(custMeta.join('\n'), marginX + 4, 40, { maxWidth: 102 });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(...INK);
  const validUntil = addDaysFormatted(estimate.quoteDate, estimate.validityDays);
  doc.text(
    [
      `Quotation No: ${estimate.quoteNumber}`,
      `Date: ${formatDateIndian(estimate.quoteDate)}`,
      `Valid Until: ${validUntil} (${estimate.validityDays} days)`,
      `Prepared By: ${estimate.preparedBy || estimate.sellerFirmName}`,
    ].join('\n'),
    124,
    35.8
  );

  // Build table rows with resolved image thumbnails
  const lineThumbMap: Record<number, string> = {};
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const codeKey = l.itemCode.trim().toUpperCase();
    const rawThumb = l.imageThumb || itemImagesByCode[codeKey] || '';
    if (rawThumb && rawThumb.startsWith('data:image/')) {
      lineThumbMap[i] = rawThumb;
    }
  }

  const bodyRows = lines.map((l, idx) => {
    const descParts = [l.itemDescription];
    const subParts: string[] = [];
    if (l.series) subParts.push(`Series: ${l.series}`);
    if (l.finishCode) subParts.push(`Finish: ${l.finishCode}`);
    if (l.isManualPrice) subParts.push('Manual Rate');
    if (subParts.length) descParts.push(subParts.join(' · '));
    if (l.note) descParts.push(`Note: ${l.note}`);

    return [
      String(idx + 1),
      '', // image thumbnail cell
      l.itemCode,
      descParts.join('\n'),
      String(l.qty),
      formatIndianNumber(l.unitRate, 0),
      discountPdfLabel(l.discountType, l.discountValue),
      formatIndianNumber(l.netRate, 0),
      formatIndianNumber(l.lineAmount, 0),
    ];
  });

  autoTable(doc, {
    startY: 54,
    margin: { top: 26, left: marginX, right: marginX, bottom: 16 },
    head: [['#', 'Image', 'Code', 'Description', 'Qty', 'MRP/Rate', 'Disc.', 'Net Rate', 'Amount (Rs.)']],
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 7.4,
      cellPadding: { top: 2.8, right: 2.2, bottom: 2.8, left: 2.2 },
      textColor: INK,
      lineColor: BORDER_GREY,
      lineWidth: 0.2,
      valign: 'middle',
      minCellHeight: 15,
    },
    headStyles: {
      fillColor: NAVY,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.2,
      halign: 'left',
      minCellHeight: 8.5,
    },
    alternateRowStyles: {
      fillColor: ROW_ALT,
    },
    columnStyles: {
      0: { cellWidth: 7, halign: 'center' },
      1: { cellWidth: 16, halign: 'center' },
      2: { cellWidth: 26, fontStyle: 'bold', fontSize: 6.9 },
      3: { cellWidth: 59 },
      4: { cellWidth: 10, halign: 'center' },
      5: { cellWidth: 18, halign: 'right' },
      6: { cellWidth: 13, halign: 'right' },
      7: { cellWidth: 18, halign: 'right' },
      8: { cellWidth: 19, halign: 'right', fontStyle: 'bold' },
    },
    didDrawCell: (data) => {
      if (data.section === 'body' && data.column.index === 1) {
        const thumb = lineThumbMap[data.row.index];
        const pad = 1.6;
        const boxSize = Math.min(data.cell.width - pad * 2, data.cell.height - pad * 2, 13);
        const x = data.cell.x + (data.cell.width - boxSize) / 2;
        const y = data.cell.y + (data.cell.height - boxSize) / 2;
        if (thumb) {
          try {
            doc.addImage(thumb, detectImageFormat(thumb), x, y, boxSize, boxSize, undefined, 'FAST');
            return;
          } catch {
            // fall through to neat placeholder
          }
        }
        doc.setFillColor(240, 242, 245);
        doc.rect(x, y, boxSize, boxSize, 'F');
        doc.setFontSize(5.5);
        doc.setTextColor(150, 160, 174);
        doc.text('NO IMG', data.cell.x + data.cell.width / 2, data.cell.y + data.cell.height / 2 + 0.8, {
          align: 'center',
        });
      }
    },
    didDrawPage: (data) => {
      if (data.pageNumber > 1) {
        drawPageHeader();
      }
    },
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let curY = ((doc as any).lastAutoTable?.finalY || 60) + 6;
  if (curY > pageH - 96) {
    doc.addPage();
    drawPageHeader();
    curY = 28;
  }

  // -------------------------------------------------------------------------
  // TOTALS, WORDS, TERMS, BANK DETAILS, SIGNATURE
  // -------------------------------------------------------------------------
  const totalsW = 78;
  const totalsX = pageW - marginX - totalsW;
  const leftBoxW = totalsX - marginX - 6;

  // Left: Amount in Words + Notes
  doc.setFillColor(248, 246, 240);
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.25);
  doc.roundedRect(marginX, curY, leftBoxW, 20, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(...GOLD);
  doc.text('AMOUNT IN WORDS', marginX + 3.5, curY + 5);

  doc.setFont('times', 'italic');
  doc.setFontSize(9.2);
  doc.setTextColor(...NAVY);
  doc.text(amountInWordsINR(estimate.grandTotal), marginX + 3.5, curY + 10.5, {
    maxWidth: leftBoxW - 7,
  });

  if (estimate.notes) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...NAVY);
    doc.text('NOTES', marginX, curY + 27);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(estimate.notes, marginX, curY + 31.5, { maxWidth: leftBoxW });
  }

  // Right: Totals Table
  const totalRows: Array<{ label: string; value: string; accent?: boolean }> = [
    { label: 'Subtotal at MRP / List Rate', value: formatPdfINR(estimate.mrpSubtotal) },
  ];
  if (estimate.itemDiscountTotal > 0) {
    totalRows.push({ label: 'Less: Item Discounts', value: `- ${formatPdfINR(estimate.itemDiscountTotal)}` });
  }
  if (estimate.extraDiscountAmount > 0) {
    const extLbl =
      estimate.extraDiscountType === 'percent'
        ? `Less: Extra Discount (${estimate.extraDiscountValue}%)`
        : 'Less: Extra Discount';
    totalRows.push({ label: extLbl, value: `- ${formatPdfINR(estimate.extraDiscountAmount)}` });
  }
  if (estimate.transportCharges > 0) {
    totalRows.push({ label: 'Transport / Freight Charges', value: formatPdfINR(estimate.transportCharges) });
  }
  if (estimate.installationCharges > 0) {
    totalRows.push({ label: 'Installation Charges', value: formatPdfINR(estimate.installationCharges) });
  }
  if (estimate.gstPercent > 0) {
    totalRows.push({
      label: estimate.pricesIncludeGst ? 'Taxable Value (Excl. GST)' : 'Taxable Amount',
      value: formatPdfINR(estimate.taxableAmount, true),
    });
    totalRows.push({
      label: `GST @ ${estimate.gstPercent}% (${estimate.pricesIncludeGst ? 'Included' : 'Extra'})`,
      value: formatPdfINR(estimate.gstAmount, true),
    });
  }

  let ty = curY;
  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.2);
  for (const row of totalRows) {
    doc.setFillColor(255, 255, 255);
    doc.rect(totalsX, ty, totalsW, 6.2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    doc.setTextColor(...SLATE_TEXT);
    doc.text(row.label, totalsX + 2.8, ty + 4.3);
    doc.setTextColor(...INK);
    doc.text(row.value, totalsX + totalsW - 2.8, ty + 4.3, { align: 'right' });
    ty += 6.2;
  }

  // Grand total bar
  doc.setFillColor(...NAVY);
  doc.rect(totalsX, ty, totalsW, 9.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.6);
  doc.setTextColor(...GOLD);
  doc.text('GRAND TOTAL', totalsX + 3, ty + 6);
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(formatPdfINR(estimate.grandTotal), totalsX + totalsW - 3, ty + 6.2, { align: 'right' });
  ty += 12;

  // Footer section: Bank Details + Terms & Signature
  let lowerY = Math.max(ty + 4, curY + (estimate.notes ? 44 : 26));
  if (lowerY > pageH - 60) {
    doc.addPage();
    drawPageHeader();
    lowerY = 28;
  }

  doc.setDrawColor(...BORDER_GREY);
  doc.setLineWidth(0.25);
  doc.line(marginX, lowerY, pageW - marginX, lowerY);
  lowerY += 5;

  // Left: Terms & Conditions
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.setTextColor(...NAVY);
  doc.text('TERMS & CONDITIONS', marginX, lowerY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(...SLATE_TEXT);
  const termsText =
    estimate.termsAndConditions ||
    '1. Goods once sold will not be taken back.\n2. Warranty as per manufacturer policy.';
  doc.text(termsText, marginX, lowerY + 4.5, { maxWidth: 112 });

  // Right: Bank Details + Signature Box
  const rightX = 132;
  const hasBank = Boolean(estimate.bankName || estimate.accountNumber || estimate.ifscCode);
  if (hasBank) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.6);
    doc.setTextColor(...NAVY);
    doc.text('BANK DETAILS', rightX, lowerY);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...SLATE_TEXT);
    const bankLines = [
      estimate.accountName ? `A/c Name: ${estimate.accountName}` : '',
      estimate.bankName ? `Bank: ${estimate.bankName}` : '',
      estimate.accountNumber ? `A/c No: ${estimate.accountNumber}` : '',
      estimate.ifscCode ? `IFSC: ${estimate.ifscCode}` : '',
      estimate.branchName ? `Branch: ${estimate.branchName}` : '',
    ].filter(Boolean);
    doc.text(bankLines.join('\n'), rightX, lowerY + 4.5, { maxWidth: pageW - rightX - marginX });
  }

  const sigY = lowerY + 34;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(...SLATE_TEXT);
  doc.text(`For ${estimate.sellerFirmName}`, pageW - marginX, sigY, { align: 'right' });

  doc.setDrawColor(...NAVY_LIGHT);
  doc.setLineWidth(0.3);
  doc.line(pageW - marginX - 54, sigY + 13, pageW - marginX, sigY + 13);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(...NAVY);
  doc.text('Authorised Signatory', pageW - marginX, sigY + 17, { align: 'right' });

  // Page Numbers on Pages 2..N
  const totalPages = doc.getNumberOfPages();
  for (let p = 2; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...BORDER_GREY);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 11, pageW - marginX, pageH - 11);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(120, 130, 145);
    doc.text(`${estimate.sellerFirmName}  ·  ${estimate.quoteNumber}`, marginX, pageH - 7);
    doc.text(`Page ${p} of ${totalPages}`, pageW - marginX, pageH - 7, { align: 'right' });
  }

  const safeNum = estimate.quoteNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  const filename = `${safeNum}_Estimate.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], filename, { type: 'application/pdf' });

  return { blob, filename, file };
}
