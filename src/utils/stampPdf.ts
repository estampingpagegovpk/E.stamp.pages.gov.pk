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
    height: 86,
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

  // High-DPI canvas matching the page content width (12 px per mm ≈ 300 DPI)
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

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  ctx.fillStyle = '#000000';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const padX = Math.round(0.5 * scale);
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

  // Classic Centered Heading
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(0, 0, 0);
  doc.text('E-STAMP', pageWidth / 2, topY + 6.5, { align: 'center' });

  // Identity band: Barcode + ID/Type/Amount on LEFT, QR Code on RIGHT
  const bandY = topY + 11.5;

  try {
    const barcodeUrl = renderBarcodePng(stamp.id);
    doc.addImage(barcodeUrl, 'PNG', marginX, bandY, 66, 9, undefined, 'FAST');
  } catch (err) {
    console.error('PDF barcode error:', err);
  }

  const topRows: Array<[string, string]> = [
    ['ID :', stamp.id],
    ['Type :', stamp.type],
    ['Amount :', `Rs ${stamp.amount}/-`],
  ];
  let sy = bandY + 14.5;
  for (const [label, value] of topRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.0);
    doc.setTextColor(65, 65, 65);
    doc.text(label, marginX, sy);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(0, 0, 0);
    doc.text(String(value || ''), marginX + 22, sy);
    sy += 5.0;
  }

  // QR Code on Right
  const qrSize = 23.5;
  const qrX = marginX + contentWidth - qrSize;
  const qrY = bandY - 0.5;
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
    doc.addImage(qrUrl, 'PNG', qrX, qrY, qrSize, qrSize, undefined, 'FAST');
  } catch (err) {
    console.error('PDF QR error:', err);
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.8);
  doc.setTextColor(55, 55, 55);
  doc.text('Scan for online verification', qrX + qrSize / 2, qrY + qrSize + 3.6, {
    align: 'center',
  });

  // Divider line after identity band
  const lineAfterBand = bandY + 29;
  doc.setDrawColor(195, 195, 195);
  doc.setLineWidth(0.28);
  doc.line(marginX, lineAfterBand, marginX + contentWidth, lineAfterBand);

  // Classic full-width stacked label-value rows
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

  let y = lineAfterBand + 5.2;
  const labelW = 35;
  const valX = marginX + labelW;
  const valMaxW = contentWidth - labelW;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.6);

  for (const [label, rawValue] of detailRows) {
    const val = String(rawValue || '—');
    const lines = doc.splitTextToSize(val, valMaxW) as string[];

    doc.setTextColor(75, 75, 75);
    doc.text(label, marginX, y);

    doc.setTextColor(18, 18, 18);
    doc.text(lines, valX, y);

    y += lines.length * 3.7 + 1.5;
  }

  // Divider line before Urdu note
  const lineBeforeNote = y + 0.5;
  doc.setDrawColor(195, 195, 195);
  doc.setLineWidth(0.28);
  doc.line(marginX, lineBeforeNote, marginX + contentWidth, lineBeforeNote);

  // Clean single-line Urdu note on white background
  const noteImg = await renderUrduNotePng(contentWidth);
  if (noteImg.dataUrl) {
    doc.addImage(
      noteImg.dataUrl,
      'PNG',
      marginX,
      lineBeforeNote + 1.2,
      contentWidth,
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
    doc.text('CANCELLED / VOID', pageWidth / 2, lineAfterBand + 26, {
      align: 'center',
      angle: 14,
    });
    doc.restoreGraphicsState();
  }

  // Lower half of A4 remains completely blank for writing/typing the document text
  doc.save(getStampDownloadFileName(stamp.id));
}
