import test from 'node:test';
import { check } from './exact.ts';
test('Boston matches brute force: walk and transit', () => check('walk and transit'));
