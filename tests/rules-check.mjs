// node tests/rules-check.mjs
import assert from 'assert/strict';
import { getRulePolicy, damageFor, WIND_RADIANS } from '../src/game/rules.js';
import { on, off, emit, clearEvents } from '../src/game/events.js';

// 1. Default policy (normal match)
const normal = getRulePolicy({ daily: null, quick: false });
assert.equal(normal.mag(5), 5);
assert.equal(normal.allowReload, true);
assert.equal(normal.noAmmoEndsRound, false);
assert.equal(normal.windAngle(null), 0);
assert.equal(normal.botRoughness, 1);
assert.equal(normal.fog, false);
assert.equal(normal.lockReason({ kind: 'grenade' }), '');
assert.equal(damageFor({ quick: false }, 50), 50);

// 2. Daily rule policies
const wind = getRulePolicy({ daily: { id: 'wind', name: 'هوا شديد', wind: -1 } });
assert.equal(wind.windAngle({ wind: -1 }), -WIND_RADIANS);
assert.equal(wind.botRoughness, 1.4);
assert.ok(wind.chipLabel({ name: 'هوا شديد', wind: -1 }).includes('يمين'));

const three = getRulePolicy({ daily: { id: 'three', name: '3 طلقات بس' } });
assert.equal(three.mag(5), 3);
assert.equal(three.allowReload, false);
assert.equal(three.noAmmoEndsRound, true);
assert.ok(three.lockReason({ kind: 'rifle' }).length > 0);

const fog = getRulePolicy({ daily: { id: 'fog', name: 'غروب ضبابي' } });
assert.equal(fog.fog, true);
assert.equal(fog.botRoughness, 1.4);

const nothrow = getRulePolicy({ daily: { id: 'nothrow', name: 'من غير رمي' } });
assert.equal(nothrow.lockReason({ kind: 'rifle' }), '');
assert.ok(nothrow.lockReason({ kind: 'grenade' }).length > 0);

// 3. Quick match overlays throw lock and one-hit damage
const quick = getRulePolicy({ daily: null, quick: true });
assert.ok(quick.lockReason({ kind: 'molotov' }).length > 0);
assert.equal(quick.lockReason({ kind: 'rifle' }), '');
assert.equal(damageFor({ quick: true }, 50), 100);

// 4. Event bus subscribe / emit / unsubscribe
clearEvents();
let got = 0;
const unsub = on('hurt', (p) => { got += p.amount; });
emit('hurt', { amount: 25 });
assert.equal(got, 25);
unsub();
emit('hurt', { amount: 50 });
assert.equal(got, 25, 'unsubscribed listener not called');
const h = () => { got += 10; };
on('ping', h); off('ping', h); emit('ping');
assert.equal(got, 25, 'off removes listener');

console.log('rules ok');
