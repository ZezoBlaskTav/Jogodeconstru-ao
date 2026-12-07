export type PieceType =
  | 'foundation_beam'
  | 'foundation_pad'
  | 'foundation_pile'
  | 'concrete_column'
  | 'concrete_lintel'
  | 'brick_full'
  | 'brick_half'
  | 'brick_course'
  | 'window_frame'
  | 'formwork_foundation'
  | 'formwork_column'
  | 'formwork_beam'
  | 'formwork_slab'
  | 'floor_screed'
  | 'wood_post'
  | 'wood_beam'
  | 'wood_rafter'
  | 'wood_lath'
  | 'roof_tiles';

export type FormworkPieceType =
  | 'formwork_foundation'
  | 'formwork_column'
  | 'formwork_beam'
  | 'formwork_slab';

export type ConstructionStage = 'dig' | 'foundation' | 'brick' | 'concrete' | 'wood' | 'finish';

export type ActiveTool =
  | 'select'
  | 'dig_trench'
  | 'prepare_bed'
  | 'backfill'
  | 'place'
  | 'nail'
  | 'pour_concrete'
  | 'strip_formwork'
  | 'apply_chapisco'
  | 'apply_reboco'
  | 'level_screed'
  | 'measure'
  | 'demolish';

export type AppMode = 'build' | 'simulate';

export type SimTool = 'orbit' | 'impact' | 'load';

export type WindLevel = 0 | 1 | 2 | 3;

export type LateralTab = 'tools' | 'drafting' | 'budget';

export type DraftingTool =
  | 'select'
  | 'pillar'
  | 'beam'
  | 'wall'
  | 'door'
  | 'window'
  | 'screed'
  | 'erase';

export type SiteSelection =
  | { kind: 'piece'; id: string; hitCoating?: 'chapisco' | 'reboco' | null }
  | { kind: 'measurement'; id: string }
  | {
      kind: 'excavation';
      worldX: number;
      worldZ: number;
      minDepthM: number;
      avgDepthM: number;
      widthM: number;
      depthSpanM: number;
      areaM2: number;
      volumeM3: number;
      lastroCount: number;
      cellCount: number;
      costBrl: number;
      vertexIndices: number[];
    };

export interface BlueprintPillar {
  id: string;
  x: number;
  z: number;
  size: number;
}

export interface BlueprintBeam {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface BlueprintWall {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  kind: 'wall' | 'door' | 'window';
}

export interface BlueprintScreedZone {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
}

export interface BlueprintPlan {
  name: string;
  pillars: BlueprintPillar[];
  beams: BlueprintBeam[];
  walls: BlueprintWall[];
  screedZones: BlueprintScreedZone[];
}

export interface ConcreteMixRecipe {
  cementBags: number; // 1..4
  sandParts: number; // 1..6
  gravelParts: number; // 1..6
  waterLiters: number; // 12..48
}

export interface ConcretePourState {
  filled: boolean;
  /** Liters already poured into this formwork or screed */
  pouredLiters: number;
  /** Total liters required based on inner dimensions */
  requiredLiters: number;
  /** 0..100 curing percentage */
  curePercent: number;
  /** Calculated compressive strength in MPa based on mix recipe (7..34 MPa) */
  strengthMPa: number;
  /** True if poured into under-braced formwork (causes bulging, leaks, and void defects) */
  leaked: boolean;
  /** True after formwork timber is stripped post-cure */
  stripped: boolean;
}

export interface WallCoatingState {
  hasChapisco: boolean;
  hasReboco: boolean;
  /** True if reboco was applied directly over bare brick without chapisco (peels off in physics!) */
  rebocoDetached: boolean;
}

export interface PlacedPiece {
  id: string;
  type: PieceType;
  position: [number, number, number]; // [x, y_bottom, z]
  rotationQuarter: 0 | 1 | 2 | 3;
  /** Optional custom [W, H, D] dimensions for resizable formwork / screed / cast concrete */
  customDimensions?: [number, number, number];
  nailedToIds?: string[];
  nailLocalPositions?: [number, number, number][];
  /** Used on formwork pieces to indicate wooden braces/tie-clamps are fastened */
  braced?: boolean;
  /** Number of brace clamps applied (scaled by formwork size) */
  braceCount?: number;
  /** Concrete pour and curing state inside formwork or floor screed */
  concrete?: ConcretePourState;
  /** Sequential wall coating state (Etapa 1: Chapisco -> Etapa 2: Reboco) */
  coating?: WallCoatingState;
  /** True once floor_screed has been leveled/troweled (sarrafeado) */
  screedLeveled?: boolean;
}

export interface PieceCatalogItem {
  type: PieceType;
  label: string;
  shortLabel: string;
  stage: Exclude<ConstructionStage, 'dig'>;
  dimensions: [number, number, number]; // [W, H, D] at rotationQuarter = 0
  massKg: number;
  costBrl: number;
  description: string;
  isFoundation?: boolean;
  minDepthMeters?: number;
  loadCapacityKg?: number;
  isWood?: boolean;
  isMasonry?: boolean;
  isFormwork?: boolean;
  isScreed?: boolean;
  canCoat?: boolean;
  slopeAngleRad?: number;
}

export interface TerrainState {
  gridResolution: number;
  sizeMeters: number;
  heights: number[];
  /** True on vertices/cells prepared with gravel blinding / regularização (lastro) */
  prepared: boolean[];
}

export interface MeasurementRecord {
  id: string;
  start: [number, number, number];
  end: [number, number, number];
  distanceM: number;
  horizontalM: number;
  deltaYM: number;
}

export interface MixerUsageTotals {
  cementBags: number;
  sandParts: number;
  gravelParts: number;
  waterLiters: number;
}

export interface PricingConfig {
  budgetBrl: number;
  laborHourlyRateBrl: number;
  laborHoursOverride: number | null;
  demolitionLossPercent: number;
  excavationPerM3: number;
  lastroPerCell: number;
  formworkBoardPerM2: number;
  formworkBraceBrl: number;
  steelRebarPerKg: number;
  chapiscoPerM2: number;
  rebocoPerM2: number;
  screedPerM2: number;
  cementBagBrl: number;
  sandPartBrl: number;
  gravelPartBrl: number;
  waterLiterBrl: number;
  pieceUnitPrices: Record<PieceType, number>;
}

export interface CostBreakdown {
  excavationBrl: number;
  excavatedVolumeM3: number;
  lastroCount: number;
  foundationsBrl: number;
  masonryBrl: number;
  formworkBrl: number;
  concreteMixerBrl: number;
  woodRoofBrl: number;
  coatingBrl: number;
  chapiscoAreaM2: number;
  rebocoAreaM2: number;
  screedBrl: number;
  screedAreaM2: number;
  steelKg: number;
  steelBrl: number;
  laborHours: number;
  estimatedLaborHours: number;
  laborBrl: number;
  demolitionLossBrl: number;
  totalSpentBrl: number;
  budgetBrl: number;
  remainingBrl: number;
  overBudget: boolean;
}

export interface ProjectMetrics {
  totalMassKg: number;
  totalCostBrl: number;
  pieceCount: number;
  unnailedWoodCount: number;
  unbondedBrickCount: number;
  uncuredConcreteCount: number;
  detachedRebocoCount: number;
  unstableCount: number;
  brokenGlassCount: number;
}

export interface ProjectFileV3 {
  version: 3;
  app: 'ArchiStruct3D';
  exportedAt: string;
  budgetBrl?: number;
  mixerSpentBrl?: number;
  demolitionLossBrl?: number;
  mixerUsage?: MixerUsageTotals;
  pricing?: PricingConfig;
  blueprint?: BlueprintPlan;
  terrainHeights: number[];
  terrainPrepared: boolean[];
  pieces: PlacedPiece[];
}
