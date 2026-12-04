const { spawn } = require('node:child_process');
const { existsSync, mkdirSync, statSync } = require('node:fs');
const { homedir } = require('node:os');
const { basename, join } = require('node:path');
const { createInterface } = require('node:readline');
const vscode = require('vscode');

const TRACKS = [
  { id: 'blue-feather', title: 'Blue Feather', artist: 'Kevin MacLeod' },
  { id: 'evening-fall-harp', title: 'Evening Fall (Harp)', artist: 'Kevin MacLeod' },
];
const GWYN = { id: 'gwyn-lord-of-cinder', title: 'Gwyn, Lord Of Cinder' };

class BackgroundMusic {
  constructor(context, readSettings, changed) {
    this.context = context;
    this.readSettings = readSettings;
    this.changed = changed;
    this.status = process.platform === 'win32' ? 'ready' : 'unsupported';
  }

  get path() {
    const track = this.track;
    if (track?.id === GWYN.id) return this.gwynPath;
    return track ? this.context.asAbsolutePath('audio/' + track.id + '.mp3') : this.localPath;
  }

  get gwynPath() {
    return join(homedir(), 'Downloads', GWYN.id + '.mp3');
  }

  get tracks() {
    return existsSync(this.gwynPath) ? [...TRACKS, GWYN] : TRACKS;
  }

  get localPath() {
    return this.context.globalState.get('music.file');
  }

  get track() {
    const selected = this.context.globalState.get('music.track');
    if (this.localPath && (selected === 'local' || !selected)) return undefined;
    return this.tracks.find(track => track.id === selected) || TRACKS[0];
  }

  snapshot() {
    const track = this.track;
    return {
      tracks: this.tracks,
      trackId: track?.id || 'local',
      localName: this.localPath ? basename(this.localPath) : '',
      artist: track?.artist || '',
      status: this.status,
      detail: this.detail || '',
    };
  }

  report(status, detail = '') {
    this.status = status;
    this.detail = detail;
    this.changed();
  }

  async choose() {
    if (process.platform !== 'win32') {
      void vscode.window.showInformationMessage('Ash & Ember background music is available on Windows.');
      return false;
    }
    const selected = await vscode.window.showOpenDialog({
      canSelectMany: false,
      openLabel: 'Use for background music',
      filters: { 'Music': ['mp3', 'wav'] },
    });
    if (!selected?.length) return false;
    await this.context.globalState.update('music.file', selected[0].fsPath);
    await this.select('local');
    return true;
  }

  async select(id) {
    if (id === 'local' ? !this.localPath : !this.tracks.some(track => track.id === id)) return;
    await this.context.globalState.update('music.track', id);
    this.sync(true);
  }

  sync(mayStart = false) {
    if (process.platform !== 'win32') return;
    const settings = this.readSettings();
    if (!settings.enabled) {
      this.stop();
      this.report('off');
      return;
    }
    const path = this.path;
    if (!path) {
      this.stop();
      this.report('choose');
      return;
    }
    if (!this.child && !mayStart) return;
    if (this.child && this.startedFile === path) {
      this.send({ kind: 'options', volume: settings.volume / 100, repeat: settings.repeat });
      return;
    }
    try {
      if (!statSync(path).isFile()) throw new Error('The selected track is no longer available.');
      const home = this.context.globalStorageUri.fsPath;
      mkdirSync(home, { recursive: true });
      if (!this.child) this.startProcess();
      this.startedFile = path;
      this.report('starting');
      this.send({
        kind: 'play', path, lockPath: join(home, 'playback.lock'),
        volume: settings.volume / 100, repeat: settings.repeat,
      });
    } catch (error) {
      this.stop();
      this.report('error', error.code === 'ENOENT' ? 'The selected track is no longer available.' : error.message);
    }
  }

  startProcess() {
    const child = spawn(this.context.asAbsolutePath('bin/MusicPlayer.exe'), {
      windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.child = child;
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on('line', line => {
      if (this.child !== child) return;
      try {
        const { kind, message } = JSON.parse(line);
        this.report(kind, message);
      } catch {
        this.report('error', 'The player returned an unreadable status.');
      }
    });
    child.stdin.on('error', error => {
      if (this.child === child && this.status === 'starting') this.report('error', error.message);
    });
    child.once('error', error => {
      if (this.child === child) this.report('error', error.message);
    });
    child.once('close', () => {
      lines.close();
      if (this.child !== child) return;
      this.child = undefined;
      this.startedFile = undefined;
      if (this.status === 'playing' || this.status === 'starting') {
        this.report('error', 'The background player closed.');
      }
    });
  }

  send(command) {
    if (this.child?.stdin.writable) this.child.stdin.write(JSON.stringify(command) + '\n');
  }

  stop() {
    const child = this.child;
    if (!child) return;
    this.child = undefined;
    this.startedFile = undefined;
    child.stdin.end('{"kind":"quit"}\n');
    const timeout = setTimeout(() => child.kill(), 650);
    timeout.unref();
    child.once('close', () => clearTimeout(timeout));
  }

  dispose() {
    this.stop();
  }
}

module.exports = { BackgroundMusic };
