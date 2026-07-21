// Sonido procedural con WebAudio (sin assets). El contexto se crea/reanuda
// con el primer gesto del usuario para cumplir la política de autoplay.

let ctx = null;
let noiseBuffer = null;

function ensure() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 0.15, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

export function unlockAudio() {
  ensure();
}

// Disparo: ráfaga de ruido filtrada con envolvente corta
export function playShot(isSmg) {
  const c = ensure();
  if (!c || c.state !== 'running') return;
  try {
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isSmg ? 2600 : 1700;
    const gain = c.createGain();
    const t = c.currentTime;
    gain.gain.setValueAtTime(isSmg ? 0.25 : 0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + (isSmg ? 0.08 : 0.14));
    src.connect(filter).connect(gain).connect(c.destination);
    src.start(t);
    src.stop(t + 0.15);
  } catch { /* sin audio no pasa nada */ }
}

// Blip corto para recogibles
export function playPickup(freq = 880) {
  const c = ensure();
  if (!c || c.state !== 'running') return;
  try {
    const osc = c.createOscillator();
    osc.type = 'square';
    const gain = c.createGain();
    const t = c.currentTime;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.6, t + 0.08);
    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(gain).connect(c.destination);
    osc.start(t);
    osc.stop(t + 0.13);
  } catch { /* sin audio no pasa nada */ }
}
