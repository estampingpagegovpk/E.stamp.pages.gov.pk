import heroBannerImg from '../assets/images/portal_hero_banner_1797623109281.jpg';
import stamp100Img from '../assets/images/service_stamp_100_1797623111790.jpg';
import stamp200Img from '../assets/images/service_stamp_200_1797623110281.jpg';
import stamp300Img from '../assets/images/service_stamp_300_1797623109461.jpg';
import { CHALLAN_RATES, PortalConfig } from '../types';

export interface ServiceCatalogItem {
  denom: 100 | 200 | 300;
  code: string;
  title: string;
  shortTitle: string;
  category: string;
  description: string;
  useCases: string[];
  deliveryInfo: string;
  image: string;
  imageAlt: string;
}

export const PORTAL_HERO_IMAGE = heroBannerImg;

export const SERVICE_CATALOG: ServiceCatalogItem[] = [
  {
    denom: 100,
    code: 'SD-100',
    title: 'Rs 100 Low Denomination e-Stamp',
    shortTitle: 'Rs 100 e-Stamp',
    category: 'Authorized e-Stamp Denomination',
    description:
      'Authorized Rs 100 low denomination e-Stamp credited to registered Private Vendor IDs for agreements, memoranda, proxies, and bills of exchange with online QR verification.',
    useCases: [
      'Memorandum of Agreement — 5(ccc)',
      'Bill of Exchange — 13(b)',
      'Proxy & Simple Declarations — 52',
    ],
    deliveryInfo: 'Credited inside registered Private Vendor ID upon Challan 32-A verification',
    image: stamp100Img,
    imageAlt: 'Rs 100 authorized low denomination e-Stamp reference illustration',
  },
  {
    denom: 200,
    code: 'SD-200',
    title: 'Rs 200 Low Denomination e-Stamp',
    shortTitle: 'Rs 200 e-Stamp',
    category: 'Authorized e-Stamp Denomination',
    description:
      'Authorized Rs 200 low denomination e-Stamp credited to registered Private Vendor IDs for rent and lease agreements, undertakings, valuations, and customs or pledge bonds.',
    useCases: [
      'Rent / Lease Agreement — 35',
      'Certificate / Undertaking — 4(b)',
      'Appraisement, Valuation & Bonds — 6 / 8(a) / 26',
    ],
    deliveryInfo: 'Credited inside registered Private Vendor ID upon Challan 32-A verification',
    image: stamp200Img,
    imageAlt: 'Rs 200 authorized low denomination e-Stamp reference illustration',
  },
  {
    denom: 300,
    code: 'SD-300',
    title: 'Rs 300 Low Denomination e-Stamp',
    shortTitle: 'Rs 300 e-Stamp',
    category: 'Authorized e-Stamp Denomination',
    description:
      'Authorized Rs 300 low denomination e-Stamp credited to registered Private Vendor IDs for affidavits, powers of attorney, partnership deeds, trust documents, and transfers.',
    useCases: [
      'Affidavit — 4 & Power of Attorney — 48',
      'Partnership & Trust Deeds — 40(a) / 64',
      'Security Bond & Transfer Instruments — 57(b) / 62(a)',
    ],
    deliveryInfo: 'Credited inside registered Private Vendor ID upon Challan 32-A verification',
    image: stamp300Img,
    imageAlt: 'Rs 300 authorized low denomination e-Stamp reference illustration',
  },
];

export function getServiceUnitPrice(config: PortalConfig, denom: 100 | 200 | 300): number {
  if (denom === 100) return config.rate100 && config.rate100 > 0 ? config.rate100 : CHALLAN_RATES[100];
  if (denom === 200) return config.rate200 && config.rate200 > 0 ? config.rate200 : CHALLAN_RATES[200];
  return config.rate300 && config.rate300 > 0 ? config.rate300 : CHALLAN_RATES[300];
}
