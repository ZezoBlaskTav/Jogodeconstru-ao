import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  getFormworkConcreteLiters,
  getPieceBaseDimensions,
  getPieceCostBrl,
  getRequiredBracesCount,
  getRotatedDimensions,
  MAX_EXCAVATION_DEPTH,
  PIECE_CATALOG,
} from '../data/catalog';
import { getFootprintTerrainStats, getTerrainHeightAt } from '../data/sampleProject';
import { audioSynth } from '../engine/audioSynth';
import { buildGabaritoGroup, disposeGabaritoGroup } from '../engine/gabaritoRenderer';
import {
  ensureRapierInit,
  getEffectivePieceMassKg,
  PhysicsSimController,
} from '../engine/physicsWorld';
import { buildPieceGroup, renderNailsOnGroup } from '../engine/pieceModels';
import { createMaterialLibrary, MaterialLibrary } from '../engine/proceduralTextures';
import {
  applyExcavationBrush,
  applyPrepareBedBrush,
  buildSiteEnvironment,
  ExcavatableTerrainMesh,
  inspectExcavationAt,
} from '../engine/siteEnvironment';
import {
  computeSmartSnap,
  computeUnbondedBrickIds,
  findNeighborPieceIds,
} from '../engine/snapping';
import {
  ActiveTool,
  AppMode,
  BlueprintPlan,
  FormworkPieceType,
  MeasurementRecord,
  PieceType,
  PlacedPiece,
  PricingConfig,
  ProjectMetrics,
  SimTool,
  SiteSelection,
  TerrainState,
  WindLevel,
} from '../types/construction';

interface ConstructionViewportProps {
  terrain: TerrainState;
  pieces: PlacedPiece[];
  blueprint: BlueprintPlan | null;
  gabaritoVisible: boolean;
  mode: AppMode;
  activeTool: ActiveTool;
  selectedType: PieceType;
  rotationQuarter: 0 | 1 | 2 | 3;
  smartSnap: boolean;
  simTool: SimTool;
  windLevel: WindLevel;
  isMixing: boolean;
  formworkSizes: Record<FormworkPieceType, [number, number, number]>;
  screedSize: [number, number, number];
  selectedFormworkId: string | null;
  selection: SiteSelection | null;
  pricing: PricingConfig;
  measurements: MeasurementRecord[];
  onTerrainChange: (nextTerrain: TerrainState) => void;
  onAddPiece: (piece: PlacedPiece) => void;
  onRemovePiece: (id: string) => void;
  onNailPiece: (
    id: string,
    localNailPos: [number, number, number],
    neighborIds: string[],
  ) => void;
  onBraceFormwork: (id: string) => void;
  onPourConcrete: (id: string) => void;
  onStripFormwork: (id: string) => void;
  onApplyChapisco: (id: string) => void;
  onApplyReboco: (id: string) => void;
  onLevelScreed: (id: string) => void;
  onAddMeasurement: (record: MeasurementRecord) => void;
  onSelectFormwork: (id: string | null) => void;
  onSelectSiteObject: (sel: SiteSelection | null) => void;
  onMetricsChange: (metrics: ProjectMetrics) => void;
  onGhostHintChange: (hint: string | null) => void;
}

const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _hitPoint = new THREE.Vector3();
const _hitNormal = new THREE.Vector3();
const _localPos = new THREE.Vector3();

function computeBuildMetrics(
  pieces: PlacedPiece[],
  unstableCount = 0,
  brokenGlassCount = 0,
): ProjectMetrics {
  let totalMassKg = 0;
  let totalCostBrl = 0;
  let unnailedWoodCount = 0;
  let uncuredConcreteCount = 0;
  let detachedRebocoCount = 0;

  for (const pc of pieces) {
    const it = PIECE_CATALOG[pc.type];
    totalMassKg += getEffectivePieceMassKg(pc);
    totalCostBrl += getPieceCostBrl(pc);
    if (it.isWood && (!pc.nailedToIds || pc.nailedToIds.length === 0)) {
      unnailedWoodCount++;
    }
    if ((it.isFormwork || it.isScreed) && pc.concrete?.filled && pc.concrete.curePercent < 65) {
      uncuredConcreteCount++;
    }
    if (pc.coating?.hasReboco && pc.coating?.rebocoDetached) {
      detachedRebocoCount++;
    }
  }

  const unbondedBrickCount = computeUnbondedBrickIds(pieces).size;

  return {
    totalMassKg,
    totalCostBrl,
    pieceCount: pieces.length,
    unnailedWoodCount,
    unbondedBrickCount,
    uncuredConcreteCount,
    detachedRebocoCount,
    unstableCount,
    brokenGlassCount,
  };
}

function createDistanceLabelSprite(
  text: string,
  maxAnisotropy: number,
): { sprite: THREE.Sprite; texture: THREE.CanvasTexture; material: THREE.SpriteMaterial } {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 4;

  const r = 16;
  ctx.beginPath();
  ctx.roundRect(6, 6, canvas.width - 12, canvas.height - 12, r);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold 34px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 2);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;

  const material = new THREE.SpriteMaterial({
    map: texture,
    depthTest: false,
    depthWrite: false,
  });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(1.05, 0.315, 1);
  sprite.renderOrder = 10;
  return { sprite, texture, material };
}

export const ConstructionViewport: React.FC<ConstructionViewportProps> = ({
  terrain,
  pieces,
  blueprint,
  gabaritoVisible,
  mode,
  activeTool,
  selectedType,
  rotationQuarter,
  smartSnap,
  simTool,
  windLevel,
  isMixing,
  formworkSizes,
  screedSize,
  selectedFormworkId,
  selection,
  pricing,
  measurements,
  onTerrainChange,
  onAddPiece,
  onRemovePiece,
  onNailPiece,
  onBraceFormwork,
  onPourConcrete,
  onStripFormwork,
  onApplyChapisco,
  onApplyReboco,
  onLevelScreed,
  onAddMeasurement,
  onSelectSiteObject,
  onMetricsChange,
  onGhostHintChange,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);

  const propsRef = useRef({
    terrain,
    pieces,
    blueprint,
    gabaritoVisible,
    mode,
    activeTool,
    selectedType,
    rotationQuarter,
    smartSnap,
    simTool,
    windLevel,
    isMixing,
    formworkSizes,
    screedSize,
    selectedFormworkId,
    selection,
    pricing,
    measurements,
    onTerrainChange,
    onAddPiece,
    onRemovePiece,
    onNailPiece,
    onBraceFormwork,
    onPourConcrete,
    onStripFormwork,
    onApplyChapisco,
    onApplyReboco,
    onLevelScreed,
    onAddMeasurement,
    onSelectSiteObject,
    onMetricsChange,
    onGhostHintChange,
  });
  propsRef.current = {
    terrain,
    pieces,
    blueprint,
    gabaritoVisible,
    mode,
    activeTool,
    selectedType,
    rotationQuarter,
    smartSnap,
    simTool,
    windLevel,
    isMixing,
    formworkSizes,
    screedSize,
    selectedFormworkId,
    selection,
    pricing,
    measurements,
    onTerrainChange,
    onAddPiece,
    onRemovePiece,
    onNailPiece,
    onBraceFormwork,
    onPourConcrete,
    onStripFormwork,
    onApplyChapisco,
    onApplyReboco,
    onLevelScreed,
    onAddMeasurement,
    onSelectSiteObject,
    onMetricsChange,
    onGhostHintChange,
  };

  const engineRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    mats: MaterialLibrary;
    terrainMeshObj: ExcavatableTerrainMesh;
    mixerDrumGroup: THREE.Group;
    pieceMeshes: Map<string, { group: THREE.Group; glassMeshes: THREE.Mesh[]; piece: PlacedPiece }>;
    gabaritoGroup: THREE.Group | null;
    ghostGroup: THREE.Group | null;
    ghostValid: boolean;
    ghostPos: [number, number, number];
    ghostConfigKey: string;
    digRing: THREE.Mesh;
    highlightBox: THREE.LineSegments;
    selectedFormworkBox: THREE.LineSegments;
    selectedObjectBox: THREE.LineSegments;
    selectedMeasureLine: THREE.Line;
    selectedMeasurePinA: THREE.Mesh;
    selectedMeasurePinB: THREE.Mesh;
    hoveredPieceId: string | null;
    hoveredPick: SiteSelection | null;
    hammerGroup: THREE.Group;
    hammerAnimTimer: number;
    measureStart: THREE.Vector3 | null;
    measureCursorPin: THREE.Mesh;
    measureStartPin: THREE.Mesh;
    measurePreviewLine: THREE.Line;
    measureSavedGroup: THREE.Group;
    simController: PhysicsSimController | null;
    spawnSoilParticles: (pos: THREE.Vector3, mode: 'soil' | 'sparks' | 'gravel') => void;
    rebuildPieces: (list: PlacedPiece[]) => void;
    rebuildGhost: () => void;
    rebuildMeasurements: (list: MeasurementRecord[]) => void;
    rebuildGabarito: (bp: BlueprintPlan | null, visible: boolean, tState: TerrainState) => void;
  } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xdce6ef, 0.01);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    scene.environment = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.1,
      240,
    );
    camera.position.set(7.8, 5.9, 9.4);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.target.set(-1.3, 1.0, 0.15);
    controls.minDistance = 2.6;
    controls.maxDistance = 38;
    controls.maxPolarAngle = Math.PI / 2 - 0.03;
    controls.update();

    const sun = new THREE.DirectionalLight(0xfff2dc, 2.55);
    sun.position.set(18, 25, 14);
    sun.castShadow = !isSoftwareGl;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 2;
    sun.shadow.camera.far = 65;
    sun.shadow.camera.left = -15;
    sun.shadow.camera.right = 15;
    sun.shadow.camera.top = 15;
    sun.shadow.camera.bottom = -15;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.025;
    scene.add(sun);

    const hemi = new THREE.HemisphereLight(0xa3d2f5, 0x625444, 0.72);
    scene.add(hemi);

    const rim = new THREE.DirectionalLight(0xd0e4fa, 0.42);
    rim.position.set(-14, 10, -16);
    scene.add(rim);

    const mats = createMaterialLibrary(renderer, isSoftwareGl);
    const siteEnv = buildSiteEnvironment(scene, mats, propsRef.current.terrain, isSoftwareGl);

    const ghostValidMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const ghostInvalidMat = new THREE.MeshBasicMaterial({
      color: 0xef4444,
      transparent: true,
      opacity: 0.38,
      depthWrite: false,
    });
    const ghostWireValid = new THREE.LineBasicMaterial({ color: 0x34d399 });
    const ghostWireInvalid = new THREE.LineBasicMaterial({ color: 0xf87171 });

    const digRingGeo = new THREE.RingGeometry(0.56, 0.72, 32);
    digRingGeo.rotateX(-Math.PI / 2);
    const digRingMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
    });
    const digRing = new THREE.Mesh(digRingGeo, digRingMat);
    digRing.visible = false;
    scene.add(digRing);

    const hlBoxGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
    const hlMat = new THREE.LineBasicMaterial({ color: 0xf87171 });
    const highlightBox = new THREE.LineSegments(hlBoxGeo, hlMat);
    highlightBox.visible = false;
    scene.add(highlightBox);

    const selBoxMat = new THREE.LineBasicMaterial({ color: 0x38bdf8 });
    const selectedFormworkBox = new THREE.LineSegments(hlBoxGeo, selBoxMat);
    selectedFormworkBox.visible = false;
    scene.add(selectedFormworkBox);

    const selObjMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      depthTest: false,
      transparent: true,
      opacity: 0.95,
    });
    const selectedObjectBox = new THREE.LineSegments(hlBoxGeo, selObjMat);
    selectedObjectBox.visible = false;
    selectedObjectBox.renderOrder = 7;
    scene.add(selectedObjectBox);

    // 3D Tape Measure (Trena) visual primitives
    const pinGeo = new THREE.SphereGeometry(0.052, 12, 10);
    const selPinGeo = new THREE.SphereGeometry(0.072, 12, 10);
    const cursorPinMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
    const startPinMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const selMeasurePinMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee, depthTest: false });
    const measureCursorPin = new THREE.Mesh(pinGeo, cursorPinMat);
    measureCursorPin.visible = false;
    const measureStartPin = new THREE.Mesh(pinGeo, startPinMat);
    measureStartPin.visible = false;
    const selectedMeasurePinA = new THREE.Mesh(selPinGeo, selMeasurePinMat);
    selectedMeasurePinA.visible = false;
    selectedMeasurePinA.renderOrder = 12;
    const selectedMeasurePinB = new THREE.Mesh(selPinGeo, selMeasurePinMat);
    selectedMeasurePinB.visible = false;
    selectedMeasurePinB.renderOrder = 12;
    scene.add(measureCursorPin, measureStartPin, selectedMeasurePinA, selectedMeasurePinB);

    const previewLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const previewLineMat = new THREE.LineBasicMaterial({
      color: 0xfbbf24,
      depthTest: false,
    });
    const measurePreviewLine = new THREE.Line(previewLineGeo, previewLineMat);
    measurePreviewLine.visible = false;
    measurePreviewLine.renderOrder = 9;
    scene.add(measurePreviewLine);

    const selMeasureLineGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(),
      new THREE.Vector3(),
    ]);
    const selMeasureLineMat = new THREE.LineBasicMaterial({
      color: 0x22d3ee,
      depthTest: false,
    });
    const selectedMeasureLine = new THREE.Line(selMeasureLineGeo, selMeasureLineMat);
    selectedMeasureLine.visible = false;
    selectedMeasureLine.renderOrder = 11;
    scene.add(selectedMeasureLine);

    const measureSavedGroup = new THREE.Group();
    scene.add(measureSavedGroup);

    const hammerGroup = new THREE.Group();
    const hHandle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.32, 8), mats.woodDark);
    hHandle.position.set(0, 0.16, 0);
    const hHead = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.045, 0.042), mats.steel);
    hHead.position.set(0.02, 0.31, 0);
    hammerGroup.add(hHandle, hHead);
    hammerGroup.visible = false;
    scene.add(hammerGroup);

    interface LocalBurst {
      points: THREE.Points;
      velocities: Float32Array;
      age: number;
      maxAge: number;
    }
    const localBursts: LocalBurst[] = [];

    const spawnSoilParticles = (pos: THREE.Vector3, particleMode: 'soil' | 'sparks' | 'gravel') => {
      const isSparks = particleMode === 'sparks';
      const count = isSparks ? 14 : 18;
      const positions = new Float32Array(count * 3);
      const velocities = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = pos.x + (Math.random() - 0.5) * 0.25;
        positions[i * 3 + 1] = pos.y + 0.05;
        positions[i * 3 + 2] = pos.z + (Math.random() - 0.5) * 0.25;
        velocities[i * 3] = (Math.random() - 0.5) * (isSparks ? 3.5 : 2.6);
        velocities[i * 3 + 1] = 1.4 + Math.random() * (isSparks ? 2.8 : 2.4);
        velocities[i * 3 + 2] = (Math.random() - 0.5) * (isSparks ? 3.5 : 2.6);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const mat = new THREE.PointsMaterial({
        color: isSparks ? 0xfbbf24 : particleMode === 'gravel' ? 0x9ca3af : 0x5c422c,
        size: isSparks ? 0.045 : 0.085,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      });
      const points = new THREE.Points(geo, mat);
      scene.add(points);
      localBursts.push({ points, velocities, age: 0, maxAge: isSparks ? 0.45 : 0.65 });
    };

    const windCount = 56;
    const windPosArr = new Float32Array(windCount * 6);
    const windSeeds: Array<{ x: number; y: number; z: number; len: number; spd: number }> = [];
    for (let i = 0; i < windCount; i++) {
      windSeeds.push({
        x: (Math.random() - 0.5) * 18,
        y: 0.4 + Math.random() * 6,
        z: (Math.random() - 0.5) * 18,
        len: 0.9 + Math.random() * 1.4,
        spd: 0.85 + Math.random() * 0.4,
      });
    }
    const windGeo = new THREE.BufferGeometry();
    windGeo.setAttribute('position', new THREE.BufferAttribute(windPosArr, 3));
    const windMat = new THREE.LineBasicMaterial({
      color: 0xe2f1ff,
      transparent: true,
      opacity: 0.4,
    });
    const windLines = new THREE.LineSegments(windGeo, windMat);
    windLines.visible = false;
    windLines.frustumCulled = false;
    scene.add(windLines);

    const pieceMeshes = new Map<
      string,
      { group: THREE.Group; glassMeshes: THREE.Mesh[]; piece: PlacedPiece }
    >();

    const disposeGroup = (grp: THREE.Group) => {
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Line) {
          obj.geometry.dispose();
        } else if (obj instanceof THREE.Sprite) {
          obj.material.map?.dispose();
          obj.material.dispose();
        }
      });
    };

    const rebuildPieces = (list: PlacedPiece[]) => {
      for (const entry of pieceMeshes.values()) {
        scene.remove(entry.group);
        disposeGroup(entry.group);
      }
      pieceMeshes.clear();

      for (const piece of list) {
        const { group, glassMeshes } = buildPieceGroup(piece, mats);
        const [, H] = getPieceBaseDimensions(piece);
        group.position.set(piece.position[0], piece.position[1] + H / 2, piece.position[2]);
        group.rotation.y = (piece.rotationQuarter * Math.PI) / 2;
        group.userData.pieceId = piece.id;
        group.traverse((child) => {
          child.userData.pieceId = piece.id;
        });
        scene.add(group);
        pieceMeshes.set(piece.id, { group, glassMeshes, piece });
      }
    };

    const rebuildGhost = () => {
      const eng = engineRef.current;
      if (!eng) return;
      const p = propsRef.current;
      const key = p.selectedType;
      const customDims = PIECE_CATALOG[key].isFormwork
        ? p.formworkSizes[key as FormworkPieceType]
        : key === 'floor_screed'
          ? p.screedSize
          : undefined;
      const configKey = `${key}:${customDims ? customDims.join(',') : ''}`;
      if (eng.ghostConfigKey === configKey && eng.ghostGroup) return;

      if (eng.ghostGroup) {
        scene.remove(eng.ghostGroup);
        disposeGroup(eng.ghostGroup);
      }

      const { group } = buildPieceGroup({ type: key, customDimensions: customDims }, mats);
      group.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.castShadow = false;
          child.receiveShadow = false;
          child.material = ghostValidMat;
          const edges = new THREE.EdgesGeometry(child.geometry, 25);
          const line = new THREE.LineSegments(edges, ghostWireValid);
          child.add(line);
        }
      });
      group.visible = false;
      scene.add(group);
      eng.ghostGroup = group;
      eng.ghostConfigKey = configKey;
    };

    const rebuildGabarito = (
      bp: BlueprintPlan | null,
      visible: boolean,
      tState: TerrainState,
    ) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (eng.gabaritoGroup) {
        scene.remove(eng.gabaritoGroup);
        disposeGabaritoGroup(eng.gabaritoGroup);
        eng.gabaritoGroup = null;
      }
      if (!visible || !bp) return;
      const gGroup = buildGabaritoGroup(bp, tState, mats);
      scene.add(gGroup);
      eng.gabaritoGroup = gGroup;
    };

    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const rebuildMeasurements = (list: MeasurementRecord[]) => {
      while (measureSavedGroup.children.length > 0) {
        const c = measureSavedGroup.children[0];
        measureSavedGroup.remove(c);
        if (c instanceof THREE.Group) disposeGroup(c);
      }

      const savedLineMat = new THREE.LineBasicMaterial({ color: 0xf59e0b, depthTest: false });
      const savedPinMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });

      for (const m of list) {
        const mGroup = new THREE.Group();
        mGroup.userData.measurementId = m.id;
        const pStart = new THREE.Vector3(m.start[0], m.start[1] + 0.018, m.start[2]);
        const pEnd = new THREE.Vector3(m.end[0], m.end[1] + 0.018, m.end[2]);

        const pinA = new THREE.Mesh(pinGeo.clone(), savedPinMat);
        pinA.position.copy(pStart);
        pinA.userData.measurementId = m.id;
        const pinB = new THREE.Mesh(pinGeo.clone(), savedPinMat);
        pinB.position.copy(pEnd);
        pinB.userData.measurementId = m.id;

        const lineGeo = new THREE.BufferGeometry().setFromPoints([pStart, pEnd]);
        const line = new THREE.Line(lineGeo, savedLineMat);
        line.renderOrder = 8;
        line.userData.measurementId = m.id;

        const mid = pStart.clone().add(pEnd).multiplyScalar(0.5);
        mid.y += 0.24;
        const { sprite } = createDistanceLabelSprite(
          `${m.distanceM.toFixed(2).replace('.', ',')} m`,
          maxAnisotropy,
        );
        sprite.position.copy(mid);
        sprite.userData.measurementId = m.id;

        mGroup.add(pinA, pinB, line, sprite);
        measureSavedGroup.add(mGroup);
      }
    };

    engineRef.current = {
      scene,
      renderer,
      mats,
      terrainMeshObj: siteEnv.terrainMeshObj,
      mixerDrumGroup: siteEnv.mixerDrumGroup,
      pieceMeshes,
      gabaritoGroup: null,
      ghostGroup: null,
      ghostValid: false,
      ghostPos: [0, 0, 0],
      ghostConfigKey: '',
      digRing,
      highlightBox,
      selectedFormworkBox,
      selectedObjectBox,
      selectedMeasureLine,
      selectedMeasurePinA,
      selectedMeasurePinB,
      hoveredPieceId: null,
      hoveredPick: null,
      hammerGroup,
      hammerAnimTimer: 0,
      measureStart: null,
      measureCursorPin,
      measureStartPin,
      measurePreviewLine,
      measureSavedGroup,
      simController: null,
      spawnSoilParticles,
      rebuildPieces,
      rebuildGhost,
      rebuildMeasurements,
      rebuildGabarito,
    };

    rebuildPieces(propsRef.current.pieces);
    rebuildGhost();
    rebuildMeasurements(propsRef.current.measurements);
    rebuildGabarito(propsRef.current.blueprint, propsRef.current.gabaritoVisible, propsRef.current.terrain);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const raycaster = new THREE.Raycaster();
    raycaster.params.Line.threshold = 0.16;
    const pointerNdc = new THREE.Vector2();
    let lastRaycastMs = 0;
    let lastDigStepMs = 0;
    let isTerrainDragging = false;
    const heldKeys = new Set<string>();
    let pointerDownPos: { x: number; y: number; button: number } | null = null;

    const updateGhostColor = (valid: boolean) => {
      const eng = engineRef.current;
      if (!eng || !eng.ghostGroup) return;
      eng.ghostGroup.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.material = valid ? ghostValidMat : ghostInvalidMat;
        } else if (child instanceof THREE.LineSegments) {
          child.material = valid ? ghostWireValid : ghostWireInvalid;
        }
      });
    };

    const setNDC = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
    };

    const isTerrainTool = (t: ActiveTool) =>
      t === 'dig_trench' || t === 'prepare_bed' || t === 'backfill';

    const applyTerrainBrushAt = (clientX: number, clientY: number, tool: ActiveTool) => {
      const eng = engineRef.current;
      if (!eng) return;
      const p = propsRef.current;
      setNDC(clientX, clientY);
      const hits = raycaster.intersectObject(eng.terrainMeshObj.mesh, false);
      if (hits.length === 0) return;
      const pt = hits[0].point;

      if (tool === 'prepare_bed') {
        const nextTerrain = applyPrepareBedBrush(p.terrain, pt.x, pt.z, 0.72);
        eng.terrainMeshObj.updateFromState(nextTerrain);
        p.onTerrainChange(nextTerrain);
        audioSynth.playPrepareBed();
        eng.spawnSoilParticles(pt, 'gravel');
        const depth = getTerrainHeightAt(nextTerrain, pt.x, pt.z);
        p.onGhostHintChange(
          `Lastro de brita regularizado na cota ${depth.toFixed(2)} m — pronto para receber fundação`,
        );
        return;
      }

      const delta = tool === 'dig_trench' ? -0.15 : 0.15;
      const { terrain: nextTerrain, hitLimit } = applyExcavationBrush(
        p.terrain,
        pt.x,
        pt.z,
        delta,
        0.74,
      );
      eng.terrainMeshObj.updateFromState(nextTerrain);
      p.onTerrainChange(nextTerrain);
      audioSynth.playDigDirt();
      eng.spawnSoilParticles(pt, 'soil');
      const depth = getTerrainHeightAt(nextTerrain, pt.x, pt.z);

      if (hitLimit && tool === 'dig_trench') {
        p.onGhostHintChange(
          `Limite máximo de escavação atingido (${MAX_EXCAVATION_DEPTH.toFixed(2)} m) — regularize com Lastro de Brita`,
        );
      } else {
        p.onGhostHintChange(
          tool === 'dig_trench'
            ? `Escavando solo — cota atual: ${depth.toFixed(2)} m (máx. ${MAX_EXCAVATION_DEPTH.toFixed(2)} m)`
            : `Aterrando solo — cota atual: ${depth.toFixed(2)} m`,
        );
      }
    };

    const runBuildRaycast = (clientX: number, clientY: number) => {
      const eng = engineRef.current;
      if (!eng) return;
      const p = propsRef.current;
      if (p.mode !== 'build') {
        if (eng.ghostGroup) eng.ghostGroup.visible = false;
        eng.digRing.visible = false;
        eng.highlightBox.visible = false;
        eng.measureCursorPin.visible = false;
        eng.measurePreviewLine.visible = false;
        return;
      }

      setNDC(clientX, clientY);
      const pieceGroups = Array.from(eng.pieceMeshes.values()).map((e) => e.group);

      // Tape measure (Trena) tool
      if (p.activeTool === 'measure') {
        if (eng.ghostGroup) eng.ghostGroup.visible = false;
        eng.digRing.visible = false;
        eng.highlightBox.visible = false;

        const hits = raycaster.intersectObjects([eng.terrainMeshObj.mesh, ...pieceGroups], true);
        if (hits.length > 0) {
          const pt = hits[0].point;
          eng.measureCursorPin.position.set(pt.x, pt.y + 0.02, pt.z);
          eng.measureCursorPin.visible = true;

          if (eng.measureStart) {
            const posAttr = eng.measurePreviewLine.geometry.attributes
              .position as THREE.BufferAttribute;
            posAttr.setXYZ(0, eng.measureStart.x, eng.measureStart.y + 0.02, eng.measureStart.z);
            posAttr.setXYZ(1, pt.x, pt.y + 0.02, pt.z);
            posAttr.needsUpdate = true;
            eng.measurePreviewLine.visible = true;

            const dist = eng.measureStart.distanceTo(pt);
            const horiz = Math.hypot(pt.x - eng.measureStart.x, pt.z - eng.measureStart.z);
            const dy = pt.y - eng.measureStart.y;
            p.onGhostHintChange(
              `Trena: ${dist.toFixed(2)} m (Horiz: ${horiz.toFixed(2)} m · ΔY: ${dy >= 0 ? '+' : ''}${dy.toFixed(2)} m) — clique para finalizar`,
            );
          } else {
            eng.measurePreviewLine.visible = false;
            p.onGhostHintChange(
              `Trena: clique no 1º ponto (cota ${pt.y.toFixed(2)} m) para medir distância`,
            );
          }
        } else {
          eng.measureCursorPin.visible = false;
          eng.measurePreviewLine.visible = false;
          p.onGhostHintChange(null);
        }
        return;
      }

      eng.measureCursorPin.visible = false;
      eng.measurePreviewLine.visible = false;

      // Select / Inspect tool
      if (p.activeTool === 'select') {
        if (eng.ghostGroup) eng.ghostGroup.visible = false;
        const hits = raycaster.intersectObjects(
          [...measureSavedGroup.children, ...pieceGroups, eng.terrainMeshObj.mesh],
          true,
        );

        if (hits.length > 0) {
          const hit = hits[0];
          const measureId = hit.object.userData.measurementId as string | undefined;
          const pieceId = hit.object.userData.pieceId as string | undefined;

          if (measureId) {
            const rec = p.measurements.find((m) => m.id === measureId);
            eng.hoveredPick = { kind: 'measurement', id: measureId };
            eng.hoveredPieceId = null;
            eng.digRing.visible = false;
            eng.highlightBox.visible = false;
            p.onGhostHintChange(
              rec
                ? `Inspecionar Trena: ${rec.distanceM.toFixed(2)} m (Horiz ${rec.horizontalM.toFixed(2)} m) — clique para selecionar`
                : 'Inspecionar Trena — clique para selecionar',
            );
            return;
          }

          if (pieceId) {
            const entry = eng.pieceMeshes.get(pieceId);
            if (entry) {
              const hitCoating: 'chapisco' | 'reboco' | null = hit.object.userData.isRebocoMesh
                ? 'reboco'
                : hit.object.userData.isChapiscoMesh
                  ? 'chapisco'
                  : null;
              eng.hoveredPick = { kind: 'piece', id: pieceId, hitCoating };
              eng.hoveredPieceId = pieceId;
              eng.digRing.visible = false;

              const [rw, rh, rd] = getRotatedDimensions(
                entry.piece.type,
                entry.piece.rotationQuarter,
                entry.piece.customDimensions,
              );
              (eng.highlightBox.material as THREE.LineBasicMaterial).color.setHex(0x7dd3fc);
              eng.highlightBox.scale.set(rw + 0.05, rh + 0.05, rd + 0.05);
              eng.highlightBox.position.set(
                entry.piece.position[0],
                entry.piece.position[1] + rh / 2,
                entry.piece.position[2],
              );
              eng.highlightBox.visible = true;

              const item = PIECE_CATALOG[entry.piece.type];
              const coatingNote =
                hitCoating === 'reboco'
                  ? ' (camada de Reboco)'
                  : hitCoating === 'chapisco'
                    ? ' (camada de Chapisco)'
                    : '';
              p.onGhostHintChange(
                `Inspecionar: ${item.label}${coatingNote} — clique para ver ficha técnica ou excluir`,
              );
              return;
            }
          }

          if (hit.object === eng.terrainMeshObj.mesh) {
            const exc = inspectExcavationAt(p.terrain, hit.point.x, hit.point.z, p.pricing);
            if (exc) {
              eng.hoveredPick = exc;
              eng.hoveredPieceId = null;
              eng.digRing.visible = false;
              (eng.highlightBox.material as THREE.LineBasicMaterial).color.setHex(0x7dd3fc);
              eng.highlightBox.scale.set(
                exc.widthM,
                Math.max(0.24, exc.minDepthM + 0.08),
                exc.depthSpanM,
              );
              eng.highlightBox.position.set(exc.worldX, -exc.minDepthM / 2 + 0.04, exc.worldZ);
              eng.highlightBox.visible = true;
              p.onGhostHintChange(
                `Inspecionar Vala/Cava: prof. -${exc.minDepthM.toFixed(2)} m · ${exc.volumeM3.toFixed(2)} m³ — clique para selecionar`,
              );
              return;
            }
          }
        }

        eng.hoveredPick = null;
        eng.hoveredPieceId = null;
        eng.highlightBox.visible = false;
        eng.digRing.visible = false;
        p.onGhostHintChange(
          'Selecionar / Inspecionar: clique sobre qualquer peça, vala escavada ou linha da trena',
        );
        return;
      }

      if (isTerrainTool(p.activeTool)) {
        if (eng.ghostGroup) eng.ghostGroup.visible = false;
        eng.highlightBox.visible = false;
        const hits = raycaster.intersectObject(eng.terrainMeshObj.mesh, false);
        if (hits.length > 0) {
          const pt = hits[0].point;
          eng.digRing.position.set(pt.x, pt.y + 0.025, pt.z);
          (eng.digRing.material as THREE.MeshBasicMaterial).color.setHex(
            p.activeTool === 'dig_trench'
              ? 0xf59e0b
              : p.activeTool === 'prepare_bed'
                ? 0x10b981
                : 0x38bdf8,
          );
          eng.digRing.visible = true;
          const depth = getTerrainHeightAt(p.terrain, pt.x, pt.z);
          const stats = getFootprintTerrainStats(p.terrain, pt.x, pt.z, 0.8, 0.8);
          const hasLastro = stats.preparedRatio >= 0.35 ? 'Sim' : 'Não';
          if (p.activeTool === 'dig_trench') {
            if (depth <= MAX_EXCAVATION_DEPTH + 0.02) {
              p.onGhostHintChange(
                `Limite máximo de escavação atingido (${MAX_EXCAVATION_DEPTH.toFixed(2)} m) · Lastro: ${hasLastro}`,
              );
            } else {
              p.onGhostHintChange(
                `Pá: clique/arraste para cavar (Cota: ${depth.toFixed(2)} m / Máx: -1,50 m · Lastro: ${hasLastro})`,
              );
            }
          } else if (p.activeTool === 'prepare_bed') {
            p.onGhostHintChange(
              `Lastro: clique/arraste no fundo da vala para regularizar com brita (Cota: ${depth.toFixed(2)} m · Lastro: ${hasLastro})`,
            );
          } else {
            p.onGhostHintChange(`Aterrar: clique/arraste para fechar vala (Cota: ${depth.toFixed(2)} m)`);
          }
        } else {
          eng.digRing.visible = false;
          p.onGhostHintChange(null);
        }
        return;
      }

      eng.digRing.visible = false;

      if (
        p.activeTool === 'demolish' ||
        p.activeTool === 'nail' ||
        p.activeTool === 'pour_concrete' ||
        p.activeTool === 'strip_formwork' ||
        p.activeTool === 'apply_chapisco' ||
        p.activeTool === 'apply_reboco' ||
        p.activeTool === 'level_screed'
      ) {
        if (eng.ghostGroup) eng.ghostGroup.visible = false;
        const hits = raycaster.intersectObjects(pieceGroups, true);
        if (hits.length > 0) {
          const pieceId = hits[0].object.userData.pieceId as string | undefined;
          const entry = pieceId ? eng.pieceMeshes.get(pieceId) : undefined;
          if (entry) {
            const item = PIECE_CATALOG[entry.piece.type];

            if (p.activeTool === 'nail' && !item.isWood && !item.isFormwork) {
              eng.hoveredPieceId = null;
              eng.highlightBox.visible = false;
              p.onGhostHintChange('Martelo: aponte para uma madeira ou caixaria/fôrma para fixar');
              return;
            }
            if (p.activeTool === 'pour_concrete' && !item.isFormwork && !item.isScreed) {
              eng.hoveredPieceId = null;
              eng.highlightBox.visible = false;
              p.onGhostHintChange(
                'Concretagem: aponte para uma Caixaria (Fundação, Pilar, Viga, Laje) ou Contrapiso',
              );
              return;
            }
            if (p.activeTool === 'strip_formwork' && !item.isFormwork) {
              eng.hoveredPieceId = null;
              eng.highlightBox.visible = false;
              p.onGhostHintChange('Desformar: aponte para uma Caixaria já concretada');
              return;
            }
            if (
              (p.activeTool === 'apply_chapisco' || p.activeTool === 'apply_reboco') &&
              (!item.canCoat || (item.isFormwork && !entry.piece.concrete?.stripped))
            ) {
              eng.hoveredPieceId = null;
              eng.highlightBox.visible = false;
              p.onGhostHintChange(
                item.isFormwork
                  ? 'Revestimento: retire a caixaria (Desformar) antes de chapiscar/rebocar'
                  : 'Revestimento: aponte para uma alvenaria, pilar ou viga de concreto',
              );
              return;
            }
            if (p.activeTool === 'level_screed' && !item.isScreed) {
              eng.hoveredPieceId = null;
              eng.highlightBox.visible = false;
              p.onGhostHintChange('Nivelamento: aponte para uma placa de Contrapiso preenchida');
              return;
            }

            eng.hoveredPieceId = pieceId ?? null;
            const [rw, rh, rd] = getRotatedDimensions(
              entry.piece.type,
              entry.piece.rotationQuarter,
              entry.piece.customDimensions,
            );
            const hlColor =
              p.activeTool === 'demolish'
                ? 0xf87171
                : p.activeTool === 'pour_concrete'
                  ? 0x38bdf8
                  : p.activeTool === 'strip_formwork' || p.activeTool === 'level_screed'
                    ? 0x10b981
                    : p.activeTool === 'apply_reboco' && !entry.piece.coating?.hasChapisco
                      ? 0xf43f5e
                      : p.activeTool === 'apply_reboco'
                        ? 0x34d399
                        : 0xf59e0b;
            (eng.highlightBox.material as THREE.LineBasicMaterial).color.setHex(hlColor);
            eng.highlightBox.scale.set(rw + 0.06, rh + 0.06, rd + 0.06);
            eng.highlightBox.position.set(
              entry.piece.position[0],
              entry.piece.position[1] + rh / 2,
              entry.piece.position[2],
            );
            eng.highlightBox.visible = true;

            if (p.activeTool === 'nail') {
              if (item.isFormwork) {
                const reqBraces = getRequiredBracesCount(
                  entry.piece.type,
                  entry.piece.customDimensions,
                );
                const applied = entry.piece.braceCount ?? (entry.piece.braced ? reqBraces : 0);
                p.onGhostHintChange(
                  applied >= reqBraces
                    ? `${item.shortLabel}: travamento completo (${applied}/${reqBraces} gravatas/escoras)`
                    : `Clique para aplicar travamento (${applied}/${reqBraces} necessários nesta dimensão)`,
                );
              } else {
                const nailCount = entry.piece.nailLocalPositions?.length ?? 0;
                const neighbors = findNeighborPieceIds(entry.piece, p.pieces);
                p.onGhostHintChange(
                  neighbors.length === 0
                    ? `${item.shortLabel}: sem peça encostada para pregar`
                    : `Clique para pregar ${item.shortLabel} (${nailCount} pregos · ${neighbors.length} apoios)`,
                );
              }
            } else if (p.activeTool === 'pour_concrete') {
              const cState = entry.piece.concrete;
              const reqL = getFormworkConcreteLiters(
                entry.piece.type,
                entry.piece.customDimensions,
              );
              const poured = cState?.pouredLiters ?? 0;
              if (cState?.filled && poured >= reqL) {
                p.onGhostHintChange(
                  `${item.shortLabel} preenchida (${poured}/${reqL} L · Cura ${Math.round(cState.curePercent)}% · ${cState.strengthMPa} MPa)`,
                );
              } else if (item.isFormwork && !entry.piece.braced) {
                p.onGhostHintChange(
                  `Atenção: ${item.shortLabel} com travamento insuficiente! Lançar agora causará estufamento e vazamento!`,
                );
              } else {
                p.onGhostHintChange(
                  item.isScreed
                    ? `Contrapiso: clique para lançar argamassa da betoneira (${poured}/${reqL} L necessários)`
                    : `Clique para lançar concreto (${poured}/${reqL} L necessários)`,
                );
              }
            } else if (p.activeTool === 'strip_formwork') {
              const cState = entry.piece.concrete;
              if (!cState?.filled) {
                p.onGhostHintChange(`${item.shortLabel}: ainda sem concreto lançado`);
              } else if (cState.stripped) {
                p.onGhostHintChange(`${item.shortLabel}: já desformada`);
              } else if (cState.curePercent < 65) {
                p.onGhostHintChange(
                  `Atenção: cura insuficiente (${Math.round(cState.curePercent)}% / mín. 65%) — aguarde ou avance a cura antes de desformar`,
                );
              } else {
                p.onGhostHintChange(
                  `Clique para retirar a caixaria (cura ${Math.round(cState.curePercent)}% · ${cState.strengthMPa} MPa)`,
                );
              }
            } else if (p.activeTool === 'apply_chapisco') {
              if (entry.piece.coating?.hasChapisco) {
                p.onGhostHintChange(
                  `${item.shortLabel}: chapisco já aplicado — pronto para receber Reboco!`,
                );
              } else {
                p.onGhostHintChange(
                  `Etapa 1 — Clique para chapiscar ${item.shortLabel} (cria aderência áspera para o reboco)`,
                );
              }
            } else if (p.activeTool === 'apply_reboco') {
              if (entry.piece.coating?.hasReboco) {
                p.onGhostHintChange(
                  entry.piece.coating.rebocoDetached
                    ? `Atenção: reboco sem chapisco fissurado (desplacará na simulação física)`
                    : `${item.shortLabel}: reboco liso finalizado sobre chapisco`,
                );
              } else if (!entry.piece.coating?.hasChapisco) {
                p.onGhostHintChange(
                  `Atenção: ${item.shortLabel} SEM CHAPISCO! Aplicar reboco direto causará desplacamento na física!`,
                );
              } else {
                p.onGhostHintChange(
                  `Etapa 2 — Clique para aplicar Reboco liso sobre chapisco em ${item.shortLabel}`,
                );
              }
            } else if (p.activeTool === 'level_screed') {
              const cState = entry.piece.concrete;
              if (!cState?.filled) {
                p.onGhostHintChange('Contrapiso vazio — lance argamassa da betoneira antes de sarrafear');
              } else if (entry.piece.screedLeveled) {
                p.onGhostHintChange(
                  `Contrapiso sarrafeado e nivelado (cura ${Math.round(cState.curePercent)}%)`,
                );
              } else {
                p.onGhostHintChange(
                  'Clique para sarrafear, nivelar pelas mestras e dar acabamento no Contrapiso',
                );
              }
            } else {
              p.onGhostHintChange(`Clique para remover: ${item.label}`);
            }
            return;
          }
        }
        eng.hoveredPieceId = null;
        eng.highlightBox.visible = false;
        p.onGhostHintChange(
          p.activeTool === 'nail'
            ? 'Martelo: clique sobre uma madeira para pregar ou sobre caixaria para travar'
            : p.activeTool === 'pour_concrete'
              ? 'Concretagem: clique sobre uma caixaria ou contrapiso para lançar mistura da betoneira'
              : p.activeTool === 'strip_formwork'
                ? 'Desformar: clique em uma caixaria concretada com cura >= 65%'
                : p.activeTool === 'apply_chapisco'
                  ? 'Chapisco (Etapa 1): clique em paredes/pilares para aplicar argamassa áspera de aderência'
                  : p.activeTool === 'apply_reboco'
                    ? 'Reboco (Etapa 2): clique em paredes/pilares já chapiscados para rebocar'
                    : p.activeTool === 'level_screed'
                      ? 'Sarrafear Contrapiso: clique sobre a placa preenchida para nivelar'
                      : 'Modo Demolição: clique em uma peça para remover',
        );
        return;
      }

      // Place tool
      eng.highlightBox.visible = false;
      eng.hoveredPieceId = null;
      const hits = raycaster.intersectObjects([eng.terrainMeshObj.mesh, ...pieceGroups], true);
      if (hits.length === 0) {
        if (eng.ghostGroup) eng.ghostGroup.visible = false;
        eng.ghostValid = false;
        p.onGhostHintChange(null);
        return;
      }

      const hit = hits[0];
      _hitPoint.copy(hit.point);
      if (hit.face) {
        _hitNormal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
      } else {
        _hitNormal.set(0, 1, 0);
      }

      const hitPieceId = hit.object.userData.pieceId as string | undefined;
      const hitPiece = hitPieceId ? eng.pieceMeshes.get(hitPieceId)?.piece ?? null : null;
      const customDims = PIECE_CATALOG[p.selectedType].isFormwork
        ? p.formworkSizes[p.selectedType as FormworkPieceType]
        : p.selectedType === 'floor_screed'
          ? p.screedSize
          : undefined;

      const snap = computeSmartSnap(
        p.selectedType,
        p.rotationQuarter,
        _hitPoint,
        _hitNormal,
        hitPiece,
        p.pieces,
        p.terrain,
        p.smartSnap,
        customDims,
        p.gabaritoVisible ? p.blueprint : null,
      );

      eng.ghostPos = snap.position;
      eng.ghostValid = snap.isValid;

      if (eng.ghostGroup) {
        const [, H] = customDims ?? PIECE_CATALOG[p.selectedType].dimensions;
        eng.ghostGroup.position.set(snap.position[0], snap.position[1] + H / 2, snap.position[2]);
        eng.ghostGroup.rotation.y = (p.rotationQuarter * Math.PI) / 2;
        eng.ghostGroup.visible = true;
        updateGhostColor(snap.isValid);
      }

      p.onGhostHintChange(snap.isValid ? snap.advisory ?? null : snap.reason ?? 'Posição inválida');
    };

    const onPointerMove = (e: PointerEvent) => {
      const p = propsRef.current;
      if (isTerrainDragging && isTerrainTool(p.activeTool)) {
        const now = performance.now();
        if (now - lastDigStepMs > 65) {
          lastDigStepMs = now;
          applyTerrainBrushAt(e.clientX, e.clientY, p.activeTool);
        }
        runBuildRaycast(e.clientX, e.clientY);
        return;
      }

      const now = performance.now();
      if (now - lastRaycastMs < 24) return;
      lastRaycastMs = now;
      runBuildRaycast(e.clientX, e.clientY);
    };

    const onPointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY, button: e.button };
      const p = propsRef.current;
      const eng = engineRef.current;
      if (eng && p.mode === 'build' && e.button === 0 && isTerrainTool(p.activeTool)) {
        setNDC(e.clientX, e.clientY);
        const hits = raycaster.intersectObject(eng.terrainMeshObj.mesh, false);
        if (hits.length > 0) {
          isTerrainDragging = true;
          controls.enabled = false;
          applyTerrainBrushAt(e.clientX, e.clientY, p.activeTool);
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isTerrainDragging) {
        isTerrainDragging = false;
        controls.enabled = true;
        pointerDownPos = null;
        return;
      }

      if (!pointerDownPos) return;
      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      const button = pointerDownPos.button;
      pointerDownPos = null;
      if (dist > 6) return;

      const eng = engineRef.current;
      if (!eng) return;
      const p = propsRef.current;

      if (p.mode === 'simulate') {
        if (button === 0 && eng.simController) {
          if (p.simTool === 'impact') {
            setNDC(e.clientX, e.clientY);
            _rayOrigin.copy(raycaster.ray.origin);
            _rayDir.copy(raycaster.ray.direction).normalize();
            eng.simController.launchImpactSphere(_rayOrigin, _rayDir);
          } else if (p.simTool === 'load') {
            setNDC(e.clientX, e.clientY);
            const pieceGroups = Array.from(eng.pieceMeshes.values()).map((entry) => entry.group);
            const hits = raycaster.intersectObjects([eng.terrainMeshObj.mesh, ...pieceGroups], true);
            if (hits.length > 0) {
              eng.simController.dropTestLoad(hits[0].point);
            }
          }
        }
        return;
      }

      if (button === 2) {
        if (p.activeTool === 'measure' && eng.measureStart) {
          eng.measureStart = null;
          eng.measureStartPin.visible = false;
          eng.measurePreviewLine.visible = false;
          p.onGhostHintChange('Medição cancelada — clique em um ponto para recomeçar');
          return;
        }
        setNDC(e.clientX, e.clientY);
        const pieceGroups = Array.from(eng.pieceMeshes.values()).map((entry) => entry.group);
        const hits = raycaster.intersectObjects(pieceGroups, true);
        if (hits.length > 0) {
          const id = hits[0].object.userData.pieceId as string | undefined;
          if (id) {
            audioSynth.playRemove();
            p.onRemovePiece(id);
          }
        }
        return;
      }

      if (button === 0) {
        if (p.activeTool === 'measure') {
          setNDC(e.clientX, e.clientY);
          const pieceGroups = Array.from(eng.pieceMeshes.values()).map((entry) => entry.group);
          const hits = raycaster.intersectObjects([eng.terrainMeshObj.mesh, ...pieceGroups], true);
          if (hits.length > 0) {
            const pt = hits[0].point;
            if (!eng.measureStart) {
              eng.measureStart = pt.clone();
              eng.measureStartPin.position.set(pt.x, pt.y + 0.02, pt.z);
              eng.measureStartPin.visible = true;
              audioSynth.playRotate();
              p.onGhostHintChange('Ponto inicial marcado — clique no 2º ponto para medir');
            } else {
              const s = eng.measureStart;
              const distanceM = s.distanceTo(pt);
              const horizontalM = Math.hypot(pt.x - s.x, pt.z - s.z);
              const deltaYM = pt.y - s.y;
              if (distanceM > 0.02) {
                p.onAddMeasurement({
                  id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                  start: [s.x, s.y, s.z],
                  end: [pt.x, pt.y, pt.z],
                  distanceM: Number(distanceM.toFixed(2)),
                  horizontalM: Number(horizontalM.toFixed(2)),
                  deltaYM: Number(deltaYM.toFixed(2)),
                });
                audioSynth.playPlaceBrick();
              }
              eng.measureStart = null;
              eng.measureStartPin.visible = false;
              eng.measurePreviewLine.visible = false;
            }
          }
          return;
        }

        runBuildRaycast(e.clientX, e.clientY);

        if (p.activeTool === 'select') {
          if (eng.hoveredPick) {
            audioSynth.playRotate();
            p.onSelectSiteObject(eng.hoveredPick);
          } else {
            p.onSelectSiteObject(null);
          }
          return;
        }

        if (p.activeTool === 'demolish') {
          if (eng.hoveredPieceId) {
            audioSynth.playRemove();
            p.onRemovePiece(eng.hoveredPieceId);
            eng.hoveredPieceId = null;
            eng.highlightBox.visible = false;
          }
          return;
        }

        if (p.activeTool === 'pour_concrete') {
          if (eng.hoveredPieceId) {
            p.onPourConcrete(eng.hoveredPieceId);
          }
          return;
        }

        if (p.activeTool === 'strip_formwork') {
          if (eng.hoveredPieceId) {
            p.onStripFormwork(eng.hoveredPieceId);
          }
          return;
        }

        if (p.activeTool === 'apply_chapisco') {
          if (eng.hoveredPieceId) {
            audioSynth.playPrepareBed();
            p.onApplyChapisco(eng.hoveredPieceId);
          }
          return;
        }

        if (p.activeTool === 'apply_reboco') {
          if (eng.hoveredPieceId) {
            audioSynth.playPlaceBrick();
            p.onApplyReboco(eng.hoveredPieceId);
          }
          return;
        }

        if (p.activeTool === 'level_screed') {
          if (eng.hoveredPieceId) {
            audioSynth.playPlaceHeavy();
            p.onLevelScreed(eng.hoveredPieceId);
          }
          return;
        }

        if (p.activeTool === 'nail') {
          setNDC(e.clientX, e.clientY);
          const pieceGroups = Array.from(eng.pieceMeshes.values()).map((entry) => entry.group);
          const hits = raycaster.intersectObjects(pieceGroups, true);
          if (hits.length > 0) {
            const hit = hits[0];
            const pieceId = hit.object.userData.pieceId as string | undefined;
            const entry = pieceId ? eng.pieceMeshes.get(pieceId) : undefined;
            if (entry) {
              const cat = PIECE_CATALOG[entry.piece.type];
              if (cat.isFormwork) {
                eng.hammerGroup.position.copy(hit.point).add(new THREE.Vector3(0, 0.05, 0));
                eng.hammerGroup.visible = true;
                eng.hammerAnimTimer = 0.22;
                eng.spawnSoilParticles(hit.point, 'sparks');
                audioSynth.playHammerNail();
                p.onBraceFormwork(entry.piece.id);
              } else if (cat.isWood) {
                _localPos.copy(hit.point);
                entry.group.worldToLocal(_localPos);
                const neighborIds = findNeighborPieceIds(entry.piece, p.pieces);
                const localNail: [number, number, number] = [
                  Number(_localPos.x.toFixed(3)),
                  Number(_localPos.y.toFixed(3)),
                  Number(_localPos.z.toFixed(3)),
                ];
                const nextNails = [...(entry.piece.nailLocalPositions ?? []), localNail];
                renderNailsOnGroup(entry.group, nextNails, eng.mats.nailSteel);
                eng.hammerGroup.position.copy(hit.point).add(new THREE.Vector3(0, 0.05, 0));
                eng.hammerGroup.visible = true;
                eng.hammerAnimTimer = 0.22;
                eng.spawnSoilParticles(hit.point, 'sparks');
                audioSynth.playHammerNail();
                p.onNailPiece(entry.piece.id, localNail, neighborIds);
              }
            }
          }
          return;
        }

        if (p.activeTool === 'place' && eng.ghostValid) {
          const item = PIECE_CATALOG[p.selectedType];
          const customDims = item.isFormwork
            ? ([...p.formworkSizes[p.selectedType as FormworkPieceType]] as [number, number, number])
            : item.isScreed
              ? ([...p.screedSize] as [number, number, number])
              : undefined;
          const newPiece: PlacedPiece = {
            id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            type: p.selectedType,
            position: [...eng.ghostPos],
            rotationQuarter: p.rotationQuarter,
            ...(customDims ? { customDimensions: customDims } : {}),
            ...(item.isFormwork
              ? {
                  braced: false,
                  braceCount: 0,
                  concrete: {
                    filled: false,
                    pouredLiters: 0,
                    requiredLiters: getFormworkConcreteLiters(p.selectedType, customDims),
                    curePercent: 0,
                    strengthMPa: 0,
                    leaked: false,
                    stripped: false,
                  },
                }
              : {}),
            ...(item.isScreed
              ? {
                  screedLeveled: false,
                  concrete: {
                    filled: false,
                    pouredLiters: 0,
                    requiredLiters: getFormworkConcreteLiters('floor_screed', customDims),
                    curePercent: 0,
                    strengthMPa: 0,
                    leaked: false,
                    stripped: false,
                  },
                }
              : {}),
          };
          if (item.isMasonry) audioSynth.playPlaceBrick();
          else if (item.isWood || item.isFormwork) audioSynth.playPlaceWood();
          else audioSynth.playPlaceHeavy();
          p.onAddPiece(newPiece);
        }
      }
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      heldKeys.add(e.code);
    };
    const onKeyUp = (e: KeyboardEvent) => heldKeys.delete(e.code);
    const onWindowBlur = () => heldKeys.clear();

    const domEl = renderer.domElement;
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('contextmenu', onContextMenu);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    let frameId = 0;
    let disposed = false;
    let lastTime = performance.now();
    let metricsTimer = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (heldKeys.size > 0) {
        const panSpeed = 9.0 * dt;
        camera.getWorldDirection(_fwd);
        _fwd.y = 0;
        if (_fwd.lengthSq() > 0.0001) _fwd.normalize();
        _right.crossVectors(_fwd, _up).normalize();

        let moveZ = 0;
        let moveX = 0;
        if (heldKeys.has('KeyW') || heldKeys.has('ArrowUp')) moveZ += 1;
        if (heldKeys.has('KeyS') || heldKeys.has('ArrowDown')) moveZ -= 1;
        if (heldKeys.has('KeyD') || heldKeys.has('ArrowRight')) moveX += 1;
        if (heldKeys.has('KeyA') || heldKeys.has('ArrowLeft')) moveX -= 1;

        if (moveZ !== 0 || moveX !== 0) {
          const dx = (_fwd.x * moveZ + _right.x * moveX) * panSpeed;
          const dz = (_fwd.z * moveZ + _right.z * moveX) * panSpeed;
          camera.position.x += dx;
          camera.position.z += dz;
          controls.target.x = THREE.MathUtils.clamp(controls.target.x + dx, -14, 14);
          controls.target.z = THREE.MathUtils.clamp(controls.target.z + dz, -14, 14);
        }
      }

      controls.update();

      const p = propsRef.current;
      const eng = engineRef.current;
      if (eng) {
        if (p.isMixing) {
          eng.mixerDrumGroup.rotation.y += dt * 4.8;
        }

        if (eng.hammerAnimTimer > 0) {
          eng.hammerAnimTimer = Math.max(0, eng.hammerAnimTimer - dt);
          const progress = 1 - eng.hammerAnimTimer / 0.22;
          eng.hammerGroup.rotation.z = Math.sin(progress * Math.PI) * 1.15;
          if (eng.hammerAnimTimer <= 0) {
            eng.hammerGroup.visible = false;
          }
        }

        for (let i = localBursts.length - 1; i >= 0; i--) {
          const b = localBursts[i];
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
            0.9 * (1 - b.age / b.maxAge),
          );
          if (b.age >= b.maxAge) {
            scene.remove(b.points);
            b.points.geometry.dispose();
            (b.points.material as THREE.Material).dispose();
            localBursts.splice(i, 1);
          }
        }
      }

      if (eng && p.mode === 'simulate' && eng.simController) {
        const simStats = eng.simController.step(dt, p.windLevel);

        if (p.windLevel > 0) {
          windLines.visible = true;
          const windSpeed = p.windLevel === 1 ? 8 : p.windLevel === 2 ? 15 : 24;
          const posAttr = windGeo.attributes.position as THREE.BufferAttribute;
          const arr = posAttr.array as Float32Array;
          for (let i = 0; i < windCount; i++) {
            const ws = windSeeds[i];
            ws.x += windSpeed * ws.spd * 0.92 * dt;
            ws.z += windSpeed * ws.spd * 0.39 * dt;
            if (ws.x > 10 || ws.z > 10) {
              ws.x = -10 + (Math.random() - 0.5) * 4;
              ws.z = -10 + Math.random() * 16;
            }
            const idx = i * 6;
            arr[idx] = ws.x;
            arr[idx + 1] = ws.y;
            arr[idx + 2] = ws.z;
            arr[idx + 3] = ws.x + ws.len * 0.92;
            arr[idx + 4] = ws.y;
            arr[idx + 5] = ws.z + ws.len * 0.39;
          }
          posAttr.needsUpdate = true;
        } else {
          windLines.visible = false;
        }

        metricsTimer += dt;
        if (metricsTimer > 0.16) {
          metricsTimer = 0;
          p.onMetricsChange(
            computeBuildMetrics(p.pieces, simStats.unstableCount, simStats.brokenGlassCount),
          );
        }
      } else {
        windLines.visible = false;
      }

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    };

    if (isSoftwareGl) afterDraw(tick);
    else frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('contextmenu', onContextMenu);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('resize', onResize);

      if (engineRef.current?.simController) engineRef.current.simController.dispose();
      if (engineRef.current?.ghostGroup) disposeGroup(engineRef.current.ghostGroup);
      if (engineRef.current?.gabaritoGroup) disposeGabaritoGroup(engineRef.current.gabaritoGroup);
      for (const entry of pieceMeshes.values()) disposeGroup(entry.group);
      disposeGroup(measureSavedGroup);
      for (const b of localBursts) {
        scene.remove(b.points);
        b.points.geometry.dispose();
        (b.points.material as THREE.Material).dispose();
      }
      pinGeo.dispose();
      selPinGeo.dispose();
      cursorPinMat.dispose();
      startPinMat.dispose();
      selMeasurePinMat.dispose();
      previewLineGeo.dispose();
      previewLineMat.dispose();
      selMeasureLineGeo.dispose();
      selMeasureLineMat.dispose();
      digRingGeo.dispose();
      digRingMat.dispose();
      hlBoxGeo.dispose();
      hlMat.dispose();
      selBoxMat.dispose();
      selObjMat.dispose();
      windGeo.dispose();
      windMat.dispose();
      ghostValidMat.dispose();
      ghostInvalidMat.dispose();
      ghostWireValid.dispose();
      ghostWireInvalid.dispose();
      siteEnv.dispose();
      mats.dispose();
      controls.dispose();
      renderer.dispose();
      if (domEl.parentNode === container) container.removeChild(domEl);
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.terrainMeshObj.updateFromState(terrain);
  }, [terrain]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.rebuildGabarito(blueprint, gabaritoVisible, terrain);
  }, [blueprint, gabaritoVisible, terrain]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    if (mode === 'build') {
      eng.rebuildPieces(pieces);
    }

    onMetricsChange(computeBuildMetrics(pieces));
  }, [pieces, mode, onMetricsChange]);

  // Highlight selected formwork being resized in the lateral panel
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    if (mode === 'build' && selectedFormworkId) {
      const target = pieces.find((pc) => pc.id === selectedFormworkId);
      if (target) {
        const [rw, rh, rd] = getRotatedDimensions(
          target.type,
          target.rotationQuarter,
          target.customDimensions,
        );
        eng.selectedFormworkBox.scale.set(rw + 0.08, rh + 0.08, rd + 0.08);
        eng.selectedFormworkBox.position.set(
          target.position[0],
          target.position[1] + rh / 2,
          target.position[2],
        );
        eng.selectedFormworkBox.visible = true;
        return;
      }
    }
    eng.selectedFormworkBox.visible = false;
  }, [selectedFormworkId, pieces, mode]);

  // Highlight selected site object (piece, excavation pit/trench, or tape measure line)
  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    eng.selectedObjectBox.visible = false;
    eng.selectedMeasureLine.visible = false;
    eng.selectedMeasurePinA.visible = false;
    eng.selectedMeasurePinB.visible = false;

    if (mode !== 'build' || !selection) return;

    if (selection.kind === 'piece') {
      const target = pieces.find((pc) => pc.id === selection.id);
      if (target) {
        const [rw, rh, rd] = getRotatedDimensions(
          target.type,
          target.rotationQuarter,
          target.customDimensions,
        );
        eng.selectedObjectBox.scale.set(rw + 0.08, rh + 0.08, rd + 0.08);
        eng.selectedObjectBox.position.set(
          target.position[0],
          target.position[1] + rh / 2,
          target.position[2],
        );
        eng.selectedObjectBox.visible = true;
      }
    } else if (selection.kind === 'excavation') {
      eng.selectedObjectBox.scale.set(
        selection.widthM,
        Math.max(0.26, selection.minDepthM + 0.1),
        selection.depthSpanM,
      );
      eng.selectedObjectBox.position.set(
        selection.worldX,
        -selection.minDepthM / 2 + 0.04,
        selection.worldZ,
      );
      eng.selectedObjectBox.visible = true;
    } else if (selection.kind === 'measurement') {
      const rec = measurements.find((m) => m.id === selection.id);
      if (rec) {
        const posAttr = eng.selectedMeasureLine.geometry.attributes
          .position as THREE.BufferAttribute;
        posAttr.setXYZ(0, rec.start[0], rec.start[1] + 0.022, rec.start[2]);
        posAttr.setXYZ(1, rec.end[0], rec.end[1] + 0.022, rec.end[2]);
        posAttr.needsUpdate = true;
        eng.selectedMeasureLine.visible = true;
        eng.selectedMeasurePinA.position.set(rec.start[0], rec.start[1] + 0.022, rec.start[2]);
        eng.selectedMeasurePinB.position.set(rec.end[0], rec.end[1] + 0.022, rec.end[2]);
        eng.selectedMeasurePinA.visible = true;
        eng.selectedMeasurePinB.visible = true;
      }
    }
  }, [selection, pieces, measurements, mode]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.rebuildMeasurements(measurements);
  }, [measurements]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;
    eng.rebuildGhost();
    if (mode !== 'build' || activeTool !== 'place') {
      if (eng.ghostGroup) eng.ghostGroup.visible = false;
    }
    if (
      mode !== 'build' ||
      (activeTool !== 'dig_trench' &&
        activeTool !== 'prepare_bed' &&
        activeTool !== 'backfill')
    ) {
      eng.digRing.visible = false;
    }
    if (mode !== 'build' || activeTool !== 'measure') {
      eng.measureStart = null;
      eng.measureStartPin.visible = false;
      eng.measureCursorPin.visible = false;
      eng.measurePreviewLine.visible = false;
    }
    if (mode !== 'build' || (activeTool !== 'select' && activeTool !== 'demolish' && activeTool !== 'nail' && activeTool !== 'pour_concrete' && activeTool !== 'strip_formwork' && activeTool !== 'apply_chapisco' && activeTool !== 'apply_reboco' && activeTool !== 'level_screed')) {
      eng.highlightBox.visible = false;
    }
  }, [selectedType, formworkSizes, screedSize, mode, activeTool]);

  useEffect(() => {
    const eng = engineRef.current;
    if (!eng) return;

    let cancelled = false;

    if (mode === 'simulate') {
      if (eng.ghostGroup) eng.ghostGroup.visible = false;
      eng.digRing.visible = false;
      eng.highlightBox.visible = false;
      eng.selectedFormworkBox.visible = false;
      eng.selectedObjectBox.visible = false;
      eng.selectedMeasureLine.visible = false;
      eng.selectedMeasurePinA.visible = false;
      eng.selectedMeasurePinB.visible = false;
      eng.measureCursorPin.visible = false;
      eng.measureStartPin.visible = false;
      eng.measurePreviewLine.visible = false;
      onGhostHintChange(null);

      void ensureRapierInit().then(() => {
        if (cancelled || !engineRef.current) return;
        const currentEng = engineRef.current;
        if (currentEng.simController) currentEng.simController.dispose();
        currentEng.rebuildPieces(propsRef.current.pieces);
        currentEng.simController = new PhysicsSimController(
          currentEng.scene,
          currentEng.mats,
          propsRef.current.terrain,
          propsRef.current.pieces,
          currentEng.pieceMeshes,
        );
      });
    } else {
      if (eng.simController) {
        eng.simController.dispose();
        eng.simController = null;
      }
      eng.rebuildPieces(propsRef.current.pieces);
    }

    return () => {
      cancelled = true;
    };
  }, [mode, onGhostHintChange]);

  const cursorClass =
    mode === 'simulate'
      ? simTool === 'orbit'
        ? 'cursor-grab active:cursor-grabbing'
        : 'cursor-crosshair'
      : activeTool === 'select'
        ? 'cursor-pointer'
        : activeTool === 'demolish'
          ? 'cursor-not-allowed'
          : activeTool === 'nail' ||
              activeTool === 'dig_trench' ||
              activeTool === 'prepare_bed' ||
              activeTool === 'backfill' ||
              activeTool === 'pour_concrete' ||
              activeTool === 'strip_formwork' ||
              activeTool === 'apply_chapisco' ||
              activeTool === 'apply_reboco' ||
              activeTool === 'level_screed' ||
              activeTool === 'measure'
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing';

  return <div ref={mountRef} className={`w-full h-full relative ${cursorClass}`} />;
};
