import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  computeWatermarkRectMm,
  DEFAULT_HIGH_STAMP_TEMPLATE,
  getElementOffsetMm,
  getElementScale,
  HighValueChallan,
  StampTemplateConfig,
} from '../types';
import { formatHvIssueDate, formatHvValidityDate } from '../components/HighValueStampDocument';
import {
  fitImageInSquareMm,
  getStampVerificationUrl,
  prepareContainedPdfImage,
  PreparedPdfImage,
} from './stampPdf';

function renderSealPng(opacity01 = 1, muted = false): string {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, size, size);
  ctx.globalAlpha = Math.max(0, Math.min(1, opacity01));
  const stroke = muted ? '#707070' : '#111111';
  const accent = muted ? '#8f8f8f' : '#2a2a2a';
  const c = size / 2;

  ctx.strokeStyle = stroke;
  ctx.fillStyle = stroke;

  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(c, c, 232, 0, Math.PI * 2);
  ctx.stroke();

  ctx.save();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 3.5;
  ctx.setLineDash([9, 9]);
  ctx.beginPath();
  ctx.arc(c, c, 210, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(c, c, 182, 0, Math.PI * 2);
  ctx.stroke();

  const drawWave = (y: number, amp: number, lw: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(104, y);
    ctx.quadraticCurveTo(176, y - amp, 256, y);
    ctx.quadraticCurveTo(336, y + amp, 408, y);
    ctx.stroke();
  };
  drawWave(276, 30, 6, stroke);
  drawWave(306, 28, 4.5, accent);
  drawWave(334, 22, 3.5, accent);

  ctx.fillStyle = stroke;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI / 5) * i - Math.PI / 2;
    const r = i % 2 === 0 ? 44 : 18;
    const x = c + r * Math.cos(angle);
    const y = 142 + r * Math.sin(angle);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '800 44px Arial, sans-serif';
  ctx.fillStyle = stroke;
  ctx.fillText('E-STAMP', c, 232);

  ctx.font = '700 28px Arial, sans-serif';
  ctx.fillStyle = accent;
  ctx.fillText('PRIVATE ID', c, 386);

  ctx.strokeStyle = stroke;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(168, 428);
  ctx.lineTo(256, 456);
  ctx.lineTo(344, 428);
  ctx.stroke();

  return canvas.toDataURL('image/png');
}

export async function downloadHighValueStampPdf(
  challan: HighValueChallan,
  pageCount = 1,
  template?: StampTemplateConfig,
): Promise<void> {
  const tpl: StampTemplateConfig = {
    ...DEFAULT_HIGH_STAMP_TEMPLATE,
    ...(template || {}),
  };
  const totalPages = Math.max(1, Math.min(20, Math.floor(pageCount || 1)));
  const stampId = challan.stampId || challan.id;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210;
  const pageH = 297;
  const marginX = 16;
  const contentW = pageW - marginX * 2;

  const qrDataUrl = await QRCode.toDataURL(getStampVerificationUrl(stampId), {
    width: 260,
    margin: 0,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#ffffff' },
  });

  const sHeading = getElementScale(tpl, 'heading');
  const sSummary = getElementScale(tpl, 'summary');
  const sDetails = getElementScale(tpl, 'details');
  const sDivider = getElementScale(tpl, 'divider');
  const sQr = getElementScale(tpl, 'qr');
  const sPageNum = getElementScale(tpl, 'pageNumber');

  const qrPos = tpl.qrPosition || 'bottom-right';
  const qrIsTop = qrPos === 'top-right' || qrPos === 'top-left';
  const qrIsLeft = qrPos === 'top-left' || qrPos === 'bottom-left';
  const qrSize = 23 * sQr;
  const qrX = qrIsLeft ? marginX : pageW - marginX - qrSize;
  const qrY = qrIsTop ? 12 : pageH - 16 - qrSize;

  const wmOpacity01 = Math.max(0, Math.min(1, (tpl.watermarkOpacity ?? 18) / 100));
  const wmSource = tpl.watermarkImage || tpl.logoImage;
  const watermarkPrepared: PreparedPdfImage | null = tpl.showWatermark
    ? wmSource
      ? await prepareContainedPdfImage(wmSource, wmOpacity01, 900)
      : { dataUrl: renderSealPng(wmOpacity01, true), aspectRatio: 1 }
    : null;

  const logoPrepared: PreparedPdfImage | null = tpl.logoImage
    ? await prepareContainedPdfImage(tpl.logoImage, 1, 800)
    : { dataUrl: renderSealPng(1, false), aspectRatio: 1 };

  const headingOff = getElementOffsetMm(tpl, 'heading');
  const summaryOff = getElementOffsetMm(tpl, 'summary');
  const detailsOff = getElementOffsetMm(tpl, 'details');
  const dividerOff = getElementOffsetMm(tpl, 'divider');
  const qrOff = getElementOffsetMm(tpl, 'qr');
  const pageNumOff = getElementOffsetMm(tpl, 'pageNumber');

  const drawQr = (applyOffset = true) => {
    const dx = applyOffset ? qrOff.x : 0;
    const dy = applyOffset ? qrOff.y : 0;
    doc.addImage(qrDataUrl, 'PNG', qrX + dx, qrY + dy, qrSize, qrSize);
    if (tpl.qrCaption) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.2 * sQr);
      doc.setTextColor(60, 60, 60);
      doc.text(tpl.qrCaption, qrX + dx + qrSize / 2, qrY + dy + qrSize + 4 * sQr, {
        align: 'center',
      });
    }
  };

  const wmBoxP1 = computeWatermarkRectMm(tpl, 108, 178);
  const wmBoxPn = computeWatermarkRectMm(tpl, 128, 148.5);
  const logoSizeMm = Math.max(10, Math.min(65, Number(tpl.logoSize ?? 32) || 32));
  const logoPos = tpl.logoPosition || 'left';
  const logoOff = getElementOffsetMm(tpl, 'logo');
  const logoOffX = logoOff.x;
  const logoOffY = logoOff.y;

  // Page 1 Watermark (drawn FIRST behind all text, exact aspect ratio preserved)
  if (watermarkPrepared?.dataUrl) {
    const wmDrawP1 = fitImageInSquareMm(
      wmBoxP1.xMm,
      wmBoxP1.yMm,
      wmBoxP1.sizeMm,
      watermarkPrepared.aspectRatio,
    );
    doc.addImage(
      watermarkPrepared.dataUrl,
      'PNG',
      wmDrawP1.x,
      wmDrawP1.y,
      wmDrawP1.w,
      wmDrawP1.h,
      undefined,
      'FAST',
    );
  }

  // Page 1 Header
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5 * sHeading);
  doc.text(tpl.heading || 'E-STAMP', pageW / 2 + headingOff.x, 18 + headingOff.y, {
    align: 'center',
  });
  if (tpl.subHeading) {
    doc.setFontSize(13 * sHeading);
    doc.text(tpl.subHeading, pageW / 2 + headingOff.x, 18 + 7 * sHeading + headingOff.y, {
      align: 'center',
    });
  }

  // Logo / Seal (Left / Center / Right + custom size, X/Y offset & natural aspect ratio preserved)
  const logoX =
    logoPos === 'right'
      ? pageW - marginX - logoSizeMm + logoOffX
      : logoPos === 'center'
      ? pageW / 2 - logoSizeMm / 2 + logoOffX
      : marginX + 2 + logoOffX;
  const logoY = 31 + logoOffY;
  if (logoPrepared?.dataUrl) {
    try {
      const drawLogo = fitImageInSquareMm(
        logoX,
        logoY,
        logoSizeMm,
        logoPrepared.aspectRatio,
      );
      doc.addImage(
        logoPrepared.dataUrl,
        'PNG',
        drawLogo.x,
        drawLogo.y,
        drawLogo.w,
        drawLogo.h,
        undefined,
        'FAST',
      );
    } catch {
      // skip invalid image
    }
  }

  // Summary block stays at its fixed anchor (independent of Logo size/position!)
  const sumX =
    (logoPos === 'right' ? marginX + 2 : logoPos === 'center' ? pageW / 2 : marginX + 48) +
    summaryOff.x;
  const sumAlign = logoPos === 'center' ? 'center' : 'left';
  const sumBaseY = (logoPos === 'center' ? 71 : 39) + summaryOff.y;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10 * sSummary);
  doc.text(stampId, sumX, sumBaseY, { align: sumAlign });
  doc.text(`PSID-${challan.psid}`, sumX, sumBaseY + 7 * sSummary, { align: sumAlign });
  doc.text(`Rs ${challan.denomination.toLocaleString()}/-`, sumX, sumBaseY + 14 * sSummary, {
    align: sumAlign,
  });
  doc.text(challan.amountInWords, sumX, sumBaseY + 21 * sSummary, {
    align: sumAlign,
    maxWidth:
      logoPos === 'center'
        ? contentW
        : pageW - marginX - (logoPos === 'right' ? marginX + 2 : marginX + 48),
  });

  // Colon-aligned details (fixed anchor + independent drag offset & exact 525512.pdf order!)
  const issueDisplay = formatHvIssueDate(challan.issuedAt || challan.createdAt);
  const validityDisplay = formatHvValidityDate(challan.issuedAt || challan.createdAt, 7);
  const rows: Array<[string, string]> = [
    ['Purpose', challan.purpose],
    ['Applicant', `${challan.firstParty.name} [${challan.firstParty.cnic}]`],
    [challan.firstParty.relationType, challan.firstParty.relationName],
    ['Address', challan.firstParty.address],
    ['Issue Date', issueDisplay],
    ['Delisted On/Validity', validityDisplay],
    ['Paid Through Challan', challan.id],
    ['Reason', `in the favour of ${challan.secondParty.name}`],
  ];

  const detailsBaseY = logoPos === 'center' ? 101 : 72;
  let y = detailsBaseY;
  const labelW = 45 * sDetails;
  const colonX = marginX + labelW;
  const valX = colonX + 4 * sDetails;
  const valMaxW = pageW - marginX - valX;

  doc.setFontSize(9.5 * sDetails);
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'normal');
    doc.text(label, marginX + detailsOff.x, y + detailsOff.y);
    doc.text(':', colonX + detailsOff.x, y + detailsOff.y);
    const wrapped = doc.splitTextToSize(value || '—', valMaxW) as string[];
    doc.text(wrapped, valX + detailsOff.x, y + detailsOff.y);
    y += Math.max(1, wrapped.length) * 4.9 * sDetails;
  }

  // Keep exact original divider spacing with only the middle Urdu note box removed
  y += 11;

  // Divider text
  const dividerLabel = tpl.dividerText ?? DEFAULT_HIGH_STAMP_TEMPLATE.dividerText;
  if (dividerLabel) {
    const dy = y + dividerOff.y;
    const dx = dividerOff.x;
    doc.setDrawColor(140, 140, 140);
    doc.setLineWidth(0.35);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5 * sDivider);
    doc.setTextColor(60, 60, 60);
    const labelHalf = doc.getTextWidth(dividerLabel) / 2 + 3 * sDivider;
    doc.line(marginX + dx, dy, pageW / 2 - labelHalf + dx, dy);
    doc.line(pageW / 2 + labelHalf + dx, dy, pageW - marginX + dx, dy);
    doc.text(dividerLabel, pageW / 2 + dx, dy + 1, { align: 'center' });
  }

  // Page 1 Page Number + QR
  if (tpl.showPageNumbers) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5 * sPageNum);
    doc.setTextColor(60, 60, 60);
    doc.text(`Page 1 of ${totalPages}`, pageW / 2 + pageNumOff.x, pageH - 13 + pageNumOff.y, {
      align: 'center',
    });
  }
  drawQr(true);

  // Continuation Pages (2..N)
  for (let p = 2; p <= totalPages; p++) {
    doc.addPage('a4', 'portrait');
    if (watermarkPrepared?.dataUrl) {
      const wmDrawPn = fitImageInSquareMm(
        wmBoxPn.xMm,
        wmBoxPn.yMm,
        wmBoxPn.sizeMm,
        watermarkPrepared.aspectRatio,
      );
      doc.addImage(
        watermarkPrepared.dataUrl,
        'PNG',
        wmDrawPn.x,
        wmDrawPn.y,
        wmDrawPn.w,
        wmDrawPn.h,
        undefined,
        'FAST',
      );
    }
    if (tpl.showPageNumbers) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5 * sPageNum);
      doc.setTextColor(60, 60, 60);
      doc.text(`Page ${p} of ${totalPages}`, pageW / 2, pageH - 13, { align: 'center' });
    }
    drawQr(false);
  }

  const safeId = stampId.replace(/[^A-Za-z0-9_-]/g, '');
  doc.save(`e-Stamping_HV_${safeId || 'stamp'}_${totalPages}p.pdf`);
}
