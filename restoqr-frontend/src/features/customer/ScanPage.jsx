import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Camera, CameraOff, QrCode } from 'lucide-react';
import { Banner, Button, cx } from '../../components/ui/index.js';
import InstallCard from './InstallCard.jsx';
import { scannerSupport, tablePathFromQr } from './scanQr.js';

// The guest app's start screen (D99): the installed app opens here, the camera reads the table's QR with the browser's own
// BarcodeDetector (no library, nothing is uploaded or stored: frames never leave the phone) and the menu opens. The chunk is named
// ScanPage, not Customer*, so it is not part of a guest's first load. A phone without the reader (iPhone Safari) is told to use
// its camera app, which opens the same address.
const FRAME_MS = 250;

const Corner = ({ className }) => <span aria-hidden="true" className={cx('absolute size-10 border-primary', className)} />;

export default function ScanPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const stopRef = useRef(() => {});
  const [phase, setPhase] = useState(() => (scannerSupport() === 'ok' ? 'idle' : 'unsupported'));
  const [foreign, setForeign] = useState(false);

  useEffect(() => () => stopRef.current(), []);

  const start = useCallback(async () => {
    if (phase === 'starting' || phase === 'scanning') return;
    setPhase('starting');
    setForeign(false);
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
    } catch (err) {
      setPhase(err?.name === 'NotAllowedError' || err?.name === 'SecurityError' ? 'denied' : 'error');
      return;
    }
    let live = true;
    let timer = 0;
    const stop = () => {
      live = false;
      clearTimeout(timer);
      stream.getTracks().forEach((track) => track.stop());
      if (videoRef.current) videoRef.current.srcObject = null;
    };
    stopRef.current = stop;
    try {
      const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      const video = videoRef.current;
      video.srcObject = stream;
      await video.play();
      setPhase('scanning');
      const tick = async () => {
        if (!live) return;
        try {
          const codes = await detector.detect(video);
          for (const code of codes) {
            const path = tablePathFromQr(code.rawValue);
            if (path) {
              stop();
              navigator.vibrate?.(30);
              navigate(path);
              return;
            }
          }
          setForeign(codes.length > 0);
        } catch {
          /* a frame that could not be read: try the next one */
        }
        if (live) timer = setTimeout(tick, FRAME_MS);
      };
      tick();
    } catch {
      stop();
      setPhase('error');
    }
  }, [navigate, phase]);

  const scanning = phase === 'scanning';
  const live = scanning || phase === 'starting';
  const note = foreign ? t('customer.scan.foreign') : t(`customer.scan.${phase}`);

  return (
    <main className="mx-auto flex min-h-screen-dvh w-customer flex-col gap-5 p-4 pt-safe pb-safe">
      <header className="space-y-1 pt-4 text-center">
        <h1 className="text-2xl font-bold text-text">{t('customer.scan.title')}</h1>
        <p className="text-text-2">{t('customer.scan.lead')}</p>
      </header>

      {phase !== 'unsupported' && (
        <div className="relative mx-auto aspect-square w-full overflow-hidden rounded-3xl border border-border bg-surface-2 elevate-md">
          <video ref={videoRef} muted playsInline aria-label={t('customer.scan.cameraLabel')} className={cx('absolute inset-0 size-full object-cover', !live && 'hidden')} />
          {!live && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center motion-safe:animate-fade-in">
              <span aria-hidden="true" className="flex size-20 items-center justify-center rounded-3xl bg-brand-soft text-primary elevate-sm">
                {phase === 'denied' ? <CameraOff className="size-10" /> : <QrCode className="size-10" />}
              </span>
              <Button onClick={start}>
                <Camera aria-hidden="true" className="size-5" />
                {phase === 'idle' ? t('customer.scan.start') : t('customer.scan.retry')}
              </Button>
            </div>
          )}
          {live && (
            <>
              <Corner className="left-4 top-4 rounded-tl-2xl border-l-4 border-t-4" />
              <Corner className="right-4 top-4 rounded-tr-2xl border-r-4 border-t-4" />
              <Corner className="bottom-4 left-4 rounded-bl-2xl border-b-4 border-l-4" />
              <Corner className="bottom-4 right-4 rounded-br-2xl border-b-4 border-r-4" />
              {scanning && <span aria-hidden="true" className="scan-sweep absolute inset-0 border-b-2 border-primary motion-reduce:hidden" />}
            </>
          )}
        </div>
      )}

      <div role="status" aria-live="polite">
        {phase === 'unsupported' ? (
          <Banner tone="info">{t('customer.scan.unsupported')}</Banner>
        ) : phase === 'denied' || phase === 'error' || foreign ? (
          <Banner tone="warning">{note}</Banner>
        ) : (
          <p className="text-center text-text-2">{note}</p>
        )}
      </div>

      <InstallCard />
    </main>
  );
}
