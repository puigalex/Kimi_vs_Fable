// ============================================================
// Entrada: teclado + ratón (pointer lock con fallback de arrastre).
// Robusto ante cualquier distribución de teclado: se registra
// tanto e.code (posición física) como e.key (tecla etiquetada),
// y se aceptan flechas como alternativa a WASD.
// ============================================================

// Devuelve todos los códigos equivalentes a la pulsación
function codesFor(e) {
  const out = [e.code];
  if (e.key && e.key.length === 1) {
    const k = e.key.toUpperCase();
    if ((k >= 'A' && k <= 'Z') || (k >= '0' && k <= '9')) out.push('Key' + k);
  }
  return out;
}

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.dragging = false;
    this.pointerLocked = false;
    // Acciones de un solo disparo (se consumen cada frame)
    this.pressed = new Set();
    this.clicked = false;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      for (const c of codesFor(e)) { this.keys.add(c); this.pressed.add(c); }
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        e.preventDefault();
      }
    });
    window.addEventListener('keyup', (e) => {
      for (const c of codesFor(e)) this.keys.delete(c);
    });
    window.addEventListener('blur', () => this.keys.clear());

    document.addEventListener('pointerlockchange', () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      if (this.onLockChange) this.onLockChange(this.pointerLocked);
    });

    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { this.dragging = true; this.clicked = true; }
    });
    window.addEventListener('mouseup', () => { this.dragging = false; });
    window.addEventListener('mousemove', (e) => {
      if (this.pointerLocked || this.dragging) {
        this.mouseDX += e.movementX;
        this.mouseDY += e.movementY;
      }
    });
  }

  requestLock() {
    if (!this.pointerLocked) {
      try { this.canvas.requestPointerLock(); } catch (_) { /* fallback: arrastre */ }
    }
  }

  down(code) { return this.keys.has(code); }

  downAny(codes) {
    for (const c of codes) if (this.keys.has(c)) return true;
    return false;
  }

  // Devuelve true una sola vez por pulsación
  consume(code) {
    if (this.pressed.has(code)) { this.pressed.delete(code); return true; }
    return false;
  }

  consumeAny(codes) {
    for (const c of codes) if (this.pressed.has(c)) { this.pressed.delete(c); return true; }
    return false;
  }

  consumeClick() {
    if (this.clicked) { this.clicked = false; return true; }
    return false;
  }

  // Lee y resetea el delta acumulado del ratón
  takeMouse() {
    const d = { dx: this.mouseDX, dy: this.mouseDY };
    this.mouseDX = 0; this.mouseDY = 0;
    return d;
  }

  endFrame() {
    this.pressed.clear();
    this.clicked = false;
  }
}
