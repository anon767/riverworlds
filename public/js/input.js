import { BTN } from '/shared/sim.js';

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.mouse = { x: 0, y: 0, left: false, right: false, inside: false };
    this.handlers = {};
    this.touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.stick = null;
    this.typing = () => false;

    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.emit('press', e.code, e);
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.left = this.mouse.right = false; });
    canvas.addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.inside = true; this.emit('move'); });
    canvas.addEventListener('mouseleave', () => { this.mouse.inside = false; });
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this.mouse.left = true;
      if (e.button === 2) this.mouse.right = true;
      this.emit('down', e);
    });
    addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
      this.emit('up', e);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.emit('wheel', Math.sign(e.deltaY)); }, { passive: false });

    if (this.touch) this.setupTouch(canvas);
  }

  on(n, f) { (this.handlers[n] ||= []).push(f); }
  emit(n, ...a) { for (const f of this.handlers[n] || []) f(...a); }

  setupTouch(canvas) {
    const el = document.getElementById('stick');
    const knob = el.querySelector('.knob');
    el.hidden = false;
    const R = 50;
    canvas.addEventListener('touchstart', (e) => {
      // a stick whose finger is gone (its touchend went missing, e.g. a dialog opened mid-drag) is dropped
      if (this.stick && ![...e.touches].some((t) => t.identifier === this.stick.id)) this.dropStick();
      for (const t of e.changedTouches) {
        // the whole left half is a floating joystick (the ⚔️ button and taps on the right do the fighting)
        if (!this.stick && t.clientX < innerWidth * 0.5 && !this.buildTouch) {
          this.stick = { id: t.identifier, ox: t.clientX, oy: t.clientY, dx: 0, dy: 0 };
          el.style.left = `${t.clientX}px`; el.style.top = `${t.clientY}px`;
          el.classList.add('on');
        } else {
          this.mouse.x = t.clientX; this.mouse.y = t.clientY; this.mouse.left = true; this.mouse.inside = true;
          this.emit('down', { button: 0, touch: true });
        }
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (this.stick && t.identifier === this.stick.id) {
          let dx = t.clientX - this.stick.ox, dy = t.clientY - this.stick.oy;
          const d = Math.hypot(dx, dy);
          // dragged past the rim: the base follows the finger, so turning around responds at once
          // (a fixed base meant sliding all the way back past where you first touched)
          if (d > R) {
            this.stick.ox += dx - dx * R / d; this.stick.oy += dy - dy * R / d;
            dx *= R / d; dy *= R / d;
            el.style.left = `${this.stick.ox}px`; el.style.top = `${this.stick.oy}px`;
          }
          this.stick.dx = dx; this.stick.dy = dy;
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
        } else { this.mouse.x = t.clientX; this.mouse.y = t.clientY; this.emit('move'); }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.stick && t.identifier === this.stick.id) this.dropStick();
        else { this.mouse.left = false; this.emit('up', { button: 0, touch: true }); }
      }
    };
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);
    this.dropStick = () => { this.stick = null; el.classList.remove('on'); knob.style.transform = ''; };
    addEventListener('blur', () => this.dropStick());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.dropStick(); });
  }

  buttons() {
    if (this.typing()) return 0;
    const k = this.keys;
    let b = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) b |= BTN.LEFT;
    if (k.has('KeyD') || k.has('ArrowRight')) b |= BTN.RIGHT;
    if (k.has('KeyW') || k.has('ArrowUp')) b |= BTN.UP;
    if (k.has('KeyS') || k.has('ArrowDown')) b |= BTN.DOWN;
    if (k.has('ShiftLeft') || k.has('ShiftRight')) b |= BTN.SPRINT;
    const s = this.stick;
    if (s) {
      // eight even 45° sectors past a small round dead zone (per-axis thresholds made straight
      // lines drift into diagonals and small pushes do nothing)
      if (Math.hypot(s.dx, s.dy) > 10) {
        const sec = Math.round(Math.atan2(s.dy, s.dx) / (Math.PI / 4)) & 7; // 0 = right, 2 = down
        b |= [BTN.RIGHT, BTN.RIGHT | BTN.DOWN, BTN.DOWN, BTN.DOWN | BTN.LEFT, BTN.LEFT, BTN.LEFT | BTN.UP, BTN.UP, BTN.UP | BTN.RIGHT][sec];
      }
      // no sprint from the stick: a full push is the normal walking pace (it used to sprint, far too fast on a phone)
    }
    return b;
  }
}
