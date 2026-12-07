import * as THREE from 'three';
import {
  getFormworkConcreteLiters,
  getRequiredBracesCount,
  getRotatedDimensions,
  PIECE_CATALOG,
} from '../data/catalog';
import { getFootprintTerrainStats, getTerrainHeightAt } from '../data/sampleProject';
import { BlueprintPlan, PieceType, PlacedPiece, TerrainState } from '../types/construction';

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

function isFoundationOrBeam(t: PieceType): boolean {
  return (
    t === 'foundation_beam' ||
    t === 'foundation_pad' ||
    t === 'foundation_pile' ||
    t === 'formwork_foundation'
  );
}

function isHorizontalFoundation(t: PieceType): boolean {
  return t === 'foundation_beam' || t === 'formwork_foundation';
}

function isColumnPiece(t: PieceType): boolean {
  return t === 'concrete_column' || t === 'formwork_column';
}

function isSupportPillar(t: PieceType): boolean {
  return t === 'concrete_column' || t === 'formwork_column' || t === 'wood_post';
}

function isUpperBeamPiece(t: PieceType): boolean {
  return t === 'concrete_lintel' || t === 'formwork_beam';
}

function isBeamLikePiece(t: PieceType): boolean {
  return isHorizontalFoundation(t) || isUpperBeamPiece(t) || t === 'wood_beam';
}

function areSamePlaneJoinable(a: PieceType, b: PieceType): boolean {
  if (isHorizontalFoundation(a) && isHorizontalFoundation(b)) return true;
  if (isUpperBeamPiece(a) && isUpperBeamPiece(b)) return true;
  if (a === 'formwork_slab' && b === 'formwork_slab') return true;
  if (a === 'wood_beam' && b === 'wood_beam') return true;
  if (a === 'foundation_pad' && b === 'foundation_pad') return true;
  return false;
}

function hasPlacementCollision(
  pieceType: PieceType,
  pos: [number, number, number],
  rotationQuarter: 0 | 1 | 2 | 3,
  customDimensions: [number, number, number] | undefined,
  existingPieces: PlacedPiece[],
): boolean {
  const candidateAABB = getPieceAABB(pieceType, pos, rotationQuarter, customDimensions);
  for (const other of existingPieces) {
    if (
      (pieceType === 'roof_tiles' &&
        (other.type === 'wood_rafter' || other.type === 'wood_lath')) ||
      (pieceType === 'wood_lath' && other.type === 'wood_rafter')
    ) {
      continue;
    }
    const tol = pieceType === 'floor_screed' && isFoundationOrBeam(other.type) ? 0.08 : 0.03;
    const otherAABB = getPieceAABB(
      other.type,
      other.position,
      other.rotationQuarter,
      other.customDimensions,
    );
    if (aabbOverlaps(candidateAABB, otherAABB, tol)) {
      return true;
    }
  }
  return false;
}

/**
 * Find exact face-to-face sequential or L/T-corner snap against compatible existing pieces
 * (e.g. formwork_foundation, formwork_beam, concrete_lintel, formwork_slab, wood_beam).
 */
function findSequentialJoinSnap(
  pieceType: PieceType,
  rotationQuarter: 0 | 1 | 2 | 3,
  newW: number,
  newH: number,
  newD: number,
  hitPoint: THREE.Vector3,
  existingPieces: PlacedPiece[],
  targetY: number | null,
  customDimensions?: [number, number, number],
): { x: number; y: number; z: number; label: string } | null {
  let best: { x: number; y: number; z: number; label: string; score: number } | null = null;
  const newAlongX = newW > newD * 1.15;
  const newAlongZ = newD > newW * 1.15;

  for (const other of existingPieces) {
    if (!areSamePlaneJoinable(pieceType, other.type)) continue;
    if (targetY !== null) {
      if (Math.abs(other.position[1] - targetY) > 0.22) continue;
    } else if (other.position[1] > 0.25) {
      continue;
    }

    const [ow, , od] = getRotatedDimensions(
      other.type,
      other.rotationQuarter,
      other.customDimensions,
    );
    const ox = other.position[0];
    const oy = other.position[1];
    const oz = other.position[2];
    const otherAlongX = ow > od * 1.15;
    const otherAlongZ = od > ow * 1.15;

    const candidates: Array<{ cx: number; cz: number; label: string }> = [];

    // 1. Face-to-face along +X and -X of `other`
    for (const dirX of [-1, 1] as const) {
      const cx = ox + dirX * (ow / 2 + newW / 2);
      if (newAlongZ && otherAlongX) {
        // L-corner flush outer edges + centered T-junction
        const dirZ = hitPoint.z >= oz ? 1 : -1;
        candidates.push({
          cx,
          cz: oz + dirZ * (newD / 2 - od / 2),
          label: 'Canto externo em L encaixado face a face (sem folga)',
        });
        candidates.push({
          cx,
          cz: oz,
          label: 'Encontro em T encaixado face a face (sem folga)',
        });
      } else {
        candidates.push({
          cx,
          cz: oz,
          label: 'Caixaria/viga encaixada em sequência face a face (0 mm de folga)',
        });
      }
    }

    // 2. Face-to-face along +Z and -Z of `other`
    for (const dirZ of [-1, 1] as const) {
      const cz = oz + dirZ * (od / 2 + newD / 2);
      if (newAlongX && otherAlongZ) {
        const dirX = hitPoint.x >= ox ? 1 : -1;
        candidates.push({
          cx: ox + dirX * (newW / 2 - ow / 2),
          cz,
          label: 'Canto externo em L encaixado face a face (sem folga)',
        });
        candidates.push({
          cx: ox,
          cz,
          label: 'Encontro em T encaixado face a face (sem folga)',
        });
      } else {
        candidates.push({
          cx: ox,
          cz,
          label: 'Caixaria/viga encaixada em sequência face a face (0 mm de folga)',
        });
      }
    }

    // 3. Flush outer side-face L-corner (when perpendicular beam butts cleanly against side face)
    if (newAlongZ && otherAlongX) {
      const dirZ = hitPoint.z >= oz ? 1 : -1;
      const cz = oz + dirZ * (od / 2 + newD / 2);
      for (const dirX of [-1, 1] as const) {
        candidates.push({
          cx: ox + dirX * (ow / 2 - newW / 2),
          cz,
          label: 'Canto externo em L alinhado à face da viga',
        });
      }
    } else if (newAlongX && otherAlongZ) {
      const dirX = hitPoint.x >= ox ? 1 : -1;
      const cx = ox + dirX * (ow / 2 + newW / 2);
      for (const dirZ of [-1, 1] as const) {
        candidates.push({
          cx,
          cz: oz + dirZ * (od / 2 - newD / 2),
          label: 'Canto externo em L alinhado à face da viga',
        });
      }
    }

    for (const cand of candidates) {
      // Check pointer proximity to candidate footprint
      const dx = Math.abs(hitPoint.x - cand.cx);
      const dz = Math.abs(hitPoint.z - cand.cz);
      const reachX = Math.max(0.45, newW * 0.56);
      const reachZ = Math.max(0.45, newD * 0.56);
      if (dx > reachX || dz > reachZ) continue;

      if (
        hasPlacementCollision(
          pieceType,
          [cand.cx, oy, cand.cz],
          rotationQuarter,
          customDimensions,
          existingPieces,
        )
      ) {
        continue;
      }

      const dist = Math.hypot(hitPoint.x - cand.cx, hitPoint.z - cand.cz);
      if (!best || dist < best.score) {
        best = { x: cand.cx, y: oy, z: cand.cz, label: cand.label, score: dist };
      }
    }
  }

  return best ? { x: best.x, y: best.y, z: best.z, label: best.label } : null;
}

/**
 * Find perpendicular crossing beam/foundation near a point along a primary beam
 * so column formwork snaps cleanly onto corner/T beam nodes.
 */
function findCrossingBeamAxis(
  hitPiece: PlacedPiece,
  hitPoint: THREE.Vector3,
  beamAlongX: boolean,
  existingPieces: PlacedPiece[],
): { x: number; z: number } | null {
  const hx = hitPiece.position[0];
  const hz = hitPiece.position[2];
  let bestDist = 0.52;
  let bestCoord: { x: number; z: number } | null = null;

  for (const other of existingPieces) {
    if (other.id === hitPiece.id) continue;
    if (!isFoundationOrBeam(other.type)) continue;
    if (Math.abs(other.position[1] - hitPiece.position[1]) > 0.28) continue;
    const [ow, , od] = getRotatedDimensions(other.type, other.rotationQuarter, other.customDimensions);
    const otherAlongX = ow >= od;
    if (otherAlongX === beamAlongX) continue;

    if (beamAlongX) {
      const dx = Math.abs(other.position[0] - hitPoint.x);
      const zSpanOk = hz >= other.position[2] - od / 2 - 0.35 && hz <= other.position[2] + od / 2 + 0.35;
      if (dx < bestDist && zSpanOk) {
        bestDist = dx;
        bestCoord = { x: other.position[0], z: hz };
      }
    } else {
      const dz = Math.abs(other.position[2] - hitPoint.z);
      const xSpanOk = hx >= other.position[0] - ow / 2 - 0.35 && hx <= other.position[0] + ow / 2 + 0.35;
      if (dz < bestDist && xSpanOk) {
        bestDist = dz;
        bestCoord = { x: hx, z: other.position[2] };
      }
    }
  }
  return bestCoord;
}

/**
 * Compute clean upper beam alignment on top of a supporting column,
 * prioritizing sequential continuity with existing beams, then spanning toward a second column,
 * then flush outer edge alignment.
 */
function computeUpperBeamOnColumnTop(
  pieceType: PieceType,
  rotationQuarter: 0 | 1 | 2 | 3,
  newW: number,
  newH: number,
  newD: number,
  col: PlacedPiece,
  hw: number,
  hh: number,
  hd: number,
  hitPoint: THREE.Vector3,
  existingPieces: PlacedPiece[],
  customDimensions?: [number, number, number],
): { x: number; y: number; z: number; label: string } {
  const hx = col.position[0];
  const hy = col.position[1];
  const hz = col.position[2];
  const topY = hy + hh;
  const beamAlongX = newW >= newD;

  // 1. Check if an upper beam already sits at topY near this column to continue sequentially!
  const seq = findSequentialJoinSnap(
    pieceType,
    rotationQuarter,
    newW,
    newH,
    newD,
    hitPoint,
    existingPieces,
    topY,
    customDimensions,
  );
  if (seq) {
    // Only use sequential snap if it actually rests over or connects at this column region
    const distFromCol = Math.hypot(seq.x - hx, seq.z - hz);
    if (distFromCol <= Math.max(newW, newD) + Math.max(hw, hd)) {
      return { x: seq.x, y: topY, z: seq.z, label: 'Viga sequencial apoiada no pilar (sem folga)' };
    }
  }

  // 2. Look for a second support pillar along the beam axis at matching topY
  let spanPartner: { pos: number; size: number } | null = null;
  let bestPartnerDist = Math.max(newW, newD) + 1.9;
  for (const other of existingPieces) {
    if (other.id === col.id || !isSupportPillar(other.type)) continue;
    const [ow, oh, od] = getRotatedDimensions(
      other.type,
      other.rotationQuarter,
      other.customDimensions,
    );
    if (Math.abs(other.position[1] + oh - topY) > 0.16) continue;
    if (beamAlongX) {
      if (Math.abs(other.position[2] - hz) > 0.35) continue;
      const dist = Math.abs(other.position[0] - hx);
      if (dist > 0.35 && dist < bestPartnerDist) {
        bestPartnerDist = dist;
        spanPartner = { pos: other.position[0], size: ow };
      }
    } else {
      if (Math.abs(other.position[0] - hx) > 0.35) continue;
      const dist = Math.abs(other.position[2] - hz);
      if (dist > 0.35 && dist < bestPartnerDist) {
        bestPartnerDist = dist;
        spanPartner = { pos: other.position[2], size: od };
      }
    }
  }

  if (beamAlongX) {
    const preferredDir =
      Math.abs(hitPoint.x - hx) > 0.04
        ? Math.sign(hitPoint.x - hx)
        : spanPartner
          ? Math.sign(spanPartner.pos - hx)
          : 1;

    const candidates: Array<{ x: number; label: string }> = [];
    if (spanPartner && Math.abs(Math.abs(spanPartner.pos - hx) - newW) < 0.22) {
      candidates.push({
        x: (hx + spanPartner.pos) / 2,
        label: 'Viga superior centrada de eixo a eixo entre pilares',
      });
    }
    candidates.push(
      {
        x: hx + preferredDir * (newW / 2 - hw / 2),
        label: 'Viga assentada no topo do pilar (face externa alinhada)',
      },
      {
        x: hx - preferredDir * (newW / 2 - hw / 2),
        label: 'Viga assentada no topo do pilar (face externa alinhada)',
      },
    );
    for (const c of candidates) {
      if (
        !hasPlacementCollision(
          pieceType,
          [c.x, topY, hz],
          rotationQuarter,
          customDimensions,
          existingPieces,
        )
      ) {
        return { x: c.x, y: topY, z: hz, label: c.label };
      }
    }
    return { x: candidates[0].x, y: topY, z: hz, label: candidates[0].label };
  } else {
    const preferredDir =
      Math.abs(hitPoint.z - hz) > 0.04
        ? Math.sign(hitPoint.z - hz)
        : spanPartner
          ? Math.sign(spanPartner.pos - hz)
          : 1;

    const candidates: Array<{ z: number; label: string }> = [];
    if (spanPartner && Math.abs(Math.abs(spanPartner.pos - hz) - newD) < 0.22) {
      candidates.push({
        z: (hz + spanPartner.pos) / 2,
        label: 'Viga superior centrada de eixo a eixo entre pilares',
      });
    }
    candidates.push(
      {
        z: hz + preferredDir * (newD / 2 - hd / 2),
        label: 'Viga assentada no topo do pilar (face externa alinhada)',
      },
      {
        z: hz - preferredDir * (newD / 2 - hd / 2),
        label: 'Viga assentada no topo do pilar (face externa alinhada)',
      },
    );
    for (const c of candidates) {
      if (
        !hasPlacementCollision(
          pieceType,
          [hx, topY, c.z],
          rotationQuarter,
          customDimensions,
          existingPieces,
        )
      ) {
        return { x: hx, y: topY, z: c.z, label: c.label };
      }
    }
    return { x: hx, y: topY, z: candidates[0].z, label: candidates[0].label };
  }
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
  blueprint?: BlueprintPlan | null,
): SnapResult {
  const catalogItem = PIECE_CATALOG[pieceType];
  const [newW, newH, newD] = getRotatedDimensions(pieceType, rotationQuarter, customDimensions);

  let x = hitPoint.x;
  let y = 0;
  let z = hitPoint.z;
  let snappedToNodeLabel: string | undefined;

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
      } else if (areSamePlaneJoinable(pieceType, hitPiece.type)) {
        // Clicking the top face of a beam/formwork/slab extends sequentially on the SAME plane (0 mm gap)
        y = hy;
        const beamAlongX = newW > newD * 1.15;
        const beamAlongZ = newD > newW * 1.15;
        const hitAlongX = hw > hd * 1.15;
        const hitAlongZ = hd > hw * 1.15;

        const candidates: Array<{ cx: number; cz: number; label: string }> = [];
        if (beamAlongX && hitAlongX) {
          const dirX = hitPoint.x >= hx ? 1 : -1;
          candidates.push(
            { cx: hx + dirX * (hw / 2 + newW / 2), cz: hz, label: 'Encaixe sequencial face a face (0 mm de folga)' },
            { cx: hx - dirX * (hw / 2 + newW / 2), cz: hz, label: 'Encaixe sequencial face a face (0 mm de folga)' },
          );
        } else if (beamAlongZ && hitAlongZ) {
          const dirZ = hitPoint.z >= hz ? 1 : -1;
          candidates.push(
            { cx: hx, cz: hz + dirZ * (hd / 2 + newD / 2), label: 'Encaixe sequencial face a face (0 mm de folga)' },
            { cx: hx, cz: hz - dirZ * (hd / 2 + newD / 2), label: 'Encaixe sequencial face a face (0 mm de folga)' },
          );
        } else if (beamAlongZ && hitAlongX) {
          const dirX = hitPoint.x >= hx ? 1 : -1;
          const dirZ = hitPoint.z >= hz ? 1 : -1;
          candidates.push(
            {
              cx: hx + dirX * (hw / 2 + newW / 2),
              cz: hz + dirZ * (newD / 2 - hd / 2),
              label: 'Canto externo em L encaixado face a face (sem folga)',
            },
            {
              cx: hx + dirX * (hw / 2 - newW / 2),
              cz: hz + dirZ * (hd / 2 + newD / 2),
              label: 'Canto externo em L encaixado face a face (sem folga)',
            },
            { cx: hx, cz: hz + dirZ * (hd / 2 + newD / 2), label: 'Encontro em T encaixado face a face' },
          );
        } else if (beamAlongX && hitAlongZ) {
          const dirX = hitPoint.x >= hx ? 1 : -1;
          const dirZ = hitPoint.z >= hz ? 1 : -1;
          candidates.push(
            {
              cx: hx + dirX * (newW / 2 - hw / 2),
              cz: hz + dirZ * (hd / 2 + newD / 2),
              label: 'Canto externo em L encaixado face a face (sem folga)',
            },
            {
              cx: hx + dirX * (hw / 2 + newW / 2),
              cz: hz + dirZ * (hd / 2 - newD / 2),
              label: 'Canto externo em L encaixado face a face (sem folga)',
            },
            { cx: hx + dirX * (hw / 2 + newW / 2), cz: hz, label: 'Encontro em T encaixado face a face' },
          );
        } else {
          // Square (slab / footing pad)
          const dxN = Math.abs(hitPoint.x - hx) / Math.max(0.05, hw / 2);
          const dzN = Math.abs(hitPoint.z - hz) / Math.max(0.05, hd / 2);
          const dirX = hitPoint.x >= hx ? 1 : -1;
          const dirZ = hitPoint.z >= hz ? 1 : -1;
          if (dxN >= dzN) {
            candidates.push(
              { cx: hx + dirX * (hw / 2 + newW / 2), cz: hz, label: 'Laje/sapata encaixada face a face (sem folga)' },
              { cx: hx, cz: hz + dirZ * (hd / 2 + newD / 2), label: 'Laje/sapata encaixada face a face (sem folga)' },
            );
          } else {
            candidates.push(
              { cx: hx, cz: hz + dirZ * (hd / 2 + newD / 2), label: 'Laje/sapata encaixada face a face (sem folga)' },
              { cx: hx + dirX * (hw / 2 + newW / 2), cz: hz, label: 'Laje/sapata encaixada face a face (sem folga)' },
            );
          }
        }

        const picked =
          candidates.find(
            (c) =>
              !hasPlacementCollision(
                pieceType,
                [c.cx, y, c.cz],
                rotationQuarter,
                customDimensions,
                existingPieces,
              ),
          ) ?? candidates[0];
        x = picked.cx;
        z = picked.cz;
        snappedToNodeLabel = picked.label;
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
        (isUpperBeamPiece(pieceType) || pieceType === 'wood_beam') &&
        (PIECE_CATALOG[hitPiece.type].isMasonry ||
          hitPiece.type === 'foundation_beam' ||
          hitPiece.type === 'formwork_foundation' ||
          hitPiece.type === 'window_frame')
      ) {
        // Upper beam / wood beam placed on top of masonry wall, window, or foundation beam
        const beamAlongX = newW >= newD;
        const seqMatch = findSequentialJoinSnap(
          pieceType,
          rotationQuarter,
          newW,
          newH,
          newD,
          hitPoint,
          existingPieces,
          y,
          customDimensions,
        );
        if (seqMatch) {
          x = seqMatch.x;
          z = seqMatch.z;
          snappedToNodeLabel = seqMatch.label;
        } else if (beamAlongX) {
          z = hz;
          if (hw >= hd && Math.abs(hw - newW) < 0.08 && Math.abs(hitPoint.x - hx) < hw * 0.45) {
            x = hx;
          } else {
            x = snapToStep(hitPoint.x - newW / 2, 0.19) + newW / 2;
          }
          snappedToNodeLabel = 'Viga superior alinhada ao eixo da parede';
        } else {
          x = hx;
          if (hd >= hw && Math.abs(hd - newD) < 0.08 && Math.abs(hitPoint.z - hz) < hd * 0.45) {
            z = hz;
          } else {
            z = snapToStep(hitPoint.z - newD / 2, 0.19) + newD / 2;
          }
          snappedToNodeLabel = 'Viga superior alinhada ao eixo da parede';
        }
      } else if (
        (pieceType === 'brick_course' || pieceType === 'window_frame') &&
        (PIECE_CATALOG[hitPiece.type].isMasonry ||
          hitPiece.type === 'foundation_beam' ||
          hitPiece.type === 'formwork_foundation' ||
          hitPiece.type === 'window_frame' ||
          isUpperBeamPiece(hitPiece.type)) &&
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
      } else if (isColumnPiece(pieceType) && isFoundationOrBeam(hitPiece.type)) {
        // Precise Pillar/Formwork Column alignment onto Pad, Pile, or Foundation Beam nodes
        if (hitPiece.type === 'foundation_pad' || hitPiece.type === 'foundation_pile') {
          x = hx;
          z = hz;
          snappedToNodeLabel = `Eixo centrado sobre ${PIECE_CATALOG[hitPiece.type].shortLabel}`;
        } else {
          const beamAlongX = hw >= hd;
          const nodeMatch = findCrossingBeamAxis(hitPiece, hitPoint, beamAlongX, existingPieces);
          if (nodeMatch) {
            x = nodeMatch.x;
            z = nodeMatch.z;
            snappedToNodeLabel = 'Nó de encontro alinhado entre vigas de fundação';
          } else if (beamAlongX) {
            z = hz;
            const leftFlush = hx - hw / 2 + newW / 2;
            const rightFlush = hx + hw / 2 - newW / 2;
            if (Math.abs(hitPoint.x - leftFlush) < 0.34) {
              x = leftFlush;
              snappedToNodeLabel = 'Face externa alinhada à extremidade esquerda da viga';
            } else if (Math.abs(hitPoint.x - rightFlush) < 0.34) {
              x = rightFlush;
              snappedToNodeLabel = 'Face externa alinhada à extremidade direita da viga';
            } else {
              x = snapToStep(hitPoint.x, 0.25);
              snappedToNodeLabel = 'Eixo do pilar alinhado ao eixo da viga baldrame';
            }
          } else {
            x = hx;
            const frontFlush = hz - hd / 2 + newD / 2;
            const backFlush = hz + hd / 2 - newD / 2;
            if (Math.abs(hitPoint.z - frontFlush) < 0.34) {
              z = frontFlush;
              snappedToNodeLabel = 'Face externa alinhada à extremidade frontal da viga';
            } else if (Math.abs(hitPoint.z - backFlush) < 0.34) {
              z = backFlush;
              snappedToNodeLabel = 'Face externa alinhada à extremidade posterior da viga';
            } else {
              z = snapToStep(hitPoint.z, 0.25);
              snappedToNodeLabel = 'Eixo do pilar alinhado ao eixo da viga baldrame';
            }
          }
        }
      } else if ((isUpperBeamPiece(pieceType) || pieceType === 'wood_beam') && isSupportPillar(hitPiece.type)) {
        const res = computeUpperBeamOnColumnTop(
          pieceType,
          rotationQuarter,
          newW,
          newH,
          newD,
          hitPiece,
          hw,
          hh,
          hd,
          hitPoint,
          existingPieces,
          customDimensions,
        );
        x = res.x;
        y = res.y;
        z = res.z;
        snappedToNodeLabel = res.label;
      } else if (pieceType === 'formwork_slab') {
        const seqSlab = findSequentialJoinSnap(
          pieceType,
          rotationQuarter,
          newW,
          newH,
          newD,
          hitPoint,
          existingPieces,
          y,
          customDimensions,
        );
        if (seqSlab) {
          x = seqSlab.x;
          z = seqSlab.z;
          snappedToNodeLabel = seqSlab.label;
        } else {
          x = snapToStep(hitPoint.x, 0.25);
          z = snapToStep(hitPoint.z, 0.25);
        }
      } else if (pieceType === 'floor_screed') {
        const stats = getFootprintTerrainStats(terrain, hitPoint.x, hitPoint.z, newW, newD);
        x = snapToStep(hitPoint.x, 0.125);
        z = snapToStep(hitPoint.z, 0.125);
        y = stats.avgY;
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
      // Side / end face contact
      const nx = Math.round(hitNormal.x);
      const nz = Math.round(hitNormal.z);

      if (areSamePlaneJoinable(pieceType, hitPiece.type)) {
        // Sequential beam / formwork / slab connection face-to-face at identical Y
        y = hy;
        const beamAlongX = newW > newD * 1.15;
        const beamAlongZ = newD > newW * 1.15;
        const hitAlongX = hw > hd * 1.15;
        const hitAlongZ = hd > hw * 1.15;

        if (Math.abs(nx) > 0) {
          x = hx + nx * (hw / 2 + newW / 2);
          if (beamAlongZ && hitAlongX && Math.abs(hitPoint.z - hz) > hd * 0.28) {
            const dirZ = hitPoint.z >= hz ? 1 : -1;
            z = hz + dirZ * (newD / 2 - hd / 2);
            snappedToNodeLabel = 'Canto externo em L encaixado face a face (sem folga)';
          } else {
            z = hz;
            snappedToNodeLabel = 'Caixaria/viga encaixada em sequência face a face (0 mm de folga)';
          }
        } else if (Math.abs(nz) > 0) {
          z = hz + nz * (hd / 2 + newD / 2);
          if (beamAlongX && hitAlongZ && Math.abs(hitPoint.x - hx) > hw * 0.28) {
            const dirX = hitPoint.x >= hx ? 1 : -1;
            x = hx + dirX * (newW / 2 - hw / 2);
            snappedToNodeLabel = 'Canto externo em L encaixado face a face (sem folga)';
          } else {
            x = hx;
            snappedToNodeLabel = 'Caixaria/viga encaixada em sequência face a face (0 mm de folga)';
          }
        }
      } else if ((isUpperBeamPiece(pieceType) || pieceType === 'wood_beam') && isSupportPillar(hitPiece.type)) {
        const beamAlongX = newW >= newD;
        const normalAlignedToLength =
          (beamAlongX && Math.abs(nx) > 0) || (!beamAlongX && Math.abs(nz) > 0);
        const aimedAtMidTop = hitPoint.y >= hy + hh * 0.5 && hitPoint.y < hy + hh - 0.24;

        // Only frame between-columns top-flush if clicking clearly below the top 24cm along the beam's axis
        if (normalAlignedToLength && aimedAtMidTop) {
          y = hy + hh - newH;
          if (Math.abs(nx) > 0) {
            x = hx + nx * (hw / 2 + newW / 2);
            z = hz;
          } else {
            z = hz + nz * (hd / 2 + newD / 2);
            x = hx;
          }
          snappedToNodeLabel = 'Viga encostada entre pilares (topo nivelado)';
        } else {
          // Clicking upper column face seats beam cleanly ON TOP of the column (never sideways in mid-air!)
          const res = computeUpperBeamOnColumnTop(
            pieceType,
            rotationQuarter,
            newW,
            newH,
            newD,
            hitPiece,
            hw,
            hh,
            hd,
            hitPoint,
            existingPieces,
            customDimensions,
          );
          x = res.x;
          y = res.y;
          z = res.z;
          snappedToNodeLabel = res.label;
        }
      } else if (
        (isFoundationOrBeam(pieceType) || isUpperBeamPiece(pieceType)) &&
        (isColumnPiece(hitPiece.type) || isFoundationOrBeam(hitPiece.type))
      ) {
        y = hy;
        if (Math.abs(nx) > 0) {
          x = hx + nx * (hw / 2 + newW / 2);
          z = hz;
        } else if (Math.abs(nz) > 0) {
          z = hz + nz * (hd / 2 + newD / 2);
          x = hx;
        }
        snappedToNodeLabel = 'Viga encostada e alinhada ao eixo do apoio';
      } else {
        y = hy;
        if (Math.abs(nx) > 0) {
          x = hx + nx * (hw / 2 + newW / 2);
          z = Math.abs(hitPoint.z - hz) < 0.35 ? hz : snapToStep(hitPoint.z, 0.19);
        } else if (Math.abs(nz) > 0) {
          z = hz + nz * (hd / 2 + newD / 2);
          x = Math.abs(hitPoint.x - hx) < 0.35 ? hx : snapToStep(hitPoint.x, 0.19);
        }
      }
    }
  } else {
    const step =
      catalogItem.isFoundation || pieceType === 'brick_course' || pieceType === 'floor_screed'
        ? 0.25
        : 0.19;
    x = snapToStep(hitPoint.x, step);
    z = snapToStep(hitPoint.z, step);

    // Optional magnetic snap to projected Blueprint (Gabarito) points/axes
    if (blueprint) {
      if (pieceType === 'floor_screed') {
        for (const sz of blueprint.screedZones) {
          const cx = (sz.x1 + sz.x2) / 2;
          const cz = (sz.z1 + sz.z2) / 2;
          if (Math.hypot(hitPoint.x - cx, hitPoint.z - cz) < 0.75) {
            x = Number(cx.toFixed(3));
            z = Number(cz.toFixed(3));
            snappedToNodeLabel = 'Alinhado à área de contrapiso da Planta Baixa';
            break;
          }
        }
      } else if (isColumnPiece(pieceType) || pieceType === 'foundation_pad' || pieceType === 'foundation_pile') {
        for (const bpPillar of blueprint.pillars) {
          if (Math.hypot(hitPoint.x - bpPillar.x, hitPoint.z - bpPillar.z) < 0.45) {
            x = bpPillar.x;
            z = bpPillar.z;
            snappedToNodeLabel = 'Alinhado ao pilar marcado no Gabarito 2D';
            break;
          }
        }
      } else if (pieceType === 'foundation_beam' || pieceType === 'formwork_foundation') {
        for (const bpBeam of blueprint.beams) {
          const beamX = Math.abs(bpBeam.x2 - bpBeam.x1) >= Math.abs(bpBeam.z2 - bpBeam.z1);
          if (beamX && Math.abs(hitPoint.z - bpBeam.z1) < 0.35) {
            z = bpBeam.z1;
            const minBx = Math.min(bpBeam.x1, bpBeam.x2);
            const maxBx = Math.max(bpBeam.x1, bpBeam.x2);
            if (Math.abs(hitPoint.x - (minBx + newW / 2)) < 0.45) x = minBx + newW / 2;
            else if (Math.abs(hitPoint.x - (maxBx - newW / 2)) < 0.45) x = maxBx - newW / 2;
            snappedToNodeLabel = 'Alinhado ao eixo de baldrame do Gabarito 2D';
            break;
          } else if (!beamX && Math.abs(hitPoint.x - bpBeam.x1) < 0.35) {
            x = bpBeam.x1;
            const minBz = Math.min(bpBeam.z1, bpBeam.z2);
            const maxBz = Math.max(bpBeam.z1, bpBeam.z2);
            if (Math.abs(hitPoint.z - (minBz + newD / 2)) < 0.45) z = minBz + newD / 2;
            else if (Math.abs(hitPoint.z - (maxBz - newD / 2)) < 0.45) z = maxBz - newD / 2;
            snappedToNodeLabel = 'Alinhado ao eixo de baldrame do Gabarito 2D';
            break;
          }
        }
      }
    }

    // Priority magnetic snap: sequential face-to-face join (works with custom dimensions & L/T corners!)
    let matchedElevation: number | null = null;
    if (isBeamLikePiece(pieceType) || pieceType === 'formwork_slab' || pieceType === 'foundation_pad') {
      const seqGround = findSequentialJoinSnap(
        pieceType,
        rotationQuarter,
        newW,
        newH,
        newD,
        hitPoint,
        existingPieces,
        null,
        customDimensions,
      );
      if (seqGround) {
        x = seqGround.x;
        z = seqGround.z;
        matchedElevation = seqGround.y;
        snappedToNodeLabel = seqGround.label;
      }
    }

    if (matchedElevation === null) {
      // Snap adjacent to ground-level foundations/columns and align height cleanly
      for (const other of existingPieces) {
        if (other.position[1] > 0.15) continue;
        const [ow, oh, od] = getRotatedDimensions(
          other.type,
          other.rotationQuarter,
          other.customDimensions,
        );
        const ox = other.position[0];
        const oz = other.position[2];

        if (isColumnPiece(pieceType) && isFoundationOrBeam(other.type)) {
          if (Math.abs(x - ox) < ow / 2 + 0.15 && Math.abs(z - oz) < od / 2 + 0.15) {
            matchedElevation = other.position[1] + oh;
            if (other.type === 'foundation_pad' || other.type === 'foundation_pile') {
              x = ox;
              z = oz;
            }
            break;
          }
        }

        if (pieceType !== 'floor_screed') {
          if (Math.abs(z - oz) < 0.28 && Math.abs(Math.abs(x - ox) - (ow / 2 + newW / 2)) < 0.36) {
            x = ox + Math.sign(x - ox) * (ow / 2 + newW / 2);
            z = oz;
            if (isFoundationOrBeam(pieceType) && isFoundationOrBeam(other.type)) {
              matchedElevation = other.position[1];
            }
            break;
          }
          if (Math.abs(x - ox) < 0.28 && Math.abs(Math.abs(z - oz) - (od / 2 + newD / 2)) < 0.36) {
            z = oz + Math.sign(z - oz) * (od / 2 + newD / 2);
            x = ox;
            if (isFoundationOrBeam(pieceType) && isFoundationOrBeam(other.type)) {
              matchedElevation = other.position[1];
            }
            break;
          }
        }
      }
    }

    const stats = getFootprintTerrainStats(terrain, x, z, newW, newD);
    y = matchedElevation !== null ? matchedElevation : stats.avgY;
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

    // Floor screed may sit inside perimeter foundation beams up to flush inner edges
    const tol = pieceType === 'floor_screed' && isFoundationOrBeam(other.type) ? 0.08 : 0.03;
    const otherAABB = getPieceAABB(
      other.type,
      other.position,
      other.rotationQuarter,
      other.customDimensions,
    );
    if (aabbOverlaps(candidateAABB, otherAABB, tol)) {
      return {
        position: [x, y, z],
        isValid: false,
        reason: `Colisão com ${PIECE_CATALOG[other.type].shortLabel}`,
      };
    }
  }

  let advisory: string | undefined = snappedToNodeLabel;
  if (pieceType === 'floor_screed') {
    const stats = getFootprintTerrainStats(terrain, x, z, newW, newD);
    const reqL = getFormworkConcreteLiters('floor_screed', customDimensions);
    if (stats.preparedRatio < 0.25) {
      advisory = `Atenção: solo sem compactação/lastro — regularize antes para evitar trincas (${reqL} L)`;
    } else {
      advisory = `Contrapiso ${newW.toFixed(2)}×${newD.toFixed(2)} m (esp. ${(newH * 100).toFixed(0)} cm · ${reqL} L da betoneira)`;
    }
  } else if (catalogItem.isFoundation && !hitPiece) {
    const stats = getFootprintTerrainStats(terrain, x, z, newW, newD);
    const minDepth = catalogItem.minDepthMeters ?? 0.25;
    const cap = catalogItem.loadCapacityKg ?? 4500;
    if (stats.avgY > -(minDepth - 0.04)) {
      advisory = `Atenção: escavação rasa (${stats.avgY.toFixed(2)} m) para ${catalogItem.shortLabel} (mín. -${minDepth.toFixed(2)} m)`;
    } else if (stats.preparedRatio < 0.35) {
      advisory = `Atenção: fundo sem lastro (${stats.avgY.toFixed(2)} m) — regularize com 'Lastro' para evitar recalque`;
    } else {
      advisory =
        snappedToNodeLabel ??
        `Cava firme (${stats.avgY.toFixed(2)} m) com lastro · Cap. ${cap.toLocaleString('pt-BR')} kg`;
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
    advisory = snappedToNodeLabel
      ? `${snappedToNodeLabel} · ${reqBraces} travas · ${reqLiters} L`
      : `Fôrma ${newW.toFixed(2)}×${newH.toFixed(2)}×${newD.toFixed(2)} m · Requer ${reqBraces} travamentos e ${reqLiters} L`;
  } else if (catalogItem.isWood) {
    advisory = snappedToNodeLabel
      ? `${snappedToNodeLabel} · Use Pregar (Martelo) para travar`
      : 'Após posicionar, use Pregar (Martelo) para travar na estrutura';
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
        s.piece.type === 'formwork_slab' ||
        s.piece.type === 'floor_screed'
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
