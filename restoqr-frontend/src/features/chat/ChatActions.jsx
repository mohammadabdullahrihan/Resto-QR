import { useTranslation } from 'react-i18next';
import { ExternalLink, Phone } from 'lucide-react';
import { cx, WhatsAppIcon } from '../../components/ui/index.js';
import { CONTACT } from '../marketing/site.js';

// The ways to reach a person (docs/02 H11): WhatsApp with the visitor's question already typed in, and a phone call. They exist only when
// VITE_CONTACT_PHONE is set (`CONTACT`); without it nothing here renders and the chat points to the contact page instead.

/** wa.me link; the question (the last one typed) is URL-encoded as the message text. */
export const whatsappHref = (text) => `https://wa.me/${CONTACT}${text?.trim() ? `?text=${encodeURIComponent(text.trim())}` : ''}`;

const BTN = 'ui-btn min-h-11 min-w-0 rounded-lg px-3 py-2 text-center text-sm leading-snug';

/** The WhatsApp button. `solid` = the primary fill (inside a message), otherwise the quiet outlined one. */
export function WhatsAppButton({ text, solid = false, className }) {
  const { t } = useTranslation();
  if (!CONTACT) return null;
  return (
    <a href={whatsappHref(text)} target="_blank" rel="noopener noreferrer" className={cx(BTN, solid ? 'ui-btn-primary' : 'ui-btn-secondary', className)}>
      <WhatsAppIcon className="size-5 shrink-0" />
      <span>{t('chat.human.whatsapp')}</span>
      <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
      <span className="sr-only">{t('chat.human.newTab')}</span>
    </a>
  );
}

export function CallButton({ className }) {
  const { t } = useTranslation();
  if (!CONTACT) return null;
  return (
    <a href={`tel:+${CONTACT}`} className={cx(BTN, 'ui-btn-secondary', className)}>
      <Phone aria-hidden="true" className="size-5 shrink-0" />
      <span>{t('chat.human.call')}</span>
    </a>
  );
}

/** The permanent row under the conversation (and under the start form). Nothing at all without a contact number. */
export default function ChatActions({ text }) {
  const { t } = useTranslation();
  if (!CONTACT) return null;
  return (
    <div role="group" aria-label={t('chat.human.group')} className="flex gap-2 border-t border-border-soft px-4 pb-3 pt-3">
      <WhatsAppButton text={text} className="flex-1" />
      <CallButton />
    </div>
  );
}
