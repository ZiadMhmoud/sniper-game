// node tests/characters-check.mjs
import assert from 'assert/strict';
import { CHAR_DEFS, OUTFIT_DEFS, DEFAULT_MODEL, sanitizeLoadout, resolveAppearance, validateCharacters } from '../src/shared/characters.js';

// 1. Real catalog passes validation
const v = validateCharacters();
assert.equal(v.ok, true, 'catalog valid: ' + v.errors.join(', '));

// 2. Validator catches duplicate ids and bad prices
assert.equal(validateCharacters({ chars: [{ id: 'a', name: 'A', price: 0 }, { id: 'a', name: 'B', price: -5 }], outfits: OUTFIT_DEFS }).ok, false);

// 3. Default character + default outfit keeps the crisp untinted base model
const def = resolveAppearance({ char: 0, outfit: 0, weapon: 0 });
assert.equal(def.model, DEFAULT_MODEL);
assert.equal(def.tint, null, 'default stays untinted');
assert.equal(def.height, 1.72);

// 4. Choosing a different character or outfit produces a distinct signature & tint
const c1 = resolveAppearance({ char: 1, outfit: 0, weapon: 0 });
const c2 = resolveAppearance({ char: 2, outfit: 0, weapon: 0 });
const o1 = resolveAppearance({ char: 0, outfit: 1, weapon: 0 });
assert.ok(c1.tint && c2.tint && o1.tint, 'non-default selections carry tints');
assert.notEqual(c1.signature, def.signature);
assert.notEqual(c1.signature, c2.signature);
assert.notEqual(o1.signature, def.signature);

// 5. Out-of-range / malformed peer loadouts safely clamp to 0
assert.deepEqual(sanitizeLoadout({ char: 999, outfit: -1, weapon: 'x' }), { char: 0, outfit: 0, weapon: 0 });
assert.deepEqual(sanitizeLoadout(null), { char: 0, outfit: 0, weapon: 0 });

// 6. Adding a brand-new .glb character works purely from data
const extended = [...CHAR_DEFS, { id: 'ninja', name: 'النينجا', c: '#222222', price: 1500, model: 'chars/ninja.glb', height: 1.68, useOutfitTint: false }];
const ninja = resolveAppearance({ char: extended.length - 1, outfit: 1, weapon: 0 }, { chars: extended });
assert.equal(ninja.model, 'chars/ninja.glb');
assert.equal(ninja.height, 1.68);
assert.equal(ninja.tint, null, 'useOutfitTint: false preserves custom model texture');

// 7. the Mixamo characters keep their places after the older ones (saved indexes), and the better looking cost more
assert.deepEqual(CHAR_DEFS.slice(6).map((c) => c.id), ['maria', 'paladin', 'zombie', 'medea', 'ghost', 'engineer']);
const byPrice = CHAR_DEFS.slice(6).toSorted((a, b) => b.price - a.price).map((c) => c.id);
assert.deepEqual(byPrice, ['maria', 'paladin', 'medea', 'zombie', 'ghost', 'engineer']);

console.log('characters ok');
