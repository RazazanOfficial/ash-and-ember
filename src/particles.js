const { deflateSync } = require('node:zlib');
const { width: WIDTH, height: HEIGHT, anchor, frameCount } = require('./effect-styles.json');
const CRC_TABLE = Array.from({ length: 256 }, (_, value) => {
  for (let index = 0; index < 8; index++) {
    value = (value & 1) ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  }
  return value;
});

function chunk(tag, contents) {
  const body = Buffer.concat([Buffer.from(tag), contents]);
  let crc = 0xffffffff;
  for (const byte of body) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 255];
  const result = Buffer.alloc(body.length + 8);
  result.writeUInt32BE(contents.length);
  body.copy(result, 4);
  result.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
  return result;
}

function png(pixels, width, height) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(pixels)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawFrame(mode, rgb, progress) {
  const stride = 1 + 4 * WIDTH;
  const pixels = Buffer.alloc(stride * HEIGHT);
  const fade = (1 - progress) ** 1.45;
  const motion = 1 - (1 - progress) ** 2;
  const centerX = anchor;
  const centerY = HEIGHT / 2;

  function paint(x, y, coverage, tint = 0) {
    if (x < 0 || x >= WIDTH || y < 0 || y >= HEIGHT || coverage <= 0) return;
    const index = y * stride + 1 + 4 * x;
    const alpha = Math.min(255, Math.round(255 * coverage * fade));
    if (alpha <= pixels[index + 3]) return;
    for (let channel = 0; channel < 3; channel++) {
      pixels[index + channel] = Math.round(rgb[channel] * (1 - tint) + 255 * tint);
    }
    pixels[index + 3] = alpha;
  }

  function dot(x, y, radius, tint = 0) {
    for (let row = Math.floor(y - radius - 1); row <= Math.ceil(y + radius + 1); row++) {
      for (let col = Math.floor(x - radius - 1); col <= Math.ceil(x + radius + 1); col++) {
        paint(col, row, Math.min(1, radius + 0.55 - Math.hypot(x - col, y - row)), tint);
      }
    }
  }

  if (mode === 'ripple') {
    const radius = 4 + 14 * motion;
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        const distance = Math.hypot(x - centerX, (y - centerY) * 1.65);
        paint(x, y, 0.85 - Math.abs(radius - distance) * 0.8, 0.12);
        paint(x, y, 0.48 - Math.abs(radius * 0.6 - distance) * 0.7);
      }
    }
  } else if (mode === 'pixels') {
    for (const [dx, dy, size] of [[-8, -4, 2], [7, -7, 2], [14, 0, 1], [3, 6, 2], [-4, 6, 1]]) {
      const x = Math.round(centerX + dx * (0.45 + motion * 1.25));
      const y = Math.round(centerY + dy * (0.27 + motion));
      for (let row = 0; row < size; row++) {
        for (let col = 0; col < size; col++) paint(x + col, y + row, 1, 0.18);
      }
    }
  } else if (mode === 'droplets') {
    for (const [dx, dy, size] of [[-7, 5, 1.5], [4, 7, 1.9], [11, 4, 1], [1, -2, 0.8]]) {
      const x = centerX + dx * (0.34 + motion * 1.3);
      const y = centerY - 2 + dy * progress + 5 * progress * progress;
      dot(x, y - 1, size * 0.66);
      dot(x, y, size, 0.22);
    }
  } else {
    const embers = mode === 'embers';
    for (const [dx, dy, size] of [[-8, -5, 1], [6, -6, 1.2], [13, -2, 0.8], [2, 5, 0.9], [-4, 3, 0.6]]) {
      const travel = 0.46 + motion * 1.3;
      const x = centerX + dx * travel;
      const y = centerY + dy * travel - (embers ? 3 * progress : 0);
      dot(x, y, size, 0.34);
      if (!embers) {
        paint(Math.round(x), Math.round(y) - 1, 0.95, 0.55);
        paint(Math.round(x) - 1, Math.round(y), 0.9, 0.55);
      }
    }
  }

  return pixels;
}

function resize(pixels, { width, height }) {
  if (width === WIDTH && height === HEIGHT) return pixels;
  const sourceStride = 1 + 4 * WIDTH;
  const stride = 1 + 4 * width;
  const result = Buffer.alloc(stride * height);
  for (let row = 0; row < height; row++) {
    const y = Math.floor(row * HEIGHT / height);
    for (let col = 0; col < width; col++) {
      const x = Math.floor(col * WIDTH / width);
      const start = y * sourceStride + 1 + x * 4;
      pixels.copy(result, row * stride + 1 + col * 4, start, start + 4);
    }
  }
  return result;
}

function particleFrames(mode, color, band) {
  const rgb = color.slice(1).match(/../g).map(channel => Number.parseInt(channel, 16));
  return Array.from({ length: frameCount }, (_, frame) => {
    const raster = resize(drawFrame(mode, rgb, frame / frameCount), band);
    return png(raster, band.width, band.height);
  });
}

module.exports = { particleFrames };
