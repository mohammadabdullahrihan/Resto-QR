import { Component } from 'react';
import { withTranslation } from 'react-i18next';
import { captureException } from '../lib/monitoring.js';
import { Button, Card } from './ui/index.js';

// The last line of defence: a render crash shows a card with Reload instead of a white screen,
// and is reported. Per-screen fetch errors are handled where they happen (docs/02 §2.4).
class Boundary extends Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    captureException(error, { componentStack: info?.componentStack });
  }

  render() {
    const { t, children } = this.props;
    if (!this.state.failed) return children;
    return (
      <main className="mx-auto flex min-h-screen-dvh w-customer flex-col justify-center p-4">
        <Card role="alert" className="space-y-3 text-center">
          <h1 className="text-2xl font-bold">{t('app.crashTitle')}</h1>
          <p className="text-text-2">{t('app.crashBody')}</p>
          <Button onClick={() => window.location.reload()}>{t('app.reload')}</Button>
        </Card>
      </main>
    );
  }
}

export default withTranslation()(Boundary);
