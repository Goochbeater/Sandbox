import test from 'node:test';
process.env.CITY = 'seattle';
const { check } = await import('./exact.ts');
test('Seattle matches brute force: lock at a rack', () => check('lock at a rack', 5, 2.5));
test('Seattle matches brute force: bus first', () => check('bus first', 5, 2.5));
