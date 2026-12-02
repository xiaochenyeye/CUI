import { describe, expect, it } from 'vitest';
import * as native from 'antd';
import * as gpu from './index';

describe('drop-in exports', () => {
  it('substitutes only Modal; every other component and hook has the native identity', () => {
    for (const key of Object.keys(native) as Array<keyof typeof native>) {
      if (key === 'Modal' || String(key) === 'default' || String(key) === '__esModule') continue;
      expect(gpu[key], key).toBe(native[key]);
    }
    expect(gpu.Button).toBe(native.Button);
    expect(gpu.Input).toBe(native.Input);
    expect(gpu.Modal).not.toBe(native.Modal);
    expect(gpu.Modal.confirm).toBe(native.Modal.confirm);
    expect(gpu.Modal.useModal).toBe(native.Modal.useModal);
    expect(gpu.Modal.destroyAll).toBe(native.Modal.destroyAll);
  });
});
