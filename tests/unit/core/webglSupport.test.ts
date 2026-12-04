import { describe, expect, it } from 'vitest';
import { isWebGL2Supported } from '../../../src/core/webglSupport.ts';

describe('isWebGL2Supported', () => {
  it('[REQ-SETUP-13] webgl2 のコンテキストが取れれば true', () => {
    expect(isWebGL2Supported(() => ({ getContext: () => ({}) }))).toBe(true);
  });

  it('[REQ-SETUP-13] コンテキストが null なら false', () => {
    expect(isWebGL2Supported(() => ({ getContext: () => null }))).toBe(false);
  });

  it('[REQ-SETUP-13] 例外が出たら false', () => {
    expect(
      isWebGL2Supported(() => ({
        getContext: () => {
          throw new Error('blocked');
        },
      })),
    ).toBe(false);
  });
});
