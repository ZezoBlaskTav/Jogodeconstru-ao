import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import {
  getFormworkConcreteLiters,
  getPieceBaseDimensions,
  getRotatedDimensions,
  PIECE_CATALOG,
  WIND_LABELS,
} from '../data/catalog';
import { getFootprintTerrainStats, TERRAIN_RES, TERRAIN_SIZE } from '../data/sampleProject';
import { PlacedPiece, TerrainState, WindLevel } from '../types/construction';
import { audioSynth } from './audioSynth';
import { getPieceColliders } from './pieceModels';
import { MaterialLibrary } from './proceduralTextures';
import { computeUnbondedBrickIds, getPieceAABB } from './snapping';

let rapierReadyPromise: Promise<void> | null = null;

export function ensureRapierInit(): Promise<void> {
  if (!rapierReadyPromise) {
    rapierReadyPromise = RAPIER.init();
  }
  return rapierReadyPromise;
}

export function getEffectivePieceMassKg(piece: PlacedPiece): number {
  const item = PIECE_CATALOG[piece.type];
  const [W, H, D] = getPieceBaseDimensions(piece);
  let mass = item.massKg;

  if (item.isScreed) {
    if (piece.concrete?.filled && piece.concrete.pouredLiters > 0) {
      return Math.round(piece.concrete.pouredLiters * 2.1);
    }
    return Math.round(W * D * 6);
  }

  if (item.isFormwork) {
    const [defW, defH, defD] = item.dimensions;
    const defVol = Math.max(0.01, defW * defH * defD);
    const curVol = Math.max(0.01, W * H * D);
    const woodMass = Math.round(item.massKg * Math.max(0.5, Math.cbrt(curVol / defVol)));

    if (piece.concrete?.filled && piece.concrete.pouredLiters > 0) {
      const fillRatio = piece.concrete.leaked ? 0.72 : 1.0;
      const concreteMass = piece.concrete.pouredLiters * 2.4 * fillRatio;
      const shutteringRemaining = piece.concrete.stripped ? 6 : woodMass;
      mass = Math.round(shutteringRemaining + concreteMass);
    } else {
      mass = woodMass;
    }
  }
  return mass;
}

export function computeFoundationLoadsKg(pieces: PlacedPiece[]): Map<string, number> {
  const boxes = new Map(
    pieces.map((p) => [
      p.id,
      getPieceAABB(p.type, p.position, p.rotationQuarter, p.customDimensions),
    ]),
  );

  const sorted = [...pieces].sort((a, b) => b.position[1] - a.position[1]);
  const carriedMass = new Map<string, number>();
  for (const p of sorted) {
    carriedMass.set(p.id, getEffectivePieceMassKg(p));
  }

  for (const upper of sorted) {
    if (PIECE_CATALOG[upper.type].isFoundation) continue;
    const uBox = boxes.get(upper.id)!;
    const upperTotal = carriedMass.get(upper.id) ?? 0;

    const supporters: PlacedPiece[] = [];
    for (const lower of pieces) {
      if (lower.id === upper.id) continue;
      const lBox = boxes.get(lower.id)!;
      if (Math.abs(lBox.maxY - uBox.minY) > 0.08) continue;

      const ox = Math.min(uBox.maxX, lBox.maxX) - Math.max(uBox.minX, lBox.minX);
      const oz = Math.min(uBox.maxZ, lBox.maxZ) - Math.max(uBox.minZ, lBox.minZ);
      if (ox > 0.04 && oz > 0.04) {
        supporters.push(lower);
      }
    }

    if (supporters.length > 0) {
      const share = upperTotal / supporters.length;
      for (const s of supporters) {
        carriedMass.set(s.id, (carriedMass.get(s.id) ?? 0) + share);
      }
    }
  }

  const foundationLoads = new Map<string, number>();
  for (const p of pieces) {
    if (PIECE_CATALOG[p.type].isFoundation) {
      foundationLoads.set(p.id, Math.round(carriedMass.get(p.id) ?? getEffectivePieceMassKg(p)));
    }
  }
  return foundationLoads;
}

function isStructuralConcreteElement(piece: PlacedPiece): boolean {
  const t = piece.type;
  if (
    t === 'foundation_beam' ||
    t === 'foundation_pad' ||
    t === 'foundation_pile' ||
    t === 'concrete_column' ||
    t === 'concrete_lintel'
  ) {
    return true;
  }
  if (PIECE_CATALOG[t].isFormwork) {
    const cState = piece.concrete;
    const reqL = getFormworkConcreteLiters(t, piece.customDimensions);
    return (
      Boolean(cState?.filled) &&
      !cState!.leaked &&
      cState!.pouredLiters >= reqL * 0.85 &&
      cState!.curePercent >= 60 &&
      cState!.strengthMPa >= 15
    );
  }
  return false;
}

interface SimPieceEntry {
  piece: PlacedPiece;
  group: THREE.Group;
  body: RAPIER.RigidBody;
  initialPos: THREE.Vector3;
  initialQuat: THREE.Quaternion;
  prevLinVel: THREE.Vector3;
  glassMeshes: THREE.Mesh[];
  glassBroken: boolean;
  massKg: number;
  windArea: number;
  joints: Array<{ joint: RAPIER.ImpulseJoint; breakDv: number }>;
}

interface DynamicBlockEntry {
  mesh: THREE.Mesh;
  body: RAPIER.RigidBody;
  life: number;
  disposeGeo?: boolean;
}

interface ParticleBurst {
  points: THREE.Points;
  velocities: Float32Array;
  age: number;
  maxAge: number;
}

const _euler = new THREE.Euler();
const _quat = new THREE.Quaternion();
const _qInv1 = new THREE.Quaternion();
const _qRel = new THREE.Quaternion();
const _pDiff = new THREE.Vector3();
const _vec3 = new THREE.Vector3();

export class PhysicsSimController {
  private world: RAPIER.World;
  private entries: SimPieceEntry[] = [];
  private entryById = new Map<string, SimPieceEntry>();
  private projectiles: DynamicBlockEntry[] = [];
  private bursts: ParticleBurst[] = [];
  private accumulator = 0;
  private elapsed = 0;
  private scene: THREE.Scene;
  private mats: MaterialLibrary;
  private projectileGeo: THREE.SphereGeometry;
  private projectileMat: THREE.MeshStandardMaterial;
  private loadBlockGeo: THREE.BoxGeometry;

  constructor(
    scene: THREE.Scene,
    mats: MaterialLibrary,
    terrain: TerrainState,
    pieces: PlacedPiece[],
    pieceGroups: Map<string, { group: THREE.Group; glassMeshes: THREE.Mesh[] }>,
  ) {
    this.scene = scene;
    this.mats = mats;
    this.world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.world.integrationParameters.numSolverIterations = 14;

    this.projectileGeo = new THREE.SphereGeometry(0.34, 18, 14);
    this.projectileMat = new THREE.MeshStandardMaterial({
      color: 0x2a3038,
      metalness: 0.88,
      roughness: 0.3,
    });
    this.loadBlockGeo = new THREE.BoxGeometry(0.65, 0.45, 0.65);

    const nrows = TERRAIN_RES - 1;
    const ncols = TERRAIN_RES - 1;
    const hfHeights = new Float32Array(TERRAIN_RES * TERRAIN_RES);
    for (let c = 0; c < TERRAIN_RES; c++) {
      for (let r = 0; r < TERRAIN_RES; r++) {
        hfHeights[c * TERRAIN_RES + r] = terrain.heights[r * TERRAIN_RES + c] ?? 0;
      }
    }
    const terrainBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    const hfCollider = RAPIER.ColliderDesc.heightfield(nrows, ncols, hfHeights, {
      x: TERRAIN_SIZE,
      y: 1.0,
      z: TERRAIN_SIZE,
    })
      .setFriction(0.88)
      .setRestitution(0.04);
    this.world.createCollider(hfCollider, terrainBody);

    const outerFloor = this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
    for (const [ox, oz, hx, hz] of [
      [0, -24, 32, 16],
      [0, 24, 32, 16],
      [-24, 0, 16, 8],
      [24, 0, 16, 8],
    ]) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(hx, 0.5, hz).setTranslation(ox, -0.5, oz).setFriction(0.9),
        outerFloor,
      );
    }

    const foundationLoads = computeFoundationLoadsKg(pieces);
    const unbondedBricks = computeUnbondedBrickIds(pieces);

    const bodyById = new Map<
      string,
      { body: RAPIER.RigidBody; pos: THREE.Vector3; quat: THREE.Quaternion; piece: PlacedPiece }
    >();

    for (const piece of pieces) {
      const visual = pieceGroups.get(piece.id);
      if (!visual) continue;

      const item = PIECE_CATALOG[piece.type];
      const [W, H, D] = getPieceBaseDimensions(piece);
      const [rw, , rd] = getRotatedDimensions(
        piece.type,
        piece.rotationQuarter,
        piece.customDimensions,
      );
      const centerPos = new THREE.Vector3(piece.position[0], piece.position[1] + H / 2, piece.position[2]);
      const rotY = (piece.rotationQuarter * Math.PI) / 2;
      _euler.set(0, rotY, 0);
      _quat.setFromEuler(_euler);

      let isFixed = false;
      let foundationSoilFriction = 0.85;

      if (item.isFoundation) {
        const stats = getFootprintTerrainStats(terrain, piece.position[0], piece.position[2], rw, rd);
        const minDepth = item.minDepthMeters ?? 0.25;
        const defaultArea = item.dimensions[0] * item.dimensions[2];
        const actualArea = W * D;
        const areaRatio = defaultArea > 0 ? actualArea / defaultArea : 1;
        const capKg = (item.loadCapacityKg ?? 4500) * (item.isFormwork ? areaRatio : 1);
        const loadKg = foundationLoads.get(piece.id) ?? item.massKg;

        const depthOk = stats.avgY <= -(minDepth - 0.05);
        const levelOk = stats.variance <= 0.22;
        const bedOk = stats.preparedRatio >= 0.32;
        const capacityOk = loadKg <= capKg;

        let concreteOk = true;
        if (item.isFormwork) {
          const cState = piece.concrete;
          const reqL = getFormworkConcreteLiters(piece.type, piece.customDimensions);
          concreteOk =
            Boolean(cState?.filled) &&
            !cState!.leaked &&
            cState!.pouredLiters >= reqL * 0.85 &&
            cState!.curePercent >= 65 &&
            cState!.strengthMPa >= 15;
        }

        isFixed = depthOk && levelOk && bedOk && capacityOk && concreteOk;
        foundationSoilFriction = !depthOk ? 0.38 : !bedOk ? 0.46 : !capacityOk ? 0.42 : 0.78;
      } else if (item.isScreed) {
        const stats = getFootprintTerrainStats(terrain, piece.position[0], piece.position[2], rw, rd);
        const cState = piece.concrete;
        const reqL = getFormworkConcreteLiters('floor_screed', piece.customDimensions);
        const screedOk =
          Boolean(cState?.filled) &&
          cState!.pouredLiters >= reqL * 0.85 &&
          cState!.curePercent >= 60 &&
          Boolean(piece.screedLeveled) &&
          stats.preparedRatio >= 0.25 &&
          stats.variance <= 0.2;
        isFixed = screedOk;
        foundationSoilFriction = stats.preparedRatio >= 0.25 ? 0.82 : 0.42;
      }

      const bodyDesc = isFixed
        ? RAPIER.RigidBodyDesc.fixed()
        : RAPIER.RigidBodyDesc.dynamic()
            .setLinearDamping(0.06)
            .setAngularDamping(item.isMasonry && !unbondedBricks.has(piece.id) ? 0.2 : 0.12)
            .setCanSleep(true);

      bodyDesc.setTranslation(centerPos.x, centerPos.y, centerPos.z);
      bodyDesc.setRotation({ x: _quat.x, y: _quat.y, z: _quat.z, w: _quat.w });

      const body = this.world.createRigidBody(bodyDesc);
      const specs = getPieceColliders(piece.type, piece.customDimensions);
      const effectiveMass = getEffectivePieceMassKg(piece);

      let totalVol = 0;
      for (const sp of specs) {
        totalVol += 8 * sp.halfExtents[0] * sp.halfExtents[1] * sp.halfExtents[2];
      }
      const density = totalVol > 0 ? effectiveMass / totalVol : 1800;

      let friction = 0.84;
      if (item.isFoundation || item.isScreed) {
        friction = foundationSoilFriction;
      } else if (item.isMasonry) {
        friction = unbondedBricks.has(piece.id) ? 0.34 : 0.92;
      } else if (item.isFormwork) {
        const cState = piece.concrete;
        const reqL = getFormworkConcreteLiters(piece.type, piece.customDimensions);
        if (!cState?.filled || cState.pouredLiters < reqL * 0.85) {
          friction = 0.46;
        } else if (cState.leaked || cState.curePercent < 55 || cState.strengthMPa < 15) {
          friction = 0.4;
        } else {
          friction = 0.88;
        }
      } else if (item.isWood) {
        friction = 0.52;
      } else if (piece.type === 'roof_tiles') {
        friction = 0.72;
      }

      for (const sp of specs) {
        const colDesc = RAPIER.ColliderDesc.cuboid(
          sp.halfExtents[0],
          sp.halfExtents[1],
          sp.halfExtents[2],
        )
          .setTranslation(sp.offset[0], sp.offset[1], sp.offset[2])
          .setDensity(sp.isGlass ? 2500 : density)
          .setFriction(friction)
          .setRestitution(0.03);

        if (sp.rotationEuler) {
          const cq = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(sp.rotationEuler[0], sp.rotationEuler[1], sp.rotationEuler[2]),
          );
          colDesc.setRotation({ x: cq.x, y: cq.y, z: cq.z, w: cq.w });
        }

        this.world.createCollider(colDesc, body);
      }

      const windArea =
        piece.type === 'roof_tiles' || piece.type === 'formwork_slab'
          ? W * D * 0.72
          : item.isScreed
            ? 0
            : Math.max(W, D) * H;

      bodyById.set(piece.id, { body, pos: centerPos.clone(), quat: _quat.clone(), piece });

      // If Reboco was applied directly on bare brick without Chapisco, detach the outer plaster plates and drop them physically!
      if (piece.coating?.hasReboco && piece.coating.rebocoDetached) {
        this.detachUnprimedReboco(visual.group, centerPos, _quat, W, H, D);
      }

      const simEntry: SimPieceEntry = {
        piece,
        group: visual.group,
        body,
        initialPos: centerPos.clone(),
        initialQuat: _quat.clone(),
        prevLinVel: new THREE.Vector3(),
        glassMeshes: visual.glassMeshes,
        glassBroken: false,
        massKg: effectiveMass,
        windArea,
        joints: [],
      };
      this.entries.push(simEntry);
      this.entryById.set(piece.id, simEntry);
    }

    const attachFixedJoint = (
      idA: string,
      idB: string,
      breakDv: number,
      createdPairs: Set<string>,
    ) => {
      const pairKey = idA < idB ? `${idA}__${idB}` : `${idB}__${idA}`;
      if (createdPairs.has(pairKey)) return;
      const b1 = bodyById.get(idA);
      const b2 = bodyById.get(idB);
      if (!b1 || !b2) return;
      if (b1.body.isFixed() && b2.body.isFixed()) return;

      createdPairs.add(pairKey);
      _qInv1.copy(b1.quat).invert();
      _pDiff.copy(b2.pos).sub(b1.pos).applyQuaternion(_qInv1);
      _qRel.copy(_qInv1).multiply(b2.quat);

      const jointParams = RAPIER.JointData.fixed(
        { x: _pDiff.x, y: _pDiff.y, z: _pDiff.z },
        { x: _qRel.x, y: _qRel.y, z: _qRel.z, w: _qRel.w },
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 0, z: 0, w: 1 },
      );
      const joint = this.world.createImpulseJoint(jointParams, b1.body, b2.body, true);
      this.entryById.get(idA)?.joints.push({ joint, breakDv });
      this.entryById.get(idB)?.joints.push({ joint, breakDv });
    };

    const createdPairs = new Set<string>();

    // Nailed Timber Connections
    for (const piece of pieces) {
      if (!piece.nailedToIds || piece.nailedToIds.length === 0) continue;
      for (const targetId of piece.nailedToIds) {
        attachFixedJoint(piece.id, targetId, 6.2, createdPairs);
      }
    }

    // Bonded Masonry Mortar Cohesion
    const boxes = new Map(
      pieces.map((p) => [
        p.id,
        getPieceAABB(p.type, p.position, p.rotationQuarter, p.customDimensions),
      ]),
    );
    for (const piece of pieces) {
      if (!PIECE_CATALOG[piece.type].isMasonry) continue;
      if (unbondedBricks.has(piece.id)) continue;

      const uBox = boxes.get(piece.id)!;
      for (const lower of pieces) {
        if (lower.id === piece.id) continue;
        const lCat = PIECE_CATALOG[lower.type];
        if (
          !lCat.isMasonry &&
          !lCat.isFoundation &&
          !isStructuralConcreteElement(lower) &&
          lower.type !== 'floor_screed'
        ) {
          continue;
        }
        if (lCat.isMasonry && unbondedBricks.has(lower.id)) continue;

        const lBox = boxes.get(lower.id)!;
        if (Math.abs(lBox.maxY - uBox.minY) > 0.045) continue;

        const ox = Math.min(uBox.maxX, lBox.maxX) - Math.max(uBox.minX, lBox.minX);
        const oz = Math.min(uBox.maxZ, lBox.maxZ) - Math.max(uBox.minZ, lBox.minZ);
        if (ox > 0.06 && oz > 0.06) {
          attachFixedJoint(piece.id, lower.id, 3.0, createdPairs);
        }
      }
    }

    // Structural Concrete & Foundation Continuity (both vertical stacking and side-to-side node junctions!)
    for (let i = 0; i < pieces.length; i++) {
      const a = pieces[i];
      if (!isStructuralConcreteElement(a)) continue;
      const aBox = boxes.get(a.id)!;
      const aStrength = PIECE_CATALOG[a.type].isFormwork ? a.concrete?.strengthMPa ?? 24 : 28;

      for (let j = i + 1; j < pieces.length; j++) {
        const b = pieces[j];
        if (!isStructuralConcreteElement(b)) continue;
        const bBox = boxes.get(b.id)!;
        const bStrength = PIECE_CATALOG[b.type].isFormwork ? b.concrete?.strengthMPa ?? 24 : 28;

        const gapX = Math.max(aBox.minX - bBox.maxX, bBox.minX - aBox.maxX);
        const gapY = Math.max(aBox.minY - bBox.maxY, bBox.minY - aBox.maxY);
        const gapZ = Math.max(aBox.minZ - bBox.maxZ, bBox.minZ - aBox.maxZ);

        // Connected vertically OR side-by-side at beam/column nodes (max gap <= 0.06 m, positive overlap on other two axes)
        const verticalTouch =
          Math.abs(gapY) <= 0.065 && -gapX > 0.06 && -gapZ > 0.06;
        const sideTouchX =
          Math.abs(gapX) <= 0.065 && -gapY > 0.06 && -gapZ > 0.06;
        const sideTouchZ =
          Math.abs(gapZ) <= 0.065 && -gapY > 0.06 && -gapX > 0.06;

        if (verticalTouch || sideTouchX || sideTouchZ) {
          const minStrength = Math.min(aStrength, bStrength);
          const breakThreshold = 4.2 + (minStrength / 30) * 5.0;
          attachFixedJoint(a.id, b.id, breakThreshold, createdPairs);
        }
      }
    }
  }

  private detachUnprimedReboco(
    group: THREE.Group,
    centerPos: THREE.Vector3,
    quat: THREE.Quaternion,
    W: number,
    H: number,
    D: number,
  ) {
    // Hide the attached reboco overlay meshes on the wall piece
    const hiddenOffsets: THREE.Vector3[] = [];
    group.traverse((child) => {
      if (child instanceof THREE.Mesh && child.userData.isRebocoMesh) {
        child.visible = false;
        hiddenOffsets.push(child.position.clone());
      }
    });

    if (hiddenOffsets.length === 0) return;

    const slabW = Math.max(0.16, W * 0.92);
    const slabH = Math.max(0.14, H * 0.88);
    const slabT = 0.016;
    const offsets = hiddenOffsets.slice(0, 2);

    for (const localOff of offsets) {
      const worldOff = localOff.clone().applyQuaternion(quat);
      const pushDir = localOff.z >= 0 ? 1 : -1;
      const worldPos = centerPos.clone().add(worldOff);

      const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
        .setTranslation(worldPos.x, worldPos.y, worldPos.z)
        .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w })
        .setLinvel(
          (Math.random() - 0.5) * 0.35,
          -0.25,
          pushDir * 0.65 * Math.cos(0),
        );

      const body = this.world.createRigidBody(bodyDesc);
      const col = RAPIER.ColliderDesc.cuboid(slabW / 2, slabH / 2, slabT / 2)
        .setDensity(1750)
        .setFriction(0.55)
        .setRestitution(0.05);
      this.world.createCollider(col, body);

      // Push outward along wall normal in world space
      const worldNormal = new THREE.Vector3(0, 0, pushDir).applyQuaternion(quat);
      body.applyImpulse(
        { x: worldNormal.x * 1.4, y: 0.2, z: worldNormal.z * 1.4 },
        true,
      );

      const slabGeo = new THREE.BoxGeometry(slabW, slabH, slabT);
      const mesh = new THREE.Mesh(slabGeo, this.mats.rebocoDamaged);
      mesh.position.copy(worldPos);
      mesh.quaternion.copy(quat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);

      this.projectiles.push({ mesh, body, life: 30, disposeGeo: true });
    }
  }

  public launchImpactSphere(origin: THREE.Vector3, direction: THREE.Vector3) {
    const start = origin.clone().addScaledVector(direction, 1.3);
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setLinvel(direction.x * 24, direction.y * 24 + 2.0, direction.z * 24)
      .setCcdEnabled(true)
      .setLinearDamping(0.02);

    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.ball(0.34)
      .setDensity(2100)
      .setFriction(0.6)
      .setRestitution(0.24);
    this.world.createCollider(colDesc, body);

    const mesh = new THREE.Mesh(this.projectileGeo, this.projectileMat);
    mesh.position.copy(start);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    this.projectiles.push({ mesh, body, life: 14 });
    audioSynth.playCannonLaunch();
  }

  public dropTestLoad(targetPoint: THREE.Vector3) {
    const start = new THREE.Vector3(targetPoint.x, targetPoint.y + 1.8, targetPoint.z);
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(start.x, start.y, start.z)
      .setCcdEnabled(true)
      .setLinearDamping(0.04);

    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(0.325, 0.225, 0.325)
      .setDensity(2630)
      .setFriction(0.85)
      .setRestitution(0.04);
    this.world.createCollider(colDesc, body);

    const mesh = new THREE.Mesh(this.loadBlockGeo, this.mats.concreteDark);
    mesh.position.copy(start);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.scene.add(mesh);

    this.projectiles.push({ mesh, body, life: 20 });
    audioSynth.playPlaceHeavy();
  }

  private spawnBurst(pos: THREE.Vector3, isGlass: boolean) {
    const count = isGlass ? 20 : 14;
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = pos.x + (Math.random() - 0.5) * 0.35;
      positions[i * 3 + 1] = pos.y + (Math.random() - 0.5) * 0.35;
      positions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.35;
      velocities[i * 3] = (Math.random() - 0.5) * (isGlass ? 5 : 2.8);
      velocities[i * 3 + 1] = Math.random() * (isGlass ? 4 : 2.2);
      velocities[i * 3 + 2] = (Math.random() - 0.5) * (isGlass ? 5 : 2.8);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: isGlass ? 0xdff5ff : 0xb8a692,
      size: isGlass ? 0.07 : 0.14,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    this.scene.add(points);
    this.bursts.push({ points, velocities, age: 0, maxAge: isGlass ? 0.85 : 0.65 });
  }

  public step(
    dt: number,
    windLevel: WindLevel,
  ): { unstableCount: number; brokenGlassCount: number } {
    this.elapsed += dt;
    this.accumulator += Math.min(dt, 0.05);
    const fixedDt = 1 / 60;
    let substeps = 0;

    const baseWindN = WIND_LABELS[windLevel]?.forceN ?? 0;

    while (this.accumulator >= fixedDt && substeps < 4) {
      if (baseWindN > 0) {
        const gust = 1 + 0.35 * Math.sin(this.elapsed * 2.8) + 0.18 * Math.cos(this.elapsed * 6.3);
        const dirX = 0.92;
        const dirZ = 0.39;
        for (const entry of this.entries) {
          if (entry.body.isFixed() || entry.windArea <= 0) continue;
          entry.body.wakeUp();
          const areaFactor = entry.windArea / 1.5;
          const f = baseWindN * gust * areaFactor;
          entry.body.applyImpulse({ x: f * dirX * fixedDt, y: 0, z: f * dirZ * fixedDt }, true);
        }
      }

      this.world.step();
      this.accumulator -= fixedDt;
      substeps++;
    }

    let unstableCount = 0;
    let brokenGlassCount = 0;
    const brokenJoints = new Set<RAPIER.ImpulseJoint>();

    for (const entry of this.entries) {
      const t = entry.body.translation();
      const r = entry.body.rotation();
      entry.group.position.set(t.x, t.y, t.z);
      entry.group.quaternion.set(r.x, r.y, r.z, r.w);

      if (!entry.body.isFixed()) {
        const lv = entry.body.linvel();
        const dv = Math.hypot(
          lv.x - entry.prevLinVel.x,
          lv.y - entry.prevLinVel.y,
          lv.z - entry.prevLinVel.z,
        );
        entry.prevLinVel.set(lv.x, lv.y, lv.z);

        if (entry.joints.length > 0 && dv > 2.6) {
          for (let j = entry.joints.length - 1; j >= 0; j--) {
            const jInfo = entry.joints[j];
            if (dv >= jInfo.breakDv) {
              brokenJoints.add(jInfo.joint);
              entry.joints.splice(j, 1);
            }
          }
        }

        if (dv > 2.2) {
          audioSynth.playImpact(Math.min(1, dv / 9));
          _vec3.set(t.x, t.y, t.z);
          this.spawnBurst(_vec3, false);

          if (entry.glassMeshes.length > 0 && !entry.glassBroken && dv > 2.6) {
            entry.glassBroken = true;
            audioSynth.playGlassShatter();
            this.spawnBurst(_vec3, true);
            for (const gm of entry.glassMeshes) {
              gm.material = this.mats.glassBroken;
            }
          }
        }

        const speed = Math.hypot(lv.x, lv.y, lv.z);
        const disp = Math.hypot(
          t.x - entry.initialPos.x,
          t.y - entry.initialPos.y,
          t.z - entry.initialPos.z,
        );
        const dot = Math.abs(
          r.x * entry.initialQuat.x +
            r.y * entry.initialQuat.y +
            r.z * entry.initialQuat.z +
            r.w * entry.initialQuat.w,
        );
        const angleRad = 2 * Math.acos(Math.min(1, dot));

        if (speed > 0.3 || disp > 0.12 || angleRad > 0.12) {
          unstableCount++;
        }
      }

      if (entry.glassBroken) brokenGlassCount++;
    }

    for (const joint of brokenJoints) {
      try {
        this.world.removeImpulseJoint(joint, true);
      } catch {
        // Already removed via paired body
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const pt = p.body.translation();
      const pr = p.body.rotation();
      p.mesh.position.set(pt.x, pt.y, pt.z);
      p.mesh.quaternion.set(pr.x, pr.y, pr.z, pr.w);
      if (p.life <= 0 || pt.y < -12) {
        this.scene.remove(p.mesh);
        if (p.disposeGeo) p.mesh.geometry.dispose();
        this.world.removeRigidBody(p.body);
        this.projectiles.splice(i, 1);
      }
    }

    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.age += dt;
      const posAttr = b.points.geometry.attributes.position as THREE.BufferAttribute;
      const arr = posAttr.array as Float32Array;
      for (let j = 0; j < arr.length; j += 3) {
        b.velocities[j + 1] -= 9.8 * dt;
        arr[j] += b.velocities[j] * dt;
        arr[j + 1] += b.velocities[j + 1] * dt;
        arr[j + 2] += b.velocities[j + 2] * dt;
      }
      posAttr.needsUpdate = true;
      (b.points.material as THREE.PointsMaterial).opacity = Math.max(
        0,
        0.85 * (1 - b.age / b.maxAge),
      );
      if (b.age >= b.maxAge) {
        this.scene.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
        this.bursts.splice(i, 1);
      }
    }

    return { unstableCount, brokenGlassCount };
  }

  public removePieceBody(id: string) {
    const entry = this.entryById.get(id);
    if (!entry) return;

    const toRemove = new Set(entry.joints.map((j) => j.joint));
    for (const joint of toRemove) {
      try {
        this.world.removeImpulseJoint(joint, true);
      } catch {
        // Joint may already be removed
      }
    }
    for (const other of this.entries) {
      if (other.piece.id === id) continue;
      other.joints = other.joints.filter((j) => !toRemove.has(j.joint));
    }

    try {
      this.world.removeRigidBody(entry.body);
    } catch {
      // Body already removed
    }

    this.entryById.delete(id);
    this.entries = this.entries.filter((e) => e.piece.id !== id);
  }

  public dispose() {
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
      if (p.disposeGeo) p.mesh.geometry.dispose();
    }
    this.projectiles = [];
    for (const b of this.bursts) {
      this.scene.remove(b.points);
      b.points.geometry.dispose();
      (b.points.material as THREE.Material).dispose();
    }
    this.bursts = [];
    this.projectileGeo.dispose();
    this.projectileMat.dispose();
    this.loadBlockGeo.dispose();
    this.world.free();
  }
}
