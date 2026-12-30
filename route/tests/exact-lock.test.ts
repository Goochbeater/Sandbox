import test from 'node:test';
import { check } from './exact.ts';
test('Boston matches brute force: lock at a rack', () => check('lock at a rack'));
