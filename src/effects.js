const vscode = require('vscode');
const styles = require('./effect-styles.json');
const { effectStrength } = require('../panel/effect-strength');
const { frameCount, frameMs, colors } = styles;

const MAX_PARTICLES = 12;
const EDITABLE = new Set(['file', 'untitled', 'vscode-remote']);
const CHARACTER = /^\P{Control}\p{Mark}*$/u;
const PAIRS = new Set(['()', '[]', '{}', "''", '""', '«»']);

function updateAnchors(particles, changes) {
  return particles.filter(particle => {
    let delta = 0;
    for (const change of changes) {
      if (change.rangeOffset >= particle.offset) break;
      const end = change.rangeOffset + change.rangeLength;
      if (particle.offset - particle.length < end) return false;
      delta += change.text.length - change.rangeLength;
    }
    particle.offset += delta;
    return true;
  });
}

class TypingEffects {
  constructor(readSettings, assetRoot) {
    this.readSettings = readSettings;
    this.assetRoot = assetRoot;
    this.frames = new Map();
    this.tremble = [];
    this.particles = [];
    this.visibleFrames = new Set();
    this.events = [
      vscode.workspace.onDidChangeTextDocument(event => this.onChange(event)),
      vscode.window.onDidChangeActiveTextEditor(() => this.clear()),
      vscode.window.onDidChangeWindowState(state => { if (!state.focused) this.clear(); }),
    ];
  }

  refresh() {
    this.clear();
    this.disposeDecorations();
    this.tremble = [];
    const settings = this.readSettings();
    const { band, opacity, frameMs: particleFrameMs } = effectStrength(styles, settings.intensity);
    const { width, height, anchor } = band;
    this.particleFrameMs = particleFrameMs;
    this.modes = settings.mode === 'mix' ? Object.keys(colors) : Object.keys(colors).filter(mode => mode === settings.mode);
    for (const mode of this.modes) {
      const frames = Array.from({ length: frameCount }, (_, frame) => {
        const glow = Math.round(108 * opacity * (1 - frame / frameCount) ** 2)
          .toString(16).padStart(2, '0');
        return vscode.window.createTextEditorDecorationType({
          rangeBehavior: vscode.DecorationRangeBehavior.ClosedClosed,
          backgroundColor: colors[mode] + glow,
          after: {
            contentIconPath: vscode.Uri.joinPath(this.assetRoot, band.id, mode + '-' + frame + '.png'),
            margin: '0 ' + (anchor - width) + 'px 0 ' + (-anchor) + 'px',
            width: width + 'px',
            height: height + 'px',
            verticalAlign: 'middle',
            opacity: String(opacity),
          },
        });
      });
      this.frames.set(mode, frames);
    }
    if (this.frames.size && settings.shake) {
      this.tremble = [0.55, -0.44, 0.3, -0.18].map(amount =>
        vscode.window.createTextEditorDecorationType({ letterSpacing: amount + 'px' }));
    }
  }

  onChange(event) {
    const editor = vscode.window.activeTextEditor;
    if (!this.frames.size || !editor || editor.document !== event.document ||
      !EDITABLE.has(event.document.uri.scheme) || !event.contentChanges.length) return;
    if (event.reason || event.contentChanges.length > MAX_PARTICLES) {
      this.clear();
      return;
    }
    if (this.editor !== editor) {
      this.clear();
      this.editor = editor;
    }
    const changes = [...event.contentChanges].sort((a, b) => a.rangeOffset - b.rangeOffset);
    this.particles = updateAnchors(this.particles, changes);
    const now = Date.now();
    const offsets = [];
    let delta = 0;
    for (const change of changes) {
      const length = PAIRS.has(change.text) ? 1 :
        CHARACTER.test(change.text) && /\S/u.test(change.text) ? change.text.length : 0;
      if (length) {
        const offset = change.rangeOffset + delta + length;
        offsets.push(offset);
        const mode = this.modes[Math.floor(Math.random() * this.modes.length)];
        this.particles.push({ offset, length, mode, time: now });
      }
      delta += change.text.length - change.rangeLength;
    }
    this.particles = this.particles.slice(-MAX_PARTICLES);
    if (offsets.length === 1 && this.tremble.length &&
        vscode.workspace.getConfiguration('editor', editor.document).get('wordWrap') === 'off') {
      this.combo = now - (this.lastKey || 0) < 180 ? (this.combo || 0) + 1 : 1;
      this.lastKey = now;
      if (this.combo >= 5 && now - (this.lastShake || 0) > 420) {
        this.lastShake = now;
        const pos = editor.document.positionAt(offsets[0]);
        this.shake = { time: now, line: pos.line, start: Math.max(0, pos.character - 5), end: pos.character };
      }
    }
    if (!this.timer && (this.particles.length || this.shake)) this.render();
  }

  render() {
    this.timer = undefined;
    const editor = this.editor;
    if (!editor || vscode.window.activeTextEditor !== editor) {
      this.clear();
      return;
    }
    const now = Date.now();
    const grouped = new Map();
    this.particles = this.particles.filter(particle => {
      const phase = Math.floor((now - particle.time) / this.particleFrameMs);
      const decoration = this.frames.get(particle.mode)[phase];
      if (!decoration) return false;
      const start = editor.document.positionAt(particle.offset - particle.length);
      const end = editor.document.positionAt(particle.offset);
      if (start.isEqual(end)) return false;
      if (!grouped.has(decoration)) grouped.set(decoration, []);
      grouped.get(decoration).push(new vscode.Range(start, end));
      return true;
    });
    for (const decoration of new Set([...this.visibleFrames, ...grouped.keys()])) {
      editor.setDecorations(decoration, grouped.get(decoration) || []);
    }
    this.visibleFrames = new Set(grouped.keys());
    this.renderTremble(editor, now);
    if (this.particles.length || this.shake) {
      this.timer = setTimeout(() => this.render(), Math.min(this.particleFrameMs, frameMs));
    }
  }

  renderTremble(editor, now) {
    const shake = this.shake;
    const phase = shake ? Math.floor((now - shake.time) / frameMs) : -1;
    const old = this.tremble[this.shakeFrame];
    if (old) editor.setDecorations(old, []);
    this.shakeFrame = undefined;
    if (!shake || !this.tremble[phase] || shake.line >= editor.document.lineCount) {
      this.shake = undefined;
      return;
    }
    const range = editor.document.validateRange(new vscode.Range(shake.line, shake.start, shake.line, shake.end));
    if (!range.isEmpty) {
      editor.setDecorations(this.tremble[phase], [range]);
      this.shakeFrame = phase;
    }
  }

  clear() {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.editor) {
      for (const decoration of this.visibleFrames) this.editor.setDecorations(decoration, []);
      const type = this.tremble[this.shakeFrame];
      if (type) this.editor.setDecorations(type, []);
    }
    this.editor = undefined;
    this.particles = [];
    this.visibleFrames.clear();
    this.shake = undefined;
    this.shakeFrame = undefined;
    this.combo = 0;
    this.lastKey = 0;
    this.lastShake = 0;
  }

  disposeDecorations() {
    for (const frames of this.frames.values()) for (const decoration of frames) decoration.dispose();
    this.frames.clear();
    for (const decoration of this.tremble) decoration.dispose();
  }

  dispose() {
    this.clear();
    this.disposeDecorations();
    for (const event of this.events) event.dispose();
  }
}

module.exports = { TypingEffects };
