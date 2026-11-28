// Keyboard + mouse state tracker
export class Input {
  constructor(dom) {
    this.dom = dom;
    this.keys = new Set();
    this.pressed = new Set();
    this.mouse = { x: 0, y: 0, nx: 0, ny: 0, dx: 0, dy: 0, wheel: 0, buttons: 0, clicked: [], down: [false, false, false], dragDist: 0 };
    this.enabled = true;
    this.locked = false;
    this.onClick = null;
    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.keys.has(e.code)) this.pressed.add(e.code);
      this.keys.add(e.code);
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.down = [false, false, false]; });
    dom.addEventListener('contextmenu', (e) => e.preventDefault());
    dom.addEventListener('mousedown', (e) => {
      this.mouse.down[e.button] = true;
      this.mouse.dragDist = 0;
      this.mouse.downX = e.clientX;
      this.mouse.downY = e.clientY;
      if (e.button === 1) e.preventDefault();
    });
    window.addEventListener('mouseup', (e) => {
      if (this.mouse.down[e.button] && this.mouse.dragDist < 6 && e.target === this.dom) this.mouse.clicked.push(e.button);
      this.mouse.down[e.button] = false;
    });
    window.addEventListener('mousemove', (e) => {
      const r = this.dom.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left;
      this.mouse.y = e.clientY - r.top;
      this.mouse.nx = (this.mouse.x / r.width) * 2 - 1;
      this.mouse.ny = -(this.mouse.y / r.height) * 2 + 1;
      this.mouse.dx += e.movementX || 0;
      this.mouse.dy += e.movementY || 0;
      if (this.mouse.down[0] || this.mouse.down[1] || this.mouse.down[2]) this.mouse.dragDist += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    });
    dom.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.mouse.wheel += Math.sign(e.deltaY) * Math.min(3, Math.abs(e.deltaY) / 60 + 0.5);
    }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.dom; });
  }
  key(code) { return this.enabled && this.keys.has(code); }
  wasPressed(code) { return this.enabled && this.pressed.has(code); }
  axis(neg, pos) { return (this.key(pos) ? 1 : 0) - (this.key(neg) ? 1 : 0); }
  endFrame() {
    this.pressed.clear();
    this.mouse.dx = 0;
    this.mouse.dy = 0;
    this.mouse.wheel = 0;
    this.mouse.clicked.length = 0;
  }
  lock() { if (!this.locked) this.dom.requestPointerLock?.(); }
  unlock() { if (this.locked) document.exitPointerLock?.(); }
}
