import test from 'node:test';
process.env.CITY = 'seattle';
const { check } = await import('./exact.ts');
test('Seattle matches brute force: own bike, transit required', () => check('own bike, transit required', 5, 2.5));
