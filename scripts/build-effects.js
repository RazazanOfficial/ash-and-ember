const { mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { bands, colors } = require('../src/effect-styles.json');
const { particleFrames } = require('../src/particles');

for (const band of bands) {
  const output = join(__dirname, '..', 'assets', 'effects', band.id);
  mkdirSync(output, { recursive: true });
  for (const [mode, color] of Object.entries(colors)) {
    particleFrames(mode, color, band).forEach((image, frame) => {
      writeFileSync(join(output, mode + '-' + frame + '.png'), image);
    });
  }
}
