import { execFileSync } from 'node:child_process';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { ColorUtils, Document, NodeIO } from '@gltf-transform/core';
import initOcct from 'occt-import-js';

const step = execFileSync('unzip', ['-p', 'AZ61_Connector_3D.zip', 'AZ61_Connector.STEP'], {
  maxBuffer: 64 * 1024 * 1024,
});
const occt = await initOcct();
const cad = occt.ReadStepFile(step, {
  linearUnit: 'millimeter',
  linearDeflectionType: 'absolute_value',
  linearDeflection: 0.02,
  angularDeflection: 0.35,
});
if (!cad.success) throw new Error('Could not read AZ61_Connector.STEP');

const document = new Document();
document.getRoot().getAsset().copyright = 'Leafony, licensed under CC BY 4.0';
const scene = document.createScene('AZ61 Connector');
const buffer = document.createBuffer();

// Display colours estimated from the AZ61 product photo on the Leafony documentation page.
// The STEP assembly identifies the ACR insert and holder as separate components.
const finishes = new Map([
  ['ACR', 0xe5e5ce],
  ['Connector Holder', 0x7bc42e],
].map(([part, color]) => [
  part,
  document.createMaterial(part)
    .setBaseColorFactor([...ColorUtils.hexToFactor(color, []).map(Math.fround), 1])
    .setMetallicFactor(0)
    .setRoughnessFactor(0.58),
]));

const exportedParts = new Set();

function addPart(part, parent) {
  const node = document.createNode(part.name);
  parent.addChild(node);
  if (part.meshes.length) {
    const material = finishes.get(part.name);
    if (!material) throw new Error(`Unknown AZ61 component: ${part.name}`);
    const mesh = document.createMesh(part.name);
    node.setMesh(mesh);
    for (const index of part.meshes) {
      const { attributes, index: triangles } = cad.meshes[index];
      if (!attributes.position.array.length || !triangles.array.length) {
        throw new Error(`No triangles in ${part.name}`);
      }
      // Source Y is up, as it is in glTF. glTF positions are expressed in metres.
      const positions = Float32Array.from(attributes.position.array, (mm) => mm / 1000);
      const normals = Float32Array.from(attributes.normal.array);
      const indices = positions.length / 3 < 65536 ? Uint16Array.from(triangles.array) : Uint32Array.from(triangles.array);
      mesh.addPrimitive(document.createPrimitive()
        .setAttribute('POSITION', document.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer))
        .setAttribute('NORMAL', document.createAccessor().setType('VEC3').setArray(normals).setBuffer(buffer))
        .setIndices(document.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer))
        .setMaterial(material));
    }
    exportedParts.add(part.name);
  }
  for (const child of part.children) addPart(child, node);
}

for (const part of cad.root.children) addPart(part, scene);
for (const name of finishes.keys()) {
  if (!exportedParts.has(name)) throw new Error(`Missing AZ61 component: ${name}`);
}
const bytes = await new NodeIO().writeBinary(document);
await mkdir('output', { recursive: true });
const temporaryPath = `output/board.glb.${process.pid}.tmp`;
await writeFile(temporaryPath, bytes);
await rename(temporaryPath, 'output/board.glb');
