import * as THREE from 'three';
import { MAX_EXCAVATION_DEPTH } from '../data/catalog';
import { TERRAIN_RES, TERRAIN_SIZE } from '../data/sampleProject';
import { PricingConfig, SiteSelection, TerrainState } from '../types/construction';
import { MaterialLibrary } from './proceduralTextures';

const OUTER_PAD_HALF = TERRAIN_SIZE / 2;

export function outerGroundHeightAt(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - OUTER_PAD_HALF);
  const dz = Math.max(0, Math.abs(z) - OUTER_PAD_HALF);
  const distOut = Math.hypot(dx, dz);
  if (distOut <= 0.01) return 0;

  const ramp = THREE.MathUtils.smoothstep(distOut, 0, 14);
  const rolling =
    Math.sin(x * 0.065) * Math.cos(z * 0.055) * 1.6 +
    Math.sin(x * 0.16 + 0.8) * Math.sin(z * 0.14 - 0.5) * 0.45 +
    0.85;
  return ramp * rolling;
}

export interface ExcavatableTerrainMesh {
  mesh: THREE.Mesh;
  geometry: THREE.PlaneGeometry;
  updateFromState: (terrain: TerrainState) => void;
}

// Geological soil strata colors + prepared crushed gravel blinding (lastro)
const _cTopsoil = new THREE.Color('#b69c7d');
const _cDampClay = new THREE.Color('#70553b');
const _cSaibro = new THREE.Color('#5a3925');
const _cDeepBed = new THREE.Color('#3e3834');
const _cGravelLastro = new THREE.Color('#8e9193');
const _cWork = new THREE.Color();

export function createExcavatableTerrainMesh(
  mats: MaterialLibrary,
  initialTerrain: TerrainState,
): ExcavatableTerrainMesh {
  const segs = TERRAIN_RES - 1;
  const geometry = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segs, segs);
  geometry.rotateX(-Math.PI / 2);

  const vertCount = geometry.attributes.position.count;
  const colors = new Float32Array(vertCount * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const mesh = new THREE.Mesh(geometry, mats.terrainSoil);
  mesh.receiveShadow = true;
  mesh.name = 'excavatable_terrain';

  const updateFromState = (terrain: TerrainState) => {
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    const col = geometry.attributes.color as THREE.BufferAttribute;

    for (let i = 0; i < terrain.heights.length && i < pos.count; i++) {
      const h = terrain.heights[i];
      const isPrepared = terrain.prepared[i];
      pos.setY(i, h);

      const depth = Math.max(0, -h);
      if (isPrepared) {
        // Crushed stone blinding bed (lastro de brita)
        _cWork.copy(_cGravelLastro);
      } else if (depth < 0.06) {
        _cWork.copy(_cTopsoil);
      } else if (depth < 0.45) {
        const t = THREE.MathUtils.clamp((depth - 0.06) / 0.39, 0, 1);
        _cWork.copy(_cTopsoil).lerp(_cDampClay, t);
      } else if (depth < 1.0) {
        const t = THREE.MathUtils.clamp((depth - 0.45) / 0.55, 0, 1);
        _cWork.copy(_cDampClay).lerp(_cSaibro, t);
      } else {
        const t = THREE.MathUtils.clamp((depth - 1.0) / 0.5, 0, 1);
        _cWork.copy(_cSaibro).lerp(_cDeepBed, t);
      }

      col.setXYZ(i, _cWork.r, _cWork.g, _cWork.b);
    }

    pos.needsUpdate = true;
    col.needsUpdate = true;
    geometry.computeVertexNormals();
  };

  updateFromState(initialTerrain);
  return { mesh, geometry, updateFromState };
}

export function applyExcavationBrush(
  terrain: TerrainState,
  worldX: number,
  worldZ: number,
  deltaDepth: number,
  radius = 0.78,
): { terrain: TerrainState; hitLimit: boolean } {
  const res = terrain.gridResolution;
  const half = terrain.sizeMeters / 2;
  const step = terrain.sizeMeters / (res - 1);
  const nextHeights = terrain.heights.slice();
  const nextPrepared = terrain.prepared.slice();
  let hitLimit = false;

  for (let r = 0; r < res; r++) {
    for (let c = 0; c < res; c++) {
      const vx = -half + c * step;
      const vz = -half + r * step;
      const dist = Math.hypot(vx - worldX, vz - worldZ);
      if (dist < radius) {
        const falloff = Math.cos((dist / radius) * (Math.PI / 2));
        const idx = r * res + c;
        const rawNext = nextHeights[idx] + deltaDepth * falloff;
        if (deltaDepth < 0 && nextHeights[idx] <= MAX_EXCAVATION_DEPTH + 0.01 && dist < radius * 0.55) {
          hitLimit = true;
        }
        if (deltaDepth < 0 && rawNext <= MAX_EXCAVATION_DEPTH) {
          nextHeights[idx] = MAX_EXCAVATION_DEPTH;
          hitLimit = true;
        } else {
          nextHeights[idx] = THREE.MathUtils.clamp(rawNext, MAX_EXCAVATION_DEPTH, 0.08);
        }
        // Disturbing soil un-prepares the blinding bed
        if (Math.abs(deltaDepth) > 0.02) {
          nextPrepared[idx] = false;
        }
      }
    }
  }

  return {
    terrain: {
      ...terrain,
      heights: nextHeights,
      prepared: nextPrepared,
    },
    hitLimit,
  };
}

export function applyPrepareBedBrush(
  terrain: TerrainState,
  worldX: number,
  worldZ: number,
  radius = 0.72,
): TerrainState {
  const res = terrain.gridResolution;
  const half = terrain.sizeMeters / 2;
  const step = terrain.sizeMeters / (res - 1);
  const nextHeights = terrain.heights.slice();
  const nextPrepared = terrain.prepared.slice();

  // Compute average height inside brush to gently level/compact the bottom
  let sum = 0;
  let count = 0;
  const affected: number[] = [];
  for (let r = 0; r < res; r++) {
    for (let c = 0; c < res; c++) {
      const vx = -half + c * step;
      const vz = -half + r * step;
      if (Math.hypot(vx - worldX, vz - worldZ) < radius) {
        const idx = r * res + c;
        sum += nextHeights[idx];
        count++;
        affected.push(idx);
      }
    }
  }

  if (count > 0) {
    const avg = sum / count;
    for (const idx of affected) {
      nextHeights[idx] = THREE.MathUtils.lerp(nextHeights[idx], avg, 0.65);
      nextPrepared[idx] = true;
    }
  }

  return {
    ...terrain,
    heights: nextHeights,
    prepared: nextPrepared,
  };
}

export function inspectExcavationAt(
  terrain: TerrainState,
  worldX: number,
  worldZ: number,
  pricing: PricingConfig,
): Extract<SiteSelection, { kind: 'excavation' }> | null {
  const res = terrain.gridResolution;
  const half = terrain.sizeMeters / 2;
  const step = terrain.sizeMeters / (res - 1);
  const cellArea = step * step;

  const c0 = Math.max(0, Math.min(res - 1, Math.round((worldX + half) / step)));
  const r0 = Math.max(0, Math.min(res - 1, Math.round((worldZ + half) / step)));

  const isExcavatedCell = (idx: number) => terrain.heights[idx] < -0.035 || terrain.prepared[idx];

  let seedIdx = r0 * res + c0;
  if (!isExcavatedCell(seedIdx)) {
    // Check immediate neighbors in case pointer is right on the slope edge
    let found = -1;
    let bestDist = Infinity;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nr = r0 + dr;
        const nc = c0 + dc;
        if (nr < 0 || nr >= res || nc < 0 || nc >= res) continue;
        const nIdx = nr * res + nc;
        if (isExcavatedCell(nIdx)) {
          const vx = -half + nc * step;
          const vz = -half + nr * step;
          const d = Math.hypot(vx - worldX, vz - worldZ);
          if (d < bestDist) {
            bestDist = d;
            found = nIdx;
          }
        }
      }
    }
    if (found < 0 || bestDist > step * 1.15) return null;
    seedIdx = found;
  }

  const visited = new Uint8Array(res * res);
  const queue: number[] = [seedIdx];
  visited[seedIdx] = 1;
  const vertexIndices: number[] = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  let minDepthM = 0;
  let depthSum = 0;
  let volumeM3 = 0;
  let lastroCount = 0;

  while (queue.length > 0) {
    const idx = queue.pop()!;
    vertexIndices.push(idx);

    const r = Math.floor(idx / res);
    const c = idx % res;
    const vx = -half + c * step;
    const vz = -half + r * step;
    minX = Math.min(minX, vx);
    maxX = Math.max(maxX, vx);
    minZ = Math.min(minZ, vz);
    maxZ = Math.max(maxZ, vz);

    const h = terrain.heights[idx];
    const depth = Math.max(0, -h);
    minDepthM = Math.max(minDepthM, depth);
    depthSum += depth;
    if (h < -0.01) {
      volumeM3 += -h * cellArea;
    }
    if (terrain.prepared[idx]) {
      lastroCount++;
    }

    const neighbors = [
      r > 0 ? idx - res : -1,
      r < res - 1 ? idx + res : -1,
      c > 0 ? idx - 1 : -1,
      c < res - 1 ? idx + 1 : -1,
    ];
    for (const nIdx of neighbors) {
      if (nIdx >= 0 && !visited[nIdx] && isExcavatedCell(nIdx)) {
        visited[nIdx] = 1;
        queue.push(nIdx);
      }
    }
  }

  if (vertexIndices.length === 0) return null;

  const centerX = Number(((minX + maxX) / 2).toFixed(2));
  const centerZ = Number(((minZ + maxZ) / 2).toFixed(2));
  const widthM = Number(Math.max(step, maxX - minX + step * 0.6).toFixed(2));
  const depthSpanM = Number(Math.max(step, maxZ - minZ + step * 0.6).toFixed(2));
  const areaM2 = Number((vertexIndices.length * cellArea).toFixed(2));
  const roundedVol = Number(volumeM3.toFixed(2));
  const costBrl = Math.round(
    roundedVol * pricing.excavationPerM3 + lastroCount * pricing.lastroPerCell,
  );

  return {
    kind: 'excavation',
    worldX: centerX,
    worldZ: centerZ,
    minDepthM: Number(minDepthM.toFixed(2)),
    avgDepthM: Number((depthSum / vertexIndices.length).toFixed(2)),
    widthM,
    depthSpanM,
    areaM2,
    volumeM3: roundedVol,
    lastroCount,
    cellCount: vertexIndices.length,
    costBrl,
    vertexIndices,
  };
}

export function restoreExcavationIndices(
  terrain: TerrainState,
  vertexIndices: number[],
): TerrainState {
  const nextHeights = terrain.heights.slice();
  const nextPrepared = terrain.prepared.slice();
  for (const idx of vertexIndices) {
    if (idx >= 0 && idx < nextHeights.length) {
      nextHeights[idx] = 0;
      nextPrepared[idx] = false;
    }
  }
  return {
    ...terrain,
    heights: nextHeights,
    prepared: nextPrepared,
  };
}

export function buildSiteEnvironment(
  scene: THREE.Scene,
  mats: MaterialLibrary,
  initialTerrain: TerrainState,
  isSoftwareGl: boolean,
): {
  terrainMeshObj: ExcavatableTerrainMesh;
  mixerDrumGroup: THREE.Group;
  dispose: () => void;
} {
  const disposables: Array<{ dispose: () => void }> = [];

  // 1. Atmospheric Sky Dome
  const skyGeo = new THREE.SphereGeometry(150, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color('#4274b3') },
      midColor: { value: new THREE.Color('#95bee0') },
      horizonColor: { value: new THREE.Color('#dce6ef') },
      sunDir: { value: new THREE.Vector3(24, 30, 18).normalize() },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      varying vec3 vWorldPos;
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.25, h));
        col = mix(col, topColor, smoothstep(0.22, 0.88, h));
        float sunDot = max(dot(dir, sunDir), 0.0);
        col += vec3(1.0, 0.94, 0.82) * pow(sunDot, 22.0) * 0.28;
        col += vec3(1.0, 0.98, 0.92) * smoothstep(0.9965, 0.9996, sunDot) * 0.85;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));
  disposables.push(skyGeo, skyMat);

  // 2. Open Countryside Meadow Perimeter
  const outerGeo = new THREE.PlaneGeometry(190, 190, 88, 88);
  outerGeo.rotateX(-Math.PI / 2);
  const posAttr = outerGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    if (Math.abs(vx) < OUTER_PAD_HALF - 0.15 && Math.abs(vz) < OUTER_PAD_HALF - 0.15) {
      posAttr.setY(i, -1.85);
    } else {
      posAttr.setY(i, outerGroundHeightAt(vx, vz));
    }
  }
  outerGeo.computeVertexNormals();
  const outerMesh = new THREE.Mesh(outerGeo, mats.outerMeadow);
  outerMesh.receiveShadow = true;
  scene.add(outerMesh);
  disposables.push(outerGeo);

  // 3. Excavatable 16m x 16m Site Terrain
  const terrainMeshObj = createExcavatableTerrainMesh(mats, initialTerrain);
  scene.add(terrainMeshObj.mesh);
  disposables.push(terrainMeshObj.geometry);

  // Survey Grid Lines
  const gridHelper = new THREE.GridHelper(16, 32, 0x3f4a56, 0x64748b);
  gridHelper.position.set(0, 0.008, 0);
  const gMats = Array.isArray(gridHelper.material) ? gridHelper.material : [gridHelper.material];
  gMats.forEach((m) => {
    m.transparent = true;
    m.opacity = 0.14;
    m.depthWrite = false;
  });
  scene.add(gridHelper);
  disposables.push(gridHelper);

  // 4. Realistic 3D Betoneira (Concrete Mixer) + Cement & Aggregate Piles at (+6.4, 0, +5.4)
  const mixerRoot = new THREE.Group();
  mixerRoot.position.set(6.4, outerGroundHeightAt(6.4, 5.4), 5.4);
  mixerRoot.rotation.y = -0.65;

  const mixerFrameGeo = new THREE.BoxGeometry(1.35, 0.08, 0.85);
  const mixerLegGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.92, 8);
  const wheelGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.1, 14);
  wheelGeo.rotateX(Math.PI / 2);
  const drumLowerGeo = new THREE.CylinderGeometry(0.46, 0.34, 0.56, 16);
  const drumUpperGeo = new THREE.ConeGeometry(0.46, 0.44, 16, 1, true);
  const motorBoxGeo = new THREE.BoxGeometry(0.36, 0.38, 0.32);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x1e2124, roughness: 0.88 });
  const cementBagGeo = new THREE.BoxGeometry(0.55, 0.14, 0.36);
  const cementBagMat = new THREE.MeshStandardMaterial({ color: 0xc2b8a3, roughness: 0.92 });
  disposables.push(
    mixerFrameGeo,
    mixerLegGeo,
    wheelGeo,
    drumLowerGeo,
    drumUpperGeo,
    motorBoxGeo,
    tireMat,
    cementBagGeo,
    cementBagMat,
  );

  const frame = new THREE.Mesh(mixerFrameGeo, mats.steel);
  frame.position.set(0, 0.28, 0);
  frame.castShadow = true;
  mixerRoot.add(frame);

  for (const [wx, wz] of [
    [-0.45, 0.48],
    [-0.45, -0.48],
  ]) {
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.position.set(wx, 0.24, wz);
    wheel.castShadow = true;
    mixerRoot.add(wheel);
  }
  for (const lx of [-0.45, 0.45]) {
    const post = new THREE.Mesh(mixerLegGeo, mats.steel);
    post.position.set(lx, 0.72, 0);
    post.castShadow = true;
    mixerRoot.add(post);
  }

  const motor = new THREE.Mesh(motorBoxGeo, mats.mixerPaint);
  motor.position.set(0.52, 0.55, 0);
  motor.castShadow = true;
  mixerRoot.add(motor);

  // Rotating Tilted Mixing Drum Group
  const mixerDrumGroup = new THREE.Group();
  mixerDrumGroup.position.set(-0.05, 0.96, 0);
  mixerDrumGroup.rotation.z = 0.58;

  const drumSpinAxis = new THREE.Group();
  const dLower = new THREE.Mesh(drumLowerGeo, mats.mixerPaint);
  dLower.castShadow = true;
  const dUpper = new THREE.Mesh(drumUpperGeo, mats.mixerPaint);
  dUpper.material.side = THREE.DoubleSide;
  dUpper.position.y = 0.5;
  dUpper.castShadow = true;
  const freshFill = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.08, 12),
    mats.concreteFresh,
  );
  freshFill.position.y = 0.16;
  drumSpinAxis.add(dLower, dUpper, freshFill);
  mixerDrumGroup.add(drumSpinAxis);
  mixerRoot.add(mixerDrumGroup);

  // Cement bags stacked next to mixer
  for (let b = 0; b < 4; b++) {
    const bag = new THREE.Mesh(cementBagGeo, cementBagMat);
    bag.position.set(1.25 + (b % 2) * 0.04, 0.07 + b * 0.145, -0.35);
    bag.rotation.y = (b % 2) * 0.12;
    bag.castShadow = true;
    bag.receiveShadow = true;
    mixerRoot.add(bag);
  }
  scene.add(mixerRoot);

  // 5. Timber Batter Boards, Brick Pallet, Lumber Pile
  const stakeGeo = new THREE.BoxGeometry(0.065, 0.65, 0.065);
  const boardGeo = new THREE.BoxGeometry(1.15, 0.11, 0.03);
  disposables.push(stakeGeo, boardGeo);
  for (const [bx, bz] of [
    [-8.4, -8.4],
    [8.4, -8.4],
    [-8.4, 8.4],
    [8.4, 8.4],
  ]) {
    const y0 = outerGroundHeightAt(bx, bz);
    const g = new THREE.Group();
    g.position.set(bx, y0, bz);
    const s1 = new THREE.Mesh(stakeGeo, mats.woodDark);
    s1.position.set(-0.42, 0.32, 0);
    s1.castShadow = true;
    const s2 = new THREE.Mesh(stakeGeo, mats.woodDark);
    s2.position.set(0.42, 0.32, 0);
    s2.castShadow = true;
    const b = new THREE.Mesh(boardGeo, mats.wood);
    b.position.set(0, 0.45, 0.035);
    b.castShadow = true;
    g.add(s1, s2, b);
    scene.add(g);
  }

  // Brick Pallet
  const brickPallet = new THREE.Group();
  brickPallet.position.set(-9.6, outerGroundHeightAt(-9.6, 2.2), 2.2);
  brickPallet.rotation.y = 0.16;
  const palletGeo = new THREE.BoxGeometry(1.3, 0.1, 1.1);
  const miniBrickGeo = new THREE.BoxGeometry(0.28, 0.16, 0.14);
  disposables.push(palletGeo, miniBrickGeo);
  const pal = new THREE.Mesh(palletGeo, mats.woodDark);
  pal.position.y = 0.05;
  pal.castShadow = true;
  brickPallet.add(pal);
  for (let layer = 0; layer < 4; layer++) {
    for (let ix = -1; ix <= 1; ix++) {
      for (let iz = -2; iz <= 2; iz++) {
        if (layer === 3 && ix === 1 && iz > 0) continue;
        const mb = new THREE.Mesh(miniBrickGeo, mats.brick);
        mb.position.set(ix * 0.31, 0.18 + layer * 0.165, iz * 0.16);
        mb.castShadow = true;
        brickPallet.add(mb);
      }
    }
  }
  scene.add(brickPallet);

  // Lumber Pile
  const lumberGroup = new THREE.Group();
  lumberGroup.position.set(-9.8, outerGroundHeightAt(-9.8, -3.6), -3.6);
  lumberGroup.rotation.y = -0.18;
  const plankGeo = new THREE.BoxGeometry(2.6, 0.08, 0.16);
  disposables.push(plankGeo);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const pl = new THREE.Mesh(plankGeo, mats.wood);
      pl.position.set(0, 0.08 + row * 0.085, (col - 1.5) * 0.18);
      pl.castShadow = true;
      lumberGroup.add(pl);
    }
  }
  scene.add(lumberGroup);

  // Subtle Natural Field Rocks & Wild Grass Tufts (NO cartoon spheres)
  const rockGeo = new THREE.DodecahedronGeometry(0.45, 1);
  const rocks = new THREE.InstancedMesh(rockGeo, mats.concreteDark, 26);
  rocks.castShadow = !isSoftwareGl;
  rocks.receiveShadow = true;
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + (i % 3) * 0.2;
    const radius = 13 + (i % 6) * 4.5;
    const rx = Math.cos(angle) * radius;
    const rz = Math.sin(angle) * radius;
    const ry = outerGroundHeightAt(rx, rz);
    dummy.position.set(rx, ry + 0.08, rz);
    dummy.rotation.set(i * 0.5, i * 1.3, i * 0.2);
    const sx = 0.5 + (i % 4) * 0.35;
    dummy.scale.set(sx, sx * 0.45, sx * 0.85);
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  rocks.computeBoundingSphere();
  scene.add(rocks);
  disposables.push(rockGeo);

  const bladeGeo = new THREE.ConeGeometry(0.045, 0.42, 3);
  bladeGeo.translate(0, 0.21, 0);
  const grassBladeMat = new THREE.MeshStandardMaterial({ color: 0x5c6e3d, roughness: 0.92 });
  const tuftCount = 300;
  const grassInst = new THREE.InstancedMesh(bladeGeo, grassBladeMat, tuftCount);
  grassInst.receiveShadow = true;
  const tint = new THREE.Color();
  for (let i = 0; i < tuftCount; i++) {
    const angle = ((i * 137.5) % 360) * (Math.PI / 180);
    const radius = 10.5 + ((i * 17) % 38);
    const gx = Math.cos(angle) * radius;
    const gz = Math.sin(angle) * radius;
    const gy = outerGroundHeightAt(gx, gz);
    dummy.position.set(gx, gy - 0.02, gz);
    dummy.rotation.set((i % 5) * 0.08 - 0.16, i * 0.9, (i % 3) * 0.08 - 0.08);
    const sc = 0.65 + (i % 5) * 0.2;
    dummy.scale.set(sc, sc * (0.8 + (i % 3) * 0.3), sc);
    dummy.updateMatrix();
    grassInst.setMatrixAt(i, dummy.matrix);
    tint.setHSL(0.23 + (i % 4) * 0.02, 0.28, 0.28 + (i % 3) * 0.05);
    grassInst.setColorAt(i, tint);
  }
  grassInst.instanceMatrix.needsUpdate = true;
  if (grassInst.instanceColor) grassInst.instanceColor.needsUpdate = true;
  grassInst.computeBoundingSphere();
  scene.add(grassInst);
  disposables.push(bladeGeo, grassBladeMat);

  return {
    terrainMeshObj,
    mixerDrumGroup: drumSpinAxis,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
