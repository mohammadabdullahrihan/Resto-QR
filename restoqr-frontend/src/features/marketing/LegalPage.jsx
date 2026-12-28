import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Group, GroupItem, Rise, Section, SOFT_CARD } from './blocks.jsx';
import { buttonClass, cx, Icon3D } from '../../components/ui/index.js';
import { usePageMeta } from './site.js';

// /privacy and /terms (docs/02 §4.0 H7, H8) and, for a restaurant's guests, /guest-privacy and /guest-terms (H9, H10): plain-language pages linked from the footer. The text is in the marketing strings
// (`marketing.legal.<kind>`): a title, a lead and a list of sections, each with paragraphs and an optional bullet list. It describes what the
// product really does today; when a practice changes, change the text and the date (`marketing.legal.updated`) with it.
const ART = { privacy: 'shield', terms: 'audit', guestPrivacy: 'shield', guestTerms: 'audit' };

export default function LegalPage({ kind }) {
  const { t } = useTranslation();
  usePageMeta(kind);
  const sections = t(`marketing.legal.${kind}.sections`, { returnObjects: true });
  const idOf = (i) => `${kind}-${i + 1}`;
  return (
    <>
      <Section tone="soft">
        <Group inView={false} className="w-readable">
          <GroupItem as="span" className="flex size-16 items-center justify-center rounded-2xl bg-surface elevate-soft">
            <Icon3D name={ART[kind]} size="lg" />
          </GroupItem>
          <GroupItem as="h1" className="mt-6 text-4xl font-bold leading-normal text-text md:text-5xl">
            {t(`marketing.legal.${kind}.title`)}
          </GroupItem>
          <GroupItem as="p" className="mt-3 text-lg text-text-2">
            {t(`marketing.legal.${kind}.lead`)}
          </GroupItem>
          <GroupItem as="p" className="mt-4 text-base font-medium text-text">
            {t('marketing.legal.updatedLabel')}: {t(`marketing.legal.${kind}.updated`, { defaultValue: t('marketing.legal.updated') })}
          </GroupItem>
        </Group>
      </Section>
      <Section>
        <div className="grid gap-10 lg:grid-cols-12">
          <nav aria-label={t('marketing.legal.contents')} className="lg:sticky lg:top-24 lg:col-span-3 lg:self-start">
            <p className="mb-2 text-lg font-bold text-text">{t('marketing.legal.contents')}</p>
            <ul>
              {sections.map((s, i) => (
                <li key={idOf(i)}>
                  <a href={`#${idOf(i)}`} className="flex min-h-11 items-center rounded-lg px-3 text-base text-text-2 transition-ui hover:bg-brand-soft hover:text-brand-soft-fg">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <div className="lg:col-span-8 lg:col-start-5">
            {sections.map((s, i) => (
              <Rise as="section" key={idOf(i)} id={idOf(i)} aria-labelledby={`${idOf(i)}-h`} className={cx('scroll-mt-24 py-8', i > 0 && 'border-t border-border-soft')}>
                <h2 id={`${idOf(i)}-h`} className="text-2xl font-bold leading-normal text-text">
                  {s.title}
                </h2>
                {s.paragraphs?.map((p) => (
                  <p key={p} className="mt-4 w-readable text-lg text-text">
                    {p}
                  </p>
                ))}
                {s.items && (
                  <ul className="mt-4 w-readable list-disc space-y-3 pl-6 text-lg text-text marker:text-primary">
                    {s.items.map((it) => (
                      <li key={it}>{it}</li>
                    ))}
                  </ul>
                )}
              </Rise>
            ))}
            <div className={cx(SOFT_CARD, 'mt-6 flex flex-wrap items-center gap-4 bg-brand-soft')}>
              <p className="mr-auto text-xl font-bold text-text">{t('marketing.legal.questions')}</p>
              <Link to="/contact" className={buttonClass({ variant: 'primary', size: 'lg' })}>
                {t('marketing.legal.contactButton')}
              </Link>
            </div>
          </div>
        </div>
      </Section>
    </>
  );
}
