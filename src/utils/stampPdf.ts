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
  targetHeightMm: number,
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

  // High-DPI canvas matching the bordered box (12 px per mm ≈ 300 DPI)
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

  const padX = Math.round(3.0 * scale);
  const maxTextWidth = widthPx - padX * 2;
  const fontFamily = '"Noto Nastaliq Urdu", "Noto Naskh Arabic", Tahoma, Arial, sans-serif';

  let fontSize = Math.round(2.75 * scale);
  ctx.font = `500 ${fontSize}px ${fontFamily}`;
  while (fontSize > 16 && ctx.measureText(STAMP_URDU_NOTE).width > maxTextWidth) {
    fontSize -= 2;
    ctx.font = `500 ${fontSize}px ${fontFamily}`;
  }

  ctx.fillText(STAMP_URDU_NOTE, widthPx - padX, Math.round(heightPx * 0.36));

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
  const marginX = 25;
  const contentWidth = pageWidth - marginX * 2; // 160mm
  const valueOffsetX = 36; // Shared alignment column for ID/Type/Amount AND all detail values
  const topY = 14;

  // Centered Bold Underlined Heading
  const titleText = 'E-STAMP';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(0, 0, 0);
  doc.text(titleText, pageWidth / 2, topY + 6.5, { align: 'center' });
  const titleWidth = doc.getTextWidth(titleText);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.55);
  doc.line(
    pageWidth / 2 - titleWidth / 2,
    topY + 7.5,
    pageWidth / 2 + titleWidth / 2,
    topY + 7.5,
  );

  // Identity band (No horizontal divider lines): Barcode + bold summary on LEFT, QR on RIGHT
  const bandY = topY + 13;

  try {
    const barcodeUrl = renderBarcodePng(stamp.id);
    doc.addImage(barcodeUrl, 'PNG', marginX, bandY, 54, 8.2, undefined, 'FAST');
  } catch (err) {
    console.error('PDF barcode error:', err);
  }

  const topRows: Array<[string, string]> = [
    ['ID :', stamp.id],
    ['Type :', stamp.type],
    ['Amount :', `Rs ${stamp.amount}/-`],
  ];
  let sy = bandY + 13.5;
  for (const [label, value] of topRows) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.0);
    doc.setTextColor(65, 65, 65);
    doc.text(label, marginX, sy);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(0, 0, 0);
    doc.text(String(value || '—'), marginX + valueOffsetX, sy);
    sy += 4.9;
  }

  // QR Code on Right (centered over caption)
  const qrSize = 21.5;
  const qrCenterX = marginX + contentWidth - 18;
  const qrX = qrCenterX - qrSize / 2;
  const qrY = bandY;
  const verifyUrl = getStampVerificationUrl(stamp.id);
  try {
    const qrUrl = await QRCode.toDataURL(verifyUrl, {
      width: 440,
      margin: 0,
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
  doc.setFontSize(8.2);
  doc.setTextColor(35, 35, 35);
  doc.text('Scan for online verification', qrCenterX, qrY + qrSize + 4.8, {
    align: 'center',
  });

  // Aligned detail rows (No horizontal divider lines, matching reference PDF spacing)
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

  let y = sy + 6.0;
  const valX = marginX + valueOffsetX;
  const valMaxW = contentWidth - valueOffsetX;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);

  for (const [label, rawValue] of detailRows) {
    const val = String(rawValue || '—');
    const lines = doc.splitTextToSize(val, valMaxW) as string[];

    doc.setTextColor(65, 65, 65);
    doc.text(label, marginX, y);

    doc.setTextColor(20, 20, 20);
    doc.text(lines, valX, y);

    y += lines.length * 3.8 + 1.1;
  }

  // Solid black rectangular Urdu note box (white background, single line near top-right)
  const boxY = y + 4.5;
  const boxHeight = 14.0;
  const innerPad = 0.6;
  const noteImg = await renderUrduNotePng(contentWidth - innerPad * 2, boxHeight - innerPad * 2);

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.45);
  doc.rect(marginX, boxY, contentWidth, boxHeight, 'FD');

  if (noteImg.dataUrl) {
    doc.addImage(
      noteImg.dataUrl,
      'PNG',
      marginX + innerPad,
      boxY + innerPad,
      contentWidth - innerPad * 2,
      boxHeight - innerPad * 2,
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
    doc.text('CANCELLED / VOID', pageWidth / 2, bandY + 42, {
      align: 'center',
      angle: 14,
    });
    doc.restoreGraphicsState();
  }

  // Lower half of A4 remains completely blank for writing/typing the document text
  doc.save(getStampDownloadFileName(stamp.id));
}
