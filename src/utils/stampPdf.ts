import JsBarcode from 'jsbarcode';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { StampRecord } from '../types';

export const STAMP_URDU_NOTE =
  'نوٹ : یہ ٹرانزیکشن تاریخ اجرا سے سات دنوں تک کے لیے قابل استعمال ہے۔ ای اسٹامپ کی تصدیق بذریعہ ویب سائٹ، کیو آر کوڈ سے کی جا سکتی ہے۔';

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

async function renderUrduNotePng(targetWidthMm: number): Promise<{ dataUrl: string; heightMm: number }> {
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

  // High-DPI canvas matching the box width (10 px per mm ≈ 254 DPI)
  const scale = 12;
  const widthPx = Math.round(targetWidthMm * scale);
  const heightPx = Math.round(13 * scale);
  const canvas = document.createElement('canvas');
  canvas.width = widthPx;
  canvas.height = heightPx;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: '', heightMm: 10 };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, widthPx, heightPx);

  ctx.fillStyle = '#000000';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  const maxTextWidth = widthPx - Math.round(6 * scale);
  let fontSize = Math.round(3.1 * scale);
  const fontFamily = '"Noto Nastaliq Urdu", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';
  ctx.font = `500 ${fontSize}px ${fontFamily}`;

  while (fontSize > 16 && ctx.measureText(STAMP_URDU_NOTE).width > maxTextWidth) {
    fontSize -= 2;
    ctx.font = `500 ${fontSize}px ${fontFamily}`;
  }

  ctx.fillText(STAMP_URDU_NOTE, widthPx - Math.round(3 * scale), Math.round(heightPx * 0.48));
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
  const marginX = 28;
  const contentWidth = pageWidth - marginX * 2; // 154mm
  const labelX = marginX;
  const valueX = 65;
  const valueMaxWidth = pageWidth - marginX - valueX; // 117mm

  // Title: E-STAMP
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.setTextColor(0, 0, 0);
  doc.text('E-STAMP', pageWidth / 2, 18.5, { align: 'center' });

  // Barcode (top-left)
  try {
    const barcodeUrl = renderBarcodePng(stamp.id);
    doc.addImage(barcodeUrl, 'PNG', marginX, 26, 56, 9.5, undefined, 'FAST');
  } catch (err) {
    console.error('PDF barcode error:', err);
  }

  // QR Code (top-right) — encodes verification link directly (no URL text printed)
  const verifyUrl = getStampVerificationUrl(stamp.id);
  const qrSize = 24;
  const qrX = pageWidth - marginX - qrSize;
  const qrY = 23.5;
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
  doc.setFontSize(7.6);
  doc.setTextColor(35, 35, 35);
  doc.text('Scan for online verification', qrX + qrSize / 2, qrY + qrSize + 3.8, {
    align: 'center',
  });

  // Top summary rows directly under barcode: ID, Type, Amount
  let y = 41.5;
  const topRows: Array<[string, string]> = [
    ['ID :', stamp.id],
    ['Type :', stamp.type],
    ['Amount :', `Rs ${stamp.amount}/-`],
  ];

  for (const [label, value] of topRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(65, 65, 65);
    doc.text(label, labelX, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(0, 0, 0);
    doc.text(String(value || ''), valueX, y);
    y += 5.1;
  }

  // Main details rows matching the attached reference PDF layout
  y = Math.max(y + 6.5, 62);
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

  for (const [label, rawValue] of detailRows) {
    const val = String(rawValue || '—');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    doc.setTextColor(70, 70, 70);
    doc.text(label, labelX, y);

    doc.setTextColor(20, 20, 20);
    const lines = doc.splitTextToSize(val, valueMaxWidth) as string[];
    doc.text(lines, valueX, y);
    const extraHeight = Math.max(0, lines.length - 1) * 4.1;
    y += 4.9 + extraHeight;
  }

  // Crisp bordered Urdu note box matching the reference PDF
  const boxY = y + 4.5;
  const boxPaddingX = 1;
  const noteImg = await renderUrduNotePng(contentWidth - boxPaddingX * 2);
  const boxHeight = Math.max(noteImg.heightMm + 1.2, 13.8);

  if (noteImg.dataUrl) {
    doc.addImage(
      noteImg.dataUrl,
      'PNG',
      marginX + boxPaddingX,
      boxY + 0.6,
      contentWidth - boxPaddingX * 2,
      noteImg.heightMm,
      undefined,
      'FAST',
    );
  }

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.38);
  doc.rect(marginX, boxY, contentWidth, boxHeight);

  // Cancelled watermark if voided
  if (stamp.status === 'cancelled') {
    doc.saveGraphicsState();
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(26);
    doc.setTextColor(200, 30, 30);
    doc.text('CANCELLED / VOID', pageWidth / 2, boxY - 26, {
      align: 'center',
      angle: 14,
    });
    doc.restoreGraphicsState();
  }

  // Lower half of A4 remains completely blank for writing/typing the document text
  doc.save(getStampDownloadFileName(stamp.id));
}
