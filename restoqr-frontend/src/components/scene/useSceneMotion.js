import { useEffect } from 'react';

// Drives the CSS custom properties the 3D scene reads (see "3D scene" in index.css): --s3-rx / --s3-ry (a gentle tilt that follows the
// mouse, desktop only) and --s3-p (0..1, how far the page has scrolled past the scene's host). Values are eased in one rAF loop and
// written with style.setProperty, so no style attribute is ever in the markup (production CSP). Offscreen, the idle animations are
// paused (data-live). With reduced motion nothing here runs and the scene stays in its resting pose.
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const media = (q) => (typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(q) : null);

export function useSceneMotion(stageRef, { tilt = true } = {}) {
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || media('(prefers-reduced-motion: reduce)')?.matches) return undefined;
    const host = stage.closest('[data-scene-host]') ?? stage;
    const canTilt = tilt && !!media('(hover: hover) and (pointer: fine)')?.matches;
    const state = { tx: 0, ty: 0, tp: 0, x: 0, y: 0, p: 0, raf: 0, visible: true };

    const write = () => {
      stage.style.setProperty('--s3-ry', state.x.toFixed(3));
      stage.style.setProperty('--s3-rx', state.y.toFixed(3));
      stage.style.setProperty('--s3-p', state.p.toFixed(4));
    };
    const frame = () => {
      state.raf = 0;
      state.x += (state.tx - state.x) * 0.08;
      state.y += (state.ty - state.y) * 0.08;
      state.p += (state.tp - state.p) * 0.12;
      write();
      if (Math.abs(state.tx - state.x) + Math.abs(state.ty - state.y) + Math.abs(state.tp - state.p) > 0.002) kick();
    };
    function kick() {
      if (!state.raf && state.visible) state.raf = requestAnimationFrame(frame);
    }

    const onMove = (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const r = host.getBoundingClientRect();
      const nx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
      const ny = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
      state.tx = nx * 9; // degrees of yaw
      state.ty = -ny * 5; // degrees of pitch
      kick();
    };
    const onLeave = () => {
      state.tx = 0;
      state.ty = 0;
      kick();
    };
    const onScroll = () => {
      const r = host.getBoundingClientRect();
      state.tp = clamp(-r.top / Math.max(r.height * 0.9, 1), 0, 1);
      kick();
    };

    if (canTilt) {
      host.addEventListener('pointermove', onMove, { passive: true });
      host.addEventListener('pointerleave', onLeave);
    }
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    let io;
    if (typeof IntersectionObserver !== 'undefined') {
      io = new IntersectionObserver(([entry]) => {
        state.visible = entry.isIntersecting;
        stage.dataset.live = entry.isIntersecting ? 'on' : 'off';
        if (entry.isIntersecting) kick();
      });
      io.observe(stage);
    }

    return () => {
      host.removeEventListener('pointermove', onMove);
      host.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('scroll', onScroll);
      io?.disconnect();
      if (state.raf) cancelAnimationFrame(state.raf);
    };
  }, [stageRef, tilt]);
}
