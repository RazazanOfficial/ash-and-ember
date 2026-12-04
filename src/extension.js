const vscode = require('vscode');
const { readFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');
const palettes = require('./palettes.json');
const fonts = require('./font-presets.json');
const effectStyles = require('./effect-styles.json');
const { TypingEffects } = require('./effects');
const { BackgroundMusic } = require('./music');

const NAME = 'ashandember';
const PREFIX = 'Ash & Ember - ';
const LEGACY_FONT = fonts.find(font => font.id === 'cascadia-mono').family;
const EFFECTS = new Set(['mix', ...Object.keys(effectStyles.colors), 'off']);
const global = vscode.ConfigurationTarget.Global;

function settings() {
  return vscode.workspace.getConfiguration(NAME);
}

function readEffects() {
  const raw = settings().get('effects.mode', 'mix');
  const configured = EFFECTS.has(raw) ? raw : 'mix';
  const reduced = vscode.workspace.getConfiguration('workbench').get('reduceMotion') === 'on';
  return {
    mode: reduced ? 'off' : configured,
    configured,
    reduced,
    intensity: settings().get('effects.intensity', 56),
    shake: settings().get('effects.shake', false),
  };
}

function readMusic() {
  return {
    enabled: settings().get('music.enabled', false),
    volume: settings().get('music.volume', 16),
    repeat: settings().get('music.repeat', true),
  };
}

function activePalette() {
  const active = vscode.workspace.getConfiguration('workbench').get('colorTheme');
  return palettes.find(palette => PREFIX + palette.name === active);
}

function update(key, value) {
  return settings().update(key, value, global);
}

class AshAndEmber {
  constructor(context) {
    this.context = context;
    this.effectRoot = vscode.Uri.joinPath(context.extensionUri, 'assets', 'effects');
    this.effects = new TypingEffects(readEffects, this.effectRoot);
    this.music = new BackgroundMusic(context, readMusic, () => this.sendState());
    this.status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 70);
    this.status.text = '$(flame) Ash & Ember';
    this.status.tooltip = 'Open Ash & Ember themes, effects, and music';
    this.status.command = NAME + '.open';
    this.subscriptions = [
      this.effects, this.music, this.status,
      vscode.window.onDidChangeActiveColorTheme(() => this.sendState()),
      vscode.workspace.onDidChangeConfiguration(event => {
        if (event.affectsConfiguration('workbench.reduceMotion') ||
            event.affectsConfiguration(NAME + '.effects')) this.refresh();
        if (event.affectsConfiguration(NAME + '.music')) this.music.sync(vscode.window.state.focused);
        if (event.affectsConfiguration('editor.fontFamily') ||
            event.affectsConfiguration('workbench.colorTheme') ||
            event.affectsConfiguration('powermode.enabled')) this.sendState();
      }),
    ];
    const commands = {
      open: () => this.open(),
      selectTheme: () => this.pickTheme(),
      toggleEffects: () => this.toggleEffects(),
      chooseMusic: () => this.music.choose(),
      toggleMusic: () => this.toggleMusic(),
    };
    for (const [name, command] of Object.entries(commands)) {
      this.subscriptions.push(vscode.commands.registerCommand(NAME + '.' + name, command));
    }
    this.refresh();
    this.music.sync(vscode.window.state.focused);
  }

  refresh() {
    this.effects.refresh();
    this.status.show();
    this.sendState();
  }

  open() {
    if (this.panel) {
      this.panel.reveal(vscode.ViewColumn.One);
      return;
    }
    const root = vscode.Uri.joinPath(this.context.extensionUri, 'panel');
    const panel = vscode.window.createWebviewPanel(NAME, 'Ash & Ember', vscode.ViewColumn.One, {
      enableScripts: true,
      localResourceRoots: [root, this.effectRoot],
    });
    this.panel = panel;
    const nonce = randomBytes(18).toString('base64url');
    const resource = name => panel.webview.asWebviewUri(vscode.Uri.joinPath(root, name)).toString();
    panel.onDidDispose(() => { this.panel = undefined; });
    panel.webview.onDidReceiveMessage(message => {
      Promise.resolve(this.handle(message)).catch(error => {
        void vscode.window.showErrorMessage('Ash & Ember: ' + error.message);
        this.sendState();
      });
    });
    panel.webview.html = readFileSync(this.context.asAbsolutePath('panel/index.html'), 'utf8')
      .replaceAll('{{csp}}', panel.webview.cspSource)
      .replaceAll('{{nonce}}', nonce)
      .replaceAll('{{css}}', resource('style.css'))
      .replaceAll('{{effect-base}}', panel.webview.asWebviewUri(this.effectRoot).toString())
      .replaceAll('{{strength-js}}', resource('effect-strength.js'))
      .replaceAll('{{preview-js}}', resource('preview.js'))
      .replaceAll('{{js}}', resource('panel.js'));
  }

  sendState() {
    if (!this.panel) return;
    void this.panel.webview.postMessage({
      type: 'state', palettes, fonts, effectStyles,
      active: activePalette()?.id,
      effects: readEffects(),
      powerModeEnabled: Boolean(vscode.extensions.getExtension('hoovercj.vscode-power-mode')) &&
        vscode.workspace.getConfiguration('powermode').get('enabled', false),
      music: { ...readMusic(), ...this.music.snapshot() },
      fontFamily: vscode.workspace.getConfiguration('editor').get('fontFamily'),
      fontRestorable: Boolean(this.context.globalState.get('font.previous')),
    });
  }

  async handle(message) {
    switch (message?.type) {
      case 'ready': this.sendState(); break;
      case 'theme': await this.selectTheme(message.id); break;
      case 'mode':
        if (EFFECTS.has(message.value)) await update('effects.mode', message.value);
        break;
      case 'intensity':
        if (Number.isInteger(message.value) && message.value >= 1 && message.value <= 100) {
          await update('effects.intensity', message.value);
        }
        break;
      case 'shake':
        if (typeof message.value === 'boolean') await update('effects.shake', message.value);
        break;
      case 'chooseMusic': await this.music.choose(); break;
      case 'track': await this.music.select(message.value); break;
      case 'toggleMusic': await this.toggleMusic(); break;
      case 'repeat':
        if (typeof message.value === 'boolean') await update('music.repeat', message.value);
        break;
      case 'volume':
        if (Number.isInteger(message.value) && message.value >= 0 && message.value <= 100) {
          await update('music.volume', message.value);
        }
        break;
      case 'applyFont': await this.applyFont(message.value); break;
      case 'restoreFont': await this.restoreFont(); break;
    }
  }

  async pickTheme() {
    const chosen = await vscode.window.showQuickPick(palettes.map(palette => ({
      label: palette.name, description: palette.description, id: palette.id,
    })), { placeHolder: 'Choose an Ash & Ember theme' });
    if (chosen) await this.selectTheme(chosen.id);
  }

  async selectTheme(id) {
    const selected = palettes.find(palette => palette.id === id);
    if (!selected || selected === activePalette()) return;
    const workbench = vscode.workspace.getConfiguration('workbench');
    const configured = workbench.inspect('colorTheme');
    const target = configured?.workspaceValue === undefined ? global : vscode.ConfigurationTarget.Workspace;
    await workbench.update('colorTheme', PREFIX + selected.name, target);
  }

  async toggleEffects() {
    const current = readEffects().configured;
    if (current !== 'off') await this.context.globalState.update('effects.previous', current);
    const previous = this.context.globalState.get('effects.previous', 'mix');
    await update('effects.mode', current === 'off' ? (EFFECTS.has(previous) ? previous : 'mix') : 'off');
  }

  async toggleMusic() {
    if (process.platform !== 'win32') return;
    const enabled = readMusic().enabled;
    if (enabled && ['ended', 'error', 'busy', 'ready', 'off'].includes(this.music.status) && this.music.path) {
      this.music.sync(true);
      return;
    }
    await update('music.enabled', !enabled);
    if (!enabled) this.music.sync(true);
  }

  async applyFont(id) {
    const font = fonts.find(candidate => candidate.id === id);
    if (!font?.family) return;
    const config = vscode.workspace.getConfiguration('editor');
    const old = config.inspect('fontFamily')?.globalValue;
    if (old === font.family) return;
    const previous = this.context.globalState.get('font.previous');
    const original = previous && old === (previous.applied || LEGACY_FONT) ? previous.value : old;
    await config.update('fontFamily', font.family, global);
    await this.context.globalState.update('font.previous', { value: original ?? null, applied: font.family });
    this.sendState();
  }

  async restoreFont() {
    const previous = this.context.globalState.get('font.previous');
    if (!previous) return;
    const config = vscode.workspace.getConfiguration('editor');
    if (config.inspect('fontFamily')?.globalValue === (previous.applied || LEGACY_FONT)) {
      await config.update('fontFamily', previous.value ?? undefined, global);
    }
    await this.context.globalState.update('font.previous', undefined);
    this.sendState();
  }

  dispose() {
    this.panel?.dispose();
    for (const subscription of this.subscriptions) subscription.dispose();
  }
}

function activate(context) {
  context.subscriptions.push(new AshAndEmber(context));
}

module.exports = { activate };
