import { useRef } from 'react';
import { Bell, Box, Obj, QrGlyph } from '../../components/scene/Solids.jsx';
import { useSceneMotion } from '../../components/scene/useSceneMotion.js';
import { KitchenTicket, MenuScreen, ReceiptSlip } from './ProductPreview.jsx';

// The hero picture: a small restaurant table in isometric-ish 3D (CSS perspective + preserve-3d, flat tones, no library). A phone
// shows the guest's real menu, a QR stand on the table, a service bell, and the kitchen ticket and the bill float beside it.
// Sizes, positions and motion are the s3-* classes at the end of index.css. Decorative, so aria-hidden; the page text around it says
// the same. On phones only the phone, table, stand and bell are drawn (the floating pair is hidden by CSS) and the tilt is off.
const LEGS = ['s3-at-leg1', 's3-at-leg2', 's3-at-leg3', 's3-at-leg4'];

export default function Scene3D() {
  const stage = useRef(null);
  useSceneMotion(stage);
  return (
    <div ref={stage} aria-hidden="true" className="s3-stage">
      <div className="s3-world">
        {LEGS.map((at) => (
          <Obj key={at} at={at}>
            <Box className="s3-leg s3-m-ink s3-in1" />
          </Obj>
        ))}
        <Obj at="s3-at-table">
          <Box className="s3-table s3-m-paper s3-in1" />
        </Obj>

        <Obj at="s3-at-phone" motion="s3-sway">
          <Box className="s3-phone s3-m-ink s3-in2" frontClassName="s3-phone-front" front={<div className="s3-phone-screen"><MenuScreen /></div>} />
        </Obj>

        <Obj at="s3-at-tent">
          <Box className="s3-tent s3-m-card s3-in3" frontClassName="s3-tent-front" front={<QrGlyph className="size-full" />} />
        </Obj>

        <Obj at="s3-at-bell">
          <Bell className="s3-m-brand s3-in4" />
        </Obj>

        <Obj at="s3-at-ticket" motion="s3-float s3-t1" className="max-md:hidden">
          <Box className="s3-ticket s3-m-ink s3-in4" frontClassName="s3-ticket-front" front={<KitchenTicket />} />
        </Obj>

        <Obj at="s3-at-receipt" motion="s3-float s3-t2" className="max-md:hidden">
          <Box className="s3-receipt s3-m-paper s3-in5" frontClassName="s3-receipt-front" front={<ReceiptSlip />} />
        </Obj>
      </div>
    </div>
  );
}
