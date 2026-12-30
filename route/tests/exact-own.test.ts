import test from 'node:test';
import { check } from './exact.ts';
test('Boston matches brute force: own bike aboard', () => check('own bike aboard'));
