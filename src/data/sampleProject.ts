import { getFormworkConcreteLiters } from '../data/catalog';
import { PlacedPiece, TerrainState } from '../types/construction';

export const TERRAIN_RES = 33; // 33x33 vertices -> 0.5m cells over 16m x 16m
export const TERRAIN_SIZE = 16;

export function createFlatTerrain(): TerrainState {
  const count = TERRAIN_RES * TERRAIN_RES;
  return {
    gridResolution: TERRAIN_RES,
    sizeMeters: TERRAIN_SIZE,
    heights: new Array(count).fill(0),
    prepared: new Array(count).fill(false),
  };
}

export function getTerrainHeightAt(terrain: TerrainState, x: number, z: number): number {
  const half = terrain.sizeMeters / 2;
  const step = terrain.sizeMeters / (terrain.gridResolution - 1);
  const gx = Math.max(0, Math.min(terrain.gridResolution - 1.0001, (x + half) / step));
  const gz = Math.max(0, Math.min(terrain.gridResolution - 1.0001, (z + half) / step));

  const ix = Math.floor(gx);
  const iz = Math.floor(gz);
  const fx = gx - ix;
  const fz = gz - iz;

  const idx = (c: number, r: number) => terrain.heights[r * terrain.gridResolution + c] ?? 0;
  const h00 = idx(ix, iz);
  const h10 = idx(ix + 1, iz);
  const h01 = idx(ix, iz + 1);
  const h11 = idx(ix + 1, iz + 1);

  const hx0 = h00 + (h10 - h00) * fx;
  const hx1 = h01 + (h11 - h01) * fx;
  return hx0 + (hx1 - hx0) * fz;
}

export function getFootprintTerrainStats(
  terrain: TerrainState,
  cx: number,
  cz: number,
  w: number,
  d: number,
): {
  minY: number;
  maxY: number;
  avgY: number;
  variance: number;
  preparedRatio: number;
} {
  const samples: number[] = [];
  let prepCount = 0;
  const stepsX = 3;
  const stepsZ = 3;
  const half = terrain.sizeMeters / 2;
  const step = terrain.sizeMeters / (terrain.gridResolution - 1);

  for (let i = 0; i < stepsX; i++) {
    for (let j = 0; j < stepsZ; j++) {
      const sx = cx - w * 0.38 + (w * 0.76 * i) / (stepsX - 1);
      const sz = cz - d * 0.38 + (d * 0.76 * j) / (stepsZ - 1);
      samples.push(getTerrainHeightAt(terrain, sx, sz));

      const c = Math.max(0, Math.min(terrain.gridResolution - 1, Math.round((sx + half) / step)));
      const r = Math.max(0, Math.min(terrain.gridResolution - 1, Math.round((sz + half) / step)));
      if (terrain.prepared[r * terrain.gridResolution + c]) {
        prepCount++;
      }
    }
  }

  const minY = Math.min(...samples);
  const maxY = Math.max(...samples);
  const avgY = samples.reduce((a, b) => a + b, 0) / samples.length;
  const variance = maxY - minY;
  const preparedRatio = prepCount / (stepsX * stepsZ);

  return { minY, maxY, avgY, variance, preparedRatio };
}

function carveTrenchLine(
  terrain: TerrainState,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  targetDepth: number,
  halfWidth: number,
  markPrepared: boolean,
) {
  const half = TERRAIN_SIZE / 2;
  const step = TERRAIN_SIZE / (TERRAIN_RES - 1);

  for (let r = 0; r < TERRAIN_RES; r++) {
    for (let c = 0; c < TERRAIN_RES; c++) {
      const vx = -half + c * step;
      const vz = -half + r * step;

      const dx = x2 - x1;
      const dz = z2 - z1;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((vx - x1) * dx + (vz - z1) * dz) / lenSq)) : 0;
      const px = x1 + t * dx;
      const pz = z1 + t * dz;
      const dist = Math.hypot(vx - px, vz - pz);

      if (dist < halfWidth) {
        const falloff = 1 - (dist / halfWidth) ** 2;
        const idx = r * TERRAIN_RES + c;
        terrain.heights[idx] = Math.min(terrain.heights[idx], targetDepth * falloff);
        if (markPrepared && dist < halfWidth * 0.72) {
          terrain.prepared[idx] = true;
        }
      }
    }
  }
}

export function createStarterSiteProject(): { terrain: TerrainState; pieces: PlacedPiece[] } {
  const terrain = createFlatTerrain();
  carveTrenchLine(terrain, -3.04, -1.5, 0.0, -1.5, -0.34, 0.65, true);
  carveTrenchLine(terrain, -3.04, 1.5, 0.0, 1.5, -0.34, 0.65, true);
  carveTrenchLine(terrain, -3.04, -1.5, -3.04, 1.5, -0.34, 0.65, true);
  carveTrenchLine(terrain, 0.0, -1.5, 0.0, 1.5, -0.34, 0.65, true);

  // Sample deep excavation pit on right porch corner (2.6, 1.5) at -1.05m with gravel blinding
  carveTrenchLine(terrain, 2.6, 1.5, 2.6, 1.5, -1.05, 0.95, true);

  const pieces: PlacedPiece[] = [];
  let seq = 1;
  const add = (
    type: PlacedPiece['type'],
    x: number,
    y: number,
    z: number,
    rotationQuarter: 0 | 1 | 2 | 3 = 0,
    extra?: Partial<PlacedPiece>,
  ): string => {
    const id = `init_${seq++}`;
    pieces.push({
      id,
      type,
      position: [x, Number(y.toFixed(4)), z],
      rotationQuarter,
      ...extra,
    });
    return id;
  };

  const trenchY = -0.32;
  add('foundation_beam', -2.25, trenchY, -1.5, 0);
  add('foundation_beam', -0.75, trenchY, -1.5, 0);
  add('foundation_beam', -2.25, trenchY, 1.5, 0);
  add('foundation_beam', -0.75, trenchY, 1.5, 0);
  add('foundation_beam', -3.04, trenchY, -0.75, 1);
  add('foundation_beam', -3.04, trenchY, 0.75, 1);
  add('foundation_beam', 0.04, trenchY, -0.75, 1);
  add('foundation_beam', 0.04, trenchY, 0.75, 1);

  add('foundation_pile', 2.6, -1.05, 1.5, 0);

  for (let row = 0; row < 12; row++) {
    const ry = row * 0.2;
    const isOdd = row % 2 === 1;

    if (!isOdd) {
      add('brick_course', -2.28, ry, -1.5, 0);
      add('brick_course', -0.76, ry, -1.5, 0);
    } else {
      add('brick_half', -2.945, ry, -1.5, 0);
      add('brick_course', -2.09, ry, -1.5, 0);
      add('brick_full', -1.14, ry, -1.5, 0);
      add('brick_full', -0.76, ry, -1.5, 0);
      add('brick_full', -0.38, ry, -1.5, 0);
      add('brick_half', -0.095, ry, -1.5, 0);
    }

    add('brick_course', -3.12, ry, -0.76, 1);
    add('brick_course', -3.12, ry, 0.76, 1);

    if (row < 4 || row >= 9) {
      add('brick_course', -2.28, ry, 1.5, 0);
    }
    if (row >= 10) {
      add('brick_course', -0.76, ry, 1.5, 0);
    }

    if (row < 12) {
      add('brick_course', 0.12, ry, -0.76, 1);
    }
    if (row < 5) {
      add('brick_course', 0.12, ry, 0.76, 1);
    }
  }

  add('window_frame', -2.28, 0.8, 1.5, 0);
  add('concrete_lintel', -0.76, 1.8, 1.5, 0);

  const colDims: [number, number, number] = [0.32, 2.4, 0.32];
  add('formwork_column', 2.6, 0.0, 1.5, 0, {
    customDimensions: colDims,
    braced: true,
    braceCount: 2,
    concrete: {
      filled: false,
      pouredLiters: 0,
      requiredLiters: getFormworkConcreteLiters('formwork_column', colDims),
      curePercent: 0,
      strengthMPa: 0,
      leaked: false,
      stripped: false,
    },
  });

  const beamBackId = add('wood_beam', -1.5, 2.4, -1.5, 0, {
    nailedToIds: [],
    nailLocalPositions: [
      [-1.3, 0, 0],
      [0, 0, 0],
      [1.3, 0, 0],
    ],
  });
  const beamMidId = add('wood_beam', -1.5, 2.4, -0.05, 0, {
    nailedToIds: [],
    nailLocalPositions: [
      [-1.3, 0, 0],
      [1.3, 0, 0],
    ],
  });
  const ridgeBeamId = add('wood_beam', -1.5, 2.58, -1.5, 0, {
    nailedToIds: [beamBackId],
    nailLocalPositions: [
      [-1.3, -0.05, 0],
      [0, -0.05, 0],
      [1.3, -0.05, 0],
    ],
  });

  const r1Id = add('wood_rafter', -2.75, 2.58, -0.775, 0, {
    nailedToIds: [beamMidId, ridgeBeamId],
    nailLocalPositions: [
      [0, -0.18, 0.65],
      [0, 0.18, -0.65],
    ],
  });
  const r2Id = add('wood_rafter', -1.5, 2.58, -0.775, 0, {
    nailedToIds: [beamMidId, ridgeBeamId],
    nailLocalPositions: [
      [0, -0.18, 0.65],
      [0, 0.18, -0.65],
    ],
  });
  const r3Id = add('wood_rafter', -0.25, 2.58, -0.775, 0, {
    nailedToIds: [beamMidId, ridgeBeamId],
    nailLocalPositions: [
      [0, -0.18, 0.65],
      [0, 0.18, -0.65],
    ],
  });

  add('wood_lath', -1.5, 2.75, -0.35, 0, {
    nailedToIds: [r1Id, r2Id, r3Id],
    nailLocalPositions: [
      [-1.25, 0.02, 0],
      [0, 0.02, 0],
      [1.25, 0.02, 0],
    ],
  });
  add('wood_lath', -1.5, 2.96, -1.05, 0, {
    nailedToIds: [r1Id, r2Id, r3Id],
    nailLocalPositions: [
      [-1.25, 0.02, 0],
      [0, 0.02, 0],
      [1.25, 0.02, 0],
    ],
  });

  add('roof_tiles', -2.26, 2.72, -0.775, 0);
  add('roof_tiles', -0.74, 2.72, -0.775, 0);

  return { terrain, pieces };
}
