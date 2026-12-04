const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { spawnSync } = require('node:child_process');

const root = join(__dirname, '..');
const framework = join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319');
const out = join(root, 'bin');
mkdirSync(out, { recursive: true });
const result = spawnSync(join(framework, 'csc.exe'), [
  '/nologo', '/optimize+', '/target:exe', '/platform:anycpu',
  '/out:' + join(out, 'MusicPlayer.exe'),
  '/r:' + join(framework, 'WPF', 'WindowsBase.dll'),
  '/r:' + join(framework, 'WPF', 'PresentationCore.dll'),
  '/r:' + join(framework, 'System.Web.Extensions.dll'),
  join(root, 'src', 'MusicPlayer.cs'),
], { stdio: 'inherit', windowsHide: true });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
