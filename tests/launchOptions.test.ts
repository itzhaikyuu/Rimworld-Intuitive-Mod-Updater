import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLaunchArgs,
  isAllowedLaunchArg,
  toggleLaunchOption,
} from '../src/utils/launchOptions';

test('builds arguments in definition order', () => {
  const args = buildLaunchArgs(['d3d11', 'popupwindow']);
  assert.deepEqual(args, ['-popupwindow', '-force-d3d11']);
});

test('expands the resolution option with clamped values', () => {
  const args = buildLaunchArgs(['resolution'], { width: 2560, height: 1440 });
  assert.deepEqual(args, [
    '-screen-width',
    '2560',
    '-screen-height',
    '1440',
  ]);

  const tiny = buildLaunchArgs(['resolution'], { width: 10, height: 99999 });
  assert.deepEqual(tiny, [
    '-screen-width',
    '640',
    '-screen-height',
    '7680',
  ]);
});

test('conflicting renderer options replace each other', () => {
  let selected = toggleLaunchOption([], 'd3d11');
  selected = toggleLaunchOption(selected, 'vulkan');
  assert.deepEqual(selected, ['vulkan']);
  selected = toggleLaunchOption(selected, 'vulkan');
  assert.deepEqual(selected, []);
});

test('fullscreen and borderless window are mutually exclusive', () => {
  const selected = toggleLaunchOption(['popupwindow'], 'fullscreen');
  assert.deepEqual(selected, ['fullscreen']);
});

test('only known flags and numeric values pass validation', () => {
  for (const arg of [
    '-popupwindow',
    '-force-d3d11',
    '-force-vulkan',
    '-screen-fullscreen',
    '-screen-width',
    '1920',
  ]) {
    assert.equal(isAllowedLaunchArg(arg), true, arg);
  }
  for (const arg of ['--inject', 'calc.exe', '-logfile', '1920x1080', '']) {
    assert.equal(isAllowedLaunchArg(arg), false, arg);
  }
});
