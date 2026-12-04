const vscode = acquireVsCodeApi();
const get = id => document.getElementById(id);
const send = (type, value) => vscode.postMessage({ type, value });
const tiles = new Map();
const codePreview = new CodePreview(state => vscode.setState(state), vscode.getState() || {});
const paletteVariables = {
  ink: 'fg', muted: 'muted', panel: 'surface', line: 'border', accent: 'accent',
  'app-bg': 'side', editor: 'bg', lift: 'line', title: 'bright',
  kw: 'keyword', str: 'string', num: 'number', type: 'type', comment: 'comment', function: 'fn',
};

function applyPalette(palette) {
  const root = document.documentElement;
  for (const [name, key] of Object.entries(paletteVariables)) {
    if (palette) root.style.setProperty('--' + name, palette[key]);
    else root.style.removeProperty('--' + name);
  }
}

function makeTile(palette) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'theme';
  const colors = {
    surface: palette.side, editor: palette.bg, edge: palette.border, color: palette.fg,
    secondary: palette.muted, highlight: palette.accent, keyword: palette.keyword, literal: palette.number,
  };
  for (const [label, color] of Object.entries(colors)) button.style.setProperty('--' + label, color);
  const top = document.createElement('span');
  top.className = 'theme-top';
  const name = document.createElement('span');
  name.className = 'theme-name';
  name.textContent = palette.name;
  const current = document.createElement('span');
  current.className = 'theme-current';
  current.setAttribute('aria-hidden', 'true');
  top.append(name, current);
  const description = document.createElement('span');
  description.className = 'theme-description';
  description.textContent = palette.description;
  const preview = document.createElement('code');
  preview.className = 'preview';
  preview.setAttribute('aria-hidden', 'true');
  const keyword = document.createElement('span');
  keyword.className = 'preview-keyword';
  keyword.textContent = 'const ';
  const number = document.createElement('span');
  number.className = 'preview-literal';
  number.textContent = '3';
  preview.append(keyword, 'embers = ', number, ';');
  button.setAttribute('aria-label', palette.name + '. ' + palette.description);
  button.append(top, description, preview);
  button.addEventListener('click', () => {
    applyPalette(palette);
    vscode.postMessage({ type: 'theme', id: palette.id });
  });
  get('themes').append(button);
  tiles.set(palette.id, { button, current });
}

function bindSlider(id) {
  const range = get(id);
  range.addEventListener('input', () => { get(id + '-value').textContent = range.value + '%'; });
  range.addEventListener('change', () => send(id, Number(range.value)));
}

function setSlider(id, value) {
  get(id).value = value;
  get(id + '-value').textContent = value + '%';
}

const statuses = {
  off: 'Off', choose: 'Choose a local file to start.', ready: 'Ready',
  playing: 'Playing in the background', starting: 'Starting…',
  ended: 'Playback ended', error: 'Playback unavailable', busy: 'Playing in another window',
  unsupported: 'Background playback is available on Windows.',
};

window.addEventListener('message', ({ data }) => {
  if (data.type !== 'state') return;
  applyPalette(data.palettes.find(palette => palette.id === data.active));
  for (const palette of data.palettes) {
    if (!tiles.has(palette.id)) makeTile(palette);
    const { button, current } = tiles.get(palette.id);
    const active = data.active === palette.id;
    button.setAttribute('aria-pressed', active);
    current.textContent = active ? 'Active' : '';
  }
  const effects = data.effects;
  get('mode').value = effects.configured;
  get('mode').disabled = effects.reduced;
  setSlider('intensity', effects.intensity);
  get('intensity').disabled = effects.reduced || effects.mode === 'off';
  get('shake').checked = effects.shake;
  get('shake').disabled = effects.reduced || effects.mode === 'off';
  get('motion-note').hidden = !effects.reduced && !codePreview.reducedMotion.matches;
  get('power-mode-note').hidden = !data.powerModeEnabled;
  codePreview.configure(data);

  const music = data.music;
  setSlider('volume', music.volume);
  get('repeat').checked = music.repeat;
  const trackOptions = music.tracks.map(track => new Option(track.title, track.id));
  if (music.localName) trackOptions.push(new Option(music.localName, 'local'));
  get('track').replaceChildren(...trackOptions);
  get('track').value = music.trackId;
  get('track-credit').textContent = music.artist ? music.artist + ' · CC BY 4.0' : 'Local file';
  get('music-status').textContent = music.detail || statuses[music.status] || '';
  const stop = music.enabled && !['ended', 'error', 'busy', 'ready', 'off'].includes(music.status);
  get('toggle-track').textContent = stop ? 'Stop' : 'Play';
  get('toggle-track').setAttribute('aria-pressed', stop);
  for (const id of ['track', 'choose-track', 'toggle-track', 'volume', 'repeat']) {
    get(id).disabled = music.status === 'unsupported';
  }
  get('restore-font').hidden = !data.fontRestorable;
});

for (const id of ['intensity', 'volume']) bindSlider(id);
get('mode').addEventListener('change', event => {
  codePreview.updateEffectPreview(event.target.value, Number(get('intensity').value));
  send('mode', event.target.value);
});
get('intensity').addEventListener('input', event => {
  codePreview.updateEffectPreview(get('mode').value, Number(event.target.value));
  codePreview.previewAdjustment();
});
get('apply-font').addEventListener('click', () => send('applyFont', get('code-font').value));
get('track').addEventListener('change', event => send('track', event.target.value));
for (const id of ['shake', 'repeat']) {
  get(id).addEventListener('change', event => send(id, event.target.checked));
}
for (const [id, type] of [
  ['choose-track', 'chooseMusic'], ['toggle-track', 'toggleMusic'],
  ['restore-font', 'restoreFont'],
]) get(id).addEventListener('click', () => send(type));
send('ready');
