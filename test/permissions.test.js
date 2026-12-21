import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readMyPermissions } from '../src/lib/jira.js';

const body = (flags) => ({ permissions: Object.fromEntries(Object.entries(flags).map(([k, v]) => [k, { key: k, havePermission: v }])) });

test('space admin may load the sample', () => {
  const p = readMyPermissions(body({ BROWSE_PROJECTS: true, EDIT_ISSUES: true, ADMINISTER_PROJECTS: true, ADMINISTER: false }));
  assert.equal(p.admin, true);
});

test('Jira admin without the space-admin role may load the sample', () => {
  const p = readMyPermissions(body({ BROWSE_PROJECTS: true, EDIT_ISSUES: true, ADMINISTER_PROJECTS: false, ADMINISTER: true }));
  assert.deepEqual(p, { browse: true, edit: true, admin: true, projectAdmin: false, jiraAdmin: true });
});

test('plain member may browse and edit but not administer', () => {
  const p = readMyPermissions(body({ BROWSE_PROJECTS: true, EDIT_ISSUES: true, ADMINISTER_PROJECTS: false, ADMINISTER: false }));
  assert.equal(p.admin, false);
  assert.equal(p.edit, true);
});

test('missing or malformed body grants nothing', () => {
  for (const b of [null, {}, { permissions: { ADMINISTER: { havePermission: 'true' } } }]) {
    assert.deepEqual(readMyPermissions(b), { browse: false, edit: false, admin: false, projectAdmin: false, jiraAdmin: false });
  }
});
