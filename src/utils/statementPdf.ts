import { jsPDF } from 'jspdf';
import { ChallanRequest, PortalConfig, StampRecord, VendorProfile } from '../types';

function formatNowPkt(): string {
  const pkt = new Date(Date.now() + 5 * 60 * 60 * 1000);
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const day = String(pkt.getUTCDate()).padStart(2, '0');
  const mon = months[pkt.getUTCMonth()];
  const yr = pkt.getUTCFullYear();
  let hrs = pkt.getUTCHours();
  const ampm = hrs >= 12 ? 'PM' : 'AM';
  hrs = hrs % 12 || 12;
  const hh = String(hrs).padStart(2, '0');
  const mm = String(pkt.getUTCMinutes()).padStart(2, '0');
  return `${day}-${mon}-${yr} ${hh}:${mm} ${ampm}`;
}

export function formatChallanStampSummary(c: {
  qty100: number;
  qty200: number;
  qty300: number;
}): string {
  const parts: string[] = [];
  if (c.qty100 > 0) parts.push(`${c.qty100} (Rs 100)`);
  if (c.qty200 > 0) parts.push(`${c.qty200} (Rs 200)`);
  if (c.qty300 > 0) parts.push(`${c.qty300} (Rs 300)`);
  return parts.length > 0 ? parts.join(', ') : '—';
}

interface PdfColumn {
  label: string;
  width: number;
  align?: 'left' | 'right' | 'center';
}

function drawHeaderBanner(
  doc: jsPDF,
  pageWidth: number,
  marginX: number,
  title: string,
  subtitle: string,
  generatedAt: string,
): number {
  const contentWidth = pageWidth - marginX * 2;
  doc.setFillColor(26, 122, 58); // #1a7a3a
  doc.rect(marginX, 10, contentWidth, 16, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(title, marginX + 4, 17);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.text(subtitle, marginX + 4, 22.5);

  doc.setFontSize(7.8);
  doc.text(`Generated: ${generatedAt}`, pageWidth - marginX - 4, 17, { align: 'right' });
  doc.text('Official Account Statement (PDF)', pageWidth - marginX - 4, 22.5, { align: 'right' });

  return 30;
}

function drawFooter(doc: jsPDF, pageWidth: number, pageHeight: number, marginX: number, pageNo: number, totalPages: number) {
  doc.setDrawColor(210, 210, 210);
  doc.setLineWidth(0.2);
  doc.line(marginX, pageHeight - 11, pageWidth - marginX, pageHeight - 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(100, 100, 100);
  doc.text('System-generated PDF statement — e-Stamping Vendor Portal', marginX, pageHeight - 6.8);
  doc.text(`Page ${pageNo} of ${totalPages}`, pageWidth - marginX, pageHeight - 6.8, {
    align: 'right',
  });
}

function drawTableHeader(doc: jsPDF, columns: PdfColumn[], startX: number, y: number, rowHeight: number) {
  let x = startX;
  const totalWidth = columns.reduce((sum, col) => sum + col.width, 0);
  doc.setFillColor(235, 245, 238);
  doc.rect(startX, y, totalWidth, rowHeight, 'F');
  doc.setDrawColor(160, 195, 170);
  doc.setLineWidth(0.25);
  doc.rect(startX, y, totalWidth, rowHeight, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.4);
  doc.setTextColor(20, 75, 38);

  for (let i = 0; i < columns.length; i++) {
    const col = columns[i];
    if (i > 0) {
      doc.line(x, y, x, y + rowHeight);
    }
    const textX =
      col.align === 'right'
        ? x + col.width - 2
        : col.align === 'center'
        ? x + col.width / 2
        : x + 2;
    doc.text(col.label, textX, y + rowHeight / 2 + 1.2, {
      align: col.align || 'left',
    });
    x += col.width;
  }
}

export function downloadIssuedStampsStatementPdf(
  vendor: VendorProfile,
  stamps: StampRecord[],
  filterLabel: string,
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 297;
  const pageHeight = 210;
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 273mm
  const generatedAt = formatNowPkt();

  let y = drawHeaderBanner(
    doc,
    pageWidth,
    marginX,
    'ISSUED E-STAMPS STATEMENT',
    `${vendor.name}  |  Vendor ID: ${vendor.vendorCode}  |  CNIC: ${vendor.cnic}`,
    generatedAt,
  );

  // Meta & filter bar
  doc.setFillColor(248, 250, 248);
  doc.setDrawColor(215, 222, 217);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, contentWidth, 9, 'FD');

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(45, 45, 45);
  doc.text(`Office / Tehsil: ${vendor.officeLocation || '—'}`, marginX + 3, y + 5.7);
  doc.text(`Filter: ${filterLabel || 'All Time'}`, pageWidth - marginX - 3, y + 5.7, {
    align: 'right',
  });
  y += 12;

  // Summary KPI Table (Stamp counts & face values only — NO vendor rate)
  const count100 = stamps.filter((s) => s.amount === 100).length;
  const count200 = stamps.filter((s) => s.amount === 200).length;
  const count300 = stamps.filter((s) => s.amount === 300).length;
  const validCount = stamps.filter((s) => s.status === 'valid').length;
  const cancelledCount = stamps.filter((s) => s.status === 'cancelled').length;
  const totalFaceValue = stamps.reduce((sum, s) => sum + (Number(s.amount) || 0), 0);

  const summaryCols = [
    { label: 'Total Stamps', value: String(stamps.length) },
    { label: 'Rs 100 Stamps', value: String(count100) },
    { label: 'Rs 200 Stamps', value: String(count200) },
    { label: 'Rs 300 Stamps', value: String(count300) },
    { label: 'Valid', value: String(validCount) },
    { label: 'Cancelled', value: String(cancelledCount) },
    { label: 'Total Stamp Value', value: `Rs ${totalFaceValue.toLocaleString()}/-` },
  ];
  const cardW = contentWidth / summaryCols.length;
  summaryCols.forEach((sc, i) => {
    const cx = marginX + i * cardW;
    doc.setFillColor(i === summaryCols.length - 1 ? 238 : 255, i === summaryCols.length - 1 ? 247 : 255, i === summaryCols.length - 1 ? 240 : 255);
    doc.setDrawColor(195, 208, 198);
    doc.rect(cx, y, cardW, 13, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(85, 95, 88);
    doc.text(sc.label, cx + cardW / 2, y + 4.8, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(i === summaryCols.length - 1 ? 26 : 20, i === summaryCols.length - 1 ? 122 : 20, i === summaryCols.length - 1 ? 58 : 20);
    doc.text(sc.value, cx + cardW / 2, y + 10.3, { align: 'center' });
  });
  y += 17;

  // Table columns total = 273mm
  const columns: PdfColumn[] = [
    { label: 'Sr. #', width: 14, align: 'center' },
    { label: 'Stamp ID', width: 39 },
    { label: 'Issue Date & Time', width: 34 },
    { label: 'Validity', width: 21 },
    { label: 'Amount', width: 19, align: 'right' },
    { label: 'Applicant & CNIC', width: 47 },
    { label: 'Relation', width: 36 },
    { label: 'Purpose / Reason', width: 46 },
    { label: 'Status', width: 17, align: 'center' },
  ];

  drawTableHeader(doc, columns, marginX, y, 7.5);
  y += 7.5;

  const bottomLimit = pageHeight - 16;

  stamps.forEach((s, rowIdx) => {
    const cells = [
      `#${String(s.serialNo || 0).padStart(4, '0')}`,
      s.id,
      s.issueDateDisplay || s.createdAt.slice(0, 10),
      s.validityDateDisplay || '—',
      `Rs ${s.amount}/-`,
      `${s.applicantName}\n${s.applicantCnic}${s.applicantContact ? ` | ${s.applicantContact}` : ''}`,
      `${s.relationType}: ${s.relationName}`,
      `${s.description}${s.reason ? `\n${s.reason}` : ''}`,
      s.status === 'valid' ? 'VALID' : 'VOID',
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);

    const wrapped = cells.map((text, idx) =>
      doc.splitTextToSize(String(text || '—'), columns[idx].width - 3.2) as string[],
    );
    const maxLines = Math.max(1, ...wrapped.map((lines) => Math.min(lines.length, 4)));
    const rowHeight = Math.max(7.2, maxLines * 3.15 + 2.4);

    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      y = drawHeaderBanner(
        doc,
        pageWidth,
        marginX,
        'ISSUED E-STAMPS STATEMENT (Continued)',
        `${vendor.name}  |  Vendor ID: ${vendor.vendorCode}`,
        generatedAt,
      );
      drawTableHeader(doc, columns, marginX, y, 7.5);
      y += 7.5;
    }

    // Alternating subtle row tint
    if (rowIdx % 2 === 1) {
      doc.setFillColor(249, 250, 249);
      doc.rect(marginX, y, contentWidth, rowHeight, 'F');
    }

    doc.setDrawColor(215, 220, 216);
    doc.setLineWidth(0.18);
    doc.rect(marginX, y, contentWidth, rowHeight, 'S');

    let x = marginX;
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      if (i > 0) doc.line(x, y, x, y + rowHeight);
      const lines = wrapped[i].slice(0, 4);

      if (i === 4 || i === 0) {
        doc.setFont('helvetica', 'bold');
      } else if (i === 8) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(s.status === 'valid' ? 26 : 185, s.status === 'valid' ? 122 : 28, s.status === 'valid' ? 58 : 28);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(25, 25, 25);
      }
      if (i !== 8) {
        doc.setTextColor(25, 25, 25);
      }

      const textX =
        col.align === 'right'
          ? x + col.width - 1.8
          : col.align === 'center'
          ? x + col.width / 2
          : x + 1.6;
      doc.text(lines, textX, y + 3.6, { align: col.align || 'left' });
      x += col.width;
    }

    y += rowHeight;
  });

  // Totals Footer Row
  if (y + 8 > bottomLimit) {
    doc.addPage();
    y = drawHeaderBanner(
      doc,
      pageWidth,
      marginX,
      'ISSUED E-STAMPS STATEMENT — SUMMARY',
      `${vendor.name}  |  Vendor ID: ${vendor.vendorCode}`,
      generatedAt,
    );
  }
  doc.setFillColor(235, 245, 238);
  doc.setDrawColor(135, 175, 148);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, contentWidth, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(20, 75, 38);
  doc.text(`TOTAL ISSUED STAMPS: ${stamps.length}  (Rs 100: ${count100}  |  Rs 200: ${count200}  |  Rs 300: ${count300})`, marginX + 3, y + 5.2);
  doc.text(`Total Face Value: Rs ${totalFaceValue.toLocaleString()}/-`, pageWidth - marginX - 3, y + 5.2, {
    align: 'right',
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawFooter(doc, pageWidth, pageHeight, marginX, p, totalPages);
  }

  doc.save(`${vendor.vendorCode}-issued-stamps-statement.pdf`);
}

export function downloadChallanStatementPdf(
  vendor: VendorProfile,
  challans: ChallanRequest[],
  filterLabel: string,
): void {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 297;
  const pageHeight = 210;
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2; // 273mm
  const generatedAt = formatNowPkt();

  let y = drawHeaderBanner(
    doc,
    pageWidth,
    marginX,
    'CHALLAN 32-A ACCOUNT STATEMENT',
    `${vendor.name}  |  Vendor ID: ${vendor.vendorCode}  |  CNIC: ${vendor.cnic}`,
    generatedAt,
  );

  doc.setFillColor(248, 250, 248);
  doc.setDrawColor(215, 222, 217);
  doc.setLineWidth(0.25);
  doc.rect(marginX, y, contentWidth, 9, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(45, 45, 45);
  doc.text(`Office / Tehsil: ${vendor.officeLocation || '—'}`, marginX + 3, y + 5.7);
  doc.text(`Filter: ${filterLabel || 'All Challans'}`, pageWidth - marginX - 3, y + 5.7, {
    align: 'right',
  });
  y += 12;

  const totalStamps = challans.reduce((s, c) => s + c.qty100 + c.qty200 + c.qty300, 0);
  const approvedList = challans.filter((c) => c.status === 'approved');
  const pendingList = challans.filter((c) => c.status === 'pending');
  const unpaidList = challans.filter((c) => c.status === 'unpaid');
  const approvedAmount = approvedList.reduce((s, c) => s + (Number(c.totalAmount) || 0), 0);
  const totalAmount = challans.reduce((s, c) => s + (Number(c.totalAmount) || 0), 0);

  const summaryCols = [
    { label: 'Total Challans', value: String(challans.length) },
    { label: 'Total Stamps', value: String(totalStamps) },
    { label: 'Approved', value: String(approvedList.length) },
    { label: 'Under Review', value: String(pendingList.length) },
    { label: 'Unpaid', value: String(unpaidList.length) },
    { label: 'Approved Total', value: `Rs ${approvedAmount.toLocaleString()}/-` },
    { label: 'Statement Total', value: `Rs ${totalAmount.toLocaleString()}/-` },
  ];
  const cardW = contentWidth / summaryCols.length;
  summaryCols.forEach((sc, i) => {
    const cx = marginX + i * cardW;
    const isHighlight = i >= summaryCols.length - 2;
    doc.setFillColor(isHighlight ? 238 : 255, isHighlight ? 247 : 255, isHighlight ? 240 : 255);
    doc.setDrawColor(195, 208, 198);
    doc.rect(cx, y, cardW, 13, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(85, 95, 88);
    doc.text(sc.label, cx + cardW / 2, y + 4.8, { align: 'center' });
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.2);
    doc.setTextColor(isHighlight ? 26 : 20, isHighlight ? 122 : 20, isHighlight ? 58 : 20);
    doc.text(sc.value, cx + cardW / 2, y + 10.3, { align: 'center' });
  });
  y += 17;

  // Table columns total = 273mm (NO Unit Rate / NO multiplication formulas)
  const columns: PdfColumn[] = [
    { label: 'Challan No.', width: 35 },
    { label: 'Generated Date', width: 35 },
    { label: 'Stamps Selected', width: 65 },
    { label: 'Qty', width: 16, align: 'center' },
    { label: 'Payable (PKR)', width: 32, align: 'right' },
    { label: 'Payment / Reference', width: 58 },
    { label: 'Status', width: 32, align: 'center' },
  ];

  drawTableHeader(doc, columns, marginX, y, 7.5);
  y += 7.5;

  const bottomLimit = pageHeight - 16;

  challans.forEach((c, rowIdx) => {
    const statusText =
      c.status === 'approved'
        ? 'APPROVED'
        : c.status === 'pending'
        ? 'UNDER REVIEW'
        : c.status === 'unpaid'
        ? 'UNPAID'
        : c.status === 'cancelled'
        ? 'CANCELLED'
        : 'REJECTED';

    const payText =
      c.status === 'unpaid'
        ? 'Awaiting Payment'
        : c.status === 'cancelled'
        ? '—'
        : `${c.paymentMethod || 'Scan to Pay'}${c.transactionId ? `\nRef: ${c.transactionId}` : ''}`;

    const cells = [
      c.id,
      c.createdDisplay || c.createdAt.slice(0, 10),
      formatChallanStampSummary(c),
      String(c.qty100 + c.qty200 + c.qty300),
      `Rs ${c.totalAmount.toLocaleString()}/-`,
      payText,
      statusText,
    ];

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.4);
    const wrapped = cells.map((text, idx) =>
      doc.splitTextToSize(String(text || '—'), columns[idx].width - 3.4) as string[],
    );
    const maxLines = Math.max(1, ...wrapped.map((lines) => Math.min(lines.length, 3)));
    const rowHeight = Math.max(7.6, maxLines * 3.4 + 2.4);

    if (y + rowHeight > bottomLimit) {
      doc.addPage();
      y = drawHeaderBanner(
        doc,
        pageWidth,
        marginX,
        'CHALLAN 32-A ACCOUNT STATEMENT (Continued)',
        `${vendor.name}  |  Vendor ID: ${vendor.vendorCode}`,
        generatedAt,
      );
      drawTableHeader(doc, columns, marginX, y, 7.5);
      y += 7.5;
    }

    if (rowIdx % 2 === 1) {
      doc.setFillColor(249, 250, 249);
      doc.rect(marginX, y, contentWidth, rowHeight, 'F');
    }
    doc.setDrawColor(215, 220, 216);
    doc.setLineWidth(0.18);
    doc.rect(marginX, y, contentWidth, rowHeight, 'S');

    let x = marginX;
    for (let i = 0; i < columns.length; i++) {
      const col = columns[i];
      if (i > 0) doc.line(x, y, x, y + rowHeight);
      const lines = wrapped[i].slice(0, 3);

      if (i === 0 || i === 4) {
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(25, 25, 25);
      } else if (i === 6) {
        doc.setFont('helvetica', 'bold');
        if (c.status === 'approved') doc.setTextColor(26, 122, 58);
        else if (c.status === 'rejected' || c.status === 'cancelled') doc.setTextColor(185, 28, 28);
        else doc.setTextColor(161, 98, 7);
      } else {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(25, 25, 25);
      }

      const textX =
        col.align === 'right'
          ? x + col.width - 2
          : col.align === 'center'
          ? x + col.width / 2
          : x + 1.8;
      doc.text(lines, textX, y + 3.8, { align: col.align || 'left' });
      x += col.width;
    }

    y += rowHeight;
  });

  if (y + 8 > bottomLimit) {
    doc.addPage();
    y = drawHeaderBanner(
      doc,
      pageWidth,
      marginX,
      'CHALLAN 32-A ACCOUNT STATEMENT — TOTALS',
      `${vendor.name}  |  Vendor ID: ${vendor.vendorCode}`,
      generatedAt,
    );
  }
  doc.setFillColor(235, 245, 238);
  doc.setDrawColor(135, 175, 148);
  doc.setLineWidth(0.3);
  doc.rect(marginX, y, contentWidth, 8, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(20, 75, 38);
  doc.text(
    `TOTAL CHALLANS: ${challans.length}  |  TOTAL STAMPS: ${totalStamps}  |  APPROVED TOTAL: Rs ${approvedAmount.toLocaleString()}/-`,
    marginX + 3,
    y + 5.2,
  );
  doc.text(`Statement Total: Rs ${totalAmount.toLocaleString()}/-`, pageWidth - marginX - 3, y + 5.2, {
    align: 'right',
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    drawFooter(doc, pageWidth, pageHeight, marginX, p, totalPages);
  }

  doc.save(`${vendor.vendorCode}-challan-statement.pdf`);
}

function amountToWords(num: number): string {
  const n = Math.floor(Math.max(0, num));
  if (n === 0) return 'Zero Rupees Only';
  const ones = [
    '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
    'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
    'Seventeen', 'Eighteen', 'Nineteen',
  ];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const twoDigits = (x: number): string => {
    if (x < 20) return ones[x];
    const t = Math.floor(x / 10);
    const o = x % 10;
    return o ? `${tens[t]} ${ones[o]}` : tens[t];
  };
  const threeDigits = (x: number): string => {
    const h = Math.floor(x / 100);
    const r = x % 100;
    if (!h) return twoDigits(r);
    if (!r) return `${ones[h]} Hundred`;
    return `${ones[h]} Hundred ${twoDigits(r)}`;
  };
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${twoDigits(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return `${parts.join(' ').trim()} Rupees Only`;
}

export function downloadChallanSlipPdf(
  challan: ChallanRequest,
  config: PortalConfig,
  officeLocation?: string,
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageWidth = 210;
  const marginX = 14;
  const contentWidth = pageWidth - marginX * 2; // 182mm

  // Outer official double border
  doc.setDrawColor(30, 30, 30);
  doc.setLineWidth(0.55);
  doc.rect(marginX - 2, 10, contentWidth + 4, 210);
  doc.setLineWidth(0.2);
  doc.rect(marginX - 0.5, 11.5, contentWidth + 1, 207);

  let y = 18;
  doc.setTextColor(26, 122, 58);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text(
    `${config.portalName} · GOVERNMENT TREASURY E-STAMP DEPOSIT VOUCHER`,
    marginX + 2,
    y,
  );
  y += 6.5;
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(16);
  doc.text('CHALLAN FORM 32-A', marginX + 2, y);
  doc.setFontSize(10.5);
  doc.text(challan.id, pageWidth - marginX - 2, y - 3, { align: 'right' });

  const statusLabel =
    challan.status === 'unpaid'
      ? 'UNPAID'
      : challan.status === 'pending'
      ? 'UNDER REVIEW'
      : challan.status === 'approved'
      ? 'APPROVED'
      : challan.status === 'cancelled'
      ? 'CANCELLED'
      : 'REJECTED';
  doc.setFontSize(8.2);
  doc.setTextColor(26, 122, 58);
  doc.text(statusLabel, pageWidth - marginX - 2, y + 2, { align: 'right' });

  y += 5;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.45);
  doc.line(marginX + 1, y, pageWidth - marginX - 1, y);
  y += 4;

  // Meta bar
  const totalQty = challan.qty100 + challan.qty200 + challan.qty300;
  doc.setFillColor(246, 248, 246);
  doc.setDrawColor(195, 202, 196);
  doc.setLineWidth(0.25);
  doc.rect(marginX + 1, y, contentWidth - 2, 12, 'FD');
  doc.setFontSize(7.4);
  doc.setTextColor(90, 90, 90);
  doc.setFont('helvetica', 'normal');
  doc.text('CHALLAN NO.', marginX + 4, y + 4.3);
  doc.text('DATE', marginX + 52, y + 4.3);
  doc.text('TOTAL STAMPS', marginX + 105, y + 4.3);
  doc.text('TOTAL PAYABLE', pageWidth - marginX - 4, y + 4.3, { align: 'right' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(0, 0, 0);
  doc.text(challan.id, marginX + 4, y + 9.2);
  doc.text(challan.createdDisplay || challan.createdAt.slice(0, 10), marginX + 52, y + 9.2);
  doc.text(`${totalQty} Stamps`, marginX + 105, y + 9.2);
  doc.setTextColor(26, 122, 58);
  doc.text(`Rs ${challan.totalAmount.toLocaleString()}/-`, pageWidth - marginX - 4, y + 9.2, {
    align: 'right',
  });
  y += 17;

  // Section 1: Vendor Details
  doc.setFillColor(26, 122, 58);
  doc.rect(marginX + 1, y, contentWidth - 2, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8.2);
  doc.text('1. VENDOR DETAILS (DEPOSITOR PARTICULARS)', marginX + 4, y + 4.5);
  y += 6.5;
  doc.setDrawColor(160, 160, 160);
  doc.setLineWidth(0.25);
  doc.rect(marginX + 1, y, contentWidth - 2, 21, 'S');
  doc.setTextColor(20, 20, 20);
  doc.setFontSize(8.4);

  doc.setFont('helvetica', 'normal');
  doc.text('Vendor Name :', marginX + 4, y + 5.5);
  doc.setFont('helvetica', 'bold');
  doc.text(challan.vendorName.toUpperCase(), marginX + 35, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.text('Vendor ID :', marginX + 4, y + 11.2);
  doc.setFont('helvetica', 'bold');
  doc.text(challan.vendorCode, marginX + 35, y + 11.2);

  doc.setFont('helvetica', 'normal');
  doc.text('Office / Tehsil :', marginX + 4, y + 16.9);
  doc.setFont('helvetica', 'bold');
  doc.text(officeLocation || '—', marginX + 35, y + 16.9);

  doc.setFont('helvetica', 'normal');
  doc.text('CNIC Number :', marginX + 105, y + 5.5);
  doc.setFont('helvetica', 'bold');
  doc.text(challan.vendorCnic, marginX + 132, y + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.text('Mobile :', marginX + 105, y + 11.2);
  doc.setFont('helvetica', 'bold');
  doc.text(challan.vendorPhone || '—', marginX + 132, y + 11.2);

  y += 26;

  // Section 2: Stamp Details & Payable Amount (clean — NO Unit Rate / NO Face Value breakdown)
  doc.setFillColor(26, 122, 58);
  doc.rect(marginX + 1, y, contentWidth - 2, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('2. STAMP DETAILS & PAYABLE AMOUNT', marginX + 4, y + 4.5);
  y += 6.5;

  const rate100 = challan.rate100 && challan.rate100 > 0 ? challan.rate100 : 50;
  const rate200 = challan.rate200 && challan.rate200 > 0 ? challan.rate200 : 100;
  const rate300 = challan.rate300 && challan.rate300 > 0 ? challan.rate300 : 150;

  const cols = [
    { label: 'Stamp Denomination', width: 92, align: 'left' as const },
    { label: 'Quantity', width: 35, align: 'center' as const },
    { label: 'Payable Amount (PKR)', width: contentWidth - 2 - 127, align: 'right' as const },
  ];
  drawTableHeader(doc, cols, marginX + 1, y, 7);
  y += 7;

  const rows: Array<[string, number, number]> = [
    ['Rs 100/- E-Stamp Paper', challan.qty100, challan.qty100 * rate100],
    ['Rs 200/- E-Stamp Paper', challan.qty200, challan.qty200 * rate200],
    ['Rs 300/- E-Stamp Paper', challan.qty300, challan.qty300 * rate300],
  ];

  rows.forEach(([label, qty, sub]) => {
    doc.setDrawColor(195, 195, 195);
    doc.setLineWidth(0.2);
    doc.rect(marginX + 1, y, contentWidth - 2, 7.5, 'S');
    doc.line(marginX + 1 + 92, y, marginX + 1 + 92, y + 7.5);
    doc.line(marginX + 1 + 127, y, marginX + 1 + 127, y + 7.5);

    doc.setTextColor(20, 20, 20);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(label, marginX + 4, y + 5);
    doc.text(String(qty), marginX + 1 + 92 + 17.5, y + 5, { align: 'center' });
    doc.text(`Rs ${sub.toLocaleString()}/-`, pageWidth - marginX - 4, y + 5, { align: 'right' });
    y += 7.5;
  });

  // Grand total row
  doc.setFillColor(238, 247, 240);
  doc.setDrawColor(135, 175, 148);
  doc.rect(marginX + 1, y, contentWidth - 2, 8.2, 'FD');
  doc.line(marginX + 1 + 92, y, marginX + 1 + 92, y + 8.2);
  doc.line(marginX + 1 + 127, y, marginX + 1 + 127, y + 8.2);
  doc.setTextColor(20, 75, 38);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('Grand Total', marginX + 4, y + 5.4);
  doc.text(`${totalQty}`, marginX + 1 + 92 + 17.5, y + 5.4, { align: 'center' });
  doc.text(`Rs ${challan.totalAmount.toLocaleString()}/-`, pageWidth - marginX - 4, y + 5.4, {
    align: 'right',
  });
  y += 8.2;

  doc.setFillColor(248, 250, 248);
  doc.setDrawColor(195, 195, 195);
  doc.rect(marginX + 1, y, contentWidth - 2, 7.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(60, 60, 60);
  doc.text(`Amount in Words: ${amountToWords(challan.totalAmount)}`, marginX + 4, y + 4.9);
  y += 13;

  // Section 3: Scan to Pay QR Code
  doc.setFillColor(26, 122, 58);
  doc.rect(marginX + 1, y, contentWidth - 2, 6.5, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.text('3. SCAN TO PAY — OFFICIAL CHALLAN DEPOSIT', marginX + 4, y + 4.5);
  y += 6.5;

  const tillId = config.showPaymentTillId ? (config.paymentTillId || '').trim() : '';
  const qrBoxHeight = tillId ? 66 : 56;
  doc.setDrawColor(100, 100, 100);
  doc.rect(marginX + 1, y, contentWidth - 2, qrBoxHeight, 'S');

  const effectiveQr = (challan.paymentQrForAmount || config.paymentQrImage || '').trim();
  if (effectiveQr) {
    try {
      const fmt = effectiveQr.includes('image/jpeg') ? 'JPEG' : 'PNG';
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(26, 122, 58);
      doc.text('SCAN TO PAY', marginX + 26, y + 7, { align: 'center' });
      doc.addImage(effectiveQr, fmt, marginX + 9, y + 9, 34, 34, undefined, 'FAST');
      doc.setTextColor(0, 0, 0);
      doc.setFontSize(8.2);
      doc.text(`Rs ${challan.totalAmount.toLocaleString()}/-`, marginX + 26, y + 48, {
        align: 'center',
      });
    } catch {
      // ignore invalid image
    }
  } else {
    doc.setDrawColor(170, 170, 170);
    doc.rect(marginX + 9, y + 10, 34, 34, 'S');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    doc.text('Scan to Pay QR', marginX + 26, y + 28, { align: 'center' });
  }

  if (tillId) {
    doc.setTextColor(120, 53, 15);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.text("If QR won't work, Till ID:", marginX + 26, y + 54, { align: 'center' });
    doc.setTextColor(0, 0, 0);
    doc.setFont('courier', 'bold');
    doc.setFontSize(7.8);
    doc.text(tillId, marginX + 26, y + 58.5, { align: 'center' });
    doc.setTextColor(100, 100, 100);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.2);
    doc.text('Send exact amount.', marginX + 26, y + 62.5, { align: 'center' });
  }

  const instX = marginX + 52;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.8);
  doc.setTextColor(0, 0, 0);
  doc.text('Official Payment Procedure', instX, y + 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.2);
  doc.setTextColor(50, 50, 50);
  const procLines = [
    '1. Scan the QR code using any banking or mobile wallet app.',
    `2. Pay the exact amount of Rs ${challan.totalAmount.toLocaleString()}/-.`,
    '3. Save the receipt/screenshot and use "Upload Your Payment Slip for Proof" (proof only; up to 2 days).',
    ...(tillId
      ? [`4. If QR won't work, pay via Till ID ${tillId} with the exact amount.`]
      : []),
  ];
  doc.text(procLines, instX, y + 18);

  if (
    config.showAccountDetails &&
    config.paymentMode !== 'card' &&
    (config.bankName || config.accountTitle || config.accountNumber || config.iban)
  ) {
    let ay = y + 34;
    doc.setFontSize(7.8);
    if (config.bankName) {
      doc.text(`Bank / Service: ${config.bankName}`, instX, ay);
      ay += 4.2;
    }
    if (config.accountTitle) {
      doc.text(`Account Title: ${config.accountTitle}`, instX, ay);
      ay += 4.2;
    }
    if (config.accountNumber) {
      doc.text(`Account No.: ${config.accountNumber}`, instX, ay);
      ay += 4.2;
    }
    if (config.iban) {
      doc.text(`IBAN / Raast: ${config.iban}`, instX, ay);
    }
  }

  y += qrBoxHeight + 10;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(95, 95, 95);
  doc.text(
    `Generated under ${config.portalName} · Helpline: ${config.helpline}`,
    marginX + 2,
    y + 10,
  );
  doc.setDrawColor(80, 80, 80);
  doc.line(pageWidth - marginX - 50, y + 6, pageWidth - marginX - 2, y + 6);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(20, 20, 20);
  doc.text('Depositor / Vendor Signature', pageWidth - marginX - 2, y + 10, { align: 'right' });

  doc.save(`${challan.id}-challan-32A.pdf`);
}
