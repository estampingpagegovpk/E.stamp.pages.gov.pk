import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { HighValueChallan } from '../types';
import { formatHvIssueDate, formatHvValidityDate } from '../components/HighValueStampDocument';
import { getStampVerificationUrl, STAMP_URDU_NOTE } from './stampPdf';

function renderSealPng(muted = false): string {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const stroke = muted ? 'rgba(210, 210, 210, 0.52)' : '#111111';
  const accent = muted ? 'rgba(220, 220, 220, 0.45)' : '#2a2a2a';
  const c = size / 2;

  ctx.clearRect(0, 0, size, size);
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

  // Wavy horizontal rhythm lines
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

  // Star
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

async function renderUrduBoxPng(widthMm: number): Promise<{ dataUrl: string; heightMm: number }> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // continue
    }
  }
  const pxPerMm = 10;
  const w = Math.round(widthMm * pxPerMm);
  const h = Math.round(16 * pxPerMm);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl: '', heightMm: 16 };

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  ctx.fillStyle = '#000000';
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.font = `400 ${Math.round(3.6 * pxPerMm)}px "Noto Nastaliq Urdu", Arial, sans-serif`;
  ctx.fillText(STAMP_URDU_NOTE, w - 34, h / 2 + 4);

  return { dataUrl: canvas.toDataURL('image/png'), heightMm: 16 };
}

export async function downloadHighValueStampPdf(
  challan: HighValueChallan,
  pageCount = 1,
): Promise<void> {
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
  const watermarkPng = renderSealPng(true);

  // Page 1 Header
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17.5);
  doc.text('E-STAMP', pageW / 2, 18, { align: 'center' });
  doc.setFontSize(13);
  doc.text('(PRIVATE VENDOR ID)', pageW / 2, 25, { align: 'center' });

  // Top-left seal
  const sealPng = renderSealPng(false);
  if (sealPng) {
    doc.addImage(sealPng, 'PNG', marginX + 2, 31, 32, 32);
  }

  // Right summary block
  const sumX = marginX + 48;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(stampId, sumX, 39);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(`PSID-${challan.psid}`, sumX, 46);
  doc.text(`Rs ${challan.denomination.toLocaleString()}/-`, sumX, 53);
  doc.text(challan.amountInWords, sumX, 60, { maxWidth: pageW - marginX - sumX });

  // Colon-aligned details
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
    ['Reason', `in the favour of ${challan.secondParty.name} [${challan.secondParty.cnic}]`],
  ];

  let y = 72;
  const labelW = 45;
  const colonX = marginX + labelW;
  const valX = colonX + 4;
  const valMaxW = pageW - marginX - valX;

  doc.setFontSize(9.5);
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'normal');
    doc.text(label, marginX, y);
    doc.text(':', colonX, y);
    const wrapped = doc.splitTextToSize(value || '—', valMaxW) as string[];
    doc.text(wrapped, valX, y);
    y += Math.max(1, wrapped.length) * 4.9;
  }

  // Urdu Note Box
  y += 4;
  const noteImg = await renderUrduBoxPng(contentW);
  if (noteImg.dataUrl) {
    doc.addImage(noteImg.dataUrl, 'PNG', marginX, y, contentW, noteImg.heightMm);
  }
  y += noteImg.heightMm + 11;

  // Please Write Below This Line divider
  doc.setDrawColor(140, 140, 140);
  doc.setLineWidth(0.35);
  const midLabel = 'Please Write Below This Line';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(60, 60, 60);
  const labelHalf = doc.getTextWidth(midLabel) / 2 + 3;
  doc.line(marginX, y, pageW / 2 - labelHalf, y);
  doc.line(pageW / 2 + labelHalf, y, pageW - marginX, y);
  doc.text(midLabel, pageW / 2, y + 1, { align: 'center' });

  // Page 1 faint centered watermark
  if (watermarkPng) {
    doc.addImage(watermarkPng, 'PNG', pageW / 2 - 54, 142, 108, 108);
  }

  // Page 1 bottom-center page number & bottom-right QR
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(60, 60, 60);
  doc.text(`Page 1 of ${totalPages}`, pageW / 2, pageH - 13, { align: 'center' });
  doc.addImage(qrDataUrl, 'PNG', pageW - marginX - 24, pageH - 39, 24, 24);

  // Continuation Pages (2..N): watermark + bottom-center page number + bottom-right QR
  for (let p = 2; p <= totalPages; p++) {
    doc.addPage('a4', 'portrait');
    if (watermarkPng) {
      doc.addImage(watermarkPng, 'PNG', pageW / 2 - 64, pageH / 2 - 64, 128, 128);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(60, 60, 60);
    doc.text(`Page ${p} of ${totalPages}`, pageW / 2, pageH - 13, { align: 'center' });
    doc.addImage(qrDataUrl, 'PNG', pageW - marginX - 24, pageH - 39, 24, 24);
  }

  const safeId = stampId.replace(/[^A-Za-z0-9_-]/g, '');
  doc.save(`e-Stamping_HV_${safeId || 'stamp'}_${totalPages}p.pdf`);
}
