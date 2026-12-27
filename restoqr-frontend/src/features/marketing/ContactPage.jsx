import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { PriceTag, buttonClass, cx, Icon3D } from '../../components/ui/index.js';
import { ContactButtons, Group, GroupItem, Heading, Rise, Section, SOFT_CARD } from './blocks.jsx';
import ContactForm from './ContactForm.jsx';
import { Pic, Strip } from './Photos.jsx';
import { CONTACT, usePageMeta } from './site.js';

// /contact (docs/02 §4.0 H6, D43): the phone and WhatsApp buttons (only when VITE_CONTACT_PHONE is set), the contact form, what happens
// next, and the way in for people who already have an account. Under the text, a panel of dish photos and a menu row: what the
// restaurant's own menu will look like once we have set it up.

const NEXT_ART = ['cashier', 'menu', 'time'];

function PhotoPanel() {
  const { t } = useTranslation();
  return (
    <Rise className="space-y-5 rounded-3xl bg-brand-soft p-4 md:p-6">
      <Strip
        cols="grid-cols-3"
        tiles={[
          ['tehari', 'aspect-3/4'],
          ['fish-curry', 'aspect-square'],
          ['firni', 'aspect-3/4'],
        ]}
      />
      <div aria-hidden="true" data-ui className="flex items-center gap-3 rounded-2xl bg-surface p-3 elevate-md">
        <Pic name="kacchi-biryani" className="size-14 shrink-0 rounded-full border-2 border-surface" />
        <span className="min-w-0 flex-1 text-base font-medium text-text">{t('marketing.preview.dish1')}</span>
        <PriceTag paisa={35000} size="sm" />
      </div>
      <div>
        <p className="text-lg font-bold text-brand-soft-fg">{t('marketing.scene.contactTitle')}</p>
        <p className="mt-1 text-base text-text">{t('marketing.scene.contactBody')}</p>
      </div>
    </Rise>
  );
}

export default function ContactPage() {
  const { t } = useTranslation();
  usePageMeta('contact');
  return (
    <Section>
      <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
        <div className="lg:col-span-5 lg:row-start-1">
          <Heading as="h1" inView={false} title={t('marketing.contact.title')} subtitle={t('marketing.contact.lead')} />
          <Rise className="mt-8 space-y-6">
            {CONTACT ? (
              <div className="flex flex-wrap gap-3">
                <ContactButtons />
              </div>
            ) : (
              <p className="text-lg text-text">{t('marketing.contact.noPhone')}</p>
            )}
            <div>
              <h2 className="mb-4 text-xl font-bold leading-normal text-text">{t('marketing.contact.nextTitle')}</h2>
              <Group as="ul" className="space-y-3">
                {t('marketing.contact.next', { returnObjects: true }).map((item, n) => (
                  <GroupItem as="li" key={item} className={cx(SOFT_CARD, 'flex items-center gap-4 bg-surface p-4 md:p-4')}>
                    <Icon3D name={NEXT_ART[n]} size="lg" className="shrink-0" />
                    <span className="text-lg text-text">{item}</span>
                  </GroupItem>
                ))}
              </Group>
            </div>
            <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-lg text-text-2">
              {t('marketing.contact.haveAccount')}
              <Link to="/login" className={buttonClass({ variant: 'secondary' })}>
                {t('marketing.cta.login')}
              </Link>
            </p>
          </Rise>
        </div>
        <div className="mt-6 lg:sticky lg:top-24 lg:col-span-7 lg:col-start-6 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:self-start">
          <ContactForm />
        </div>
        <div className="lg:col-span-5 lg:row-start-2">
          <PhotoPanel />
        </div>
      </div>
    </Section>
  );
}
