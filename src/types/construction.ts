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

export type ConstructionStage = 'dig' | 'foundation' | 'brick' | 'concrete' | 'wood';

export type ActiveTool =
  | 'dig_trench'
  | 'prepare_bed'
  | 'backfill'
  | 'place'
  | 'nail'
  | 'pour_concrete'
  | 'strip_formwork'
  | 'measure'
  | 'demolish';

export type AppMode = 'build' | 'simulate';

export type SimTool = 'orbit' | 'impact' | 'load';

export type WindLevel = 0 | 1 | 2 | 3;

export type LateralTab = 'tools' | 'budget';

export interface ConcreteMixRecipe {
  cementBags: number; // 1..4
  sandParts: number; // 1..6
  gravelParts: number; // 1..6
  waterLiters: number; // 12..48
}

export interface ConcretePourState {
  filled: boolean;
  /** Liters already poured into this formwork */
  pouredLiters: number;
  /** Total liters required based on formwork inner dimensions */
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

export interface PlacedPiece {
  id: string;
  type: PieceType;
  position: [number, number, number]; // [x, y_bottom, z]
  rotationQuarter: 0 | 1 | 2 | 3;
  /** Optional custom [W, H, D] dimensions for resizable formwork/cast concrete */
  customDimensions?: [number, number, number];
  nailedToIds?: string[];
  nailLocalPositions?: [number, number, number][];
  /** Used on formwork pieces to indicate wooden braces/tie-clamps are fastened */
  braced?: boolean;
  /** Number of brace clamps applied (scaled by formwork size) */
  braceCount?: number;
  /** Concrete pour and curing state inside formwork */
  concrete?: ConcretePourState;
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
  excavationPerM3: number;
  lastroPerCell: number;
  formworkBoardPerM2: number;
  formworkBraceBrl: number;
  steelRebarPerKg: number;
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
  steelKg: number;
  steelBrl: number;
  laborHours: number;
  estimatedLaborHours: number;
  laborBrl: number;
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
  unstableCount: number;
  brokenGlassCount: number;
}

export interface ProjectFileV3 {
  version: 3;
  app: 'ArchiStruct3D';
  exportedAt: string;
  budgetBrl?: number;
  mixerSpentBrl?: number;
  mixerUsage?: MixerUsageTotals;
  pricing?: PricingConfig;
  terrainHeights: number[];
  terrainPrepared: boolean[];
  pieces: PlacedPiece[];
}
