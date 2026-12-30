import test from 'node:test';
import { checkShare } from './exact.ts';
test('Boston matches brute force: bike share, walking first', () => checkShare('walk'));
