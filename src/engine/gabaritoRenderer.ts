import * as THREE from 'three';
import { getTerrainHeightAt } from '../data/sampleProject';
import { BlueprintPlan, TerrainState } from '../types/construction';
import { MaterialLibrary } from './proceduralTextures';

function sampleGroundLinePoints(
  terrain: TerrainState,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  segments = 18,
  yOffset = 0.032,
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const x = x1 + (x2 - x1) * t;
    const z = z1 + (z2 - z1) * t;
    const y = getTerrainHeightAt(terrain, x, z) + yOffset;
    pts.push(new THREE.Vector3(x, y, z));
  }
  return pts;
}

function addStakeAt(
  group: THREE.Group,
  terrain: TerrainState,
  x: number,
  z: number,
  topY: number,
  stakeGeo: THREE.BoxGeometry,
  stakeMat: THREE.Material,
  capMat: THREE.Material,
) {
  const groundY = getTerrainHeightAt(terrain, x, z);
  const stakeH = Math.max(0.28, topY - groundY + 0.14);
  const stake = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, stakeH, 0.055),
    stakeMat,
  );
  stake.position.set(x, groundY + stakeH / 2 - 0.1, z);
  stake.castShadow = true;
  stake.receiveShadow = true;
  group.add(stake);

  const cap = new THREE.Mesh(stakeGeo, capMat);
  cap.position.set(x, topY + 0.015, z);
  group.add(cap);
}

export function buildGabaritoGroup(
  blueprint: BlueprintPlan,
  terrain: TerrainState,
  mats: MaterialLibrary,
): THREE.Group {
  const group = new THREE.Group();
  group.name = 'GabaritoProjection';

  const stakeCapGeo = new THREE.BoxGeometry(0.075, 0.024, 0.075);
  const stakeCapMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });
  const beamLineMat = new THREE.LineBasicMaterial({
    color: 0xf97316,
    transparent: true,
    opacity: 0.92,
  });
  const beamChalkMat = new THREE.LineBasicMaterial({
    color: 0xfdba74,
    transparent: true,
    opacity: 0.72,
  });
  const wallLineMat = new THREE.LineBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.95,
  });
  const doorLineMat = new THREE.LineBasicMaterial({
    color: 0xf59e0b,
    transparent: true,
    opacity: 0.95,
  });
  const windowLineMat = new THREE.LineBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.95,
  });
  const pillarMat = new THREE.LineBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.95,
  });
  const screedEdgeMat = new THREE.LineBasicMaterial({
    color: 0x34d399,
    transparent: true,
    opacity: 0.9,
  });
  const screedFillMat = new THREE.MeshBasicMaterial({
    color: 0x10b981,
    transparent: true,
    opacity: 0.14,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Deduplicate stake positions at endpoints
  const stakeKeys = new Set<string>();
  const registerStake = (x: number, z: number, topY = 0.22) => {
    const key = `${x.toFixed(2)}_${z.toFixed(2)}`;
    if (stakeKeys.has(key)) return;
    stakeKeys.add(key);
    addStakeAt(group, terrain, x, z, topY, stakeCapGeo, mats.woodDark, stakeCapMat);
  };

  // 1. Foundation beams (Eixos de Baldrame — orange taut nylon string + ground chalk)
  for (const beam of blueprint.beams) {
    registerStake(beam.x1, beam.z1, 0.2);
    registerStake(beam.x2, beam.z2, 0.2);

    const tautGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(beam.x1, 0.19, beam.z1),
      new THREE.Vector3(beam.x2, 0.19, beam.z2),
    ]);
    const tautLine = new THREE.Line(tautGeo, beamLineMat);
    tautLine.renderOrder = 6;
    group.add(tautLine);

    const chalkGeo = new THREE.BufferGeometry().setFromPoints(
      sampleGroundLinePoints(terrain, beam.x1, beam.z1, beam.x2, beam.z2, 16, 0.028),
    );
    const chalkLine = new THREE.Line(chalkGeo, beamChalkMat);
    chalkLine.renderOrder = 5;
    group.add(chalkLine);
  }

  // 2. Walls, doors & windows
  for (const wall of blueprint.walls) {
    registerStake(wall.x1, wall.z1, 0.24);
    registerStake(wall.x2, wall.z2, 0.24);

    const mat =
      wall.kind === 'door'
        ? doorLineMat
        : wall.kind === 'window'
          ? windowLineMat
          : wallLineMat;
    const hLine = wall.kind === 'wall' ? 0.23 : 0.26;
    const strGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(wall.x1, hLine, wall.z1),
      new THREE.Vector3(wall.x2, hLine, wall.z2),
    ]);
    const strLine = new THREE.Line(strGeo, mat);
    strLine.renderOrder = 7;
    group.add(strLine);

    const groundGeo = new THREE.BufferGeometry().setFromPoints(
      sampleGroundLinePoints(terrain, wall.x1, wall.z1, wall.x2, wall.z2, 14, 0.036),
    );
    const groundLine = new THREE.Line(groundGeo, mat);
    groundLine.renderOrder = 6;
    group.add(groundLine);
  }

  // 3. Pillars / Foundation Pads (yellow crosshair square + center stake)
  for (const pil of blueprint.pillars) {
    const hs = Math.max(0.14, pil.size / 2);
    const py = getTerrainHeightAt(terrain, pil.x, pil.z) + 0.04;
    const sqPts = [
      new THREE.Vector3(pil.x - hs, py, pil.z - hs),
      new THREE.Vector3(pil.x + hs, py, pil.z - hs),
      new THREE.Vector3(pil.x + hs, py, pil.z + hs),
      new THREE.Vector3(pil.x - hs, py, pil.z + hs),
      new THREE.Vector3(pil.x - hs, py, pil.z - hs),
    ];
    const sqLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(sqPts), pillarMat);
    sqLine.renderOrder = 7;
    group.add(sqLine);

    const crossPts = [
      new THREE.Vector3(pil.x - hs * 1.3, py + 0.01, pil.z),
      new THREE.Vector3(pil.x + hs * 1.3, py + 0.01, pil.z),
      new THREE.Vector3(pil.x, py + 0.01, pil.z - hs * 1.3),
      new THREE.Vector3(pil.x, py + 0.01, pil.z + hs * 1.3),
    ];
    const crossSegs = new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(crossPts),
      pillarMat,
    );
    crossSegs.renderOrder = 7;
    group.add(crossSegs);
    registerStake(pil.x, pil.z, 0.25);
  }

  // 4. Screed zones (Contrapiso — translucent emerald grade pad + outline)
  for (const sz of blueprint.screedZones) {
    const minX = Math.min(sz.x1, sz.x2);
    const maxX = Math.max(sz.x1, sz.x2);
    const minZ = Math.min(sz.z1, sz.z2);
    const maxZ = Math.max(sz.z1, sz.z2);
    const w = Math.max(0.2, maxX - minX);
    const d = Math.max(0.2, maxZ - minZ);
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const y = getTerrainHeightAt(terrain, cx, cz) + 0.025;

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(w, d), screedFillMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(cx, y, cz);
    plane.renderOrder = 4;
    group.add(plane);

    const outlinePts = [
      ...sampleGroundLinePoints(terrain, minX, minZ, maxX, minZ, 8, 0.032),
      ...sampleGroundLinePoints(terrain, maxX, minZ, maxX, maxZ, 8, 0.032).slice(1),
      ...sampleGroundLinePoints(terrain, maxX, maxZ, minX, maxZ, 8, 0.032).slice(1),
      ...sampleGroundLinePoints(terrain, minX, maxZ, minX, minZ, 8, 0.032).slice(1),
    ];
    const outline = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(outlinePts),
      screedEdgeMat,
    );
    outline.renderOrder = 6;
    group.add(outline);
  }

  // Dispose temporary reusable template geometry (individual meshes created their own)
  stakeCapGeo.dispose();

  group.userData.ownedMaterials = [
    stakeCapMat,
    beamLineMat,
    beamChalkMat,
    wallLineMat,
    doorLineMat,
    windowLineMat,
    pillarMat,
    screedEdgeMat,
    screedFillMat,
  ];

  return group;
}

export function disposeGabaritoGroup(group: THREE.Group) {
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.LineSegments) {
      obj.geometry.dispose();
    }
  });
  const owned = group.userData.ownedMaterials as THREE.Material[] | undefined;
  if (owned) {
    owned.forEach((m) => m.dispose());
  }
}
