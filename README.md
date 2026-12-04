# Ash & Ember

Five Dark Souls-inspired themes for VS Code desktop, with animated typing effects and optional background music on Windows.

| Theme | Palette |
| --- | --- |
| Artorias | Dark steel and cool blue |
| Anor Londo | Gold and ivory on muted stone |
| Abyss | Layered indigo and violet |
| Firelink Shrine | Coal, copper, and amber |
| Darkroot Garden | Sage and blue-green |

## Install

1. Open Extensions in VS Code with `Ctrl+Shift+X`.
2. Open the `…` menu and choose **Install from VSIX…**.
3. Select the `ash-and-ember-1.2.2.vsix` release package.

Ash & Ember will appear under **Installed**. To remove it later, open its gear menu and choose **Uninstall**.

## Use

Click **Ash & Ember** in the status bar to choose a theme. You can also run **Ash & Ember: Open theme and effects panel** from the Command Palette.

- **Code preview** follows the selected theme and supports TypeScript, JavaScript, Python, C#, Rust, and JSON. Type in the sample or select **Try effect**. Sample edits stay in the panel.
- **Typing effects** can use a fixed effect, a random mix, or be turned off. **Intensity** previews changes to particle size, brightness, and fade time as you move it. The choice stays in place when the theme changes. If Power Mode is enabled, its animations can overlap with these effects in the editor.
- **Background music** is available on Windows. **Play** starts the selected track. **Use my file** opens a picker for a local MP3 or WAV file. A user-supplied file named `gwyn-lord-of-cinder.mp3` in Downloads appears as **Gwyn, Lord Of Cinder**. Closing the panel keeps playback running. **Stop** or turning off `ashandember.music.enabled` ends playback.
- **Code font** lets you preview Cascadia Mono, Cascadia Code, Consolas, Lucida Console, or Courier New. **Apply font to editor** applies the selected preset, and **Restore previous font** restores the original user setting.

## Build from source

On Windows, use Node.js and the built-in .NET Framework compiler. The extension has no npm runtime dependencies.

```powershell
npm run build
npx --package @vscode/vsce vsce package --no-dependencies --allow-missing-repository --no-rewrite-relative-links
```

## License

The extension code and documentation are under the [MIT License](LICENSE). The included recordings by Kevin MacLeod use [CC BY 4.0](THIRD_PARTY_NOTICES.md).
