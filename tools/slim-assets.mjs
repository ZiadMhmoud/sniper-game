// Shrinks the downloaded game files. Run: cd tools && npm install && npm run slim
// Originals are copied to assets/original/ first and always read from there, so running twice never compresses twice.
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRTextureBasisu, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, weld, reorder, quantize, meshopt, listTextureSlots } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';
import { encodeToKTX2 } from 'ktx2-encoder';
import { slimAnimation, slimPictures } from './fbx.mjs';

const root = path.resolve(import.meta.dirname, '..'), PUBLIC = root + '/public/', ORIGINAL = root + '/assets/original/';
const K = file => Math.round(fs.statSync(file).size / 1024);
function original(rel) {
  const keep = ORIGINAL + rel;
  if (!fs.existsSync(keep)) { fs.mkdirSync(path.dirname(keep), { recursive: true }); fs.copyFileSync(PUBLIC + rel, keep); }
  return keep;
}
const report = (rel, out = rel) => console.log(String(K(ORIGINAL + rel)).padStart(6), '->', String(K(PUBLIC + out)).padStart(5), 'K ', out);

const imageDecoder = async bytes => { const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data: new Uint8Array(data), width: info.width, height: info.height }; };
async function ktx2(bytes, size, colour) {
  const png = await sharp(bytes).resize(size, size, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
  return encodeToKTX2(new Uint8Array(png), { isUASTC: false, qualityLevel: 160, compressionLevel: 2, generateMipmap: true,
    isPerceptual: colour, isSetKTX2SRGBTransferFunc: colour, imageDecoder });
}

await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });

// base / other: longest side in pixels for colour maps and for the rest (absent = leave the textures alone)
// colourOnly: the game swaps the material for a Lambert one that reads only the colour map
// keepPositions: the flag skin's shader reads raw vertex positions, so they must not be quantized
async function model(rel, { out = rel, base, other = 512, colourOnly, keepPositions } = {}) {
  const src = original(rel);
  const doc = await io.read(src);
  if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_meshopt_compression')) return;   // already slim
  if (colourOnly) for (const m of doc.getRoot().listMaterials()) m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null);
  await doc.transform(prune({ keepLeaves: true }), weld());
  if (base) {
    for (const texture of doc.getRoot().listTextures()) {
      const colour = listTextureSlots(texture).some(s => /baseColor|emissive|diffuse/i.test(s));
      texture.setImage(await ktx2(texture.getImage(), colour ? base : other, colour)).setMimeType('image/ktx2').setURI('');
    }
    doc.createExtension(KHRTextureBasisu).setRequired(true);
  }
  if (keepPositions) {
    await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }), quantize({ pattern: /^(NORMAL|TANGENT|TEXCOORD_\d+)$/ }));
    doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  } else await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(PUBLIC + out, doc);
  report(rel, out);
}

// the city's toy-kit models and the plane are left alone: city.js and planes.js bake matrices into their vertices, and they are tiny
for (const n of ['egyptian-apartment-building', 'brick-apartment-building', 'rope-bridge']) await model(`assets/city/${n}.glb`, { base: 1024, colourOnly: true });
for (const n of ['mosque', 'egyptian-microbus', 'white-taxi-sedan', '1980s-boxy-sedan', 'silver-sedan-car', 'red-hot-hatchback', 'city-transit-bus'])
  await model(`assets/city/${n}.glb`, { base: 1024 });
await model('assets/city/damaged-brick-wall.glb');
await model('assets/weapons/awp.glb', { base: 512, keepPositions: true });
for (const f of fs.readdirSync(PUBLIC + 'assets/retro-town/models')) if (f.endsWith('.glb')) await model('assets/retro-town/models/' + f);

// the medkit comes as gltf + loose pngs: packed into one file. The originals move out of public/
if (fs.existsSync(PUBLIC + 'assets/medkit/scene.gltf')) {
  for (const f of ['scene.gltf', 'scene.bin', ...fs.readdirSync(PUBLIC + 'assets/medkit/textures').map(f => 'textures/' + f)]) original('assets/medkit/' + f);
  await model('assets/medkit/scene.gltf', { out: 'assets/medkit/scene.glb', base: 512 });
  for (const f of ['scene.gltf', 'scene.bin', 'textures']) fs.rmSync(PUBLIC + 'assets/medkit/' + f, { recursive: true });
}

const ground = 'assets/ground/grasslight-big';
if (fs.existsSync(PUBLIC + ground + '.jpg') || fs.existsSync(ORIGINAL + ground + '.jpg')) {
  fs.writeFileSync(PUBLIC + ground + '.ktx2', await ktx2(fs.readFileSync(original(ground + '.jpg')), 2048, true));
  fs.rmSync(PUBLIC + ground + '.jpg', { force: true });
  report(ground + '.jpg', ground + '.ktx2');
}

// Mixamo FBX (not in git). Passers-by only ever show a 512 px colour map (people.js), and animation files only ever give bone turns
const fbx = async (rel, slim) => { if (!fs.existsSync(PUBLIC + rel)) return; await slim(original(rel), PUBLIC + rel); report(rel); };
for (const n of ['aj', 'remy', 'girl', 'prisoner']) await fbx(`npc/${n}.fbx`, (a, b) => slimPictures(a, b, { colour: 512, other: 0 }));
await fbx('Swat.fbx', (a, b) => slimPictures(a, b, { colour: 1024, other: 512 }));   // the player: normal and gloss maps are used
for (const n of ['maria', 'paladin', 'zombie', 'medea', 'ch44', 'soldier']) await fbx(`chars/${n}.fbx`, (a, b) => slimPictures(a, b, { colour: 1024, other: 512 }));
const anims = dir => fs.existsSync(PUBLIC + dir) ? fs.readdirSync(PUBLIC + dir).filter(f => f.endsWith('.fbx')).map(f => dir + '/' + f) : [];
for (const rel of ['npc/walk.fbx', ...anims('anim'), ...anims('anim/rifle')]) await fbx(rel, slimAnimation);

// the decoder the game needs for .ktx2, taken from the installed three.js
fs.mkdirSync(PUBLIC + 'basis', { recursive: true });
for (const f of ['basis_transcoder.js', 'basis_transcoder.wasm']) fs.copyFileSync(root + '/node_modules/three/examples/jsm/libs/basis/' + f, PUBLIC + 'basis/' + f);
