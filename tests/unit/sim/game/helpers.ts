import { tuning, type Tuning } from '../../../../src/config/tuning.ts';
import type { AssetId } from '../../../../src/config/assets.ts';
import { GameSim } from '../../../../src/sim/game/GameSim.ts';
import { createEntity, type Entity, type EntityKind } from '../../../../src/sim/stage/entity.ts';
import { FLAT_COURSE } from '../../../../src/sim/stage/course.ts';
import type { StageDef } from '../../../../src/sim/stage/stageDef.ts';
import { NO_INPUT, type InputFrame } from '../../../../src/sim/types.ts';

export const DT = 1 / 60;

/** 障害物のない、巡航速度一定のステージ */
export const FLAT_STAGE: StageDef = {
  id: 'flat',
  name: 'flat',
  seed: 1,
  length: 10000,
  parTime: 60,
  rank: { S: 3, A: 2, B: 1 },
  segments: [
    {
      from: 0,
      to: 10000,
      cruiseSpeed: 40,
      rowSpacing: [30, 30],
      obstacleChance: 0,
      maxObstacles: 0,
      obstacles: {},
      coinChance: 0,
      fuelChance: 0,
      rampChance: 0,
      boostPadChance: 0,
    },
  ],
  course: FLAT_COURSE,
};

export type Spec = [kind: EntityKind, asset: AssetId, x: number, d: number, rotY?: 0 | 1];

export function cloneTuning(): Tuning {
  return structuredClone(tuning);
}

/** 指定したエンティティだけを置いた GameSim。速度は巡航速度から始める */
export function makeSim(specs: Spec[], t: Tuning = cloneTuning(), speed = 40): GameSim {
  const entities: Entity[] = [...specs]
    .sort((a, b) => a[3] - b[3])
    .map(([kind, asset, x, d, rotY], id) => createEntity(id, kind, asset, x, d, rotY ?? 0));
  const sim = new GameSim(FLAT_STAGE, t, entities);
  sim.sled.speed = speed;
  sim.prevSled.speed = speed;
  return sim;
}

export function run(
  sim: GameSim,
  seconds: number,
  input: (i: number) => InputFrame = () => NO_INPUT,
): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) sim.step(input(i), DT);
}

/** ソリを横位置 x に置く */
export function placeSled(sim: GameSim, x: number): void {
  sim.sled.x = x;
  sim.sled.targetX = x;
  sim.prevSled.x = x;
  sim.prevSled.targetX = x;
}

export function eventTypes(sim: GameSim): string[] {
  return sim.events.map((e) => e.type);
}
