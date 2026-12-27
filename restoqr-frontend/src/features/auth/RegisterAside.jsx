import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import { Icon3D } from '../../components/ui/index.js';

const STEPS = [
  ['s1', 'rocket'],
  ['s2', 'menu'],
  ['s3', 'orders'],
];

/** The three steps from sign-up to the first order, as soft cards with a 3D icon each (on the orange panel and, on phones, under the form). */
export function RegisterSteps() {
  const { t } = useTranslation();
  return (
    <ol className="space-y-3">
      {STEPS.map(([k, icon]) => (
        <li key={k} className="flex items-center gap-4 rounded-2xl bg-surface p-4 text-text elevate-soft">
          <span aria-hidden="true" className="flex size-14 shrink-0 items-center justify-center rounded-full bg-brand-soft">
            <Icon3D name={icon} size="lg" />
          </span>
          <div className="min-w-0">
            <p className="font-bold">{t(`auth.register.panel.${k}t`)}</p>
            <p className="text-sm text-text-2">{t(`auth.register.panel.${k}b`)}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Large screens: the flat orange field beside the sign-up form (the sign-in screen's twin). */
export default function RegisterAside() {
  const { t } = useTranslation();
  return (
    <>
      <div className="space-y-8">
        <p className="max-w-md text-3xl font-bold leading-normal">{t('auth.register.panel.title')}</p>
        <RegisterSteps />
      </div>
      <ul className="space-y-3 text-base">
        {['b1', 'b2', 'b3'].map((k) => (
          <li key={k} className="flex items-start gap-3">
            <span aria-hidden="true" className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-text/15">
              <Check className="size-4" />
            </span>
            <span className="pt-1">{t(`auth.register.panel.${k}`)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
