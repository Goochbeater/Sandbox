import test from 'node:test';
import { check } from './exact.ts';
test('Boston matches brute force: bus first', () => check('bus first'));
