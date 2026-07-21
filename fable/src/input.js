// Captura de teclado y ratón. Expone un estado simple que consumen
// el jugador, los vehículos y la cámara.

export class Input {
  constructor(domElement) {
    this.keys = new Set();
    this.pressed = new Set();      // teclas pulsadas este frame (se limpian en endFrame)
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.dragging = false;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keys.clear();
    });

    this.mouseHeld = false;
    domElement.addEventListener('mousedown', (e) => {
      if (e.button === 0) {
        this.dragging = true;
        this.mouseHeld = true;
        this.pressed.add('Mouse0');
      }
    });
    window.addEventListener('mouseup', () => {
      this.dragging = false;
      this.mouseHeld = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (this.dragging) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
    domElement.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  down(code) { return this.keys.has(code); }
  justPressed(code) { return this.pressed.has(code); }

  // Ejes ya combinados (WASD + flechas)
  get forward() { return (this.down('KeyW') || this.down('ArrowUp') ? 1 : 0) - (this.down('KeyS') || this.down('ArrowDown') ? 1 : 0); }
  get side()    { return (this.down('KeyD') || this.down('ArrowRight') ? 1 : 0) - (this.down('KeyA') || this.down('ArrowLeft') ? 1 : 0); }
  get run()     { return this.down('ShiftLeft') || this.down('ShiftRight'); }
  get brake()   { return this.down('Space'); }
  get fireHeld() { return this.mouseHeld || this.down('KeyF') || this.down('ControlLeft'); }

  consumeMouse() {
    const d = { x: this.mouseDX, y: this.mouseDY };
    this.mouseDX = 0;
    this.mouseDY = 0;
    return d;
  }

  endFrame() {
    this.pressed.clear();
  }
}
