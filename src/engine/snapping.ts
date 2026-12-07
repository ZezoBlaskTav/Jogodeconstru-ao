import * as THREE from 'three';
import {
  getFormworkConcreteLiters,
  getRequiredBracesCount,
  getRotatedDimensions,
  PIECE_CATALOG,
} from '../data/catalog';
import { getFootprintTerrainStats, getTerrainHeightAt } from '../data/sampleProject';
import { PieceType, PlacedPiece, TerrainState } from '../types/construction';

const PAD_LIMIT = 7.75;

export interface SnapResult {
  position: [number, number, number];
  isValid: boolean;
  reason?: string;
  advisory?: string;
}

export interface AABB {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export function getPieceAABB(
  type: PieceType,
  position: [number, number, number],
  rotationQuarter: 0 | 1 | 2 | 3,
  customDimensions?: [number, number, number],
): AABB {
  const [w, h, d] = getRotatedDimensions(type, rotationQuarter, customDimensions);
  const [x, yBottom, z] = position;
  return {
    minX: x - w / 2,
    maxX: x + w / 2,
    minY: yBottom,
    maxY: yBottom + h,
    minZ: z - d / 2,
    maxZ: z + d / 2,
  };
}

function aabbOverlaps(a: AABB, b: AABB, tolerance = 0.025): boolean {
  return (
    a.minX < b.maxX - tolerance &&
    a.maxX > b.minX + tolerance &&
    a.minY < b.maxY - tolerance &&
    a.maxY > b.minY + tolerance &&
    a.minZ < b.maxZ - tolerance &&
    a.maxZ > b.minZ + tolerance
  );
}

function snapToStep(val: number, step: number): number {
  return Math.round(val / step) * step;
}

export function computeSmartSnap(
  pieceType: PieceType,
  rotationQuarter: 0 | 1 | 2 | 3,
  hitPoint: THREE.Vector3,
  hitNormal: THREE.Vector3,
  hitPiece: PlacedPiece | null,
  existingPieces: PlacedPiece[],
  terrain: TerrainState,
  smartSnapEnabled: boolean,
  customDimensions?: [number, number, number],
): SnapResult {
  const catalogItem = PIECE_CATALOG[pieceType];
  const [newW, newH, newD] = getRotatedDimensions(pieceType, rotationQuarter, customDimensions);

  let x = hitPoint.x;
  let y = 0;
  let z = hitPoint.z;

  if (!smartSnapEnabled) {
    if (hitPiece) {
      const [hw, hh, hd] = getRotatedDimensions(
        hitPiece.type,
        hitPiece.rotationQuarter,
        hitPiece.customDimensions,
      );
      if (hitNormal.y > 0.65) {
        y = hitPiece.position[1] + hh;
      } else if (hitNormal.y < -0.65) {
        y = Math.max(-1.45, hitPiece.position[1] - newH);
      } else {
        y = hitPiece.position[1];
        x = hitPiece.position[0] + Math.round(hitNormal.x) * (hw / 2 + newW / 2);
        z = hitPiece.position[2] + Math.round(hitNormal.z) * (hd / 2 + newD / 2);
      }
    } else {
      y = getTerrainHeightAt(terrain, x, z);
    }
  } else if (hitPiece) {
    const [hw, hh, hd] = getRotatedDimensions(
      hitPiece.type,
      hitPiece.rotationQuarter,
      hitPiece.customDimensions,
    );
    const hx = hitPiece.position[0];
    const hy = hitPiece.position[1];
    const hz = hitPiece.position[2];

    if (hitNormal.y > 0.55) {
      y = hy + hh;

      if (
        pieceType === 'roof_tiles' &&
        (hitPiece.type === 'wood_rafter' || hitPiece.type === 'wood_lath')
      ) {
        y = hitPiece.position[1] + (hitPiece.type === 'wood_rafter' ? 0.14 : -0.04);
        x = snapToStep(hitPoint.x, 0.25);
        z = snapToStep(hitPoint.z, 0.25);
        if (Math.abs(z - hz) < 0.35 && hitPiece.type === 'wood_rafter') z = hz;
      } else if (pieceType === 'wood_lath' && hitPiece.type === 'wood_rafter') {
        y = hitPoint.y;
        x = snapToStep(hitPoint.x, 0.25);
        z = snapToStep(hitPoint.z, 0.05);
      } else if (
        (pieceType === 'brick_full' || pieceType === 'brick_half') &&
        (PIECE_CATALOG[hitPiece.type].isMasonry ||
          hitPiece.type === 'foundation_beam' ||
          hitPiece.type === 'formwork_foundation' ||
          hitPiece.type === 'concrete_lintel' ||
          hitPiece.type === 'formwork_beam')
      ) {
        const halfUnit = 0.19;
        if (rotationQuarter % 2 === 0) {
          z = Math.abs(hitPoint.z - hz) < 0.25 ? hz : snapToStep(hitPoint.z, 0.19);
          x = snapToStep(hitPoint.x - newW / 2, halfUnit) + newW / 2;
        } else {
          x = Math.abs(hitPoint.x - hx) < 0.25 ? hx : snapToStep(hitPoint.x, 0.19);
          z = snapToStep(hitPoint.z - newD / 2, halfUnit) + newD / 2;
        }
      } else if (
        (pieceType === 'brick_course' ||
          pieceType === 'window_frame' ||
          pieceType === 'concrete_lintel' ||
          pieceType === 'formwork_beam') &&
        (PIECE_CATALOG[hitPiece.type].isMasonry ||
          hitPiece.type === 'foundation_beam' ||
          hitPiece.type === 'formwork_foundation' ||
          hitPiece.type === 'window_frame' ||
          hitPiece.type === 'concrete_lintel' ||
          hitPiece.type === 'formwork_beam') &&
        rotationQuarter % 2 === hitPiece.rotationQuarter % 2
      ) {
        if (pieceType === 'brick_course') {
          if (rotationQuarter % 2 === 0) {
            z = hz;
            const delta = hitPoint.x - hx;
            x = Math.abs(delta) > 0.12 ? hx + Math.sign(delta) * 0.19 : hx;
          } else {
            x = hx;
            const delta = hitPoint.z - hz;
            z = Math.abs(delta) > 0.12 ? hz + Math.sign(delta) * 0.19 : hz;
          }
        } else {
          x = hx;
          z = hz;
        }
      } else if (
        (pieceType === 'concrete_column' || pieceType === 'formwork_column') &&
        (hitPiece.type === 'foundation_pad' ||
          hitPiece.type === 'foundation_pile' ||
          hitPiece.type === 'foundation_beam' ||
          hitPiece.type === 'formwork_foundation')
      ) {
        x =
          (hitPiece.type === 'foundation_beam' || hitPiece.type === 'formwork_foundation') &&
          rotationQuarter % 2 === 0
            ? snapToStep(hitPoint.x, 0.25)
            : hx;
        z =
          (hitPiece.type === 'foundation_beam' || hitPiece.type === 'formwork_foundation') &&
          rotationQuarter % 2 === 1
            ? snapToStep(hitPoint.z, 0.25)
            : hz;
      } else if (pieceType === 'formwork_slab') {
        x = snapToStep(hitPoint.x, 0.25);
        z = snapToStep(hitPoint.z, 0.25);
      } else {
        const step = pieceType === 'wood_rafter' || pieceType === 'wood_beam' ? 0.25 : 0.125;
        x = snapToStep(hitPoint.x, step);
        z = snapToStep(hitPoint.z, step);
        if (Math.abs(x - hx) < 0.22) x = hx;
        if (Math.abs(z - hz) < 0.22) z = hz;
      }
    } else if (hitNormal.y < -0.65) {
      y = Math.max(-1.45, hy - newH);
      x = snapToStep(hitPoint.x, 0.25);
      z = snapToStep(hitPoint.z, 0.25);
    } else {
      y = hy;
      const nx = Math.round(hitNormal.x);
      const nz = Math.round(hitNormal.z);

      if (Math.abs(nx) > 0) {
        x = hx + nx * (hw / 2 + newW / 2);
        z = Math.abs(hitPoint.z - hz) < 0.35 ? hz : snapToStep(hitPoint.z, 0.19);
      } else if (Math.abs(nz) > 0) {
        z = hz + nz * (hd / 2 + newD / 2);
        x = Math.abs(hitPoint.x - hx) < 0.35 ? hx : snapToStep(hitPoint.x, 0.19);
      }
    }
  } else {
    const step = catalogItem.isFoundation || pieceType === 'brick_course' ? 0.25 : 0.19;
    x = snapToStep(hitPoint.x, step);
    z = snapToStep(hitPoint.z, step);

    for (const other of existingPieces) {
      if (other.position[1] > 0.15) continue;
      const [ow, , od] = getRotatedDimensions(
        other.type,
        other.rotationQuarter,
        other.customDimensions,
      );
      const ox = other.position[0];
      const oz = other.position[2];

      if (Math.abs(z - oz) < 0.28 && Math.abs(Math.abs(x - ox) - (ow / 2 + newW / 2)) < 0.32) {
        x = ox + Math.sign(x - ox) * (ow / 2 + newW / 2);
        z = oz;
        break;
      }
      if (Math.abs(x - ox) < 0.28 && Math.abs(Math.abs(z - oz) - (od / 2 + newD / 2)) < 0.32) {
        z = oz + Math.sign(z - oz) * (od / 2 + newD / 2);
        x = ox;
        break;
      }
    }

    const stats = getFootprintTerrainStats(terrain, x, z, newW, newD);
    y = stats.avgY;
  }

  x = Number(x.toFixed(4));
  y = Number(y.toFixed(4));
  z = Number(z.toFixed(4));

  const outOfBounds =
    x - newW / 2 < -PAD_LIMIT ||
    x + newW / 2 > PAD_LIMIT ||
    z - newD / 2 < -PAD_LIMIT ||
    z + newD / 2 > PAD_LIMIT;

  if (outOfBounds) {
    return {
      position: [x, y, z],
      isValid: false,
      reason: 'Fora dos limites do canteiro escavável',
    };
  }

  const candidateAABB = getPieceAABB(pieceType, [x, y, z], rotationQuarter, customDimensions);
  for (const other of existingPieces) {
    if (
      (pieceType === 'roof_tiles' &&
        (other.type === 'wood_rafter' || other.type === 'wood_lath')) ||
      (pieceType === 'wood_lath' && other.type === 'wood_rafter')
    ) {
      continue;
    }

    const otherAABB = getPieceAABB(
      other.type,
      other.position,
      other.rotationQuarter,
      other.customDimensions,
    );
    if (aabbOverlaps(candidateAABB, otherAABB, 0.03)) {
      return {
        position: [x, y, z],
        isValid: false,
        reason: `Colisão com ${PIECE_CATALOG[other.type].shortLabel}`,
      };
    }
  }

  let advisory: string | undefined;
  if (catalogItem.isFoundation && !hitPiece) {
    const stats = getFootprintTerrainStats(terrain, x, z, newW, newD);
    const minDepth = catalogItem.minDepthMeters ?? 0.25;
    const cap = catalogItem.loadCapacityKg ?? 4500;
    if (stats.avgY > -(minDepth - 0.04)) {
      advisory = `Atenção: escavação rasa (${stats.avgY.toFixed(2)} m) para ${catalogItem.shortLabel} (mín. -${minDepth.toFixed(2)} m)`;
    } else if (stats.preparedRatio < 0.35) {
      advisory = `Atenção: fundo sem lastro (${stats.avgY.toFixed(2)} m) — regularize com 'Lastro' para evitar recalque`;
    } else {
      advisory = `Cava firme (${stats.avgY.toFixed(2)} m) com lastro · Cap. ${cap.toLocaleString('pt-BR')} kg`;
    }
  } else if (catalogItem.isMasonry && hitPiece && PIECE_CATALOG[hitPiece.type].isMasonry) {
    const simPiece: PlacedPiece = {
      id: '__ghost__',
      type: pieceType,
      position: [x, y, z],
      rotationQuarter,
    };
    const bonded = isMasonryPieceBonded(simPiece, existingPieces);
    advisory = bonded
      ? 'Amarração intercalada válida (resistência lateral reforçada)'
      : 'Atenção: junta alinhada (a prumo) — desloque 0,19 m ou use Meio Tijolo!';
  } else if (catalogItem.isFormwork) {
    const reqBraces = getRequiredBracesCount(pieceType, customDimensions);
    const reqLiters = getFormworkConcreteLiters(pieceType, customDimensions);
    advisory = `Fôrma ${newW.toFixed(2)}×${newH.toFixed(2)}×${newD.toFixed(2)} m · Requer ${reqBraces} travamentos e ${reqLiters} L de concreto`;
  } else if (catalogItem.isWood) {
    advisory = 'Após posicionar, use Pregar (Martelo) para travar na estrutura';
  }

  return { position: [x, y, z], isValid: true, advisory };
}

export function isMasonryPieceBonded(
  piece: PlacedPiece,
  allPieces: PlacedPiece[],
): boolean {
  const item = PIECE_CATALOG[piece.type];
  if (!item.isMasonry) return true;

  const box = getPieceAABB(
    piece.type,
    piece.position,
    piece.rotationQuarter,
    piece.customDimensions,
  );
  const w = box.maxX - box.minX;
  const d = box.maxZ - box.minZ;
  const alongX = w >= d;

  const supporters: Array<{ piece: PlacedPiece; box: AABB }> = [];

  for (const other of allPieces) {
    if (other.id === piece.id) continue;
    const oBox = getPieceAABB(
      other.type,
      other.position,
      other.rotationQuarter,
      other.customDimensions,
    );

    if (Math.abs(oBox.maxY - box.minY) > 0.05) continue;

    const overlapX = Math.min(box.maxX, oBox.maxX) - Math.max(box.minX, oBox.minX);
    const overlapZ = Math.min(box.maxZ, oBox.maxZ) - Math.max(box.minZ, oBox.minZ);
    if (overlapX > 0.05 && overlapZ > 0.05) {
      supporters.push({ piece: other, box: oBox });
    }
  }

  if (supporters.length === 0) return false;

  if (
    supporters.some((s) => {
      const st = PIECE_CATALOG[s.piece.type];
      return (
        st.isFoundation ||
        s.piece.type === 'concrete_lintel' ||
        s.piece.type === 'formwork_beam' ||
        s.piece.type === 'formwork_slab'
      );
    })
  ) {
    return true;
  }

  if (supporters.length >= 2) {
    return true;
  }

  const sub = supporters[0];
  const subW = sub.box.maxX - sub.box.minX;
  const subD = sub.box.maxZ - sub.box.minZ;
  const subAlongX = subW >= subD;
  if (subAlongX !== alongX) {
    return true;
  }

  if (alongX) {
    const leftAlign = Math.abs(box.minX - sub.box.minX) < 0.045;
    const rightAlign = Math.abs(box.maxX - sub.box.maxX) < 0.045;
    if (leftAlign && rightAlign) return false;
    if (sub.piece.type === 'brick_course' && (piece.type === 'brick_full' || piece.type === 'brick_half')) {
      const offsetFromSubLeft = Math.abs(box.minX - sub.box.minX);
      const mod = offsetFromSubLeft % 0.38;
      return mod > 0.06 && mod < 0.32;
    }
    return !(leftAlign || rightAlign);
  } else {
    const frontAlign = Math.abs(box.minZ - sub.box.minZ) < 0.045;
    const backAlign = Math.abs(box.maxZ - sub.box.maxZ) < 0.045;
    if (frontAlign && backAlign) return false;
    if (sub.piece.type === 'brick_course' && (piece.type === 'brick_full' || piece.type === 'brick_half')) {
      const offsetFromSubFront = Math.abs(box.minZ - sub.box.minZ);
      const mod = offsetFromSubFront % 0.38;
      return mod > 0.06 && mod < 0.32;
    }
    return !(frontAlign || backAlign);
  }
}

export function computeUnbondedBrickIds(pieces: PlacedPiece[]): Set<string> {
  const unbonded = new Set<string>();
  for (const pc of pieces) {
    if (PIECE_CATALOG[pc.type].isMasonry && !isMasonryPieceBonded(pc, pieces)) {
      unbonded.add(pc.id);
    }
  }
  return unbonded;
}

export function findNeighborPieceIds(
  target: PlacedPiece,
  allPieces: PlacedPiece[],
  margin = 0.24,
): string[] {
  const a = getPieceAABB(
    target.type,
    target.position,
    target.rotationQuarter,
    target.customDimensions,
  );
  const neighbors: string[] = [];

  for (const other of allPieces) {
    if (other.id === target.id) continue;
    const b = getPieceAABB(
      other.type,
      other.position,
      other.rotationQuarter,
      other.customDimensions,
    );
    const close =
      a.minX - margin <= b.maxX &&
      a.maxX + margin >= b.minX &&
      a.minY - margin <= b.maxY &&
      a.maxY + margin >= b.minY &&
      a.minZ - margin <= b.maxZ &&
      a.maxZ + margin >= b.minZ;
    if (close) {
      neighbors.push(other.id);
    }
  }
  return neighbors;
}
