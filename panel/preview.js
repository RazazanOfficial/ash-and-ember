const samples = {
  typescript: {
    label: 'TypeScript',
    source: [
      'type Bonfire = { name: string; kindled: boolean };',
      '',
      'function kindle(name: string): Bonfire {',
      '  // Keep an ember for the road.',
      '  const embers = 3;',
      '  return { name, kindled: embers > 0 };',
      '}',
    ].join('\n'),
  },
  javascript: {
    label: 'JavaScript',
    source: [
      'function countEmbers(inventory) {',
      '  return inventory.filter(item => item.kind === "ember").length;',
      '}',
      '',
      'const inventory = [{ kind: "ember" }, { kind: "ash" }];',
      'console.log(countEmbers(inventory));',
    ].join('\n'),
  },
  python: {
    label: 'Python',
    source: [
      'def kindle(name: str, embers: int = 3) -> dict:',
      '    # Keep an ember for the road.',
      '    if embers <= 0:',
      '        return {"name": name, "lit": False}',
      '    return {"name": name, "lit": True}',
      '',
      'bonfire = kindle("Firelink Shrine")',
    ].join('\n'),
  },
  csharp: {
    label: 'C#',
    source: [
      'public record Bonfire(string Name, bool Lit);',
      '',
      'static Bonfire Kindle(string name, int embers = 3)',
      '{',
      '    // An ember lights the way.',
      '    return new Bonfire(name, embers > 0);',
      '}',
    ].join('\n'),
  },
  rust: {
    label: 'Rust',
    source: [
      'struct Bonfire { name: String, lit: bool }',
      '',
      'fn kindle(name: &str, embers: u32) -> Bonfire {',
      '    Bonfire { name: name.into(), lit: embers > 0 }',
      '}',
      '',
      'let shrine = kindle("Firelink Shrine", 3);',
    ].join('\n'),
  },
  json: {
    label: 'JSON',
    source: [
      '{',
      '  "name": "Firelink Shrine",',
      '  "embers": 3,',
      '  "kindled": true,',
      '  "items": ["ash", "ember", "kindling"]',
      '}',
    ].join('\n'),
  },
};

const keywords = new Set([
  'break', 'case', 'class', 'const', 'def', 'else', 'enum', 'export', 'false', 'False', 'fn', 'for',
  'from', 'function', 'if', 'impl', 'import', 'in', 'interface', 'let', 'match', 'new', 'None', 'null',
  'pass', 'pub', 'public', 'raise', 'record', 'return', 'self', 'static', 'struct', 'true', 'True',
  'type', 'use', 'var', 'void', 'while', 'yield',
]);
const primitiveTypes = new Set(['bool', 'boolean', 'dict', 'float', 'int', 'list', 'number', 'str', 'string', 'u8', 'u32', 'usize']);
const tokens = /\/\/[^\n]*|#[^\n]*|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\b\d+(?:\.\d+)?\b|[a-zA-Z_]\w*/g;

function tokenClass(token, suffix) {
  if (token.startsWith('//') || token.startsWith('#')) return 'comment';
  if (token.startsWith('"') || token.startsWith("'")) return 'string';
  if (/^\d/.test(token)) return 'number';
  if (keywords.has(token)) return 'keyword';
  if (primitiveTypes.has(token) || /^[A-Z]/.test(token)) return 'type';
  if (/^\s*\(/.test(suffix)) return 'function';
  return '';
}

function paintCode(layer, source) {
  const content = document.createDocumentFragment();
  let offset = 0;
  for (const match of source.matchAll(tokens)) {
    content.append(source.slice(offset, match.index));
    const token = match[0];
    offset = match.index + token.length;
    const kind = tokenClass(token, source.slice(offset, offset + 32));
    if (!kind) content.append(token);
    else {
      const span = document.createElement('span');
      span.className = 'token-' + kind;
      span.textContent = token;
      content.append(span);
    }
  }
  content.append(source.slice(offset), ' ');
  layer.replaceChildren(content);
}

class CodePreview {
  constructor(save, state) {
    this.save = save;
    this.buffers = state.buffers || {};
    this.fontId = state.fontId || 'current';
    this.language = document.getElementById('language');
    this.fontSelect = document.getElementById('code-font');
    this.editor = document.getElementById('sample-editor');
    this.input = document.getElementById('sample-input');
    this.layer = document.getElementById('syntax-layer');
    this.canvas = document.getElementById('preview-particles');
    this.context = this.canvas.getContext('2d');
    this.images = new Map();
    this.particles = [];
    this.demoTimers = [];
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    for (const [id, sample] of Object.entries(samples)) this.language.add(new Option(sample.label, id));
    this.language.value = Object.hasOwn(samples, state.language) ? state.language : 'typescript';
    this.language.addEventListener('change', () => this.load());
    this.language.addEventListener('change', () => this.saveState());
    this.fontSelect.addEventListener('change', () => {
      this.fontId = this.fontSelect.value;
      this.applyPreviewFont();
      this.saveState();
    });
    this.input.addEventListener('input', event => {
      this.buffers[this.language.value] = this.input.value;
      this.syncText();
      this.saveState();
      if (event.inputType?.startsWith('insert') && !event.isComposing) {
        this.burst();
        this.tremble();
      }
    });
    this.input.addEventListener('scroll', () => {
      this.syncScroll();
      this.clearParticles();
    });
    document.getElementById('reset-sample').addEventListener('click', () => {
      delete this.buffers[this.language.value];
      this.load();
      this.saveState();
    });
    document.getElementById('try-effect').addEventListener('click', () => {
      this.input.focus({ preventScroll: true });
      this.stopDemo();
      this.burst();
      this.demoTimers = [170, 340].map(delay => setTimeout(() => this.burst(), delay));
    });
    this.load();
  }

  saveState() {
    this.save({ language: this.language.value, fontId: this.fontId, buffers: this.buffers });
  }

  load() {
    this.stopDemo();
    const sample = samples[this.language.value];
    this.input.value = this.buffers[this.language.value] ?? sample.source;
    const firstLine = this.input.value.indexOf('\n');
    const initial = firstLine < 0 ? this.input.value.length : firstLine;
    this.input.setSelectionRange(initial, initial);
    this.input.scrollTop = 0;
    this.input.scrollLeft = 0;
    this.syncText();
    this.clearParticles();
  }

  syncText() {
    paintCode(this.layer, this.input.value);
    this.syncScroll();
  }

  syncScroll() {
    this.layer.scrollLeft = this.input.scrollLeft;
    this.layer.scrollTop = this.input.scrollTop;
  }

  configure(state) {
    this.effects = state.effects;
    this.fonts = state.fonts;
    this.editorFont = state.fontFamily;
    if (!this.fontSelect.options.length) {
      for (const font of this.fonts) this.fontSelect.add(new Option(font.label, font.id));
      if (!this.fonts.some(font => font.id === this.fontId)) this.fontId = 'current';
      this.fontSelect.value = this.fontId;
    }
    this.applyPreviewFont();
    if (!this.styles) {
      this.styles = state.effectStyles;
      for (const name of Object.keys(this.styles.colors)) this.loadFrames(name, effectStrength(this.styles, this.effects.intensity).band.id);
    }
    document.getElementById('try-effect').disabled = !this.isMotionEnabled();
  }

  updateEffectPreview(mode, intensity) {
    if (!this.effects) return;
    this.effects = { ...this.effects, mode, intensity };
    document.getElementById('try-effect').disabled = !this.isMotionEnabled();
    if (mode === 'off') this.clearParticles();
  }

  loadFrames(name, band) {
    const key = band + '/' + name;
    if (!this.images.has(key)) {
      const base = document.body.dataset.effectBase.replace(/\/$/, '');
      const frames = Array.from({ length: this.styles.frameCount }, (_, index) => {
        const image = new Image();
        image.src = base + '/' + key + '-' + index + '.png';
        return image;
      });
      this.images.set(key, frames);
    }
    return this.images.get(key);
  }

  previewAdjustment() {
    if (this.adjustmentTimer || !this.isMotionEnabled()) return;
    this.adjustmentTimer = setTimeout(() => {
      this.adjustmentTimer = undefined;
      this.stopDemo();
      this.clearParticles();
      this.burst(true);
    }, 85);
  }

  applyPreviewFont() {
    const choice = this.fonts?.find(font => font.id === this.fontId);
    const fontFamily = choice?.family || this.editorFont || 'Consolas, monospace';
    this.editor.style.setProperty('--sample-font', fontFamily);
    const apply = document.getElementById('apply-font');
    apply.disabled = !choice?.family || choice.family === this.editorFont;
    apply.textContent = choice?.family && choice.family === this.editorFont ? 'Font active in editor' : 'Apply font to editor';
  }

  isMotionEnabled() {
    return Boolean(this.effects) && !this.effects.reduced && !this.reducedMotion.matches && this.effects.mode !== 'off';
  }

  burst(keepVisible = false) {
    if (!this.styles || !this.isMotionEnabled()) return;
    const candidates = Object.keys(this.styles.colors);
    const { mode, intensity } = this.effects;
    let style = mode;
    if (mode === 'mix') style = keepVisible ? 'sparks' : candidates[Math.floor(Math.random() * candidates.length)];
    if (!candidates.includes(style)) return;
    const strength = effectStrength(this.styles, intensity);

    const prefix = this.input.value.slice(0, this.input.selectionEnd);
    const lines = prefix.split('\n');
    const line = lines.at(-1);
    const computed = getComputedStyle(this.input);
    this.context.font = computed.fontSize + ' ' + computed.fontFamily;
    const space = this.context.measureText(' ').width;
    let column = 0;
    for (const segment of line.split('\t').slice(0, -1)) {
      column += this.context.measureText(segment).width / space;
      column = (Math.floor(column / 4) + 1) * 4;
    }
    let x = parseFloat(computed.paddingLeft) + column * space +
      this.context.measureText(line.split('\t').at(-1)).width - this.input.scrollLeft;
    const lineHeight = parseFloat(computed.lineHeight);
    let y = parseFloat(computed.paddingTop) + (lines.length - 0.5) * lineHeight - this.input.scrollTop;
    if (keepVisible) {
      x = Math.max(30, Math.min(x, this.canvas.clientWidth - 55));
      y = Math.max(23, Math.min(y, this.canvas.clientHeight - 20));
    }
    const images = this.loadFrames(style, strength.band.id);
    this.particles.push({ x, y, style, strength, images, time: performance.now() });
    if (this.particles.length > 14) this.particles.shift();
    if (!this.frame) this.frame = requestAnimationFrame(now => this.draw(now));
  }

  tremble() {
    if (!this.isMotionEnabled() || !this.effects.shake) return;
    const now = performance.now();
    this.combo = now - (this.lastKey || 0) < 180 ? (this.combo || 0) + 1 : 1;
    this.lastKey = now;
    if (this.combo >= 5 && now - (this.lastShake || 0) > 420) {
      this.lastShake = now;
      this.layer.animate([
        { transform: 'translateX(0)' }, { transform: 'translateX(1.5px)' },
        { transform: 'translateX(-1px)' }, { transform: 'translateX(0)' },
      ], { duration: 125 });
    }
  }

  draw(now) {
    this.frame = undefined;
    const ratio = window.devicePixelRatio || 1;
    const w = Math.round(this.canvas.clientWidth * ratio);
    const h = Math.round(this.canvas.clientHeight * ratio);
    if (this.canvas.width !== w) this.canvas.width = w;
    if (this.canvas.height !== h) this.canvas.height = h;
    this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.context.clearRect(0, 0, w / ratio, h / ratio);
    const { frameCount, colors } = this.styles;
    this.particles = this.particles.filter(particle => {
      const { band, frameMs, opacity } = particle.strength;
      const index = Math.max(0, Math.floor((now - particle.time) / frameMs));
      if (index >= frameCount) return false;
      this.context.globalAlpha = opacity * (1 - index / frameCount) ** 2 * 0.42;
      this.context.fillStyle = colors[particle.style];
      this.context.fillRect(particle.x - 9, particle.y - 9, 9, 18);
      const image = particle.images[index];
      if (image.complete && image.naturalWidth) {
        this.context.globalAlpha = opacity;
        this.context.drawImage(image, particle.x - band.anchor, particle.y - band.height / 2, band.width, band.height);
      }
      return true;
    });
    this.context.globalAlpha = 1;
    if (this.particles.length) this.frame = requestAnimationFrame(time => this.draw(time));
  }

  clearParticles() {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.particles.length = 0;
    this.context.setTransform(1, 0, 0, 1, 0, 0);
    this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  stopDemo() {
    clearTimeout(this.adjustmentTimer);
    this.adjustmentTimer = undefined;
    for (const timer of this.demoTimers) clearTimeout(timer);
    this.demoTimers.length = 0;
  }
}
