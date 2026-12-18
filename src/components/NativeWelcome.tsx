// iOS/Android apps only: what a signed-out member sees after the animated logo,
// in place of the website's homepage (src/App.tsx). Two doors: create an
// account or sign in (both open the sign-in window, which also offers Google
// and Apple). Signed-in members never see it; they go straight to the dashboard.
import { Logo } from './Logo';
import { LanguageSelector } from './LanguageSelector';
import { useTranslation, type TranslationKey } from '../i18n';

interface Props {
  onCreateAccount: () => void;
  onSignIn: () => void;
  onOpenHowItWorks: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

export function NativeWelcome({ onCreateAccount, onSignIn, onOpenHowItWorks, onOpenTerms, onOpenPrivacy }: Props) {
  const { t } = useTranslation();
  const k = (key: string) => t(key as TranslationKey);
  return (
    <div
      className="min-h-screen bg-[#F8FAFC] text-[#111827] flex flex-col"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      <div className="flex justify-end px-4 pt-3">
        <LanguageSelector />
      </div>

      <main className="flex-1 flex flex-col items-center justify-center px-6 text-center">
        <Logo size="xl" showName={false} />
        <h1 className="mt-6 text-3xl font-extrabold tracking-tight leading-tight max-w-xs">{k('appWelcome.title')}</h1>
        <p className="mt-3 text-base text-[#4B5563] leading-relaxed max-w-sm">{k('appWelcome.subtitle')}</p>
        <button type="button" onClick={onOpenHowItWorks} className="mt-4 text-sm font-semibold text-[#005FB8] underline underline-offset-4">
          {k('appWelcome.howItWorks')}
        </button>
      </main>

      <div className="px-6 pb-6 space-y-3 w-full max-w-md mx-auto">
        <button type="button" onClick={onCreateAccount} className="w-full rounded-2xl bg-[#005FB8] hover:bg-[#004a91] active:scale-[0.99] text-white font-bold text-base py-4 shadow-md">
          {k('appWelcome.createAccount')}
        </button>
        <button type="button" onClick={onSignIn} className="w-full rounded-2xl bg-white border border-[#DDE1E6] hover:bg-gray-50 active:scale-[0.99] text-[#111827] font-bold text-base py-4">
          {k('appWelcome.signIn')}
        </button>
        <p className="pt-1 text-[12px] text-[#6B7280] leading-relaxed text-center">
          {k('appWelcome.agreePrefix')}{' '}
          <button type="button" onClick={onOpenTerms} className="underline">{k('appWelcome.terms')}</button>{' '}
          {k('appWelcome.and')}{' '}
          <button type="button" onClick={onOpenPrivacy} className="underline">{k('appWelcome.privacy')}</button>.
        </p>
      </div>
    </div>
  );
}
