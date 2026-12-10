import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHash } from '../../src/router.js';

test('empty hash goes to the board', () => assert.equal(parseHash('').name, 'board'));
test('workshop carries the mission id', () => {
  const r = parseHash('#/workshop/m03');
  assert.deepEqual([r.name, r.params.missionId], ['workshop', 'm03']);
});
test('query string is parsed', () => assert.equal(parseHash('#/replay?b=abc').query.b, 'abc'));
test('unknown route is notfound', () => assert.equal(parseHash('#/nope').name, 'notfound'));
test('path traversal style ids are rejected', () => assert.equal(parseHash('#/workshop/../x').name, 'notfound'));
