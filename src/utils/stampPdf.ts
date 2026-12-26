import JsBarcode from 'jsbarcode';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import {
  computeWatermarkRectMm,
  DEFAULT_LOW_STAMP_TEMPLATE,
  getElementOffsetMm,
  getElementScale,
  StampRecord,
  StampTemplateConfig,
} from '../types';

export const STAMP_URDU_NOTE = DEFAULT_LOW_STAMP_TEMPLATE.urduNote;

export function getStampDownloadFileName(stampId: string): string {
  const safeId = String(stampId || 'stamp').replace(/[^A-Za-z0-9_-]/g, '');
  return `e-Stamping_${safeId || 'stamp'}.pdf`;
}

export function getStampVerificationUrl(stampId: string): string {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/zameen.gov/${encodeURIComponent(stampId)}`;
  }
  return `/zameen.gov/${encodeURIComponent(stampId)}`;
}

function renderBarcodePng(value: string): string {
  const canvas = document.createElement('canvas');
  JsBarcode(canvas, value, {
    format: 'CODE128',
    lineColor: '#000000',
    background: '#ffffff',
    width: 3,
    height: 82,
    displayValue: false,
    margin: 0,
  });
  return canvas.toDataURL('image/png');
}

export interface PreparedPdfImage {
  dataUrl: string;
  aspectRatio: number; // naturalWidth / naturalHeight
}

/**
 * Loads an image source, optionally applies opacity, preserves its exact natural
 * aspect ratio (preventing circular logos/watermarks from stretching into ovals),
 * and outputs a clean PNG data URL ready for jsPDF.
 */
export function prepareContainedPdfImage(
  src: string,
  opacity01 = 1,
  maxDim = 800,
): Promise<PreparedPdfImage | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    if (!src.startsWith('data:')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => {
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) {
        resolve(null);
        return;
      }
      const scale = Math.max(natW, natH) > maxDim ? maxDim / Math.max(natW, natH) : 1;
      const w = Math.max(1, Math.round(natW * scale));
      const h = Math.max(1, Math.round(natH * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ dataUrl: src, aspectRatio: natW / natH });
        return;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = Math.max(0, Math.min(1, opacity01));
      ctx.drawImage(img, 0, 0, w, h);
      resolve({
        dataUrl: canvas.toDataURL('image/png'),
        aspectRatio: natW / natH,
      });
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Fits an image inside a square bounding box preserving its natural aspect ratio
 * and centering it cleanly inside that box.
 */
export function fitImageInSquareMm(
  boxX: number,
  boxY: number,
  boxSize: number,
  aspectRatio: number,
): { x: number; y: number; w: number; h: number } {
  const safeRatio = Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : 1;
  let w = boxSize;
  let h = boxSize;
  if (safeRatio > 1) {
    h = boxSize / safeRatio;
  } else if (safeRatio < 1) {
    w = boxSize * safeRatio;
  }
  return {
    x: boxX + (boxSize - w) / 2,
    y: boxY + (boxSize - h) / 2,
    w,
    h,
  };
}

async function renderUrduNotePng(
  text: string,
  targetWidthMm: number,
  targetHeightMm: number,
  fontScale = 1,
): Promise<{ dataUrl: string; heightMm: number }> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.all([
        document.fonts.load('500 28px "Noto Nastaliq Urdu"'),
        document.fonts.load('500 28px "Noto Naskh Arabic"'),
        document.fonts.ready,
      ]);
    } catch {
      // Fallback
    }
  }

  const scale = 12;
  const widthPx = Math.round(targetWidthMm * scale);
  const heightPx = Math.round(targetHeightMm * scale);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', heightMm: targetHeightMm };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  ctx.fillStyle = '#000000';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const padX = Math.round(3.0 * fontScale * scale);
  const maxTextWidth = widthPx - padX * 2;
  const fontFamily = '"Noto Nastaliq Urdu", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';
  const noteText = text || STAMP_URDU_NOTE;

  let fontSize = Math.round(2.75 * fontScale * scale);
  ctx.font = `500 ${fontSize}px ${fontFamily}`;
  while (fontSize > 12 && ctx.measureText(noteText).width > maxTextWidth) {
    fontSize -= 2;
    ctx.font = `500 ${fontSize}px ${fontFamily}`;
  }

  ctx.fillText(noteText, widthPx - padX, Math.round(heightPx * 0.42));

  return {
    dataUrl: canvas.toDataURL('image/png'),
    heightMm: heightPx / scale,
  };
}

export async function downloadStampPdf(
  stamp: StampRecord,
  template?: StampTemplateConfig,
): Promise<void> {
  const tpl: StampTemplateConfig = {
    ...DEFAULT_LOW_STAMP_TEMPLATE,
    ...(template || {}),
  };

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const pageHeight = 297;
  const marginX = 25;
  const contentWidth = pageWidth - marginX * 2;
  const valueOffsetX = 36;
  const topY = 14;

  // Optional Watermark behind content (size, position & natural aspect ratio preserved)
  const wmSrc = tpl.watermarkImage || tpl.logoImage;
  if (tpl.showWatermark && wmSrc) {
    const wmPrepared = await prepareContainedPdfImage(
      wmSrc,
      (tpl.watermarkOpacity ?? 15) / 100,
      900,
    );
    if (wmPrepared) {
      const box = computeWatermarkRectMm(tpl, 88, 128);
      const drawBox = fitImageInSquareMm(box.xMm, box.yMm, box.sizeMm, wmPrepared.aspectRatio);
      doc.addImage(
        wmPrepared.dataUrl,
        'PNG',
        drawBox.x,
        drawBox.y,
        drawBox.w,
        drawBox.h,
        undefined,
        'FAST',
      );
    }
  }

  // Optional Custom Logo (size, left/center/right, X/Y offset & natural aspect ratio preserved)
  const sHeading = getElementScale(tpl, 'heading');
  const sSummary = getElementScale(tpl, 'summary');
  const sDetails = getElementScale(tpl, 'details');
  const sNote = getElementScale(tpl, 'note');
  const sQr = getElementScale(tpl, 'qr');

  const logoSizeMm = Math.max(10, Math.min(65, Number(tpl.logoSize ?? 14) || 14));
  const logoPos = tpl.logoPosition || 'left';
  const logoOff = getElementOffsetMm(tpl, 'logo');
  const headingOff = getElementOffsetMm(tpl, 'heading');
  const summaryOff = getElementOffsetMm(tpl, 'summary');
  const detailsOff = getElementOffsetMm(tpl, 'details');
  const noteOff = getElementOffsetMm(tpl, 'note');
  const qrOff = getElementOffsetMm(tpl, 'qr');

  const headingTopY = tpl.logoImage && logoPos === 'center' ? topY + 18 : topY;
  if (tpl.logoImage) {
    try {
      const logoPrepared = await prepareContainedPdfImage(tpl.logoImage, 1, 800);
      if (logoPrepared) {
        const logoX =
          (logoPos === 'right'
            ? marginX + contentWidth - logoSizeMm
            : logoPos === 'center'
            ? pageWidth / 2 - logoSizeMm / 2
            : marginX) + logoOff.x;
        const logoY = topY - 1 + logoOff.y;
        const drawLogo = fitImageInSquareMm(logoX, logoY, logoSizeMm, logoPrepared.aspectRatio);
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
      }
    } catch {
      // skip invalid image
    }
  }

  // Centered Bold Underlined Heading
  const titleText = tpl.heading || 'E-STAMP';
  const baseTitleY = headingTopY + 6.5 * sHeading + headingOff.y;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18 * sHeading);
  doc.setTextColor(0, 0, 0);
  doc.text(titleText, pageWidth / 2 + headingOff.x, baseTitleY, {
    align: 'center',
  });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(Math.max(0.35, 0.55 * sHeading));
  doc.line(
    pageWidth / 2 - titleWidth / 2 + headingOff.x,
    baseTitleY + 1.0 * sHeading,
    pageWidth / 2 + titleWidth / 2 + headingOff.x,
    baseTitleY + 1.0 * sHeading,
  );

  let bandY = headingTopY + 13;
  if (tpl.subHeading) {
    doc.setFontSize(9.5 * sHeading);
    doc.text(tpl.subHeading, pageWidth / 2 + headingOff.x, baseTitleY + 5.5 * sHeading, {
      align: 'center',
    });
    bandY += 4.5;
  }

  const isTopQr = tpl.qrPosition === 'top-right' || tpl.qrPosition === 'top-left';
  const isLeftQr = tpl.qrPosition === 'top-left' || tpl.qrPosition === 'bottom-left';
  const textStartX = isTopQr && isLeftQr ? marginX + 38 : marginX;

  try {
    const barcodeUrl = renderBarcodePng(stamp.id);
    doc.addImage(
      barcodeUrl,
      'PNG',
      textStartX + summaryOff.x,
      bandY + summaryOff.y,
      54 * sSummary,
      8.2 * sSummary,
      undefined,
      'FAST',
    );
  } catch (err) {
    console.error('PDF barcode error:', err);
  }

  const topRows: Array<[string, string]> = [
    ['ID :', stamp.id],
    ['Type :', stamp.type],
    ['Amount :', `Rs ${stamp.amount}/-`],
  ];
  let sy = bandY + 13.5 * sSummary;
  for (const [label, value] of topRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.0 * sSummary);
    doc.setTextColor(65, 65, 65);
    doc.text(label, textStartX + summaryOff.x, sy + summaryOff.y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2 * sSummary);
    doc.setTextColor(0, 0, 0);
    doc.text(
      String(value || '—'),
      textStartX + valueOffsetX * sSummary + summaryOff.x,
      sy + summaryOff.y,
    );
    sy += 4.9 * sSummary;
  }

  // QR placement
  const qrSize = 21.5 * sQr;
  const qrCenterX = (isLeftQr ? marginX + 14 : marginX + contentWidth - 18) + qrOff.x;
  const qrX = qrCenterX - qrSize / 2;
  const qrY = (isTopQr ? bandY : pageHeight - 40) + qrOff.y;
  const verifyUrl = getStampVerificationUrl(stamp.id);
  try {
    const qrUrl = await QRCode.toDataURL(verifyUrl, {
      width: 440,
      margin: 0,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    });
    doc.addImage(qrUrl, 'PNG', qrX, qrY, qrSize, qrSize, undefined, 'FAST');
  } catch (err) {
    console.error('PDF QR error:', err);
  }

  if (tpl.qrCaption) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.2 * sQr);
    doc.setTextColor(35, 35, 35);
    doc.text(tpl.qrCaption, qrCenterX, qrY + qrSize + 4.8 * sQr, { align: 'center' });
  }

  // Aligned detail rows (fixed top anchor matching StampDocument.tsx!)
  const detailRows: Array<[string, string]> = [
    ['Description :', stamp.description],
    ['Applicant :', `${stamp.applicantName} [${stamp.applicantCnic}]`],
    [`${stamp.relationType} :`, stamp.relationName],
    ['Agent :', stamp.agent],
    ['Address :', stamp.address],
    ['Issue Date :', stamp.issueDateDisplay],
    ['Delisted On/Validity :', stamp.validityDateDisplay],
    ['Amount in Words :', stamp.amountInWords],
    ['Reason :', stamp.reason],
    ['Vendor Information :', stamp.vendorInformation],
  ];

  let y = bandY + 34.2;
  const valX = marginX + valueOffsetX * sDetails;
  const valMaxW = Math.max(40, contentWidth - valueOffsetX * sDetails);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8 * sDetails);

  for (const [label, rawValue] of detailRows) {
    const val = String(rawValue || '—');
    const lines = doc.splitTextToSize(val, valMaxW) as string[];

    doc.setTextColor(65, 65, 65);
    doc.text(label, marginX + detailsOff.x, y + detailsOff.y);

    doc.setTextColor(20, 20, 20);
    doc.text(lines, valX + detailsOff.x, y + detailsOff.y);

    y += (lines.length * 3.8 + 1.1) * sDetails;
  }

  // Urdu Note Box
  const boxY = y + 4.5 + noteOff.y;
  const boxX = marginX + noteOff.x;
  const boxHeight = 14.0 * sNote;
  const innerPad = 0.6 * sNote;
  const noteImg = await renderUrduNotePng(
    tpl.urduNote,
    contentWidth - innerPad * 2,
    boxHeight - innerPad * 2,
    sNote,
  );

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.45);
  doc.rect(boxX, boxY, contentWidth, boxHeight, 'FD');

  if (noteImg.dataUrl) {
    doc.addImage(
      noteImg.dataUrl,
      'PNG',
      boxX + innerPad,
      boxY + innerPad,
      contentWidth - innerPad * 2,
      boxHeight - innerPad * 2,
      undefined,
      'FAST',
    );
  }

  if (stamp.status === 'cancelled') {
    doc.saveGraphicsState();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(26);
    doc.setTextColor(200, 30, 30);
    doc.text('CANCELLED / VOID', pageWidth / 2, bandY + 42, {
      align: 'center',
      angle: 14,
    });
    doc.restoreGraphicsState();
  }

  doc.save(getStampDownloadFileName(stamp.id));
}
