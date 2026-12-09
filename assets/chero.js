// A/B variant C of the home page's first screen: the visitor pulls a roller blind down
// over a window with a passer-by outside. Ported from design/homepage-v2 (showcase.js).
// The scene is drawn in the 1673×940 coordinate space of the room photo; the window
// opening runs from (860,108)–(1302,52) at the top to (860,771)–(1302,782) at the bottom.
(function(){
  const hero = document.getElementById('cHero');
  if(!hero) return;
  const shown = () => getComputedStyle(hero).display !== 'none';
  if(shown()) start();
  else document.addEventListener('fsh-ab', function once(){
    if(!shown()) return;
    document.removeEventListener('fsh-ab', once);
    start();
  });

  function start(){
    const $ = s => hero.querySelector(s);
    // The photos have no src in the page, so visitors of variants A and B never download
    // them; fill them in now. An image the admin replaced (it set src) is left alone.
    hero.querySelectorAll('source[data-srcset]').forEach(el => { if(!el.srcset) el.srcset = el.dataset.srcset; });
    hero.querySelectorAll('img[data-src]').forEach(el => { if(!el.getAttribute('src')) el.src = el.dataset.src; });
    hero.querySelectorAll('image[data-href]').forEach(el => { if(!el.getAttribute('href')) el.setAttribute('href', el.dataset.href); });
    const stage = $('.chero-stage'), control = $('.chero-ctl'), grip = $('.chero-grip'), msg = $('.chero-msg'),
          cloth = $('.chero-cloth'), outline = $('.chero-outline'), dim = $('.chero-dim'), rail = $('.chero-rail'),
          roll = $('.chero-roll'), end = $('.chero-end'), seam = $('.chero-seam'), msgSrc = $('.chero-msg-src'), msgTx = $('.chero-msg-tx');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let current = 0, target = 0, frame = 0, last = 0, drag = null, geo = null, status = '';

    // value: 0 = blind up (window clear), 100 = blind fully down.
    function scene(value){
      const v = Number.isFinite(+value) ? Math.max(0, Math.min(100, +value)) : 0;
      const p = 1 - v / 100;
      return { p, leftY: 82 * (1 - p) + 11.5 * p, rightY: 83.2 * (1 - p) + 5.5 * p,
               travel: 662.7 * p, rollR: Math.sqrt(121 + 135 * p), lightFront: 140 - 180 * p };
    }
    function measure(){
      const s = stage.getBoundingClientRect(), h = hero.getBoundingClientRect();
      // off: how far below the roller the handle sits while the blind is up
      const off = Math.max(26, s.height * .047);
      geo = { left: s.left - h.left, top: s.top - h.top, width: s.width, height: s.height, off,
              travel: s.height * (776.44 - 79.9) / 940 - off };
      paint(current);
    }
    function paint(value){
      const { p, leftY, rightY, travel, rollR, lightFront } = scene(value);
      const shear = -p * (730.38 - 662.7) / 442;
      cloth.setAttribute('transform', `matrix(1 ${shear} 0 1 0 ${-travel - shear * 860})`);
      outline.setAttribute('d', `M860 108.1 L1302 51.7 L1302 ${rightY * 9.4} L860 ${leftY * 9.4}Z`);
      rail.setAttribute('d', `M860 ${leftY * 9.4} L1302 ${rightY * 9.4}`);
      rail.style.opacity = String(Math.min(1, (1 - p) * 25));
      roll.setAttribute('y', -rollR); roll.setAttribute('height', rollR * 2); end.setAttribute('ry', rollR);
      const angle = travel / 14;
      seam.setAttribute('transform', `translate(0 ${Math.sin(angle) * rollR * .82})`);
      seam.style.opacity = String(Math.max(0, Math.cos(angle)) * .65);
      dim.style.setProperty('--light-front', `${lightFront}%`);
      hero.classList.toggle('is-up', value <= 1);
      if(geo){
        msg.style.left = `${geo.left + geo.width * 1081 / 1673}px`;
        msg.style.top = `${geo.top + geo.height * .46}px`;
        msg.style.width = `${geo.width * 442 / 1673 - 28}px`;
        grip.style.left = `${geo.left + geo.width * 1081 / 1673}px`;
        grip.style.top = `${geo.top + geo.height * (leftY + rightY) / 200 + geo.off * p}px`;
      }
      const r = Math.round(value);
      grip.setAttribute('aria-valuenow', r);
      grip.setAttribute('aria-valuetext', r === 0 ? 'Штора повністю відкрита' : r === 100 ? 'Штора повністю закрита' : `Штора закрита на ${r}%`);
      const next = value >= 99.9 ? 'closed' : value <= 3 ? 'open' : 'moving';
      if(status !== next){
        status = next;
        msgTx.textContent = next === 'closed' ? ((msgSrc && msgSrc.textContent.trim()) || 'Тепер лише ви.') : '';
        hero.classList.toggle('is-private', next === 'closed');
      }
      grip.classList.toggle('is-closed', value >= 97);
    }
    function advance(cur, to, dt){
      const n = cur + (to - cur) * (1 - Math.exp(-Math.min(dt, 64) / 150));
      return Math.abs(n - to) < .015 ? to : n;
    }
    function stop(){ cancelAnimationFrame(frame); frame = 0; last = 0; }
    function tick(t){
      current = advance(current, target, last ? t - last : 16); last = t; paint(current);
      if(current !== target) frame = requestAnimationFrame(tick); else { frame = 0; last = 0; }
    }
    function set(value, now){
      target = Math.max(0, Math.min(100, value));
      if(now || reduced.matches){ stop(); current = target; paint(current); }
      else if(!frame) frame = requestAnimationFrame(tick);
    }
    const engage = () => hero.classList.add('has-interacted');

    grip.addEventListener('pointerdown', e => {
      if(drag || !e.isPrimary || e.button !== 0) return;
      e.preventDefault(); engage(); stop(); target = current; measure();
      drag = { id: e.pointerId, y: e.clientY, value: current, travel: geo.travel, moved: false };
      grip.setPointerCapture(e.pointerId); grip.classList.add('is-dragging'); grip.focus({ preventScroll: true });
    });
    grip.addEventListener('pointermove', e => {
      if(!drag || e.pointerId !== drag.id) return;
      const d = e.clientY - drag.y;
      if(Math.abs(d) > 4) drag.moved = true;
      set(drag.travel > 0 ? drag.value + d / drag.travel * 100 : drag.value, true);
    });
    function finish(e, cancelled){
      if(!drag || e.pointerId !== drag.id) return;
      const was = drag; drag = null; grip.classList.remove('is-dragging');
      if(grip.hasPointerCapture && grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId);
      if(cancelled) return;
      // a drag snaps near the ends; a tap toggles open / closed
      set(was.moved ? (current < 3 ? 0 : current > 97 ? 100 : current) : (current >= 50 ? 0 : 100));
    }
    grip.addEventListener('pointerup', e => finish(e, false));
    grip.addEventListener('pointercancel', e => finish(e, true));
    grip.addEventListener('lostpointercapture', e => finish(e, true));
    grip.addEventListener('keydown', e => {
      const map = { ArrowDown: target + 5, ArrowRight: target + 5, ArrowUp: target - 5, ArrowLeft: target - 5,
                    PageDown: target + 20, PageUp: target - 20, Home: 0, End: 100,
                    Enter: target >= 50 ? 0 : 100, ' ': target >= 50 ? 0 : 100 };
      if(!(e.key in map)) return;
      e.preventDefault(); engage(); set(map[e.key]);
    });
    if(reduced.addEventListener) reduced.addEventListener('change', () => { if(reduced.matches) set(target, true); });

    // Show the handle once both photos are in, so the blind never draws without its cloth.
    const imgs = [...stage.querySelectorAll('img')];
    const extra = ['.chero-cloth-src', '.chero-sill'].map(sel => {
      const i = new Image(); const el = $(sel);
      if(el) i.src = el.getAttribute('href');
      return i;
    }).filter(i => i.src);
    const ready = () => {
      if([...imgs, ...extra].every(i => i.complete && i.naturalWidth)){ control.hidden = false; measure(); }
    };
    [...imgs, ...extra].forEach(i => i.addEventListener('load', ready));
    ready();
    if('ResizeObserver' in window) new ResizeObserver(() => { if(drag) finish({ pointerId: drag.id }, true); measure(); }).observe(hero);
    addEventListener('resize', measure, { passive: true });
    measure();
  }
})();
