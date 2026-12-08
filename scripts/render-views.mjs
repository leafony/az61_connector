import { rename, writeFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { PNG } from 'pngjs';

const document = await new NodeIO().read('output/board.glb');
// The STEP exporter writes the assembly in model coordinates (metres, Y up).
const parts = document.getRoot().listMeshes().flatMap(mesh => mesh.listPrimitives());
const positions = parts.map(part => part.getAttribute('POSITION'));
const minima = positions.map(attribute => attribute.getMin([]));
const maxima = positions.map(attribute => attribute.getMax([]));
const minX = Math.min(...minima.map(point => point[0]));
const maxX = Math.max(...maxima.map(point => point[0]));
const minZ = Math.min(...minima.map(point => point[2]));
const maxZ = Math.max(...maxima.map(point => point[2]));

const width = 960;
const margin = width * 0.05;
const scale = (width - 2 * margin) / (maxX - minX);
const height = Math.ceil((maxZ - minZ) * scale + 2 * margin);
const samples = 2; // Render 2 × 2 samples per output pixel to smooth the edges.
const rasterWidth = width * samples;
const rasterHeight = height * samples;

function srgb(linear) {
  const value = linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
  return Math.round(255 * Math.min(1, Math.max(0, value)));
}

function drawPart(part, side, depth, pixels) {
  const xyz = part.getAttribute('POSITION').getArray();
  const normals = part.getAttribute('NORMAL').getArray();
  const indices = part.getIndices().getArray();
  const color = part.getMaterial().getBaseColorFactor();
  const projected = new Float64Array(xyz.length);
  for (let i = 0; i < xyz.length; i += 3) {
    projected[i] = ((xyz[i] - minX) * scale + margin) * samples;
    const z = side === 1 ? xyz[i + 2] - minZ : maxZ - xyz[i + 2];
    projected[i + 1] = (z * scale + margin) * samples;
    projected[i + 2] = xyz[i + 1] * side;
  }

  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i], b = 3 * indices[i + 1], c = 3 * indices[i + 2];
    const ax = projected[a], ay = projected[a + 1];
    const bx = projected[b], by = projected[b + 1];
    const cx = projected[c], cy = projected[c + 1];
    const area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if (Math.abs(area) < 1e-10) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
    const x1 = Math.min(rasterWidth - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy)));
    const y1 = Math.min(rasterHeight - 1, Math.ceil(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
        const u = ((by - cy) * dx + (cx - bx) * dy) / area;
        const v = ((cy - ay) * dx + (ax - cx) * dy) / area;
        const w = 1 - u - v;
        if (u < 0 || v < 0 || w < 0) continue;
        const offset = y * rasterWidth + x;
        const distance = u * projected[a + 2] + v * projected[b + 2] + w * projected[c + 2];
        if (distance <= depth[offset]) continue;
        depth[offset] = distance;
        const nx = u * normals[a] + v * normals[b] + w * normals[c];
        const ny = u * normals[a + 1] + v * normals[b + 1] + w * normals[c + 1];
        const nz = u * normals[a + 2] + v * normals[b + 2] + w * normals[c + 2];
        // Light from the upper left of either view, with diffuse ambient fill.
        const light = (-0.45 * nx + side * (0.76 * ny - 0.47 * nz)) / (Math.hypot(nx, ny, nz) || 1);
        const shade = 0.49 + 0.63 * Math.max(0, light);
        for (let channel = 0; channel < 3; channel++) {
          pixels[offset * 4 + channel] = srgb(color[channel] * shade);
        }
        pixels[offset * 4 + 3] = 255;
      }
    }
  }
}

function resolveSamples(pixels) {
  const image = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let red = 0, green = 0, blue = 0, covered = 0;
      for (let dy = 0; dy < samples; dy++) {
        for (let dx = 0; dx < samples; dx++) {
          const src = 4 * ((y * samples + dy) * rasterWidth + x * samples + dx);
          if (!pixels[src + 3]) continue;
          red += pixels[src]; green += pixels[src + 1]; blue += pixels[src + 2];
          covered++;
        }
      }
      if (!covered) continue;
      const dst = 4 * (y * width + x);
      // PNG stores straight RGB. Average covered colours and keep coverage in alpha.
      image.data[dst] = Math.round(red / covered);
      image.data[dst + 1] = Math.round(green / covered);
      image.data[dst + 2] = Math.round(blue / covered);
      image.data[dst + 3] = Math.round(255 * covered / (samples * samples));
    }
  }
  return PNG.sync.write(image);
}

for (const [name, side] of [['top', 1], ['bottom', -1]]) {
  const depth = new Float64Array(rasterWidth * rasterHeight).fill(-Infinity);
  const pixels = new Uint8Array(rasterWidth * rasterHeight * 4);
  for (const part of parts) drawPart(part, side, depth, pixels);
  const output = `output/${name}.png`;
  const temporary = `${output}.${process.pid}.tmp`;
  await writeFile(temporary, resolveSamples(pixels));
  await rename(temporary, output);
}
