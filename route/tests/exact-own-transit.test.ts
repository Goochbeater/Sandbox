import test from 'node:test';
import { check } from './exact.ts';
test('Boston matches brute force: own bike, transit required', () => check('own bike, transit required'));
