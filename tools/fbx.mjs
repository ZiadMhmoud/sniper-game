// binary FBX: read/write node records so embedded pictures can be swapped without touching anything else
import fs from 'node:fs';
export function read(file) {
  const b = fs.readFileSync(file);
  if (b.toString('latin1', 0, 18) !== 'Kaydara FBX Binary') throw new Error('not binary FBX ' + file);
  const version = b.readUInt32LE(23), wide = version >= 7500, W = wide ? 8 : 4;
  const num = o => wide ? Number(b.readBigUInt64LE(o)) : b.readUInt32LE(o);
  const size = { Y: 2, C: 1, I: 4, F: 4, D: 8, L: 8 };
  function node(o) {
    const end = num(o), count = num(o + W), length = num(o + 2 * W), nameLen = b[o + 3 * W];
    if (!end) return null;
    const name = b.toString('latin1', o + 3 * W + 1, o + 3 * W + 1 + nameLen);
    let p = o + 3 * W + 1 + nameLen; const props = [], start = p;
    for (let i = 0; i < count; i++) {
      const t = String.fromCharCode(b[p]); let len;
      if (size[t]) len = 1 + size[t];
      else if (t === 'S' || t === 'R') len = 5 + b.readUInt32LE(p + 1);
      else len = 13 + b.readUInt32LE(p + 9);                  // array: count, encoding, byte length
      props.push(b.subarray(p, p + len)); p += len;
    }
    if (p !== start + length) throw new Error('bad property list in ' + name);
    const kids = []; let nested = false;
    if (p < end) { nested = true; for (let c; p < end && (c = node(p));) { kids.push(c); p = c.end; } }
    return { name, props, kids, nested, end };
  }
  const top = []; let o = 27;
  for (let n; (n = node(o));) { top.push(n); o = n.end; }
  return { b, version, wide, W, top, footer: b.subarray(o + 3 * W + 1) };
}
export function write({ b, wide, W, top, footer }, file) {
  const chunks = [b.subarray(0, 27)]; let at = 27;
  const push = c => { chunks.push(c); at += c.length; };
  const nul = 3 * W + 1;
  function node(n) {
    const head = Buffer.alloc(3 * W + 1 + n.name.length);
    const length = n.props.reduce((a, p) => a + p.length, 0);
    const size = m => m.name.length + 3 * W + 1 + m.props.reduce((a, p) => a + p.length, 0) + (m.nested ? m.kids.reduce((a, k) => a + size(k), 0) + nul : 0);
    const end = at + size(n);
    const put = (v, o) => wide ? head.writeBigUInt64LE(BigInt(v), o) : head.writeUInt32LE(v, o);
    put(end, 0); put(n.props.length, W); put(length, 2 * W); head[3 * W] = n.name.length; head.write(n.name, 3 * W + 1, 'latin1');
    push(head); n.props.forEach(push);
    if (n.nested) { n.kids.forEach(node); push(Buffer.alloc(nul)); }
  }
  top.forEach(node); push(Buffer.alloc(nul));
  // footer: 16 id bytes, 4 zeros, padding to 16, version, 120 zeros, magic. The padding depends on the position
  const id = footer.subarray(0, 16), tail = footer.subarray(footer.length - 140);
  push(id); push(Buffer.alloc(4));
  push(Buffer.alloc(16 - (at % 16) || 16)); push(tail);
  fs.writeFileSync(file, Buffer.concat(chunks));
}
export const walk = (nodes, f, parent) => nodes.forEach(n => { f(n, parent); walk(n.kids, f, n); });
export const str = p => p.toString('latin1', 5);

const child = (n, name) => n.kids.find(k => k.name === name);
const id = p => p.readBigInt64LE(1);
const section = (x, name) => x.top.find(n => n.name === name);

// keep the skeleton and its curves: drop the body, its skin weights and its pictures
export function slimAnimation(from, to) {
  const x = read(from), objects = section(x, 'Objects'), links = section(x, 'Connections');
  const gone = new Set();
  objects.kids = objects.kids.filter(n => !/^(Geometry|Deformer|Material|Texture|Video)$/.test(n.name) || !gone.add(id(n.props[0])));
  links.kids = links.kids.filter(c => !gone.has(id(c.props[1])) && !gone.has(id(c.props[2])));
  // a mesh node without its geometry crashes FBXLoader: it becomes an empty one (nodes under it keep their place)
  const empty = Buffer.from('S\x04\0\0\0Null', 'latin1');
  for (const n of objects.kids) if (n.name === 'Model' && str(n.props[2]) === 'Mesh') n.props[2] = empty;
  write(x, to);
}

// shrink the pictures inside the file. colour / other: longest side for colour maps and for the rest (0 = a 4 px stub)
export async function slimPictures(from, to, sizes) {
  const sharp = (await import('sharp')).default;
  const x = read(from), objects = section(x, 'Objects'), links = section(x, 'Connections');
  const byId = new Map(objects.kids.map(n => [id(n.props[0]), n]));
  const fileOf = n => str((child(n, 'RelativeFilename') ?? child(n, 'Filename')).props[0]);
  // which pictures are colour maps: video -> texture -> material.DiffuseColor
  const diffuse = new Set(links.kids.filter(c => c.props[3] && str(c.props[3]) === 'DiffuseColor').map(c => id(c.props[1])));
  const colour = new Set(links.kids.filter(c => byId.get(id(c.props[1]))?.name === 'Video' && diffuse.has(id(c.props[2]))).map(c => fileOf(byId.get(id(c.props[1])))));
  if (!colour.size) throw new Error('no colour map found in ' + from);
  const stub = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#808080' } }).png().toBuffer();
  for (const video of objects.kids) {
    const content = video.name === 'Video' && child(video, 'Content');
    if (!content || !(content.props[0]?.length > 100)) continue;
    const old = content.props[0].subarray(5), size = colour.has(fileOf(video)) ? sizes.colour : sizes.other;
    let picture = stub;
    if (size) {
      const image = sharp(old).resize(size, size, { fit: 'inside', withoutEnlargement: true });
      // see-through parts (hair) need the alpha channel; everything else is far smaller as JPEG. The browser reads the bytes, not the name
      picture = (await sharp(old).stats()).isOpaque ? await image.flatten().jpeg({ quality: 86 }).toBuffer() : await image.png({ palette: true, quality: 90 }).toBuffer();
      if (picture.length >= old.length) picture = old;
    }
    const head = Buffer.alloc(5); head.write('R'); head.writeUInt32LE(picture.length, 1);
    content.props[0] = Buffer.concat([head, picture]);
  }
  write(x, to);
}
