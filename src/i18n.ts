import { Language } from './types';

export const COPY: Record<
  Language,
  {
    portalHeading: string;
    home: string;
    verifyTileTitle: string;
    verifyTileDesc: string;
    issueTileTitle: string;
    issueTileDesc: string;
    challanTileTitle: string;
    challanTileDesc: string;
    reprintChallanTitle: string;
    reprintChallanDesc: string;
    reportsTileTitle: string;
    reportsTileDesc: string;
    profileTileTitle: string;
    profileTileDesc: string;
    backToHome: string;
    printPdfBtn: string;
    copyLinkBtn: string;
    copied: string;
    validBadge: string;
    cancelledBadge: string;
    notFoundTitle: string;
    notFoundDesc: string;
    loading: string;
    noData: string;
  }
> = {
  en: {
    portalHeading: 'Stamp Vendor Management Portal',
    home: 'Home',
    verifyTileTitle: 'Verify/Re-print Issued E-Stamp',
    verifyTileDesc: 'Verify or Re-print existing Issued E-Stamp',
    issueTileTitle: 'Generate E-Stamp',
    issueTileDesc: 'Generate Rs 100, 200 & 300 E-Stamps with QR verification',
    challanTileTitle: 'Generate Challan 32-A',
    challanTileDesc: 'Generate Challan Form 32-A for Rs 100, 200 & 300 E-Stamps',
    reprintChallanTitle: 'Track & Re-print Challan 32-A',
    reprintChallanDesc: 'Check review status or Re-print Challan Form 32-A',
    reportsTileTitle: 'Reports & Issued Register',
    reportsTileDesc: 'Search and download issued e-Stamps',
    profileTileTitle: 'Vendor Profile & Password',
    profileTileDesc: 'Update Phone Number, Office Location, or Change Password',
    backToHome: 'Back to Home',
    printPdfBtn: 'Print A4',
    copyLinkBtn: 'Copy Verification Link',
    copied: 'Link Copied',
    validBadge: 'Verified Authentic E-Stamp',
    cancelledBadge: 'Cancelled / Void E-Stamp',
    notFoundTitle: 'No E-Stamp Record Found',
    notFoundDesc: 'This Stamp Serial ID does not exist in our online registry.',
    loading: 'Loading...',
    noData: 'No records found yet.',
  },
  ur: {
    portalHeading: 'اسٹامپ وینڈر مینجمنٹ پورٹل',
    home: 'ہوم',
    verifyTileTitle: 'اسٹامپ کی تصدیق / دوبارہ پرنٹ',
    verifyTileDesc: 'جاری شدہ اسٹامپ کی آن لائن تصدیق یا پرنٹ کریں',
    issueTileTitle: 'نیا ای-اسٹامپ جاری کریں',
    issueTileDesc: '100، 200 اور 300 روپے کے ای-اسٹامپ شہری کو جاری کریں',
    challanTileTitle: 'چالان 32-A بنائیں',
    challanTileDesc: '100، 200 اور 300 والے اسٹامپ خریدنے کے لیے چالان بنائیں',
    reprintChallanTitle: 'چالان ٹریک / ری پرنٹ کریں',
    reprintChallanDesc: 'چالان کی منظوری (2 دن) چیک کریں یا رسید پرنٹ کریں',
    reportsTileTitle: 'اسٹاک اور رپورٹس دیکھیں',
    reportsTileDesc: 'بقایا اسٹامپ اسٹاک اور جاری شدہ اسٹامپ کی رپورٹ دیکھیں',
    profileTileTitle: 'وینڈر پروفائل اور پاسورڈ',
    profileTileDesc: 'فون نمبر، دفتر کا پتہ یا پاسورڈ تبدیل کریں',
    backToHome: 'واپس ہوم پر جائیں',
    printPdfBtn: 'پرنٹ / PDF محفوظ کریں',
    copyLinkBtn: 'تصدیقی لنک کاپی کریں',
    copied: 'لنک کاپی ہوگیا',
    validBadge: 'تصدیق شدہ اصلی ای-اسٹامپ',
    cancelledBadge: 'منسوخ شدہ ای-اسٹامپ',
    notFoundTitle: 'اسٹامپ کا ریکارڈ نہیں ملا',
    notFoundDesc: 'یہ اسٹامپ نمبر آن لائن ڈیٹا بیس میں موجود نہیں ہے۔',
    loading: 'لوڈ ہو رہا ہے...',
    noData: 'کوئی ریکارڈ موجود نہیں ہے۔',
  },
};
