import test from 'node:test';
import assert from 'node:assert/strict';
import {comparePriceModels} from '../src/panel/presentation.js';

test('单价按数字版本降序、同版本按名称优先级，跳过缺项，审核置底', () => {
  const expected = [
    'gpt-6.10-luna', 'gpt-6.3-sol', 'gpt-6.2-astra', 'gpt-6.2-sol',
    'gpt-6.2-terra', 'gpt-6.2-luna', 'gpt-6-luna', 'gpt-5.6-luna',
    'unknown', 'codex-auto-review',
  ];
  assert.deepEqual([...expected].reverse().sort(comparePriceModels), expected);
});
