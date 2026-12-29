import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Star } from 'lucide-react';
import { Banner, Button, Textarea, cx } from '../../components/ui/index.js';
import Stars from '../../components/Stars.jsx';
import { errorMessage } from '../../lib/errors.js';
import { useGiveFeedback } from './orderApi.js';

// The guest rates a served order with 1-5 stars and, if they like, a few words (D94). No name, no phone, nothing leaves the
// restaurant: only the owner and manager read it. Motion is CSS only (the guest app carries no animation library) and is
// dropped for people who ask for less movement. The sent state is remembered on this phone so the card does not ask twice.
const MAX = 300;
const memo = (orderId) => `rq-feedback-${orderId}`;
const remembered = (orderId) => {
  try {
    return Number(localStorage.getItem(memo(orderId))) || 0;
  } catch {
    return 0; // storage blocked (private mode): the server still answers a second rating with the first one
  }
};
const remember = (orderId, rating) => {
  try {
    localStorage.setItem(memo(orderId), String(rating));
  } catch {
    /* nothing to do: the card simply asks again next visit */
  }
};

export default function FeedbackCard({ orderId }) {
  const { t } = useTranslation();
  const give = useGiveFeedback(orderId);
  const [sent, setSent] = useState(() => remembered(orderId));
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState(null);

  if (sent) {
    return (
      <section role="status" className="flex items-center gap-3 rounded-3xl border border-border bg-surface p-5 elevate-sm motion-safe:animate-pop-in">
        <Stars value={sent} size="size-6" label={t('customer.feedback.given', { count: sent })} />
        <p className="font-medium text-text">{t('customer.feedback.thanks')}</p>
      </section>
    );
  }

  async function submit() {
    setError(null);
    try {
      const { feedback } = await give.mutateAsync({ rating, ...(comment.trim() && { comment: comment.trim() }) });
      remember(orderId, feedback.rating);
      setSent(feedback.rating);
    } catch (err) {
      setError(errorMessage(t, err));
    }
  }

  return (
    <section aria-labelledby="feedback-title" className="space-y-3 rounded-3xl border border-border bg-surface p-5 elevate-sm">
      <div>
        <h2 id="feedback-title" className="type-subheading text-text">
          {t('customer.feedback.title')}
        </h2>
        <p className="type-meta">{t('customer.feedback.hint')}</p>
      </div>
      <div role="group" aria-label={t('customer.feedback.title')} className="flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={rating === n}
            aria-label={t('customer.feedback.star', { count: n })}
            onClick={() => setRating(n)}
            className="flex size-12 items-center justify-center rounded-full transition-ui hover:bg-surface-2 active:scale-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <Star aria-hidden="true" className={cx('size-8 transition-ui', n <= rating ? 'fill-warning text-warning motion-safe:animate-pop-in' : 'text-border-strong')} />
          </button>
        ))}
      </div>
      {rating > 0 && (
        <div className="space-y-3 motion-safe:animate-fade-in">
          <Textarea label={t('customer.feedback.comment')} value={comment} onChange={(e) => setComment(e.target.value.slice(0, MAX))} maxLength={MAX} rows={3} autoComplete="off" />
          {error && <Banner tone="danger">{error}</Banner>}
          <Button size="lg" className="w-full" loading={give.isPending} onClick={submit}>
            {t('customer.feedback.send')}
          </Button>
        </div>
      )}
    </section>
  );
}
