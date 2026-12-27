/** Glisser, molette et pincement sur une zone, à la souris comme au doigt. */
export function gestes(zone: HTMLElement, actif: () => boolean, glisser: (dx: number, dy: number, decaler: boolean) => void, zoomer: (k: number) => void) {
  const doigts = new Map<number, { x: number; y: number }>();
  zone.addEventListener('pointerdown', (e) => {
    if (!actif() || (e.target as HTMLElement).closest('button, input, label, section')) return;
    doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { zone.setPointerCapture(e.pointerId); } catch { /* pointeur déjà relâché */ }
  });
  zone.addEventListener('pointermove', (e) => {
    const d = doigts.get(e.pointerId);
    if (!d) return;
    if (!actif()) { doigts.clear(); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (doigts.size === 1) glisser(dx, dy, e.shiftKey || (e.buttons & 2) > 0);
    else {
      const autre = [...doigts].find(([i]) => i !== e.pointerId)![1], avant = Math.hypot(d.x - autre.x, d.y - autre.y), apres = Math.hypot(e.clientX - autre.x, e.clientY - autre.y);
      if (avant > 0 && apres > 0) zoomer(avant / apres);
      glisser(dx / 2, dy / 2, true);
    }
    d.x = e.clientX; d.y = e.clientY;
  });
  for (const t of ['pointerup', 'pointercancel'] as const) zone.addEventListener(t, (e) => doigts.delete(e.pointerId));
  zone.addEventListener('wheel', (e) => { if (actif() && !(e.target as HTMLElement).closest('section')) { e.preventDefault(); zoomer(Math.exp(e.deltaY * .001)); } }, { passive: false });
  zone.addEventListener('contextmenu', (e) => { if (actif()) e.preventDefault(); });
}
