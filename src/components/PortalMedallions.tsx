import iconChallanCreate from '../assets/images/icon_challan_create_1798584171636.jpg';
import iconChallanTrack from '../assets/images/icon_challan_track_1798584171294.jpg';
import iconIssueStamp from '../assets/images/icon_issue_stamp_1798584172243.jpg';
import iconReportsRs from '../assets/images/icon_reports_rs_1798584187822.jpg';
import iconVerify from '../assets/images/icon_verify_1798584172842.jpg';
import iconProfile from '../assets/images/icon_profile_1798584172784.jpg';
import iconHighValueRs from '../assets/images/icon_high_value_rs_1798584188049.jpg';
import iconAdminChallans from '../assets/images/icon_admin_challans_1798584188917.jpg';
import iconAdminVendors from '../assets/images/icon_admin_vendors_1798584188537.jpg';
import iconAdminStamps from '../assets/images/icon_admin_stamps_v2_1798584208001.jpg';
import iconAdminHv from '../assets/images/icon_admin_hv_1798584190604.jpg';
import iconAdminSettings from '../assets/images/icon_admin_settings_1798584190972.jpg';
import iconAdminEmail from '../assets/images/icon_admin_email_1798584192203.jpg';
import iconAdminTemplates from '../assets/images/icon_admin_templates_1798584207585.jpg';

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

const MEDALLION_ASSETS: Record<MedallionVariant, { src: string; scale: string; alt: string }> = {
  'challan-create': {
    src: iconChallanCreate,
    scale: 'scale-[1.15]',
    alt: 'Challan Form 32-A',
  },
  'challan-track': {
    src: iconChallanTrack,
    scale: 'scale-[1.15]',
    alt: 'Track and Re-print Challan',
  },
  'issue-stamp': {
    src: iconIssueStamp,
    scale: 'scale-[1.17]',
    alt: 'Generate E-Stamp',
  },
  reports: {
    src: iconReportsRs,
    scale: 'scale-[1.19]',
    alt: 'Reports and Issued Register',
  },
  verify: {
    src: iconVerify,
    scale: 'scale-[1.17]',
    alt: 'Verify and Re-print E-Stamp',
  },
  profile: {
    src: iconProfile,
    scale: 'scale-[1.21]',
    alt: 'Profile and Password',
  },
  'high-value': {
    src: iconHighValueRs,
    scale: 'scale-[1.19]',
    alt: 'High-Value Stamps',
  },
  'admin-challans': {
    src: iconAdminChallans,
    scale: 'scale-[1.15]',
    alt: 'Challan Approvals',
  },
  'admin-vendors': {
    src: iconAdminVendors,
    scale: 'scale-[1.18]',
    alt: 'Manage Vendors',
  },
  'admin-stamps': {
    src: iconAdminStamps,
    scale: 'scale-[1.17]',
    alt: 'All Issued E-Stamps',
  },
  'admin-hv': {
    src: iconAdminHv,
    scale: 'scale-[1.17]',
    alt: 'High-Value Challans',
  },
  'admin-settings': {
    src: iconAdminSettings,
    scale: 'scale-[1.16]',
    alt: 'Portal Settings',
  },
  'admin-email': {
    src: iconAdminEmail,
    scale: 'scale-[1.17]',
    alt: 'Email Rotation and Logs',
  },
  'admin-templates': {
    src: iconAdminTemplates,
    scale: 'scale-[1.17]',
    alt: 'Template Layout Editor',
  },
};

interface PortalMedallionProps {
  variant: MedallionVariant;
  size?: 'lg' | 'md';
  showCursor?: boolean;
}

export function PortalMedallion({
  variant,
  size = 'lg',
  showCursor = false,
}: PortalMedallionProps) {
  const asset = MEDALLION_ASSETS[variant];
  const dim =
    size === 'lg'
      ? 'w-full max-w-[164px] sm:max-w-[192px] lg:max-w-[216px] aspect-square'
      : 'w-[108px] h-[108px] sm:w-[126px] sm:h-[126px]';

  return (
    <div
      className={`relative ${dim} shrink-0 transition-transform duration-200 ease-out group-hover:-translate-y-1 group-active:scale-[0.96]`}
    >
      <div className="w-full h-full rounded-full overflow-hidden bg-white border-[2px] border-white shadow-[0_3px_10px_rgba(15,35,24,0.16)] transition-all duration-200 ease-out group-hover:ring-2 group-hover:ring-[#24854f]/35 group-hover:shadow-[0_8px_20px_rgba(24,97,56,0.22)]">
        <div className="w-full h-full transition-transform duration-200 ease-out group-hover:scale-[1.04]">
          <img
            src={asset.src}
            alt={asset.alt}
            draggable={false}
            className={`w-full h-full object-cover object-center select-none pointer-events-none ${asset.scale}`}
          />
        </div>
      </div>

      {showCursor && (
        <span
          className="absolute right-[4%] bottom-[4%] w-[30px] h-[30px] sm:w-[34px] sm:h-[34px] rounded-full bg-[#f5b41e] border-2 border-white shadow-[0_2px_6px_rgba(0,0,0,0.22)] flex items-center justify-center transition-transform duration-200 group-hover:scale-110"
          aria-hidden="true"
        >
          <span className="w-[18px] h-[18px] sm:w-[21px] sm:h-[21px] rounded-full border border-white/85 flex items-center justify-center bg-[#eab308]">
            <svg viewBox="0 0 16 16" className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-[#186138] fill-current">
              <path d="M3.2 2.2l9.8 5.2-4.2 1.2-1.4 4.2z" />
            </svg>
          </span>
        </span>
      )}
    </div>
  );
}
