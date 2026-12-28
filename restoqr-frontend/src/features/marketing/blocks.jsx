import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, ExternalLink, Phone } from 'lucide-react';
import { buttonClass, cx, WhatsAppIcon } from '../../components/ui/index.js';
import { Reveal, ScrollGrow, Stagger, StaggerItem } from '../../components/motion/index.js';
import { PhotoStack } from './Photos.jsx';
import { CONTACT } from './site.js';

// Pieces every public page is built from. Section changes are a step in background tone; text and pictures rise in once as they
// scroll into view (Framer Motion, through components/motion; nothing waits for it and reduced motion keeps them still).

// Framer Motion writes its transforms into the element's style attribute from script (allowed by the CSP). `data-motion` marks those
// elements, so tests/home.test.jsx can prove that no OTHER element carries a style attribute.
export const Rise = (props) => <Reveal data-motion {...props} />;
export const Group = (props) => <Stagger data-motion {...props} />;
export const GroupItem = (props) => <StaggerItem data-motion {...props} />;

/** The look of a soft card (the hero's): ring-tone border, wide soft shadow (add bg-surface, or bg-bg on a white band), a small lift on hover (the CSS `translate` property, so it never fights Framer's `transform`). */
export const SOFT_CARD = 'min-w-0 rounded-3xl border-2 border-surface p-6 elevate-md transition-lift hover:-translate-y-1 hover:elevate-lg motion-reduce:hover:translate-y-0 md:p-8';

// tone: none = the page ground, alt = a white band, soft = a brand-tint band. Two sections never share a tone in a row.
const TONES = { alt: 'bg-surface', soft: 'bg-brand-soft' };

export function Section({ id, tone, className, children }) {
  return (
    <section id={id} className={cx('scroll-mt-16 py-16', tone && TONES[tone], className)}>
      <div className="mx-auto w-site px-4 md:px-6 md:py-6">{children}</div>
    </section>
  );
}

/** A section's title and the line under it. `as` is the heading level the page's outline needs (h1 on the page's first block). */
export function Heading({ as = 'h2', title, subtitle, className, inView = true }) {
  const size = as === 'h1' ? 'text-4xl md:text-5xl' : 'text-3xl';
  return (
    <Group inView={inView} className={cx('w-readable', className)}>
      <GroupItem as={as} className={cx('font-bold leading-normal text-text', size)}>
        {title}
      </GroupItem>
      {subtitle && (
        <GroupItem as="p" className="mt-3 text-lg text-text-2">
          {subtitle}
        </GroupItem>
      )}
    </Group>
  );
}

/** The link from a short block to its full page. */
export function MoreLink({ to, children, soft = false }) {
  return (
    <Link to={to} className={cx('inline-flex min-h-11 items-center gap-2 rounded-lg text-lg font-medium underline-offset-4 hover:underline', soft ? 'text-brand-soft-fg' : 'text-primary')}>
      {children}
      <ArrowRight aria-hidden="true" className="size-5" />
    </Link>
  );
}

/** Call and WhatsApp, only when VITE_CONTACT_PHONE is set. */
export function ContactButtons({ size = 'lg', variant = 'primary' }) {
  const { t } = useTranslation();
  if (!CONTACT) return null;
  return (
    <>
      <a href={`tel:+${CONTACT}`} className={buttonClass({ variant, size })}>
        <Phone aria-hidden="true" className="size-5" />
        {t('marketing.cta.call')}
      </a>
      <a href={`https://wa.me/${CONTACT}`} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: 'secondary', size })}>
        <WhatsAppIcon className="size-5" />
        {t('marketing.cta.whatsapp')}
        <ExternalLink aria-hidden="true" className="size-4" />
        <span className="sr-only">{t('marketing.cta.newTab')}</span>
      </a>
    </>
  );
}

/** The one field of colour on a page: a way to get in touch and a way in for people who already have an account. */
export function ClosingCta() {
  const { t } = useTranslation();
  return (
    <Section>
      <ScrollGrow>
      <Rise className="grid gap-8 rounded-3xl bg-primary p-8 text-primary-text elevate-lg md:p-14 lg:grid-cols-12 lg:items-end">
        <div className="lg:col-span-7">
          <PhotoStack className="mb-6" size="size-14" names={['kacchi-biryani', 'fried-hilsa', 'prawn-malaikari', 'gulab-jamun']} />
          <h2 className="text-2xl font-bold leading-normal sm:text-3xl">{t('marketing.cta.title')}</h2>
          <p className="mt-3 text-lg">{t(CONTACT ? 'marketing.cta.body' : 'marketing.cta.noContact')}</p>
        </div>
        <div className="flex flex-wrap gap-3 lg:col-span-5 lg:justify-end">
          <Link to="/register" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
            {t('marketing.nav.register')}
          </Link>
          <ContactButtons variant="secondary" />
          <Link to="/contact" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
            {t('marketing.hero.contact')}
          </Link>
          <Link to="/login" className={buttonClass({ variant: 'secondary', size: 'lg' })}>
            {t('marketing.cta.login')}
          </Link>
        </div>
      </Rise>
      </ScrollGrow>
    </Section>
  );
}
