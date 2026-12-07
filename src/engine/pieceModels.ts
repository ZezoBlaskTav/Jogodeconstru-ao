import * as THREE from 'three';
import {
  getPieceBaseDimensions,
  getRequiredBracesCount,
  PIECE_CATALOG,
} from '../data/catalog';
import { PlacedPiece } from '../types/construction';
import { MaterialLibrary } from './proceduralTextures';

export interface ColliderBoxSpec {
  halfExtents: [number, number, number];
  offset: [number, number, number];
  rotationEuler?: [number, number, number];
  isGlass?: boolean;
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  castShadow = true,
  receiveShadow = true,
): THREE.Mesh {
  const geo = new THREE.BoxGeometry(Math.max(0.01, w), Math.max(0.01, h), Math.max(0.01, d));
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  parent.add(mesh);
  return mesh;
}

export function renderNailsOnGroup(
  group: THREE.Group,
  nailLocalPositions: [number, number, number][] | undefined,
  nailMat: THREE.Material,
) {
  const toRemove: THREE.Object3D[] = [];
  group.traverse((c) => {
    if (c.userData.isNailMesh) toRemove.push(c);
  });
  for (const r of toRemove) {
    if (r instanceof THREE.Mesh) r.geometry.dispose();
    r.parent?.remove(r);
  }

  if (!nailLocalPositions || nailLocalPositions.length === 0) return;

  const headGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.014, 10);
  const shankGeo = new THREE.CylinderGeometry(0.008, 0.006, 0.055, 8);

  for (const [nx, ny, nz] of nailLocalPositions) {
    const nailGroup = new THREE.Group();
    nailGroup.userData.isNailMesh = true;
    nailGroup.position.set(nx, ny, nz);

    const head = new THREE.Mesh(headGeo.clone(), nailMat);
    head.position.y = 0.024;
    head.userData.isNailMesh = true;
    head.castShadow = true;

    const shank = new THREE.Mesh(shankGeo.clone(), nailMat);
    shank.userData.isNailMesh = true;

    nailGroup.add(head, shank);
    group.add(nailGroup);
  }

  headGeo.dispose();
  shankGeo.dispose();
}

function renderWallCoating(
  group: THREE.Group,
  type: PlacedPiece['type'],
  W: number,
  H: number,
  D: number,
  coating: PlacedPiece['coating'],
  mats: MaterialLibrary,
) {
  if (!coating || (!coating.hasChapisco && !coating.hasReboco)) return;
  const isColumn = type === 'concrete_column' || type === 'formwork_column';
  const chapT = 0.008;
  const rebT = 0.014;
  const detachedGap = coating.rebocoDetached ? 0.008 : 0;

  if (coating.hasChapisco) {
    const zOff = D / 2 + chapT / 2;
    const cf = addBox(group, W - 0.006, H - 0.006, chapT, 0, 0, zOff, mats.chapisco);
    cf.userData.isChapiscoMesh = true;
    const cb = addBox(group, W - 0.006, H - 0.006, chapT, 0, 0, -zOff, mats.chapisco);
    cb.userData.isChapiscoMesh = true;
    if (isColumn) {
      const xOff = W / 2 + chapT / 2;
      const cr = addBox(group, chapT, H - 0.006, D - 0.006, xOff, 0, 0, mats.chapisco);
      cr.userData.isChapiscoMesh = true;
      const cl = addBox(group, chapT, H - 0.006, D - 0.006, -xOff, 0, 0, mats.chapisco);
      cl.userData.isChapiscoMesh = true;
    }
  }

  if (coating.hasReboco) {
    const mat = coating.rebocoDetached ? mats.rebocoDamaged : mats.reboco;
    const baseDepth = coating.hasChapisco ? chapT : 0;
    const zOff = D / 2 + baseDepth + rebT / 2 + detachedGap;
    const front = addBox(group, W - 0.004, H - 0.004, rebT, 0, 0, zOff, mat);
    front.userData.isRebocoMesh = true;
    const back = addBox(group, W - 0.004, H - 0.004, rebT, 0, 0, -zOff, mat);
    back.userData.isRebocoMesh = true;
    if (isColumn) {
      const xOff = W / 2 + baseDepth + rebT / 2 + detachedGap;
      const right = addBox(group, rebT, H - 0.004, D - 0.004, xOff, 0, 0, mat);
      right.userData.isRebocoMesh = true;
      const left = addBox(group, rebT, H - 0.004, D - 0.004, -xOff, 0, 0, mat);
      left.userData.isRebocoMesh = true;
    }
  }
}

export function buildPieceGroup(
  piece: Pick<
    PlacedPiece,
    | 'type'
    | 'customDimensions'
    | 'nailLocalPositions'
    | 'braced'
    | 'braceCount'
    | 'concrete'
    | 'coating'
    | 'screedLeveled'
  >,
  mats: MaterialLibrary,
): { group: THREE.Group; glassMeshes: THREE.Mesh[] } {
  const group = new THREE.Group();
  const glassMeshes: THREE.Mesh[] = [];
  const { type } = piece;
  const [W, H, D] = getPieceBaseDimensions(piece);

  if (type === 'foundation_pad') {
    addBox(group, W, 0.21, D, 0, -H / 2 + 0.105, 0, mats.concreteDark);
    addBox(group, W * 0.62, 0.14, D * 0.62, 0, H / 2 - 0.07, 0, mats.concrete);
    addBox(group, 0.3, 0.015, 0.3, 0, H / 2 - 0.002, 0, mats.steel, false, true);
    const rebarGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.14, 8);
    for (const [rx, rz] of [
      [-0.08, -0.08],
      [0.08, -0.08],
      [-0.08, 0.08],
      [0.08, 0.08],
    ]) {
      const dowel = new THREE.Mesh(rebarGeo, mats.steel);
      dowel.position.set(rx, H / 2 + 0.055, rz);
      dowel.castShadow = true;
      group.add(dowel);
    }
  } else if (type === 'foundation_beam') {
    addBox(group, W, H - 0.06, D, 0, -0.03, 0, mats.concreteDark);
    addBox(group, W - 0.01, 0.06, D - 0.02, 0, H / 2 - 0.03, 0, mats.concrete);
    addBox(group, W, 0.012, D * 0.68, 0, H / 2 - 0.004, 0, mats.concreteDark);
  } else if (type === 'foundation_pile') {
    const shaftH = H * 0.72;
    const capH = H * 0.28;
    const shaftGeo = new THREE.CylinderGeometry(0.21, 0.19, shaftH, 14);
    const shaft = new THREE.Mesh(shaftGeo, mats.concreteDark);
    shaft.position.set(0, -H / 2 + shaftH / 2, 0);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    addBox(group, W, capH, D, 0, H / 2 - capH / 2, 0, mats.concrete);
    addBox(group, 0.32, 0.018, 0.32, 0, H / 2 - 0.002, 0, mats.steel);
    const rebarGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.16, 8);
    for (const [rx, rz] of [
      [-0.09, -0.09],
      [0.09, -0.09],
      [-0.09, 0.09],
      [0.09, 0.09],
    ]) {
      const dowel = new THREE.Mesh(rebarGeo, mats.steel);
      dowel.position.set(rx, H / 2 + 0.06, rz);
      group.add(dowel);
    }
  } else if (type === 'concrete_column') {
    addBox(group, W + 0.04, 0.03, D + 0.04, 0, -H / 2 + 0.015, 0, mats.steel);
    addBox(group, W, H - 0.08, D, 0, 0, 0, mats.concrete);
    addBox(group, W + 0.02, 0.06, D + 0.02, 0, H / 2 - 0.03, 0, mats.concreteDark);
  } else if (type === 'concrete_lintel') {
    // Realistic reinforced concrete upper beam / lintel strictly within [W, H, D]
    const soffitH = 0.022;
    const capH = 0.016;
    const coreH = Math.max(0.04, H - soffitH - capH);
    addBox(group, W, soffitH, D - 0.006, 0, -H / 2 + soffitH / 2, 0, mats.concreteDark);
    addBox(group, W, coreH, D, 0, -H / 2 + soffitH + coreH / 2, 0, mats.concrete);
    addBox(group, W, capH, D - 0.008, 0, H / 2 - capH / 2, 0, mats.concrete);

    // Recessed longitudinal formwork seam & flush end dowel tips (no external steel protrusion)
    addBox(group, W - 0.004, 0.008, D + 0.001, 0, 0, 0, mats.concreteDark, false, true);
    const rebarEndGeo = new THREE.CylinderGeometry(0.007, 0.007, 0.01, 8);
    rebarEndGeo.rotateZ(Math.PI / 2);
    for (const sx of [-W / 2 + 0.004, W / 2 - 0.004]) {
      for (const [ry, rz] of [
        [-H * 0.24, -D * 0.24],
        [-H * 0.24, D * 0.24],
        [H * 0.24, -D * 0.24],
        [H * 0.24, D * 0.24],
      ]) {
        const tip = new THREE.Mesh(rebarEndGeo, mats.steel);
        tip.position.set(sx, ry, rz);
        group.add(tip);
      }
    }
  } else if (type === 'brick_full' || type === 'brick_half') {
    const mortarH = 0.022;
    const headM = 0.016;
    addBox(group, W, mortarH, D - 0.008, 0, -H / 2 + mortarH / 2, 0, mats.mortar);
    addBox(group, W - headM, H - mortarH, D, -headM / 2, mortarH / 2, 0, mats.brick);
    addBox(group, headM, H - mortarH - 0.008, D - 0.014, W / 2 - headM / 2, mortarH / 2, 0, mats.mortar);
  } else if (type === 'brick_course') {
    const mortarH = 0.022;
    const bricks = 4;
    const joint = 0.018;
    const brickW = (W - joint * bricks) / bricks;
    const brickH = H - mortarH;
    addBox(group, W, mortarH, D - 0.006, 0, -H / 2 + mortarH / 2, 0, mats.mortar);
    for (let i = 0; i < bricks; i++) {
      const bx = -W / 2 + joint / 2 + brickW / 2 + i * (brickW + joint);
      addBox(group, brickW, brickH, D, bx, mortarH / 2, 0, mats.brick);
      if (i < bricks - 1) {
        addBox(
          group,
          joint,
          brickH - 0.006,
          D - 0.012,
          bx + brickW / 2 + joint / 2,
          mortarH / 2,
          0,
          mats.mortar,
        );
      }
    }
  } else if (type === 'window_frame') {
    addBox(group, W, 0.05, D + 0.04, 0, -H / 2 + 0.025, 0, mats.concrete);
    addBox(group, W, 0.045, 0.08, 0, H / 2 - 0.022, 0, mats.steel);
    addBox(group, 0.045, H - 0.05, 0.08, -W / 2 + 0.022, 0.02, 0, mats.steel);
    addBox(group, 0.045, H - 0.05, 0.08, W / 2 - 0.022, 0.02, 0, mats.steel);
    addBox(group, 0.035, H - 0.09, 0.065, 0, 0.02, 0, mats.steel);

    const paneW = (W - 0.12) / 2;
    const leftG = addBox(group, paneW, H - 0.12, 0.016, -paneW / 2 - 0.018, 0.02, 0, mats.glass, false, false);
    leftG.renderOrder = 2;
    leftG.userData.isGlass = true;
    const rightG = addBox(group, paneW, H - 0.12, 0.016, paneW / 2 + 0.018, 0.02, 0, mats.glass, false, false);
    rightG.renderOrder = 2;
    rightG.userData.isGlass = true;
    glassMeshes.push(leftG, rightG);
  } else if (type === 'formwork_foundation') {
    const cState = piece.concrete;
    const isStripped = Boolean(cState?.stripped && cState?.filled);
    const bulge = cState?.leaked ? 0.04 : 0;
    const reqBraces = getRequiredBracesCount(type, [W, H, D]);
    const appliedBraces = piece.braceCount ?? (piece.braced ? reqBraces : 0);
    const boardT = 0.026;

    if (!isStripped) {
      // Side walls run full W for seamless sequential edge-to-edge alignment
      addBox(group, W, H, boardT, 0, 0, D / 2 - boardT / 2 + bulge, mats.formworkWood);
      addBox(group, W, H, boardT, 0, 0, -D / 2 + boardT / 2 - bulge, mats.formworkWood);
      // Thin end stop-boards flush at ±W/2
      const endT = 0.016;
      addBox(group, endT, H, D - boardT * 2, -W / 2 + endT / 2 - bulge, 0, 0, mats.formworkWood);
      addBox(group, endT, H, D - boardT * 2, W / 2 - endT / 2 + bulge, 0, 0, mats.formworkWood);

      // Bracing stakes & top cross-battens (travas) scaled by appliedBraces
      for (let i = 0; i < appliedBraces; i++) {
        const bx = appliedBraces === 1 ? 0 : -W * 0.36 + (W * 0.72 * i) / (appliedBraces - 1);
        addBox(group, 0.05, H + 0.06, 0.045, bx, 0.03, D / 2 + 0.022, mats.woodDark);
        addBox(group, 0.05, H + 0.06, 0.045, bx, 0.03, -D / 2 - 0.022, mats.woodDark);
        addBox(group, 0.048, 0.038, D + 0.075, bx, H / 2 + 0.019, 0, mats.wood);
      }
    }

    // Rebar stirrup grid inside footing formwork
    const barCount = Math.max(2, Math.round(W / 0.45));
    for (let i = 0; i < barCount; i++) {
      const rx = -W * 0.42 + (W * 0.84 * i) / Math.max(1, barCount - 1);
      addBox(group, 0.014, H * 0.75, D - 0.1, rx, -0.02, 0, mats.steel);
    }

    if (cState?.filled && cState.pouredLiters > 0) {
      const isCured = cState.curePercent >= 65;
      const coreMat = isCured ? mats.concrete : mats.concreteFresh;
      const ratio = Math.min(1, cState.pouredLiters / Math.max(1, cState.requiredLiters));
      const maxFillH = isStripped ? H : H - 0.012;
      const fillH = Math.max(0.05, (cState.leaked ? H * 0.72 : maxFillH) * ratio);
      const fillW = isStripped ? W : W - 0.028;
      const fillD = isStripped ? D : D - boardT * 2;
      addBox(group, fillW, fillH, fillD, 0, -H / 2 + fillH / 2, 0, coreMat);
      if (isStripped) {
        addBox(group, fillW, 0.024, fillD, 0, -H / 2 + 0.012, 0, mats.concreteDark);
      }
      if (cState.leaked) {
        addBox(group, W + 0.36, 0.03, D + 0.36, 0, -H / 2 + 0.015, 0, mats.concreteFresh);
      }
    }
  } else if (type === 'formwork_column') {
    const cState = piece.concrete;
    const isStripped = Boolean(cState?.stripped && cState?.filled);
    const bulge = cState?.leaked ? 0.045 : 0;
    const reqBraces = getRequiredBracesCount(type, [W, H, D]);
    const appliedBraces = piece.braceCount ?? (piece.braced ? reqBraces : 0);
    const boardT = 0.028;

    if (!isStripped) {
      addBox(group, W, H, boardT, 0, 0, D / 2 - boardT / 2 + bulge, mats.formworkWood);
      addBox(group, W, H, boardT, 0, 0, -D / 2 + boardT / 2 - bulge, mats.formworkWood);
      addBox(group, boardT, H, D - boardT * 2, -W / 2 + boardT / 2 - bulge, 0, 0, mats.formworkWood);
      addBox(group, boardT, H, D - boardT * 2, W / 2 - boardT / 2 + bulge, 0, 0, mats.formworkWood);

      if (appliedBraces > 0) {
        const rings = appliedBraces * 2;
        for (let r = 0; r < rings; r++) {
          const cy = -H * 0.4 + (H * 0.8 * r) / Math.max(1, rings - 1);
          addBox(group, W + 0.056, 0.05, 0.038, 0, cy, D / 2 + 0.01, mats.woodDark);
          addBox(group, W + 0.056, 0.05, 0.038, 0, cy, -D / 2 - 0.01, mats.woodDark);
          addBox(group, 0.038, 0.05, D + 0.056, -W / 2 - 0.01, cy, 0, mats.woodDark);
          addBox(group, 0.038, 0.05, D + 0.056, W / 2 + 0.01, cy, 0, mats.woodDark);
        }
        if (appliedBraces >= reqBraces) {
          const propLen = Math.max(1.1, H * 0.58);
          const prop = new THREE.Mesh(new THREE.BoxGeometry(0.06, propLen, 0.06), mats.wood);
          prop.position.set(W / 2 + propLen * 0.18, -H / 2 + propLen * 0.42, 0);
          prop.rotation.z = 0.42;
          prop.castShadow = true;
          group.add(prop);
        }
      }
    }

    // Rebar cage scaled with W/H/D (stays flush inside top when cured/stripped)
    const rxOff = Math.max(0.05, W / 2 - 0.075);
    const rzOff = Math.max(0.05, D / 2 - 0.075);
    const rebarH = isStripped ? H - 0.02 : H + 0.06;
    const rebarY = isStripped ? 0 : 0.03;
    const rebarGeo = new THREE.CylinderGeometry(0.009, 0.009, rebarH, 6);
    for (const [rx, rz] of [
      [-rxOff, -rzOff],
      [rxOff, -rzOff],
      [-rxOff, rzOff],
      [rxOff, rzOff],
    ]) {
      const r = new THREE.Mesh(rebarGeo, mats.steel);
      r.position.set(rx, rebarY, rz);
      group.add(r);
    }

    if (cState?.filled && cState.pouredLiters > 0) {
      const isCured = cState.curePercent >= 65;
      const coreMat = isCured ? mats.concrete : mats.concreteFresh;
      const ratio = Math.min(1, cState.pouredLiters / Math.max(1, cState.requiredLiters));
      const maxFillH = isStripped ? H : H - 0.015;
      const fillH = Math.max(0.12, (cState.leaked ? H * 0.72 : maxFillH) * ratio);
      const fillW = isStripped ? W : W - boardT * 2;
      const fillD = isStripped ? D : D - boardT * 2;
      addBox(group, fillW, fillH, fillD, 0, -H / 2 + fillH / 2, 0, coreMat);
      if (cState.leaked) {
        addBox(group, W + 0.48, 0.035, D + 0.48, 0, -H / 2 + 0.017, 0, mats.concreteFresh);
      }
    }
  } else if (type === 'formwork_beam') {
    const cState = piece.concrete;
    const isStripped = Boolean(cState?.stripped && cState?.filled);
    const bulge = cState?.leaked ? 0.04 : 0;
    const reqBraces = getRequiredBracesCount(type, [W, H, D]);
    const appliedBraces = piece.braceCount ?? (piece.braced ? reqBraces : 0);
    const boardT = 0.026;

    if (!isStripped) {
      // U-channel shuttering open at both ends (±W/2) so sequential beams connect seamlessly
      addBox(group, W, boardT, D, 0, -H / 2 + boardT / 2, 0, mats.formworkWood);
      addBox(group, W, H - boardT, boardT, 0, boardT / 2, D / 2 - boardT / 2 + bulge, mats.formworkWood);
      addBox(group, W, H - boardT, boardT, 0, boardT / 2, -D / 2 + boardT / 2 - bulge, mats.formworkWood);

      // Exterior timber & steel U-clamps (gravatas) — strictly outside concrete core and NEVER below -H/2
      for (let i = 0; i < appliedBraces; i++) {
        const bx = appliedBraces === 1 ? 0 : -W * 0.38 + (W * 0.76 * i) / (appliedBraces - 1);
        addBox(group, 0.042, H, 0.024, bx, 0, D / 2 + 0.012 + bulge, mats.woodDark);
        addBox(group, 0.042, H, 0.024, bx, 0, -D / 2 - 0.012 - bulge, mats.woodDark);
        // Top steel tie-clamp holding the two side boards together
        addBox(group, 0.024, 0.022, D + 0.048 + bulge * 2, bx, H / 2 + 0.011, 0, mats.steel);
      }

      // Internal longitudinal reinforcement bars + stirrups visible before concreting
      const barYOff = Math.max(0.03, H / 2 - 0.048);
      const barZOff = Math.max(0.03, D / 2 - boardT - 0.028);
      for (const sy of [-barYOff + boardT * 0.5, barYOff]) {
        for (const sz of [-barZOff, barZOff]) {
          addBox(group, W - 0.01, 0.012, 0.012, 0, sy, sz, mats.steel, false, false);
        }
      }
      const stirrupCount = Math.max(2, Math.round(W / 0.34));
      for (let i = 0; i < stirrupCount; i++) {
        const sx = -W * 0.44 + (W * 0.88 * i) / Math.max(1, stirrupCount - 1);
        addBox(group, 0.008, H - boardT - 0.05, D - boardT * 2 - 0.045, sx, boardT * 0.4, 0, mats.steel, false, false);
      }
    }

    if (cState?.filled && cState.pouredLiters > 0) {
      const isCured = cState.curePercent >= 65;
      const coreMat = isCured ? mats.concrete : mats.concreteFresh;
      const ratio = Math.min(1, cState.pouredLiters / Math.max(1, cState.requiredLiters));
      if (isStripped) {
        // Cured stripped upper beam rests flush at -H/2 (0.000m soffit gap!) and spans full W & D for clean L/T/collinear junctions
        const fillH = Math.max(0.05, (cState.leaked ? H * 0.68 : H) * ratio);
        const soffitH = Math.min(0.024, fillH * 0.25);
        addBox(group, W, soffitH, D - 0.004, 0, -H / 2 + soffitH / 2, 0, mats.concreteDark);
        if (fillH > soffitH + 0.005) {
          addBox(group, W, fillH - soffitH, D, 0, -H / 2 + soffitH + (fillH - soffitH) / 2, 0, coreMat);
        }
      } else {
        const maxInnerH = H - boardT;
        const fillH = Math.max(0.04, (cState.leaked ? maxInnerH * 0.68 : maxInnerH) * ratio);
        addBox(group, W, fillH, D - boardT * 2, 0, -H / 2 + boardT + fillH / 2, 0, coreMat);
      }
      if (cState.leaked) {
        addBox(group, W * 0.8, 0.03, D + 0.34, 0, -H / 2 + 0.015, 0, mats.concreteFresh);
      }
    }
  } else if (type === 'formwork_slab') {
    const cState = piece.concrete;
    const isStripped = Boolean(cState?.stripped && cState?.filled);
    const bulge = cState?.leaked ? 0.035 : 0;
    const reqBraces = getRequiredBracesCount(type, [W, H, D]);
    const appliedBraces = piece.braceCount ?? (piece.braced ? reqBraces : 0);
    const boardT = 0.024;

    if (!isStripped) {
      // Soffit deck + 4 perimeter edge shuttering boards flush within [W, H, D]
      addBox(group, W, boardT, D, 0, -H / 2 + boardT / 2 - bulge * 0.5, 0, mats.formworkWood);
      addBox(group, W, H, boardT, 0, 0, D / 2 - boardT / 2, mats.formworkWood);
      addBox(group, W, H, boardT, 0, 0, -D / 2 + boardT / 2, mats.formworkWood);
      addBox(group, boardT, H, D - boardT * 2, -W / 2 + boardT / 2, 0, 0, mats.formworkWood);
      addBox(group, boardT, H, D - boardT * 2, W / 2 - boardT / 2, 0, 0, mats.formworkWood);

      // Under-slab timber joists / metallic props (`escoramento`)
      for (let i = 0; i < appliedBraces; i++) {
        const jz = appliedBraces === 1 ? 0 : -D * 0.35 + (D * 0.7 * i) / (appliedBraces - 1);
        addBox(group, W + 0.06, 0.055, 0.06, 0, -H / 2 - 0.028, jz, mats.woodDark);
        addBox(group, 0.045, 0.28, 0.045, -W * 0.32, -H / 2 - 0.16, jz, mats.steel);
        addBox(group, 0.045, 0.28, 0.045, W * 0.32, -H / 2 - 0.16, jz, mats.steel);
      }
    }

    // Steel welded rebar mesh inside slab form
    const meshLines = 4;
    for (let i = 0; i < meshLines; i++) {
      const ox = -W * 0.38 + (W * 0.76 * i) / (meshLines - 1);
      const oz = -D * 0.38 + (D * 0.76 * i) / (meshLines - 1);
      addBox(group, 0.012, 0.012, D - 0.08, ox, -H / 2 + 0.042, 0, mats.steel);
      addBox(group, W - 0.08, 0.012, 0.012, 0, -H / 2 + 0.042, oz, mats.steel);
    }

    if (cState?.filled && cState.pouredLiters > 0) {
      const isCured = cState.curePercent >= 65;
      const coreMat = isCured ? mats.concrete : mats.concreteFresh;
      const ratio = Math.min(1, cState.pouredLiters / Math.max(1, cState.requiredLiters));
      if (isStripped) {
        const fillH = Math.max(0.03, H * ratio);
        addBox(group, W, fillH, D, 0, -H / 2 + fillH / 2, 0, coreMat);
      } else {
        const fillH = Math.max(0.03, (H - boardT) * ratio);
        addBox(group, W - boardT * 2, fillH, D - boardT * 2, 0, -H / 2 + boardT + fillH / 2, 0, coreMat);
      }
      if (cState.leaked) {
        addBox(group, W * 0.45, 0.04, D * 0.45, 0, -H / 2 - 0.04, 0, mats.concreteFresh);
      }
    }
  } else if (type === 'wood_post') {
    addBox(group, W + 0.02, 0.025, D + 0.02, 0, -H / 2 + 0.0125, 0, mats.steel);
    addBox(group, W, H - 0.05, D, 0, 0.01, 0, mats.wood);
    addBox(group, W * 0.8, 0.05, D * 0.8, 0, H / 2 - 0.025, 0, mats.woodDark);
  } else if (type === 'wood_beam') {
    addBox(group, W, H - 0.02, D, 0, 0.01, 0, mats.wood);
    addBox(group, W - 0.02, 0.02, D - 0.01, 0, -H / 2 + 0.01, 0, mats.woodDark);
  } else if (type === 'wood_rafter') {
    const angle = PIECE_CATALOG.wood_rafter.slopeAngleRad ?? 0.314;
    const len = D / Math.cos(angle) + 0.1;
    const rafter = new THREE.Mesh(new THREE.BoxGeometry(W, 0.11, len), mats.wood);
    rafter.rotation.x = angle;
    rafter.castShadow = true;
    rafter.receiveShadow = true;
    group.add(rafter);
  } else if (type === 'wood_lath') {
    addBox(group, W, H, D, 0, 0, 0, mats.wood);
  } else if (type === 'floor_screed') {
    const cState = piece.concrete;
    const borderT = 0.032;
    // Sub-base leveled grit layer + wooden/steel perimeter containment & guide screeds (mestras)
    addBox(group, W, 0.012, D, 0, -H / 2 + 0.006, 0, mats.concreteDark);
    addBox(group, W, H, borderT, 0, 0, D / 2 - borderT / 2, mats.formworkWood);
    addBox(group, W, H, borderT, 0, 0, -D / 2 + borderT / 2, mats.formworkWood);
    addBox(group, borderT, H, D - borderT * 2, -W / 2 + borderT / 2, 0, 0, mats.formworkWood);
    addBox(group, borderT, H, D - borderT * 2, W / 2 - borderT / 2, 0, 0, mats.formworkWood);

    // Intermediate guide screeds (mestras metálicas) visible before final leveling
    if (!piece.screedLeveled) {
      addBox(group, 0.028, H * 0.85, D - borderT * 2, -W * 0.18, 0, 0, mats.steel);
      addBox(group, 0.028, H * 0.85, D - borderT * 2, W * 0.18, 0, 0, mats.steel);
    }

    if (cState?.filled && cState.pouredLiters > 0) {
      const ratio = Math.min(1, cState.pouredLiters / Math.max(1, cState.requiredLiters));
      const fillH = Math.max(0.014, (H - 0.012) * ratio);
      const isLeveledAndCured = Boolean(piece.screedLeveled) && cState.curePercent >= 55;
      const screedMat = isLeveledAndCured ? mats.screed : mats.screedFresh;
      addBox(
        group,
        W - borderT * 2,
        fillH,
        D - borderT * 2,
        0,
        -H / 2 + 0.012 + fillH / 2,
        0,
        screedMat,
      );
    }
  } else if (type === 'roof_tiles') {
    const angle = PIECE_CATALOG.roof_tiles.slopeAngleRad ?? 0.314;
    const len = D / Math.cos(angle) + 0.12;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(W, 0.065, len), mats.roofTile);
    deck.rotation.x = angle;
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);

    const eaveY = -(D / 2) * Math.tan(angle) - 0.02;
    addBox(group, W, 0.06, 0.04, 0, eaveY, D / 2 + 0.04, mats.woodDark);
  }

  if (piece.coating && PIECE_CATALOG[type].canCoat) {
    renderWallCoating(group, type, W, H, D, piece.coating, mats);
  }

  if (piece.nailLocalPositions && piece.nailLocalPositions.length > 0) {
    renderNailsOnGroup(group, piece.nailLocalPositions, mats.nailSteel);
  }

  return { group, glassMeshes };
}

export function getPieceColliders(
  type: PlacedPiece['type'],
  customDimensions?: [number, number, number],
): ColliderBoxSpec[] {
  const [W, H, D] = customDimensions ?? PIECE_CATALOG[type].dimensions;

  if (type === 'foundation_pile') {
    const shaftH = H * 0.72;
    const capH = H * 0.28;
    return [
      { halfExtents: [0.2, shaftH / 2, 0.2], offset: [0, -H / 2 + shaftH / 2, 0] },
      { halfExtents: [W / 2, capH / 2, D / 2], offset: [0, H / 2 - capH / 2, 0] },
    ];
  }

  if (type === 'wood_rafter') {
    const angle = PIECE_CATALOG.wood_rafter.slopeAngleRad ?? 0.314;
    const len = D / Math.cos(angle) + 0.08;
    return [
      { halfExtents: [W / 2, 0.055, len / 2], offset: [0, 0, 0], rotationEuler: [angle, 0, 0] },
    ];
  }

  if (type === 'roof_tiles') {
    const angle = PIECE_CATALOG.roof_tiles.slopeAngleRad ?? 0.314;
    const len = D / Math.cos(angle) + 0.1;
    return [
      { halfExtents: [W / 2, 0.035, len / 2], offset: [0, 0, 0], rotationEuler: [angle, 0, 0] },
    ];
  }

  return [{ halfExtents: [W / 2, H / 2, D / 2], offset: [0, 0, 0], isGlass: type === 'window_frame' }];
}
