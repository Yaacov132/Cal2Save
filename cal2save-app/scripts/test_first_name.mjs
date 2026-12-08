// Run (from cal2save-app): node --test scripts/test_first_name.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { firstNameForAdvisor } from '../src/lib/firstName.ts';

test('takes the first name only', () => {
  assert.equal(firstNameForAdvisor('יעקב כהן'), 'יעקב');
  assert.equal(firstNameForAdvisor('  Dana Levi '), 'Dana');
});

test('usernames, emails and placeholders are not names', () => {
  for (const bad of ['voltagemaster132', 'a@b.com', 'my_user', 'משתמש', 'x', '', undefined]) {
    assert.equal(firstNameForAdvisor(bad), '', String(bad));
  }
});
