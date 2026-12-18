import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  FileSpreadsheet,
  Lock,
  Mail,
  MapPin,
  Minus,
  Phone,
  Plus,
  Printer,
  RotateCcw,
  Send,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { apiFetch } from '../api';
import {
  CITY_CODES,
  CheckoutOrderReceipt,
  PortalConfig,
} from '../types';
import {
  PORTAL_HERO_IMAGE,
  SERVICE_CATALOG,
  getServiceUnitPrice,
} from '../data/serviceCatalog';

export type PublicRoutePath =
  | '/'
  | '/login'
  | '/services'
  | '/checkout'
  | '/verify'
  | '/contact'
  | '/privacy-policy'
  | '/refund-policy'
  | '/terms';

/* -------------------- Compact Government Info Strip (shown below Sign In on /) -------------------- */

export function HomeQuickInfoStrip({
  config,
  onNavigate,
}: {
  config: PortalConfig;
  onNavigate: (path: PublicRoutePath) => void;
}) {
  return (
    <section className="max-w-[1000px] mx-auto grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
      {/* 1. Authorized Denomination Fee Rates */}
      <div className="bg-white border border-neutral-300 rounded p-4 flex flex-col justify-between gap-3">
        <div className="space-y-2.5">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#1a7a3a] border-b border-neutral-200 pb-2 flex items-center gap-1.5">
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Stamp Fee Schedule (PKR)
          </h2>
          <table className="w-full text-xs">
            <tbody className="divide-y divide-neutral-200">
              {SERVICE_CATALOG.map((item) => (
                <tr key={item.code}>
                  <td className="py-1.5 text-neutral-700 font-medium">{item.shortTitle}</td>
                  <td className="py-1.5 text-right font-mono font-bold text-[#1a7a3a] tabular-nums">
                    PKR {getServiceUnitPrice(config, item.denom).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[11px] text-neutral-500 leading-relaxed">
            Form 32-A Challans are generated strictly inside a signed-in Private Vendor ID so
            credited stock and serial numbers are linked to your account.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/services')}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#1a7a3a] hover:underline cursor-pointer"
        >
          View Full Stamp Schedule
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 2. Public QR Verification */}
      <div className="bg-white border border-neutral-300 rounded p-4 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#1a7a3a] border-b border-neutral-200 pb-2 flex items-center gap-1.5">
            <FileCheck2 className="w-3.5 h-3.5" />
            Public e-Stamp Verification
          </h2>
          <p className="text-xs text-neutral-600 leading-relaxed">
            Citizens, institutions, and offices can verify any issued low denomination e-Stamp
            online using its unique stamp ID, serial number, or printed QR code without signing in.
          </p>
          <p className="text-[11px] text-neutral-500 leading-relaxed">
            Online card fee payments for Challan 32-A are verified automatically once enabled in
            registered Vendor IDs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/verify')}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#1a7a3a] hover:underline cursor-pointer"
        >
          Verify Issued e-Stamp
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 3. Helpdesk & Official Policies */}
      <div className="bg-white border border-neutral-300 rounded p-4 flex flex-col justify-between gap-3">
        <div className="space-y-2">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[#1a7a3a] border-b border-neutral-200 pb-2 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            Support &amp; Portal Policies
          </h2>
          <div className="text-xs text-neutral-700 space-y-1">
            <p className="break-all">
              <strong>Email:</strong>{' '}
              <a href={`mailto:${config.contactEmail}`} className="text-[#1a7a3a] hover:underline">
                {config.contactEmail}
              </a>
            </p>
            <p>
              <strong>Helpline:</strong> {config.helpline}
            </p>
            <p className="text-[11px] text-neutral-500">
              {config.businessHours || 'Monday to Saturday, 9:00 AM – 5:00 PM (PKT)'}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px] font-semibold text-[#1a7a3a]">
            <button
              type="button"
              onClick={() => onNavigate('/terms')}
              className="hover:underline cursor-pointer"
            >
              Terms
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/privacy-policy')}
              className="hover:underline cursor-pointer"
            >
              Privacy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/refund-policy')}
              className="hover:underline cursor-pointer"
            >
              Refund Policy
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/checkout')}
              className="hover:underline cursor-pointer"
            >
              Fee Calculator
            </button>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#1a7a3a] hover:underline cursor-pointer"
        >
          Contact Support Desk
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </section>
  );
}

/* -------------------- Official Read-Only Stamp Schedule Page (/services) -------------------- */

export function ServicesCatalogSection({
  config,
  onNavigate,
}: {
  config: PortalConfig;
  onNavigate: (path: PublicRoutePath) => void;
}) {
  return (
    <section className="space-y-6">
      {/* Official Reference Overview Banner */}
      <div className="bg-white border border-neutral-300 rounded overflow-hidden">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-center">
          <div className="lg:col-span-7 p-5 sm:p-6 space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#1a7a3a]">
              {config.subTitle || 'PRIVATE ID — STAMP VENDOR PORTAL'}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-neutral-900 leading-snug">
              Authorized Low Denomination e-Stamp Schedule &amp; Reference
            </h1>
            <p className="text-xs sm:text-[13px] text-neutral-600 leading-relaxed">
              This schedule lists the authorized low denomination e-Stamps (Rs 100, Rs 200, and
              Rs 300), applicable instrument articles, and current official PKR fee rates. Paid
              stamp stock and sequential serial numbers are credited exclusively inside a registered
              Private Vendor ID upon Challan 32-A verification.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                Sign In to Generate Challan 32-A
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/login')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#1a7a3a] bg-[#f4fbf6] border border-[#1a7a3a] rounded hover:bg-[#e5f5e9] cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Register Private Vendor ID
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/checkout')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Open Fee Calculator
              </button>
            </div>
          </div>
          <div className="lg:col-span-5 bg-[#f4fbf6] border-t lg:border-t-0 lg:border-l border-neutral-200 p-4 flex items-center justify-center">
            <img
              src={PORTAL_HERO_IMAGE}
              alt="Official e-Stamping verification and Challan 32-A workflow overview"
              className="w-full h-auto rounded border border-neutral-200 bg-white object-cover"
            />
          </div>
        </div>
      </div>

      {/* Important Login Requirement Notice */}
      <div className="bg-[#f4fbf6] border border-[#b7d9bf] rounded px-4 py-3 text-xs text-neutral-800 leading-relaxed flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
        <p>
          <strong>Important Notice:</strong> Challan Form 32-A cannot be generated or paid without
          signing in to an approved Private Vendor ID. Once signed in, authorized bank/account
          details and payment instructions appear directly on your printed Form 32-A slip, and
          verified payments credit stamp stock and serial numbers directly into your ID.
        </p>
      </div>

      {/* Read-Only Reference Cards with Original Images */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {SERVICE_CATALOG.map((item) => {
          const price = getServiceUnitPrice(config, item.denom);
          return (
            <article
              key={item.code}
              className="bg-white border border-neutral-300 rounded overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] bg-neutral-100 border-b border-neutral-200 overflow-hidden">
                <img
                  src={item.image}
                  alt={item.imageAlt}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 font-mono">
                    <span>Ref: {item.code}</span>
                    <span>Face Value: Rs {item.denom}</span>
                  </div>
                  <h2 className="text-sm font-bold text-neutral-900 leading-snug">{item.title}</h2>
                  <p className="text-xs text-neutral-600 leading-relaxed">{item.description}</p>
                  <ul className="text-[11px] text-neutral-700 space-y-1 pt-2 border-t border-neutral-100 list-disc pl-4">
                    {item.useCases.map((u) => (
                      <li key={u}>{u}</li>
                    ))}
                  </ul>
                </div>

                <div className="pt-3 border-t border-neutral-200 space-y-2">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] font-semibold text-neutral-600">
                      Official Challan Rate
                    </span>
                    <strong className="text-base font-mono font-bold text-[#1a7a3a] tabular-nums">
                      PKR {price.toLocaleString()}
                    </strong>
                  </div>
                  <p className="text-[11px] text-neutral-500 flex items-start gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#1a7a3a]" />
                    <span>{item.deliveryInfo}</span>
                  </p>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Formal Government Fee Schedule Table */}
      <div className="bg-white border border-neutral-300 rounded overflow-hidden">
        <div className="bg-[#1a7a3a] text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wide">
          Official Fee Schedule Summary (Private Vendor ID)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-neutral-100 border-b border-neutral-300 text-neutral-700">
                <th className="py-2.5 px-3 text-left">Code</th>
                <th className="py-2.5 px-3 text-left">Denomination</th>
                <th className="py-2.5 px-3 text-left">Common Instrument Articles</th>
                <th className="py-2.5 px-3 text-right">Fee Rate (PKR)</th>
                <th className="py-2.5 px-3 text-left">Credit Method</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {SERVICE_CATALOG.map((item) => (
                <tr key={item.code} className="hover:bg-neutral-50">
                  <td className="py-2.5 px-3 font-mono font-semibold text-neutral-600">
                    {item.code}
                  </td>
                  <td className="py-2.5 px-3 font-bold text-neutral-900">{item.shortTitle}</td>
                  <td className="py-2.5 px-3 text-neutral-600">{item.useCases.join(' · ')}</td>
                  <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1a7a3a] tabular-nums">
                    PKR {getServiceUnitPrice(config, item.denom).toLocaleString()}
                  </td>
                  <td className="py-2.5 px-3 text-neutral-600">
                    Inside Vendor ID after Challan 32-A verification
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

/* -------------------- Official 3-Step Procedure Section (shown on /services) -------------------- */

export function WorkflowStepsSection() {
  const steps = [
    {
      num: '01',
      title: 'Register & Sign In to Private Vendor ID',
      desc: 'Apply using your CNIC, mobile number, and mandatory Gmail OTP verification. Approved accounts receive a unique Private Vendor ID to manage stamp stock and records.',
    },
    {
      num: '02',
      title: 'Generate & Pay Challan 32-A (Inside ID)',
      desc: 'Inside your signed-in portal, generate Form 32-A showing authorized payment details and optional QR code, then pay using the Pay Challan 32-A button.',
    },
    {
      num: '03',
      title: 'Auto-Credit Stock & QR-Verified Issuance',
      desc: 'Verified online card payments credit stamp stock directly into your Vendor ID automatically. Issued e-Stamps carry sequential serial numbers and public QR verification.',
    },
  ];

  return (
    <section className="bg-white border border-neutral-300 rounded p-5 sm:p-6 space-y-4">
      <div className="border-b border-neutral-200 pb-3">
        <h2 className="text-base sm:text-lg font-bold text-neutral-900">
          Challan 32-A &amp; Stamp Issuance Procedure
        </h2>
        <p className="text-xs text-neutral-600 mt-0.5">
          All stamp serial numbers and stock balances remain tied strictly to the registered
          Private Vendor ID.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {steps.map((s) => (
          <div
            key={s.num}
            className="border border-neutral-200 rounded p-4 bg-neutral-50 space-y-1.5"
          >
            <span className="font-mono text-xs font-bold text-[#1a7a3a]">STEP {s.num}</span>
            <h3 className="text-sm font-bold text-neutral-900">{s.title}</h3>
            <p className="text-xs text-neutral-600 leading-relaxed">{s.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* -------------------- Official Fee Calculator & Checkout Preview (/checkout) -------------------- */

export function PublicCheckoutView({
  config,
  onNavigate,
}: {
  config: PortalConfig;
  onNavigate: (path: PublicRoutePath) => void;
}) {
  const [quantities, setQuantities] = useState<Record<100 | 200 | 300, number>>({
    100: 1,
    200: 0,
    300: 0,
  });
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [city, setCity] = useState('Multan');
  const [officeAddress, setOfficeAddress] = useState('');
  const [note, setNote] = useState('');
  const [acceptedPolicies, setAcceptedPolicies] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<CheckoutOrderReceipt | null>(null);

  const setDenomQty = (denom: 100 | 200 | 300, next: number) => {
    setQuantities((prev) => ({
      ...prev,
      [denom]: Math.max(0, Math.min(500, Number.isFinite(next) ? Math.floor(next) : 0)),
    }));
  };

  const lineItems = SERVICE_CATALOG.filter((item) => quantities[item.denom] > 0).map((meta) => {
    const qty = quantities[meta.denom];
    const unitPrice = getServiceUnitPrice(config, meta.denom);
    return {
      denom: meta.denom,
      qty,
      title: meta.title,
      code: meta.code,
      unitPrice,
      lineTotal: unitPrice * qty,
    };
  });

  const subtotal = lineItems.reduce((sum, i) => sum + i.lineTotal, 0);

  const handlePreviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (lineItems.length === 0) {
      setError('Please enter a quantity of at least 1 for any e-Stamp denomination.');
      return;
    }
    if (!acceptedPolicies) {
      setError(
        'Please confirm that you have read the Terms & Conditions, Privacy Policy, and Refund/Cancellation Policy.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ ok: boolean; receipt: CheckoutOrderReceipt }>(
        '/api/public/checkout-preview',
        {
          method: 'POST',
          body: JSON.stringify({
            items: lineItems.map((i) => ({ denom: i.denom, qty: i.qty })),
            customerName: customerName.trim(),
            customerEmail: customerEmail.trim(),
            customerPhone: customerPhone.trim(),
            city: city.trim(),
            officeAddress: officeAddress.trim(),
            paymentMethod: 'card',
            note: note.trim(),
            acceptedPolicies,
          }),
        },
      );
      setReceipt(res.receipt);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fee preview could not be generated.');
    } finally {
      setSubmitting(false);
    }
  };

  if (receipt) {
    return (
      <div className="max-w-3xl mx-auto space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-2 bg-white border border-neutral-300 rounded p-4">
          <button
            type="button"
            onClick={() => setReceipt(null)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-neutral-700 bg-neutral-100 border border-neutral-300 rounded hover:bg-neutral-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            New Fee Calculation
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#1a7a3a] bg-[#f4fbf6] border border-[#1a7a3a] rounded hover:bg-[#e5f5e9] cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Sign In to Generate Official Challan
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Preview Slip (PDF)
            </button>
          </div>
        </div>

        <div className="bg-white border border-neutral-300 rounded p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#1a7a3a] pb-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-8 h-8 text-[#1a7a3a] shrink-0 mt-0.5" />
              <div>
                <h1 className="text-lg font-bold text-neutral-900">
                  Challan 32-A Fee Calculation &amp; Checkout Preview
                </h1>
                <p className="text-xs text-neutral-600 mt-0.5">
                  Reference summary generated for fee estimation and payment flow verification.
                </p>
              </div>
            </div>
            <div className="text-left sm:text-right text-xs font-mono">
              <p className="text-neutral-500">Preview Reference</p>
              <p className="text-base font-bold text-[#1a7a3a]">{receipt.orderId}</p>
              <p className="text-[11px] text-neutral-500 mt-0.5">{receipt.createdDisplay}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-neutral-50 border border-neutral-200 rounded p-4">
            <div className="space-y-1">
              <p className="font-bold text-neutral-900 uppercase text-[11px] tracking-wide">
                Applicant Information
              </p>
              <p>
                <strong>Name:</strong> {receipt.customerName}
              </p>
              <p>
                <strong>Email:</strong> {receipt.customerEmail}
              </p>
              <p>
                <strong>Phone:</strong> {receipt.customerPhone}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-bold text-neutral-900 uppercase text-[11px] tracking-wide">
                Payment Flow Details
              </p>
              <p>
                <strong>Location:</strong> {receipt.officeAddress}, {receipt.city}
              </p>
              <p>
                <strong>Online Channel:</strong> Debit / Credit Card (Form 32-A Checkout)
              </p>
              <p>
                <strong>Status:</strong>{' '}
                <span className="font-bold text-[#1a7a3a]">Preview Only — No Charge Made</span>
              </p>
            </div>
          </div>

          <div className="overflow-x-auto border border-neutral-200 rounded">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-[#1a7a3a] text-white">
                  <th className="py-2.5 px-3 text-left">e-Stamp Denomination</th>
                  <th className="py-2.5 px-3 text-right">Official Rate</th>
                  <th className="py-2.5 px-3 text-center">Qty</th>
                  <th className="py-2.5 px-3 text-right">Amount (PKR)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {receipt.items.map((item) => (
                  <tr key={item.denom}>
                    <td className="py-2.5 px-3 font-semibold text-neutral-900">{item.title}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                      PKR {item.unitPrice.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono tabular-nums">{item.qty}</td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums">
                      PKR {item.lineTotal.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-neutral-50 border-t border-neutral-300">
                  <td colSpan={3} className="py-2 px-3 text-right font-semibold text-neutral-700">
                    Subtotal
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                    PKR {receipt.subtotal.toLocaleString()}
                  </td>
                </tr>
                <tr className="bg-neutral-50">
                  <td colSpan={3} className="py-2 px-3 text-right font-semibold text-neutral-700">
                    Processing Fee
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums">
                    PKR {receipt.serviceFee.toLocaleString()}
                  </td>
                </tr>
                <tr className="bg-[#eef7f0] border-t border-neutral-300">
                  <td colSpan={3} className="py-3 px-3 text-right font-bold text-neutral-900">
                    Estimated Total Payable ({receipt.currency})
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-base font-bold text-[#1a7a3a] tabular-nums">
                    PKR {receipt.totalAmount.toLocaleString()}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded p-3 text-xs text-amber-950 leading-relaxed">
            <strong>Official Notice:</strong> This preview slip does not issue a live Form 32-A
            Challan, does not charge any card, and does not allocate stamp serial numbers. Actual
            Challan 32-A generation and payment happen strictly inside your registered Private
            Vendor ID portal so paid stock is credited directly to your ID. For inquiries, contact{' '}
            <strong>{config.contactEmail}</strong> quoting{' '}
            <strong className="font-mono">{receipt.orderId}</strong>.
          </div>

          {receipt.note && (
            <p className="text-xs text-neutral-600">
              <strong>Note:</strong> {receipt.note}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 pb-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-neutral-900">
            Challan 32-A Fee Calculator &amp; Checkout Preview
          </h1>
          <p className="text-xs text-neutral-600 mt-0.5">
            Estimate official low denomination e-Stamp fees in PKR and preview the checkout flow.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          Sign In / Register Private ID
        </button>
      </div>

      {/* Clear Requirement Banner */}
      <div className="bg-[#f4fbf6] border border-[#b7d9bf] rounded px-4 py-3 text-xs text-neutral-800 leading-relaxed flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
        <p>
          <strong>Private Vendor ID Required for Official Challan:</strong> Stamp stock and serial
          numbers can only be credited into a registered Private Vendor ID. Use this page strictly
          to calculate PKR fees or preview the checkout receipt; to generate and pay a real Form
          32-A Challan, please{' '}
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="font-bold text-[#1a7a3a] underline cursor-pointer"
          >
            sign in to your Private Vendor ID
          </button>
          .
        </p>
      </div>

      <form
        onSubmit={handlePreviewSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
      >
        {/* Left: Denomination Table + Applicant Preview Details */}
        <div className="lg:col-span-7 bg-white border border-neutral-300 rounded p-5 space-y-5">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-neutral-900 border-b border-neutral-200 pb-2">
              1. Enter Stamp Quantities (PKR Fee Calculation)
            </h2>
            <div className="overflow-x-auto border border-neutral-200 rounded">
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="bg-neutral-100 border-b border-neutral-200 text-neutral-700">
                    <th className="py-2 px-3 text-left">Denomination</th>
                    <th className="py-2 px-3 text-right">Rate</th>
                    <th className="py-2 px-3 text-center">Quantity</th>
                    <th className="py-2 px-3 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {SERVICE_CATALOG.map((item) => {
                    const rate = getServiceUnitPrice(config, item.denom);
                    const qty = quantities[item.denom];
                    return (
                      <tr key={item.code}>
                        <td className="py-2.5 px-3">
                          <span className="font-bold text-neutral-900 block">
                            {item.shortTitle}
                          </span>
                          <span className="text-[11px] font-mono text-neutral-500">
                            {item.code}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-neutral-700">
                          PKR {rate.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="inline-flex items-center border border-neutral-300 rounded mx-auto">
                            <button
                              type="button"
                              onClick={() => setDenomQty(item.denom, qty - 1)}
                              className="px-2 py-1 hover:bg-neutral-100 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={500}
                              value={qty}
                              onChange={(e) => setDenomQty(item.denom, Number(e.target.value))}
                              className="w-12 text-center text-xs font-mono font-bold tabular-nums py-1 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => setDenomQty(item.denom, qty + 1)}
                              className="px-2 py-1 hover:bg-neutral-100 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-[#1a7a3a] tabular-nums">
                          PKR {(rate * qty).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4">
            <h2 className="text-sm font-bold text-neutral-900 border-b border-neutral-200 pb-2">
              2. Applicant Details (Preview Receipt)
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="0300-0000000"
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  City / District *
                </label>
                <select
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                >
                  {CITY_CODES.map((c) => {
                    const cityName = c.label.replace(/\s*\([^)]+\)\s*$/, '');
                    return (
                      <option key={c.code} value={cityName}>
                        {c.label}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Office / Tehsil Address *
                </label>
                <input
                  type="text"
                  required
                  value={officeAddress}
                  onChange={(e) => setOfficeAddress(e.target.value)}
                  placeholder="Street, office or tehsil address"
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Reference Note (Optional)
                </label>
                <input
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Optional reference or note"
                  className="w-full px-3 py-2 text-sm bg-white border border-neutral-300 rounded focus:outline-none focus:border-[#1a7a3a]"
                />
              </div>
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 bg-neutral-50 border border-neutral-200 rounded text-xs text-neutral-800 cursor-pointer">
            <input
              type="checkbox"
              checked={acceptedPolicies}
              onChange={(e) => setAcceptedPolicies(e.target.checked)}
              className="mt-0.5 accent-[#1a7a3a]"
            />
            <span>
              I have read and agree to the{' '}
              <button
                type="button"
                onClick={() => onNavigate('/terms')}
                className="text-[#1a7a3a] font-semibold underline cursor-pointer"
              >
                Terms &amp; Conditions
              </button>
              ,{' '}
              <button
                type="button"
                onClick={() => onNavigate('/privacy-policy')}
                className="text-[#1a7a3a] font-semibold underline cursor-pointer"
              >
                Privacy Policy
              </button>
              , and{' '}
              <button
                type="button"
                onClick={() => onNavigate('/refund-policy')}
                className="text-[#1a7a3a] font-semibold underline cursor-pointer"
              >
                Refund, Return &amp; Cancellation Policy
              </button>
              .
            </span>
          </label>

          {error && <p className="text-xs font-bold text-red-700">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-5 text-sm font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <CreditCard className="w-4 h-4" />
            {submitting
              ? 'Generating Preview...'
              : `Generate Checkout Preview Receipt (PKR ${subtotal.toLocaleString()})`}
          </button>
        </div>

        {/* Right: Fee Summary */}
        <aside className="lg:col-span-5 bg-white border border-neutral-300 rounded p-5 space-y-4">
          <h2 className="text-sm font-bold text-neutral-900 border-b border-neutral-200 pb-2.5">
            Estimated Fee Summary
          </h2>

          {lineItems.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4 text-center">
              Enter a quantity of 1 or more to calculate your estimated PKR total.
            </p>
          ) : (
            <div className="divide-y divide-neutral-200 text-xs">
              {lineItems.map((item) => (
                <div key={item.code} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-neutral-800">
                    {item.title} × <strong className="font-mono">{item.qty}</strong>
                  </span>
                  <span className="font-mono font-bold text-[#1a7a3a] tabular-nums">
                    PKR {item.lineTotal.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-neutral-200 space-y-1.5 text-xs">
            <div className="flex justify-between text-neutral-600">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums">PKR {subtotal.toLocaleString()}</span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>Processing Fee</span>
              <span className="font-mono tabular-nums">PKR 0</span>
            </div>
            <div className="flex justify-between text-sm font-bold text-neutral-900 pt-2 border-t border-neutral-200">
              <span>Estimated Total</span>
              <span className="font-mono text-[#1a7a3a] tabular-nums">
                PKR {subtotal.toLocaleString()}
              </span>
            </div>
          </div>

          <div className="text-[11px] text-neutral-600 bg-neutral-50 border border-neutral-200 rounded p-3 space-y-1.5">
            <p className="font-bold text-neutral-800 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#1a7a3a]" />
              Live Payment Inside Vendor ID
            </p>
            <p>
              Authorized payment instructions print directly on Form 32-A once you sign in to your
              Private Vendor ID. Card payments verified online credit stamp stock automatically.
            </p>
          </div>

          <div className="text-[11px] text-neutral-600 bg-neutral-50 border border-neutral-200 rounded p-3 space-y-1">
            <p className="font-bold text-neutral-800 flex items-center gap-1.5">
              <RotateCcw className="w-3.5 h-3.5 text-[#1a7a3a]" />
              Cancellation &amp; Refund Summary
            </p>
            <p>
              Unpaid Challan 32-A slips may be cancelled anytime prior to payment. Duplicate or
              failed payments qualify for full review and refund.
            </p>
          </div>
        </aside>
      </form>
    </div>
  );
}


/* -------------------- Public Contact Us View -------------------- */

export function PublicContactView({ config }: { config: PortalConfig }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [ticket, setTicket] = useState<{ id: string; message: string; createdDisplay: string } | null>(
    null,
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSending(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        ticketId: string;
        message: string;
        createdDisplay: string;
      }>('/api/public/contact', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          subject: subject.trim(),
          message: message.trim(),
        }),
      });
      setTicket({ id: res.ticketId, message: res.message, createdDisplay: res.createdDisplay });
      setName('');
      setEmail('');
      setPhone('');
      setSubject('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send inquiry.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-neutral-900">Contact Us</h1>
        <p className="text-xs text-neutral-600 mt-0.5">
          Reach our support desk for questions regarding e-Stamp service packages, Challan 32-A,
          verification, or billing inquiries.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <h2 className="text-sm font-bold text-neutral-900 border-b border-neutral-200 pb-2.5">
            Official Support Details
          </h2>

          <div className="space-y-3.5 text-xs">
            <div className="flex items-start gap-3">
              <Mail className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-neutral-900">Email Address</p>
                <a
                  href={`mailto:${config.contactEmail}`}
                  className="text-[#1a7a3a] hover:underline break-all"
                >
                  {config.contactEmail}
                </a>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Phone className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-neutral-900">Phone / Helpline</p>
                <p className="text-neutral-700">{config.helpline}</p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <MapPin className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-neutral-900">Office / Business Address</p>
                <p className="text-neutral-700">
                  {config.businessAddress || 'Service Facilitation Desk, Multan, Punjab, Pakistan'}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3">
              <Clock className="w-4 h-4 text-[#1a7a3a] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-neutral-900">Business Hours</p>
                <p className="text-neutral-700">
                  {config.businessHours || 'Monday to Saturday, 9:00 AM – 5:00 PM (PKT)'}
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-md p-5 space-y-4">
          <h2 className="text-sm font-bold text-neutral-900 border-b border-neutral-200 pb-2.5">
            Send an Inquiry
          </h2>

          {ticket && (
            <div className="bg-emerald-50 border border-emerald-300 rounded p-3.5 text-xs text-emerald-950 space-y-1">
              <p className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-[#1a7a3a]" />
                Inquiry Submitted — Reference: <span className="font-mono">{ticket.id}</span>
              </p>
              <p>{ticket.message}</p>
              <p className="text-[11px] text-neutral-600">Logged at: {ticket.createdDisplay}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Phone Number (Optional)
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0300-0000000"
                  className="w-full px-3 py-2 text-sm font-mono border border-neutral-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Challan 32-A / Payment / Verification Inquiry"
                  className="w-full px-3 py-2 text-sm border border-neutral-300 rounded"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Message *
              </label>
              <textarea
                rows={4}
                required
                minLength={10}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Write your question or reference number here..."
                className="w-full px-3 py-2 text-sm border border-neutral-300 rounded resize-y"
              />
            </div>

            {error && <p className="text-xs font-bold text-red-700">{error}</p>}

            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-[#1a7a3a] rounded hover:bg-[#14612e] disabled:opacity-50 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {sending ? 'Submitting...' : 'Submit Inquiry'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/* -------------------- Policy Pages (Terms, Privacy, Refund/Return/Cancellation) -------------------- */

function PolicyShell({
  title,
  updated,
  children,
  onNavigate,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
  onNavigate: (path: PublicRoutePath) => void;
}) {
  return (
    <article className="max-w-3xl mx-auto bg-white border border-neutral-200 rounded-md p-6 sm:p-8 space-y-5 shadow-xs">
      <div className="border-b-2 border-[#1a7a3a] pb-4">
        <h1 className="text-xl sm:text-2xl font-bold text-neutral-900">{title}</h1>
        <p className="text-xs text-neutral-500 mt-1">Last Updated: {updated}</p>
      </div>
      <div className="space-y-4 text-xs sm:text-[13px] text-neutral-700 leading-relaxed">
        {children}
      </div>
      <div className="pt-4 border-t border-neutral-200 flex flex-wrap gap-4 text-xs font-semibold text-[#1a7a3a]">
        <button
          type="button"
          onClick={() => onNavigate('/terms')}
          className="hover:underline cursor-pointer"
        >
          Terms &amp; Conditions
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/privacy-policy')}
          className="hover:underline cursor-pointer"
        >
          Privacy Policy
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/refund-policy')}
          className="hover:underline cursor-pointer"
        >
          Refund, Return &amp; Cancellation Policy
        </button>
        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="hover:underline cursor-pointer"
        >
          Contact Us
        </button>
      </div>
    </article>
  );
}

export function TermsPolicyView({
  config,
  onNavigate,
}: {
  config: PortalConfig;
  onNavigate: (path: PublicRoutePath) => void;
}) {
  return (
    <PolicyShell
      title="Terms & Conditions"
      updated="December 2026"
      onNavigate={onNavigate}
    >
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">1. Acceptance of Terms</h2>
        <p>
          By accessing or using the <strong>{config.portalName}</strong> portal, browsing listed
          digital e-Stamp service packages, submitting a Challan 32-A request, or registering a
          Private Vendor ID, you agree to comply with these Terms &amp; Conditions and all
          applicable laws of Pakistan.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">2. Scope of Services &amp; Pricing</h2>
        <p>
          The portal offers low denomination e-Stamp service packages (Rs 100, Rs 200, and Rs 300),
          digital Challan 32-A preparation, online issuance logging, and public QR verification.
          All service rates are listed in Pakistani Rupees (PKR) and may be updated from time to
          time. Registered users are notified directly inside their portal upon any rate revision.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">3. Account Eligibility &amp; Security</h2>
        <p>
          Each CNIC, Gmail address, and mobile number may be linked to only one active Private
          Vendor ID. To protect account integrity, only one active session is allowed per account
          at a time, and sensitive profile or password updates require 6-digit Gmail OTP
          verification.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">4. Challan Payment &amp; Stock Credit</h2>
        <p>
          Online card payments verified via the payment gateway credit stamp stock automatically.
          Manual Challan 32-A deposits undergo verification review, which normally takes up to 2
          working days (48 hours). Approved stamp credits are added directly to the associated
          Private Vendor ID.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">5. Record Keeping &amp; Misuse</h2>
        <p>
          Users must provide genuine applicant details and maintain accurate sequential records of
          issued stamps. Any fraudulent submission, tampered payment proof, or misuse of an issued
          instrument may result in immediate account suspension and removal.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">6. Contact for Legal / Terms Notices</h2>
        <p>
          Questions regarding these Terms &amp; Conditions may be directed to{' '}
          <strong>{config.contactEmail}</strong> or helpline <strong>{config.helpline}</strong>.
        </p>
      </section>
    </PolicyShell>
  );
}

export function PrivacyPolicyView({
  config,
  onNavigate,
}: {
  config: PortalConfig;
  onNavigate: (path: PublicRoutePath) => void;
}) {
  return (
    <PolicyShell title="Privacy Policy" updated="December 2026" onNavigate={onNavigate}>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">1. Information We Collect</h2>
        <p>
          When registering a Private Vendor ID or placing a service request, we collect information
          necessary to deliver and verify services: full name, CNIC number, mobile phone number,
          email address, office/city location, uploaded identity verification images, and payment
          reference details (such as Transaction ID or payment receipt slip).
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">2. How We Use Your Information</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>To verify identity applications and protect against duplicate or fraudulent accounts.</li>
          <li>To send mandatory Gmail OTP codes for registration, stamp issuance, and password resets.</li>
          <li>To process Challan 32-A payment verification and credit authorized stamp stock.</li>
          <li>To maintain online authenticity verification records accessible via QR codes.</li>
        </ul>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">3. Payment Security</h2>
        <p>
          The portal does not store full debit or credit card numbers, CVV codes, or card PINs.
          Online card payments, when enabled, are processed through secure third-party HTTPS
          payment processors.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">4. Data Storage &amp; Protection</h2>
        <p>
          Passwords are stored using salted cryptographic hashing. Active sessions are restricted to
          one concurrent session per ID and automatically expire when closed or inactive. We do not
          sell or rent personal data to marketers or unauthorized third parties.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">5. Your Privacy Requests</h2>
        <p>
          To request updates, corrections, or inquiries regarding stored data, contact us at{' '}
          <strong>{config.contactEmail}</strong>.
        </p>
      </section>
    </PolicyShell>
  );
}

export function RefundPolicyView({
  config,
  onNavigate,
}: {
  config: PortalConfig;
  onNavigate: (path: PublicRoutePath) => void;
}) {
  return (
    <PolicyShell
      title="Refund, Return & Cancellation Policy"
      updated="December 2026"
      onNavigate={onNavigate}
    >
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">1. Cancellation Policy</h2>
        <p>
          Unpaid Challan 32-A drafts and pending checkout orders may be cancelled at any time before
          payment is completed or submitted for review. Inside the Vendor Portal, unpaid challans
          include a dedicated <strong>Cancel Challan</strong> action with confirmation before
          permanent cancellation.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">2. Return Policy (Digital Services)</h2>
        <p>
          Because e-Stamp credits and issued digital stamps are non-physical, serialized digital
          instruments logged with online QR verification records, <strong>issued e-Stamps cannot be
          returned or exchanged</strong> once generated for an applicant. Unissued stock credits may
          be reviewed in case of verified technical error or duplicate transaction.
        </p>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">3. Refund Eligibility</h2>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <strong>Duplicate Payment:</strong> If a user is charged twice for the same Challan ID
            or order reference, the duplicate amount qualifies for a full refund.
          </li>
          <li>
            <strong>Failed / Uncredited Order:</strong> If a verified payment cannot be fulfilled or
            credited within the review period (up to 48 working hours), a full refund will be
            initiated.
          </li>
          <li>
            <strong>Rejected Payment Submission:</strong> Rejected or incorrect submissions that
            were not actually debited are closed with zero charge; any verified mistaken excess
            transfer may be refunded upon verification.
          </li>
          <li>
            <strong>Non-Refundable Items:</strong> Successfully issued and QR-registered e-Stamps
            cannot be refunded after issuance.
          </li>
        </ul>
      </section>
      <section className="space-y-1.5">
        <h2 className="text-sm font-bold text-neutral-900">4. Refund Processing Timeline</h2>
        <p>
          Submit refund or dispute requests to <strong>{config.contactEmail}</strong> within{' '}
          <strong>7 business days</strong> of payment with your Challan ID / Order Reference and
          Transaction ID. Approved refunds are reviewed within 2–3 business days and returned to the
          original payment method within <strong>5–10 business days</strong>, depending on your bank
          or payment provider.
        </p>
      </section>
    </PolicyShell>
  );
}
