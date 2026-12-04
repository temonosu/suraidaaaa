import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ASSETS, ASSET_IDS, categoryOf, isAssetId } from '../../../src/config/assets.ts';

const ASSETS_MD = join(import.meta.dirname, '../../../specs/steering/assets.md');

/** assets.md の表の1列目にあるアセットID（`xxx.yyy`）を集める */
function idsInAssetsMd(): string[] {
  const md = readFileSync(ASSETS_MD, 'utf8');
  const ids: string[] = [];
  for (const line of md.split('\n')) {
    const m = /^\|\s*`([a-z]+\.[a-z0-9-]+)`\s*\|/.exec(line);
    if (m?.[1]) ids.push(m[1]);
  }
  return ids;
}

describe('アセットID', () => {
  it('[REQ-SETUP-14] コードの一覧と assets.md の一覧が一致する', () => {
    expect([...ASSET_IDS].sort()).toEqual(idsInAssetsMd().sort());
  });

  it('[REQ-SETUP-14] ID に重複がない', () => {
    expect(new Set(ASSET_IDS).size).toBe(ASSET_IDS.length);
  });

  it('[REQ-SETUP-14] すべての ID に定義があり、カテゴリが接頭辞と一致する', () => {
    for (const id of ASSET_IDS) {
      expect(ASSETS[id].id).toBe(id);
      expect(ASSETS[id].category).toBe(categoryOf(id));
      expect(id.startsWith(`${ASSETS[id].category}.`)).toBe(true);
    }
  });

  it('[REQ-SETUP-14] 障害物と取得物には当たり判定があり、背景にはない', () => {
    for (const id of ASSET_IDS) {
      const { category, collider } = ASSETS[id];
      if (category === 'obs' || category === 'pickup' || category === 'gimmick') {
        expect(collider, id).not.toBeNull();
      }
      if (category === 'env') expect(collider, id).toBeNull();
    }
  });

  it('isAssetId は未知の文字列を弾く', () => {
    expect(isAssetId('obs.car')).toBe(true);
    expect(isAssetId('obs.ufo')).toBe(false);
  });
});
