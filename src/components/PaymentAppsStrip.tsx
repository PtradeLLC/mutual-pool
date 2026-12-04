import React from 'react';
import { useTranslation } from '../i18n';

// The payment apps members use to pay each other in Direct Pay pods
// (src/server/directPay.ts). Shown as text wordmarks, not official logos: the
// logos are the companies' trademarks, and each brand has its own rules on
// where they may appear. Once a logo is cleared for use, put the file in
// public/ and add its path as `logoSrc`: that entry then renders as an image.
const PAYMENT_APPS: Array<{ name: string; logoSrc?: string }> = [
  { name: 'Cash App' },
  { name: 'Venmo' },
  { name: 'PayPal' },
  { name: 'Zelle' },
];

export const PaymentAppsStrip: React.FC = () => {
  const { t } = useTranslation();

  return (
    <section aria-labelledby="payment-apps-heading" className="bg-white border-b border-[#DDE1E6] py-8 px-4 sm:px-6">
      <div className="max-w-3xl mx-auto text-center">
        <h2 id="payment-apps-heading" className="text-base sm:text-lg font-extrabold text-[#111827]">
          {t('payApps.heading')}
        </h2>

        <ul className="mt-5 flex flex-wrap items-center justify-center gap-3 sm:gap-4" aria-label="Cash App, Venmo, PayPal, Zelle">
          {PAYMENT_APPS.map(({ name, logoSrc }) => (
            <li key={name} className="px-5 py-2.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] min-w-[7.5rem] flex items-center justify-center">
              {logoSrc ? (
                <img src={logoSrc} alt={name} className="h-6 sm:h-7 w-auto" loading="lazy" />
              ) : (
                <span className="text-lg sm:text-xl font-extrabold tracking-tight text-[#374151] select-none">{name}</span>
              )}
            </li>
          ))}
        </ul>

        <p className="mt-5 text-xs sm:text-sm text-[#4B5563] leading-relaxed">{t('payApps.subheading')}</p>
        <p className="mt-3 text-[10px] text-[#9CA3AF]">{t('payApps.disclaimer')}</p>
      </div>
    </section>
  );
};
