import JsBarcode from 'jsbarcode';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { StampRecord } from '../types';

export const STAMP_URDU_NOTE =
  'نوٹ : یہ ایک پرائیویٹ آئی ڈی ہے۔ تاریخ اجرا سے سات دنوں تک قابل استعمال اور تصدیق کیو آر کوڈ سے ممکن ہے۔';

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

async function renderUrduNotePng(
  targetWidthMm: number,
): Promise<{ dataUrl: string; heightMm: number }> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.all([
        document.fonts.load('500 28px "Noto Nastaliq Urdu"'),
        document.fonts.load('500 28px "Noto Naskh Arabic"'),
        document.fonts.ready,
      ]);
    } catch {
      // Fallback to currently loaded fonts
    }
  }

  // High-DPI canvas matching the box width (12 px per mm ≈ 300 DPI)
  const scale = 12;
  const widthPx = Math.round(targetWidthMm * scale);
  const heightPx = Math.round(12.5 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', heightMm: 12 };
  }

  ctx.fillStyle = '#fafafa';
  ctx.fillRect(0, 0, widthPx, heightPx);

  ctx.fillStyle = '#000000';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const padX = Math.round(3.5 * scale);
  const maxTextWidth = widthPx - padX * 2;
  const fontFamily = '"Noto Nastaliq Urdu", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';

  let fontSize = Math.round(3.15 * scale);
  ctx.font = `500 ${fontSize}px ${fontFamily}`;
  while (fontSize > 16 && ctx.measureText(STAMP_URDU_NOTE).width > maxTextWidth) {
    fontSize -= 2;
    ctx.font = `500 ${fontSize}px ${fontFamily}`;
  }

  ctx.fillText(STAMP_URDU_NOTE, widthPx - padX, Math.round(heightPx * 0.48));

  return {
    dataUrl: canvas.toDataURL('image/png'),
    heightMm: heightPx / scale,
  };
}

export async function downloadStampPdf(stamp: StampRecord): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const marginX = 24;
  const contentWidth = pageWidth - marginX * 2; // 162mm
  const topY = 14;

  // Outer header bar with distinct layout (left title + right Private ID mark)
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.75);
  doc.line(marginX, topY, marginX + contentWidth, topY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(0, 0, 0);
  doc.text('E-STAMP', marginX + 1, topY + 8.5);

  // Subtle compact Private ID tag on right of header
  const badgeW = 24;
  const badgeH = 5.8;
  const badgeX = marginX + contentWidth - badgeW;
  const badgeY = topY + 3.2;
  doc.setFillColor(244, 244, 244);
  doc.setDrawColor(120, 120, 120);
  doc.setLineWidth(0.28);
  doc.rect(badgeX, badgeY, badgeW, badgeH, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.2);
  doc.setTextColor(35, 35, 35);
  doc.text('PRIVATE ID', badgeX + badgeW / 2, badgeY + 4.1, { align: 'center' });

  const dividerAfterHeader = topY + 11.5;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.32);
  doc.line(marginX, dividerAfterHeader, marginX + contentWidth, dividerAfterHeader);

  // Identity band (distinct flipped arrangement: QR left, Barcode + Summary right)
  const bandY = dividerAfterHeader + 2.5;
  const qrColW = 32;
  const qrSize = 22.5;
  const qrX = marginX + (qrColW - qrSize) / 2 - 1.5;
  const qrY = bandY + 0.5;

  const verifyUrl = getStampVerificationUrl(stamp.id);
  try {
    const qrUrl = await QRCode.toDataURL(verifyUrl, {
      width: 420,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#000000',
        light: '#ffffff',
      },
    });
    doc.setDrawColor(180, 180, 180);
    doc.setLineWidth(0.25);
    doc.rect(qrX - 1.2, qrY - 1.2, qrSize + 2.4, qrSize + 2.4);
    doc.addImage(qrUrl, 'PNG', qrX, qrY, qrSize, qrSize, undefined, 'FAST');
  } catch (err) {
    console.error('PDF QR error:', err);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.6);
  doc.setTextColor(45, 45, 45);
  doc.text('Scan for online verification', qrX + qrSize / 2, qrY + qrSize + 4.1, {
    align: 'center',
  });

  // Vertical hairline separating QR column from Barcode + Summary column
  const splitX = marginX + qrColW;
  const bandBottomY = bandY + 28.5;
  doc.setDrawColor(200, 200, 200);
  doc.setLineWidth(0.25);
  doc.line(splitX, bandY, splitX, bandBottomY);

  // Right column: Barcode across top + tinted summary panel (ID, Type, Amount)
  const rightX = splitX + 5;
  const rightW = marginX + contentWidth - rightX;

  try {
    const barcodeUrl = renderBarcodePng(stamp.id);
    doc.addImage(barcodeUrl, 'PNG', rightX, bandY, Math.min(68, rightW), 8.6, undefined, 'FAST');
  } catch (err) {
    console.error('PDF barcode error:', err);
  }

  const sumY = bandY + 10.4;
  const sumH = 17.6;
  doc.setFillColor(247, 247, 247);
  doc.setDrawColor(205, 205, 205);
  doc.setLineWidth(0.25);
  doc.rect(rightX, sumY, rightW, sumH, 'FD');

  const topRows: Array<[string, string]> = [
    ['ID :', stamp.id],
    ['Type :', stamp.type],
    ['Amount :', `Rs ${stamp.amount}/-`],
  ];
  let sy = sumY + 4.8;
  for (const [label, value] of topRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.6);
    doc.setTextColor(75, 75, 75);
    doc.text(label, rightX + 3.2, sy);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.0);
    doc.setTextColor(0, 0, 0);
    doc.text(String(value || ''), rightX + 24, sy);
    sy += 5.2;
  }

  // Details grid (same fields & wording, compact crisp bordered 2-column layout)
  let y = bandBottomY + 3;
  const halfW = contentWidth / 2;

  const drawFullRow = (label: string, rawValue: string) => {
    const val = String(rawValue || '—');
    const padX = 2.8;
    const labelW = 34;
    const valMaxW = contentWidth - padX * 2 - labelW;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    const lines = doc.splitTextToSize(val, valMaxW) as string[];
    const rowH = Math.max(6.4, 3.0 + lines.length * 3.6);

    doc.setDrawColor(195, 195, 195);
    doc.setLineWidth(0.22);
    doc.rect(marginX, y, contentWidth, rowH);

    doc.setTextColor(80, 80, 80);
    doc.text(label, marginX + padX, y + 4.3);

    doc.setTextColor(18, 18, 18);
    doc.text(lines, marginX + padX + labelW, y + 4.3);
    y += rowH;
  };

  const drawPairRow = (
    leftLabel: string,
    leftRaw: string,
    rightLabel: string,
    rightRaw: string,
  ) => {
    const padX = 2.8;
    const valMaxW = halfW - padX * 2;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.4);
    const leftLines = doc.splitTextToSize(String(leftRaw || '—'), valMaxW) as string[];
    const rightLines = doc.splitTextToSize(String(rightRaw || '—'), valMaxW) as string[];
    const maxLines = Math.max(leftLines.length, rightLines.length);
    const rowH = Math.max(9.2, 5.2 + maxLines * 3.5);

    doc.setDrawColor(195, 195, 195);
    doc.setLineWidth(0.22);
    doc.rect(marginX, y, halfW, rowH);
    doc.rect(marginX + halfW, y, halfW, rowH);

    // Left cell
    doc.setFontSize(7.0);
    doc.setTextColor(95, 95, 95);
    doc.text(leftLabel, marginX + padX, y + 3.2);
    doc.setFontSize(8.4);
    doc.setTextColor(18, 18, 18);
    doc.text(leftLines, marginX + padX, y + 6.9);

    // Right cell
    doc.setFontSize(7.0);
    doc.setTextColor(95, 95, 95);
    doc.text(rightLabel, marginX + halfW + padX, y + 3.2);
    doc.setFontSize(8.4);
    doc.setTextColor(18, 18, 18);
    doc.text(rightLines, marginX + halfW + padX, y + 6.9);

    y += rowH;
  };

  drawFullRow('Description :', stamp.description);
  drawPairRow(
    'Applicant :',
    `${stamp.applicantName} [${stamp.applicantCnic}]`,
    `${stamp.relationType} :`,
    stamp.relationName,
  );
  drawPairRow('Agent :', stamp.agent, 'Address :', stamp.address);
  drawPairRow(
    'Issue Date :',
    stamp.issueDateDisplay,
    'Delisted On/Validity :',
    stamp.validityDateDisplay,
  );
  drawPairRow('Amount in Words :', stamp.amountInWords, 'Reason :', stamp.reason);
  drawFullRow('Vendor Information :', stamp.vendorInformation);

  // Crisp bordered Urdu note box clearly identifying Private ID & QR verification
  const boxY = y + 3.0;
  const boxPaddingX = 0.8;
  const noteImg = await renderUrduNotePng(contentWidth - boxPaddingX * 2);
  const boxHeight = Math.max(noteImg.heightMm + 0.8, 13.3);

  doc.setFillColor(250, 250, 250);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.38);
  doc.rect(marginX, boxY, contentWidth, boxHeight, 'FD');

  if (noteImg.dataUrl) {
    doc.addImage(
      noteImg.dataUrl,
      'PNG',
      marginX + boxPaddingX,
      boxY + 0.5,
      contentWidth - boxPaddingX * 2,
      noteImg.heightMm,
      undefined,
      'FAST',
    );
  }

  // Cancelled watermark if voided
  if (stamp.status === 'cancelled') {
    doc.saveGraphicsState();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(26);
    doc.setTextColor(200, 30, 30);
    doc.text('CANCELLED / VOID', pageWidth / 2, bandBottomY + 26, {
      align: 'center',
      angle: 14,
    });
    doc.restoreGraphicsState();
  }

  // Lower half of A4 remains completely blank for writing/typing the document text
  doc.save(getStampDownloadFileName(stamp.id));
}
