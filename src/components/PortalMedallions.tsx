import React, { useId } from 'react';

export type MedallionVariant =
  | 'challan-create'
  | 'challan-track'
  | 'issue-stamp'
  | 'reports'
  | 'verify'
  | 'profile'
  | 'high-value'
  | 'admin-challans'
  | 'admin-vendors'
  | 'admin-stamps'
  | 'admin-hv'
  | 'admin-settings'
  | 'admin-email'
  | 'admin-templates';

interface PortalMedallionProps {
  variant: MedallionVariant;
  size?: 'lg' | 'md';
  showCursor?: boolean;
}

const VARIANT_BG: Record<MedallionVariant, string> = {
  'challan-create': '#15803d',
  'challan-track': '#0f4c5c',
  'issue-stamp': '#1e3a5f',
  reports: '#b47b14',
  verify: '#1d5b8c',
  profile: '#7c2046',
  'high-value': '#14532d',
  'admin-challans': '#157347',
  'admin-vendors': '#831843',
  'admin-stamps': '#1d4e89',
  'admin-hv': '#45246b',
  'admin-settings': '#334155',
  'admin-email': '#c2540d',
  'admin-templates': '#3730a3',
};

const VARIANT_SHADOW: Record<MedallionVariant, string> = {
  'challan-create': '#0d5428',
  'challan-track': '#082f39',
  'issue-stamp': '#11233b',
  reports: '#7a5108',
  verify: '#113a5c',
  profile: '#4f122b',
  'high-value': '#0a331a',
  'admin-challans': '#0b4a2d',
  'admin-vendors': '#520e29',
  'admin-stamps': '#103057',
  'admin-hv': '#281342',
  'admin-settings': '#1e293b',
  'admin-email': '#7d3406',
  'admin-templates': '#221d6b',
};

function renderScene(variant: MedallionVariant, shadow: string) {
  switch (variant) {
    case 'challan-create':
      return (
        <>
          <polygon points="30,22 72,22 108,58 108,108 58,108 30,80" fill={shadow} opacity="0.55" />
          {/* Back sheet */}
          <rect x="27" y="23" width="44" height="54" rx="3" fill="#d1fae5" opacity="0.85" />
          {/* Main Challan 32-A form */}
          <rect x="31" y="18" width="42" height="58" rx="3" fill="#ffffff" />
          <rect x="31" y="18" width="42" height="10" rx="2" fill="#22c55e" />
          <rect x="36" y="21.5" width="20" height="3" rx="1.5" fill="#ffffff" />
          <rect x="61" y="21.5" width="7" height="3" rx="1" fill="#dcfce7" />
          {/* Grid lines */}
          <rect x="36" y="33" width="32" height="3" rx="1" fill="#cbd5e1" />
          <rect x="36" y="39" width="15" height="9" rx="1" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="53" y="39" width="15" height="9" rx="1" fill="#f1f5f9" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="36" y="52" width="32" height="2.5" rx="1" fill="#94a3b8" />
          <rect x="36" y="57" width="24" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="36" y="63" width="32" height="7" rx="1.5" fill="#dcfce7" />
          <rect x="40" y="65.5" width="16" height="2" rx="1" fill="#15803d" />
          {/* Official side stamp accent */}
          <circle cx="65" cy="66.5" r="2.2" fill="#15803d" />
        </>
      );

    case 'challan-track':
      return (
        <>
          <polygon points="24,26 74,26 108,60 108,108 52,108 24,80" fill={shadow} opacity="0.58" />
          {/* Printer / Tracker base */}
          <rect x="24" y="42" width="52" height="26" rx="5" fill="#e2e8f0" />
          <rect x="24" y="42" width="52" height="10" rx="4" fill="#cbd5e1" />
          <circle cx="67" cy="47" r="2.2" fill="#10b981" />
          <circle cx="60" cy="47" r="2.2" fill="#f59e0b" />
          {/* Top paper feeding in */}
          <rect x="32" y="21" width="36" height="24" rx="2" fill="#ffffff" />
          <rect x="36" y="26" width="18" height="2.5" rx="1" fill="#0f4c5c" />
          <rect x="36" y="31" width="28" height="2" rx="1" fill="#94a3b8" />
          <rect x="36" y="36" width="22" height="2" rx="1" fill="#cbd5e1" />
          {/* Output receipt slip */}
          <rect x="32" y="54" width="36" height="24" rx="2" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1" />
          <rect x="36" y="59" width="28" height="2.5" rx="1" fill="#0f4c5c" />
          <rect x="36" y="64" width="20" height="2" rx="1" fill="#94a3b8" />
          <rect x="36" y="69" width="26" height="4" rx="1" fill="#ccfbf1" />
          <circle cx="59" cy="71" r="1.5" fill="#0f766e" />
        </>
      );

    case 'issue-stamp':
      return (
        <>
          <polygon points="28,18 72,18 108,54 108,108 50,108 22,80" fill={shadow} opacity="0.58" />
          {/* Stamp Paper */}
          <rect x="30" y="17" width="44" height="58" rx="3" fill="#ffffff" />
          <rect x="30" y="17" width="44" height="16" rx="2" fill="#e0f2fe" />
          {/* Crest dot */}
          <circle cx="40" cy="25" r="4.5" fill="#15803d" />
          <rect x="48" y="22" width="20" height="2.5" rx="1" fill="#1e3a5f" />
          <rect x="48" y="26.5" width="14" height="2" rx="1" fill="#64748b" />
          {/* Mini QR code */}
          <rect x="35" y="38" width="14" height="14" rx="1" fill="#0f172a" />
          <rect x="37" y="40" width="4" height="4" fill="#ffffff" />
          <rect x="43" y="40" width="4" height="4" fill="#ffffff" />
          <rect x="37" y="46" width="4" height="4" fill="#ffffff" />
          <rect x="44" y="47" width="2" height="2" fill="#ffffff" />
          {/* Stamp text lines */}
          <rect x="53" y="39" width="16" height="2.5" rx="1" fill="#94a3b8" />
          <rect x="53" y="44" width="13" height="2" rx="1" fill="#cbd5e1" />
          <rect x="53" y="49" width="16" height="2" rx="1" fill="#cbd5e1" />
          {/* Amber Folder overlapping bottom-left */}
          <path d="M20 53 h14 l4 4 h20 a3 3 0 0 1 3 3 v16 a3 3 0 0 1 -3 3 h-38 a3 3 0 0 1 -3 -3 v-20 a3 3 0 0 1 3 -3 z" fill="#f59e0b" />
          <path d="M20 59 h38 a3 3 0 0 1 3 3 v14 a3 3 0 0 1 -3 3 h-38 a3 3 0 0 1 -3 -3 v-14 a3 3 0 0 1 3 -3 z" fill="#fbbf24" />
          {/* Download arrow */}
          <rect x="37" y="63" width="4" height="7" rx="1" fill="#1e3a5f" />
          <polygon points="33,68 45,68 39,74.5" fill="#1e3a5f" />
        </>
      );

    case 'reports':
      return (
        <>
          <polygon points="24,22 72,22 108,58 108,108 50,108 24,82" fill={shadow} opacity="0.52" />
          {/* Ledger Sheet */}
          <rect x="26" y="20" width="42" height="56" rx="3" fill="#ffffff" />
          <rect x="26" y="20" width="42" height="10" rx="2" fill="#15803d" />
          <rect x="31" y="23.5" width="22" height="3" rx="1.5" fill="#dcfce7" />
          {/* Report bars */}
          <rect x="31" y="36" width="18" height="2.5" rx="1" fill="#64748b" />
          <rect x="52" y="36" width="11" height="2.5" rx="1" fill="#22c55e" />
          <rect x="31" y="43" width="22" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="56" y="43" width="7" height="2.5" rx="1" fill="#f59e0b" />
          <rect x="31" y="50" width="16" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="50" y="50" width="13" height="2.5" rx="1" fill="#22c55e" />
          {/* Mini chart */}
          <rect x="31" y="64" width="7" height="7" rx="1" fill="#93c5fd" />
          <rect x="41" y="59" width="7" height="12" rx="1" fill="#3b82f6" />
          <rect x="51" y="55" width="7" height="16" rx="1" fill="#15803d" />
          {/* Gold coin stack */}
          <ellipse cx="66" cy="70" rx="10" ry="3.6" fill="#d97706" />
          <rect x="56" y="65" width="20" height="5" fill="#f59e0b" />
          <ellipse cx="66" cy="65" rx="10" ry="3.6" fill="#fcd34d" />
          <rect x="56" y="60" width="20" height="5" fill="#f59e0b" />
          <ellipse cx="66" cy="60" rx="10" ry="3.6" fill="#fde68a" />
          <text x="66" y="61.5" fontSize="5.2" fontWeight="800" textAnchor="middle" fill="#92400e">
            Rs
          </text>
        </>
      );

    case 'verify':
      return (
        <>
          <polygon points="20,25 80,25 108,53 108,108 50,108 20,78" fill={shadow} opacity="0.55" />
          {/* Desktop Monitor Stand */}
          <rect x="44" y="64" width="12" height="9" fill="#cbd5e1" />
          <rect x="35" y="72" width="30" height="4" rx="2" fill="#e2e8f0" />
          {/* Monitor Frame */}
          <rect x="19" y="25" width="62" height="42" rx="4" fill="#0f172a" />
          <rect x="23" y="29" width="54" height="31" rx="2" fill="#ffffff" />
          {/* Browser bar */}
          <rect x="23" y="29" width="54" height="6" fill="#e2e8f0" />
          <circle cx="27" cy="32" r="1.3" fill="#ef4444" />
          <circle cx="31.5" cy="32" r="1.3" fill="#f59e0b" />
          <circle cx="36" cy="32" r="1.3" fill="#22c55e" />
          {/* Document lines inside screen */}
          <rect x="28" y="40" width="24" height="3" rx="1" fill="#1d5b8c" />
          <rect x="28" y="46" width="20" height="2" rx="1" fill="#94a3b8" />
          <rect x="28" y="51" width="26" height="2" rx="1" fill="#cbd5e1" />
          <rect x="28" y="55" width="16" height="2" rx="1" fill="#cbd5e1" />
          {/* Green Verified Check badge */}
          <circle cx="64" cy="47" r="8.5" fill="#16a34a" />
          <path d="M59.5 47.2 l3.2 3.2 l6 -6.2" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'profile':
      return (
        <>
          <polygon points="22,26 78,26 108,56 108,108 50,108 22,80" fill={shadow} opacity="0.55" />
          {/* Background secondary sheet */}
          <rect x="33" y="18" width="38" height="48" rx="3" fill="#f1f5f9" opacity="0.9" />
          <rect x="38" y="24" width="24" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="38" y="29" width="18" height="2.5" rx="1" fill="#cbd5e1" />
          {/* Vendor ID Card */}
          <rect x="20" y="34" width="58" height="38" rx="4" fill="#86efac" />
          <rect x="20" y="34" width="58" height="10" rx="3" fill="#15803d" />
          <rect x="25" y="37.5" width="26" height="3" rx="1.5" fill="#dcfce7" />
          <circle cx="71" cy="39" r="2.2" fill="#facc15" />
          {/* Avatar box */}
          <rect x="25" y="48" width="17" height="19" rx="2.5" fill="#dcfce7" />
          <circle cx="33.5" cy="54.5" r="4" fill="#15803d" />
          <path d="M27.5 65 c0 -4 12 -4 12 0 z" fill="#15803d" />
          {/* Card details */}
          <rect x="46" y="49" width="26" height="3" rx="1" fill="#14532d" />
          <rect x="46" y="55" width="22" height="2.5" rx="1" fill="#166534" opacity="0.7" />
          <rect x="46" y="61" width="18" height="3" rx="1" fill="#ffffff" />
        </>
      );

    case 'high-value':
      return (
        <>
          <polygon points="22,26 76,26 108,58 108,108 50,108 22,80" fill={shadow} opacity="0.58" />
          {/* High-Value Certificate */}
          <rect x="21" y="24" width="56" height="38" rx="3" fill="#ffffff" />
          <rect x="25" y="28" width="48" height="30" rx="2" fill="#ecfdf5" stroke="#15803d" strokeWidth="1.5" />
          <circle cx="49" cy="43" r="10" fill="#dcfce7" stroke="#15803d" strokeWidth="1.2" />
          <text x="49" y="46" fontSize="9.5" fontWeight="800" textAnchor="middle" fill="#14532d">
            500+
          </text>
          {/* Side ribbons */}
          <rect x="29" y="34" width="8" height="2" rx="1" fill="#15803d" opacity="0.5" />
          <rect x="61" y="34" width="8" height="2" rx="1" fill="#15803d" opacity="0.5" />
          {/* Coin stack bottom-left */}
          <ellipse cx="33" cy="69" rx="10" ry="3.8" fill="#b45309" />
          <rect x="23" y="63" width="20" height="6" fill="#d97706" />
          <ellipse cx="33" cy="63" rx="10" ry="3.8" fill="#fbbf24" />
          <rect x="23" y="57" width="20" height="6" fill="#f59e0b" />
          <ellipse cx="33" cy="57" rx="10" ry="3.8" fill="#fde68a" />
          <text x="33" y="58.6" fontSize="5.2" fontWeight="800" textAnchor="middle" fill="#78350f">
            PKR
          </text>
          {/* Ribbon seal bottom-right */}
          <circle cx="67" cy="61" r="7.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.5" />
          <path d="M63.8 61.2 l2.2 2.2 l4.2 -4.2" fill="none" stroke="#78350f" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'admin-challans':
      return (
        <>
          <polygon points="24,22 72,22 108,58 108,108 50,108 24,82" fill={shadow} opacity="0.56" />
          {/* Slip paper */}
          <rect x="24" y="19" width="46" height="58" rx="3" fill="#ffffff" />
          <rect x="24" y="19" width="46" height="11" rx="2" fill="#0f766e" />
          <rect x="29" y="23" width="24" height="3" rx="1.5" fill="#ccfbf1" />
          <rect x="29" y="36" width="36" height="3" rx="1" fill="#cbd5e1" />
          <rect x="29" y="42" width="28" height="2.5" rx="1" fill="#94a3b8" />
          <rect x="29" y="48" width="34" height="2.5" rx="1" fill="#cbd5e1" />
          <rect x="29" y="55" width="26" height="9" rx="2" fill="#dcfce7" />
          <text x="42" y="61.5" fontSize="5.8" fontWeight="800" textAnchor="middle" fill="#166534">
            PAID
          </text>
          {/* Approval badge */}
          <circle cx="66" cy="59" r="10.5" fill="#22c55e" stroke="#ffffff" strokeWidth="2" />
          <path d="M61.2 59.2 l3.2 3.2 l6.4 -6.4" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'admin-vendors':
      return (
        <>
          <polygon points="22,26 76,26 108,58 108,108 50,108 22,80" fill={shadow} opacity="0.58" />
          {/* Back ID card */}
          <rect x="30" y="22" width="48" height="32" rx="3.5" fill="#fecdd3" />
          <rect x="30" y="22" width="48" height="8" rx="3" fill="#be123c" />
          {/* Front ID card */}
          <rect x="20" y="36" width="54" height="36" rx="4" fill="#ffffff" />
          <rect x="20" y="36" width="54" height="9" rx="3" fill="#9f1239" />
          <rect x="25" y="39" width="24" height="2.8" rx="1.4" fill="#ffe4e6" />
          <circle cx="33" cy="55" r="5" fill="#fda4af" />
          <path d="M25.5 66 c0 -4.8 15 -4.8 15 0 z" fill="#9f1239" />
          <rect x="44" y="51" width="24" height="3" rx="1" fill="#334155" />
          <rect x="44" y="57" width="19" height="2.5" rx="1" fill="#94a3b8" />
          <rect x="44" y="63" width="14" height="2.5" rx="1" fill="#16a34a" />
          {/* Small shield badge */}
          <circle cx="71" cy="64" r="8" fill="#16a34a" stroke="#ffffff" strokeWidth="1.8" />
          <path d="M67.8 64 l2.2 2.2 l4.2 -4.2" fill="none" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );

    case 'admin-stamps':
      return (
        <>
          <polygon points="24,20 74,20 108,54 108,108 48,108 24,84" fill={shadow} opacity="0.58" />
          {/* Back sheet */}
          <rect x="36" y="18" width="38" height="48" rx="2.5" fill="#dbeafe" />
          {/* Front Stamp Register Sheet */}
          <rect x="24" y="24" width="44" height="54" rx="3" fill="#ffffff" />
          <rect x="24" y="24" width="44" height="10" rx="2" fill="#2563eb" />
          <rect x="29" y="27.5" width="24" height="3" rx="1.5" fill="#dbeafe" />
          {/* Rows */}
          <rect x="29" y="39" width="12" height="12" rx="1" fill="#0f172a" />
          <rect x="31" y="41" width="3.5" height="3.5" fill="#ffffff" />
          <rect x="35.5" y="41" width="3.5" height="3.5" fill="#ffffff" />
          <rect x="31" y="45.5" width="3.5" height="3.5" fill="#ffffff" />
          <rect x="45" y="40" width="18" height="2.5" rx="1" fill="#334155" />
          <rect x="45" y="45" width="14" height="2" rx="1" fill="#94a3b8" />
          <rect x="29" y="56" width="34" height="3" rx="1" fill="#e2e8f0" />
          <rect x="29" y="62" width="34" height="3" rx="1" fill="#dbeafe" />
          <rect x="29" y="68" width="22" height="3" rx="1" fill="#e2e8f0" />
          {/* Gold seal */}
          <circle cx="65" cy="64" r="8.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="1.8" />
          <circle cx="65" cy="64" r="4.5" fill="#fef3c7" />
        </>
      );

    case 'admin-hv':
      return (
        <>
          <polygon points="22,26 76,26 108,58 108,108 50,108 22,80" fill={shadow} opacity="0.6" />
          {/* Open Wallet */}
          <rect x="20" y="25" width="46" height="36" rx="4" fill="#f59e0b" stroke="#fef3c7" strokeWidth="1.5" strokeDasharray="3 2" />
          <rect x="30" y="34" width="46" height="36" rx="4" fill="#10b981" />
          <rect x="46" y="44" width="30" height="14" rx="3" fill="#047857" />
          <circle cx="56" cy="51" r="3" fill="#fde68a" />
          {/* Gold coin stack */}
          <ellipse cx="32" cy="71" rx="10" ry="3.6" fill="#b45309" />
          <rect x="22" y="65" width="20" height="6" fill="#d97706" />
          <ellipse cx="32" cy="65" rx="10" ry="3.6" fill="#fbbf24" />
          <rect x="22" y="59" width="20" height="6" fill="#f59e0b" />
          <ellipse cx="32" cy="59" rx="10" ry="3.6" fill="#fde68a" />
          <text x="32" y="60.5" fontSize="5.2" fontWeight="800" textAnchor="middle" fill="#78350f">
            Rs
          </text>
        </>
      );

    case 'admin-settings':
      return (
        <>
          <polygon points="24,24 76,24 108,56 108,108 48,108 24,84" fill={shadow} opacity="0.6" />
          {/* Control Panel Card */}
          <rect x="22" y="24" width="54" height="50" rx="5" fill="#ffffff" />
          <rect x="22" y="24" width="54" height="10" rx="4" fill="#0f172a" />
          <circle cx="29" cy="29" r="1.8" fill="#22c55e" />
          <circle cx="35" cy="29" r="1.8" fill="#f59e0b" />
          {/* Sliders */}
          <rect x="29" y="42" width="40" height="3.5" rx="1.7" fill="#e2e8f0" />
          <rect x="29" y="42" width="24" height="3.5" rx="1.7" fill="#16a34a" />
          <circle cx="53" cy="43.7" r="4.2" fill="#ffffff" stroke="#16a34a" strokeWidth="2" />
          <rect x="29" y="53" width="40" height="3.5" rx="1.7" fill="#e2e8f0" />
          <rect x="29" y="53" width="14" height="3.5" rx="1.7" fill="#3b82f6" />
          <circle cx="43" cy="54.7" r="4.2" fill="#ffffff" stroke="#3b82f6" strokeWidth="2" />
          <rect x="29" y="64" width="40" height="3.5" rx="1.7" fill="#e2e8f0" />
          <rect x="29" y="64" width="30" height="3.5" rx="1.7" fill="#f59e0b" />
          <circle cx="59" cy="65.7" r="4.2" fill="#ffffff" stroke="#f59e0b" strokeWidth="2" />
        </>
      );

    case 'admin-email':
      return (
        <>
          <polygon points="20,30 78,30 108,60 108,108 50,108 20,78" fill={shadow} opacity="0.56" />
          {/* OTP slip peeking out */}
          <rect x="29" y="19" width="42" height="34" rx="2.5" fill="#fef3c7" />
          <rect x="35" y="25" width="30" height="4" rx="1" fill="#d97706" />
          <rect x="39" y="32" width="22" height="2.5" rx="1" fill="#b45309" opacity="0.6" />
          {/* Envelope body */}
          <rect x="20" y="34" width="60" height="38" rx="4" fill="#ffffff" />
          <polygon points="20,38 50,56 80,38 80,72 20,72" fill="#f8fafc" />
          <path d="M22 36 L50 55 L78 36" fill="none" stroke="#ea580c" strokeWidth="2.8" strokeLinejoin="round" />
          <circle cx="71" cy="36" r="8" fill="#16a34a" stroke="#ffffff" strokeWidth="1.8" />
          <text x="71" y="38.5" fontSize="6.5" fontWeight="800" textAnchor="middle" fill="#ffffff">
            @
          </text>
        </>
      );

    case 'admin-templates':
      return (
        <>
          <polygon points="24,20 76,20 108,52 108,108 48,108 24,84" fill={shadow} opacity="0.58" />
          {/* Canvas Sheet */}
          <rect x="24" y="19" width="52" height="56" rx="3" fill="#ffffff" />
          <rect x="24" y="19" width="52" height="10" rx="2" fill="#4f46e5" />
          <circle cx="30" cy="24" r="1.8" fill="#a5b4fc" />
          <circle cx="36" cy="24" r="1.8" fill="#fde68a" />
          {/* Draggable layout blocks */}
          <rect x="29" y="34" width="20" height="16" rx="2" fill="#e0e7ff" stroke="#6366f1" strokeWidth="1.2" strokeDasharray="2 1.5" />
          <rect x="53" y="34" width="18" height="7" rx="1.5" fill="#dcfce7" />
          <rect x="53" y="44" width="18" height="6" rx="1.5" fill="#fef3c7" />
          <rect x="29" y="55" width="42" height="3.5" rx="1" fill="#cbd5e1" />
          <rect x="29" y="62" width="32" height="3.5" rx="1" fill="#e2e8f0" />
          {/* Color swatches bar */}
          <circle cx="58" cy="69" r="3.5" fill="#16a34a" />
          <circle cx="66" cy="69" r="3.5" fill="#f59e0b" />
          <circle cx="74" cy="69" r="3.5" fill="#e11d48" />
        </>
      );
  }
}

export function PortalMedallion({
  variant,
  size = 'lg',
  showCursor = true,
}: PortalMedallionProps) {
  const uid = useId().replace(/:/g, '');
  const bg = VARIANT_BG[variant];
  const shadow = VARIANT_SHADOW[variant];
  const dim = size === 'lg' ? 'w-[86px] h-[86px]' : 'w-[70px] h-[70px]';

  return (
    <div className={`relative ${dim} shrink-0 transition-transform duration-150 group-hover:-translate-y-0.5`}>
      <svg
        viewBox="0 0 100 100"
        className="w-full h-full drop-shadow-[0_3px_8px_rgba(15,40,25,0.16)]"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={`med-clip-${uid}`}>
            <circle cx="50" cy="50" r="46" />
          </clipPath>
        </defs>
        {/* Outer subtle crisp ring */}
        <circle cx="50" cy="50" r="48.5" fill="#ffffff" />
        <g clipPath={`url(#med-clip-${uid})`}>
          <circle cx="50" cy="50" r="46" fill={bg} />
          {renderScene(variant, shadow)}
        </g>
      </svg>

      {showCursor && (
        <span
          className={`absolute ${
            size === 'lg' ? '-right-1 -bottom-0.5 w-[28px] h-[28px]' : '-right-1 -bottom-0.5 w-[24px] h-[24px]'
          } rounded-full bg-[#fbbf24] border-2 border-white shadow-[0_2px_6px_rgba(0,0,0,0.2)] flex items-center justify-center transition-transform duration-150 group-hover:scale-110`}
          aria-hidden="true"
        >
          <span
            className={`${
              size === 'lg' ? 'w-[18px] h-[18px]' : 'w-[15px] h-[15px]'
            } rounded-full border border-white/80 flex items-center justify-center bg-[#f59e0b]`}
          >
            <svg viewBox="0 0 16 16" className="w-3 h-3 text-[#14532d] fill-current">
              <path d="M3.2 2.2l9.8 5.2-4.2 1.2-1.4 4.2z" />
            </svg>
          </span>
        </span>
      )}
    </div>
  );
}
