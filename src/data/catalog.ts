import {
  BlueprintPlan,
  ConcreteMixRecipe,
  ConstructionStage,
  CostBreakdown,
  FormworkPieceType,
  MixerUsageTotals,
  PieceCatalogItem,
  PieceType,
  PlacedPiece,
  PricingConfig,
  TerrainState,
} from '../types/construction';

export const MAX_EXCAVATION_DEPTH = -1.5; // -1.50 m technical excavation limit

export const DEFAULT_BUDGET_BRL = 15000;
export const EXCAVATION_COST_PER_M3 = 95;
export const LASTRO_CELL_COST_BRL = 16;

export const PIECE_CATALOG: Record<PieceType, PieceCatalogItem> = {
  foundation_beam: {
    type: 'foundation_beam',
    label: 'Sapata Corrida / Baldrame',
    shortLabel: 'Baldrame',
    stage: 'foundation',
    dimensions: [1.5, 0.32, 0.28],
    massKg: 310,
    costBrl: 240,
    description: 'Fundação rasa contínua (mín. -0,25 m · Cap. 4.500 kg)',
    isFoundation: true,
    minDepthMeters: 0.25,
    loadCapacityKg: 4500,
  },
  foundation_pad: {
    type: 'foundation_pad',
    label: 'Sapata Isolada Armada',
    shortLabel: 'Sapata',
    stage: 'foundation',
    dimensions: [1.0, 0.35, 1.0],
    massKg: 840,
    costBrl: 420,
    description: 'Sapata para pilares pontuais (mín. -0,45 m · Cap. 9.000 kg)',
    isFoundation: true,
    minDepthMeters: 0.45,
    loadCapacityKg: 9000,
  },
  foundation_pile: {
    type: 'foundation_pile',
    label: 'Estaca / Broca + Bloco',
    shortLabel: 'Broca/Estaca',
    stage: 'foundation',
    dimensions: [0.7, 1.05, 0.7],
    massKg: 1120,
    costBrl: 690,
    description: 'Fundação profunda escavada p/ grandes cargas (mín. -0,95 m · Cap. 18.000 kg)',
    isFoundation: true,
    minDepthMeters: 0.95,
    loadCapacityKg: 18000,
  },
  concrete_column: {
    type: 'concrete_column',
    label: 'Pilar Pré-Moldado',
    shortLabel: 'Pilar',
    stage: 'foundation',
    dimensions: [0.25, 2.4, 0.25],
    massKg: 360,
    costBrl: 450,
    description: 'Pilar estrutural de concreto armado (0,25 × 2,40 × 0,25 m)',
    canCoat: true,
  },
  concrete_lintel: {
    type: 'concrete_lintel',
    label: 'Verga / Viga Armada',
    shortLabel: 'Verga',
    stage: 'foundation',
    dimensions: [1.52, 0.2, 0.18],
    massKg: 145,
    costBrl: 190,
    description: 'Viga/verga de concreto armado para vencer vãos e coroar paredes (1,52 m)',
    canCoat: true,
  },
  brick_full: {
    type: 'brick_full',
    label: 'Tijolo Inteiro',
    shortLabel: 'Tijolo Int.',
    stage: 'brick',
    dimensions: [0.38, 0.2, 0.16],
    massKg: 14,
    costBrl: 9,
    description: 'Bloco cerâmico inteiro com argamassa (0,38 × 0,20 × 0,16 m)',
    isMasonry: true,
    canCoat: true,
  },
  brick_half: {
    type: 'brick_half',
    label: 'Meio Tijolo (Amarração)',
    shortLabel: '1/2 Tijolo',
    stage: 'brick',
    dimensions: [0.19, 0.2, 0.16],
    massKg: 7,
    costBrl: 5,
    description: 'Meio bloco cerâmico para amarração em cantos e encontros (0,19 m)',
    isMasonry: true,
    canCoat: true,
  },
  brick_course: {
    type: 'brick_course',
    label: 'Fiada (4 Tijolos)',
    shortLabel: 'Fiada 4x',
    stage: 'brick',
    dimensions: [1.52, 0.2, 0.16],
    massKg: 62,
    costBrl: 38,
    description: 'Fiada de 4 tijolos com argamassa — desloque 0,19 m entre fiadas para amarração',
    isMasonry: true,
    canCoat: true,
  },
  window_frame: {
    type: 'window_frame',
    label: 'Janela c/ Vidro',
    shortLabel: 'Janela',
    stage: 'brick',
    dimensions: [1.52, 1.0, 0.16],
    massKg: 48,
    costBrl: 520,
    description: 'Caixilho metálico com vidro temperado (1,52 × 1,00 m)',
  },
  formwork_foundation: {
    type: 'formwork_foundation',
    label: 'Caixaria de Fundação',
    shortLabel: 'Fôrma Fund.',
    stage: 'concrete',
    dimensions: [1.5, 0.35, 0.45],
    massKg: 34,
    costBrl: 125,
    description: 'Fôrma ajustável para baldrame ou sapata moldada in loco',
    isFormwork: true,
    isFoundation: true,
    minDepthMeters: 0.25,
    loadCapacityKg: 8500,
  },
  formwork_column: {
    type: 'formwork_column',
    label: 'Caixaria de Pilar',
    shortLabel: 'Fôrma Pilar',
    stage: 'concrete',
    dimensions: [0.32, 2.4, 0.32],
    massKg: 45,
    costBrl: 160,
    description: 'Fôrma ajustável para pilar — encaixa em sapatas e nós de vigas baldrame',
    isFormwork: true,
    canCoat: true,
  },
  formwork_beam: {
    type: 'formwork_beam',
    label: 'Caixaria de Viga',
    shortLabel: 'Fôrma Viga',
    stage: 'concrete',
    dimensions: [1.52, 0.28, 0.26],
    massKg: 28,
    costBrl: 110,
    description: 'Fôrma ajustável em U para viga/cinta — trave antes da concretagem',
    isFormwork: true,
    canCoat: true,
  },
  formwork_slab: {
    type: 'formwork_slab',
    label: 'Caixaria de Laje',
    shortLabel: 'Fôrma Laje',
    stage: 'concrete',
    dimensions: [1.8, 0.14, 1.8],
    massKg: 58,
    costBrl: 240,
    description: 'Assoalho e bordas escoradas para concretagem de laje moldada in loco',
    isFormwork: true,
  },
  floor_screed: {
    type: 'floor_screed',
    label: 'Contrapiso Nivelado',
    shortLabel: 'Contrapiso',
    stage: 'finish',
    dimensions: [2.7, 0.06, 2.7],
    massKg: 95,
    costBrl: 115,
    description: 'Placa de contrapiso interno — preencha com argamassa da betoneira e sarrafeie',
    isScreed: true,
  },
  wood_post: {
    type: 'wood_post',
    label: 'Pontalete Madeira',
    shortLabel: 'Pontalete',
    stage: 'wood',
    dimensions: [0.16, 2.4, 0.16],
    massKg: 42,
    costBrl: 140,
    description: 'Pontalete em madeira aparelhada (0,16 × 2,40 m) — pregar nas junções',
    isWood: true,
  },
  wood_beam: {
    type: 'wood_beam',
    label: 'Viga / Barrote',
    shortLabel: 'Barrote',
    stage: 'wood',
    dimensions: [3.0, 0.18, 0.14],
    massKg: 58,
    costBrl: 195,
    description: 'Barrote estrutural em madeira (3,00 × 0,18 m) — requer pregar',
    isWood: true,
  },
  wood_rafter: {
    type: 'wood_rafter',
    label: 'Caibro Inclinado',
    shortLabel: 'Caibro',
    stage: 'wood',
    dimensions: [0.09, 0.52, 1.55],
    massKg: 24,
    costBrl: 85,
    description: 'Caibro inclinado 18° (1,55 m) — pregar nos barrotes',
    isWood: true,
    slopeAngleRad: 0.314,
  },
  wood_lath: {
    type: 'wood_lath',
    label: 'Ripa / Tábua',
    shortLabel: 'Ripa',
    stage: 'wood',
    dimensions: [3.0, 0.06, 0.12],
    massKg: 16,
    costBrl: 55,
    description: 'Ripa de madeira para cobertura (3,00 m) — pregar nos caibros',
    isWood: true,
  },
  roof_tiles: {
    type: 'roof_tiles',
    label: 'Telhas Cerâmicas',
    shortLabel: 'Telhas',
    stage: 'wood',
    dimensions: [1.52, 0.56, 1.52],
    massKg: 185,
    costBrl: 420,
    description: 'Pano inclinado de telhas cerâmicas — apoiar sobre caibros pregados',
    slopeAngleRad: 0.314,
  },
};

export interface FormworkDimensionLimits {
  min: [number, number, number];
  max: [number, number, number];
  step: [number, number, number];
  labels: [string, string, string];
}

export const FORMWORK_LIMITS: Record<FormworkPieceType, FormworkDimensionLimits> = {
  formwork_foundation: {
    min: [0.6, 0.2, 0.25],
    max: [3.6, 0.65, 1.4],
    step: [0.1, 0.05, 0.05],
    labels: ['Comp. (X)', 'Altura (Y)', 'Larg. (Z)'],
  },
  formwork_column: {
    min: [0.22, 1.2, 0.22],
    max: [0.75, 3.6, 0.75],
    step: [0.02, 0.1, 0.02],
    labels: ['Larg. (X)', 'Altura (Y)', 'Prof. (Z)'],
  },
  formwork_beam: {
    min: [0.8, 0.2, 0.18],
    max: [4.2, 0.65, 0.5],
    step: [0.1, 0.04, 0.02],
    labels: ['Vão (X)', 'Altura (Y)', 'Larg. (Z)'],
  },
  formwork_slab: {
    min: [1.0, 0.1, 1.0],
    max: [4.0, 0.28, 4.0],
    step: [0.2, 0.02, 0.2],
    labels: ['Larg. (X)', 'Espess. (Y)', 'Comp. (Z)'],
  },
};

export const SCREED_LIMITS: FormworkDimensionLimits = {
  min: [1.0, 0.03, 1.0],
  max: [6.0, 0.12, 6.0],
  step: [0.1, 0.01, 0.1],
  labels: ['Larg. (X)', 'Espess. (Y)', 'Comp. (Z)'],
};

export const DEFAULT_FORMWORK_SIZES: Record<FormworkPieceType, [number, number, number]> = {
  formwork_foundation: PIECE_CATALOG.formwork_foundation.dimensions,
  formwork_column: PIECE_CATALOG.formwork_column.dimensions,
  formwork_beam: PIECE_CATALOG.formwork_beam.dimensions,
  formwork_slab: PIECE_CATALOG.formwork_slab.dimensions,
};

export const DEFAULT_SCREED_SIZE: [number, number, number] = PIECE_CATALOG.floor_screed.dimensions;

export const STAGE_ORDER: ConstructionStage[] = [
  'dig',
  'foundation',
  'brick',
  'concrete',
  'wood',
  'finish',
];

export const STAGE_LABELS: Record<ConstructionStage, { label: string; hint: string }> = {
  dig: {
    label: '1. Cavar & Lastro',
    hint: 'Escave valas ou cavas (limite -1,50 m) e prepare o fundo com lastro de brita antes da fundação',
  },
  foundation: {
    label: '2. Fundações',
    hint: 'Escolha Baldrame, Sapata ou Estaca/Broca conforme a profundidade cavada e carga',
  },
  brick: {
    label: '3. Tijolos',
    hint: 'Use Tijolo Inteiro, Meio Tijolo e Fiadas defasadas (0,19 m) para amarração resistente',
  },
  concrete: {
    label: '4. Caixaria & Betoneira',
    hint: 'Ajuste o tamanho da fôrma, trave as escoras, misture na betoneira, lance e aguarde a cura',
  },
  wood: {
    label: '5. Madeira & Telhado',
    hint: 'Posicione madeiras, pregue as junções com o Martelo e cubra com telhas cerâmicas',
  },
  finish: {
    label: '6. Chapisco, Reboco & Contrapiso',
    hint: 'Aplique Chapisco primeiro, depois Reboco liso, e execute o Contrapiso nivelado nos ambientes',
  },
};

export const STAGE_PIECES: Record<Exclude<ConstructionStage, 'dig'>, PieceType[]> = {
  foundation: ['foundation_beam', 'foundation_pad', 'foundation_pile', 'concrete_column', 'concrete_lintel'],
  brick: ['brick_full', 'brick_half', 'brick_course', 'window_frame'],
  concrete: ['formwork_foundation', 'formwork_column', 'formwork_beam', 'formwork_slab'],
  wood: ['wood_beam', 'wood_rafter', 'wood_lath', 'wood_post', 'roof_tiles'],
  finish: ['floor_screed'],
};

export const WIND_LABELS: Record<number, { label: string; speedKmh: number; forceN: number }> = {
  0: { label: 'Sem Vento', speedKmh: 0, forceN: 0 },
  1: { label: 'Brisa Forte', speedKmh: 45, forceN: 320 },
  2: { label: 'Ventania', speedKmh: 95, forceN: 1200 },
  3: { label: 'Vendaval', speedKmh: 150, forceN: 3200 },
};

export function createStarterBlueprint(): BlueprintPlan {
  return {
    name: 'Planta Base 3×3m + Varanda',
    pillars: [
      { id: 'bp_p1', x: -3.0, z: -1.5, size: 0.32 },
      { id: 'bp_p2', x: 0.0, z: -1.5, size: 0.32 },
      { id: 'bp_p3', x: -3.0, z: 1.5, size: 0.32 },
      { id: 'bp_p4', x: 0.0, z: 1.5, size: 0.32 },
      { id: 'bp_p5', x: 2.6, z: 1.5, size: 0.32 },
    ],
    beams: [
      { id: 'bp_b1', x1: -3.0, z1: -1.5, x2: 0.0, z2: -1.5 },
      { id: 'bp_b2', x1: -3.0, z1: 1.5, x2: 0.0, z2: 1.5 },
      { id: 'bp_b3', x1: -3.0, z1: -1.5, x2: -3.0, z2: 1.5 },
      { id: 'bp_b4', x1: 0.0, z1: -1.5, x2: 0.0, z2: 1.5 },
    ],
    walls: [
      { id: 'bp_w1', x1: -3.0, z1: -1.5, x2: 0.0, z2: -1.5, kind: 'wall' },
      { id: 'bp_w2', x1: -3.0, z1: -1.5, x2: -3.0, z2: 1.5, kind: 'wall' },
      { id: 'bp_w3', x1: -3.0, z1: 1.5, x2: -1.5, z2: 1.5, kind: 'window' },
      { id: 'bp_w4', x1: -1.5, z1: 1.5, x2: 0.0, z2: 1.5, kind: 'door' },
      { id: 'bp_w5', x1: 0.0, z1: -1.5, x2: 0.0, z2: 1.5, kind: 'wall' },
    ],
    screedZones: [{ id: 'bp_s1', x1: -2.85, z1: -1.35, x2: -0.15, z2: 1.35 }],
  };
}

export function createEmptyBlueprint(name = 'Nova Planta Baixa'): BlueprintPlan {
  return {
    name,
    pillars: [],
    beams: [],
    walls: [],
    screedZones: [],
  };
}

export function getPieceBaseDimensions(
  piece: Pick<PlacedPiece, 'type' | 'customDimensions'>,
): [number, number, number] {
  return piece.customDimensions ?? PIECE_CATALOG[piece.type].dimensions;
}

export function getRotatedDimensions(
  type: PieceType,
  rotationQuarter: 0 | 1 | 2 | 3,
  customDimensions?: [number, number, number],
): [number, number, number] {
  const [w, h, d] = customDimensions ?? PIECE_CATALOG[type].dimensions;
  return rotationQuarter % 2 === 1 ? [d, h, w] : [w, h, d];
}

export function getFormworkConcreteLiters(
  type: PieceType,
  dims?: [number, number, number],
): number {
  const [W, H, D] = dims ?? PIECE_CATALOG[type].dimensions;
  if (type === 'floor_screed') {
    return Math.max(30, Math.round(W * H * D * 1000));
  }
  const innerW = Math.max(0.08, W - 0.055);
  const innerD = Math.max(0.08, D - 0.055);
  const innerH = type === 'formwork_beam' || type === 'formwork_slab' ? Math.max(0.06, H - 0.03) : H;
  return Math.max(25, Math.round(innerW * innerH * innerD * 1000));
}

export function getRequiredBracesCount(
  type: PieceType,
  dims?: [number, number, number],
): number {
  const [W, H, D] = dims ?? PIECE_CATALOG[type].dimensions;
  if (type === 'floor_screed') return 0;
  if (type === 'formwork_slab') {
    const area = W * D;
    return Math.max(2, Math.min(6, Math.ceil(area / 1.4)));
  }
  if (type === 'formwork_beam' || type === 'formwork_foundation') {
    return Math.max(1, Math.min(5, Math.ceil(Math.max(W, D) / 1.15)));
  }
  return Math.max(1, Math.min(4, Math.ceil(H / 1.25)));
}

export function createDefaultPricingConfig(): PricingConfig {
  const pieceUnitPrices = {} as Record<PieceType, number>;
  for (const key of Object.keys(PIECE_CATALOG) as PieceType[]) {
    pieceUnitPrices[key] = PIECE_CATALOG[key].costBrl;
  }
  return {
    budgetBrl: DEFAULT_BUDGET_BRL,
    laborHourlyRateBrl: 65,
    laborHoursOverride: null,
    demolitionLossPercent: 0,
    excavationPerM3: EXCAVATION_COST_PER_M3,
    lastroPerCell: LASTRO_CELL_COST_BRL,
    formworkBoardPerM2: 68,
    formworkBraceBrl: 28,
    steelRebarPerKg: 9.5,
    chapiscoPerM2: 18,
    rebocoPerM2: 26,
    screedPerM2: 34,
    cementBagBrl: 38,
    sandPartBrl: 14,
    gravelPartBrl: 18,
    waterLiterBrl: 0.15,
    pieceUnitPrices,
  };
}

export function getFormworkBoardAreaM2(
  type: PieceType,
  dims?: [number, number, number],
): number {
  const [W, H, D] = dims ?? PIECE_CATALOG[type].dimensions;
  if (type === 'formwork_slab') {
    return Number((W * D + 2 * (W + D) * H).toFixed(2));
  }
  if (type === 'formwork_beam') {
    return Number((W * D + 2 * (W * H + D * H)).toFixed(2));
  }
  return Number((2 * (W * H + D * H)).toFixed(2));
}

export function getScreedAreaM2(dims?: [number, number, number]): number {
  const [W, , D] = dims ?? PIECE_CATALOG.floor_screed.dimensions;
  return Number((W * D).toFixed(2));
}

export function getScreedCostBrl(
  dims?: [number, number, number],
  pricing?: PricingConfig,
): number {
  const area = getScreedAreaM2(dims);
  const rate = pricing?.screedPerM2 ?? 34;
  return Math.round(area * rate);
}

export function getCoatedFaceAreaM2(piece: Pick<PlacedPiece, 'type' | 'customDimensions'>): number {
  const [W, H, D] = getPieceBaseDimensions(piece);
  if (piece.type === 'concrete_column' || piece.type === 'formwork_column') {
    return Number((2 * (W + D) * H).toFixed(2));
  }
  return Number((2 * W * H).toFixed(2));
}

export function getPieceSteelKg(
  piece: Pick<PlacedPiece, 'type' | 'customDimensions'>,
): number {
  switch (piece.type) {
    case 'foundation_beam':
      return 10;
    case 'foundation_pad':
      return 22;
    case 'foundation_pile':
      return 42;
    case 'concrete_column':
      return 24;
    case 'concrete_lintel':
      return 9;
    case 'formwork_foundation':
    case 'formwork_column':
    case 'formwork_beam':
    case 'formwork_slab':
      return Math.max(
        4,
        Math.round(getFormworkConcreteLiters(piece.type, piece.customDimensions) * 0.085),
      );
    default:
      return 0;
  }
}

export function getFormworkCostBrl(
  type: PieceType,
  dims?: [number, number, number],
  bracedOrCount?: boolean | number,
  pricing?: PricingConfig,
): number {
  const boardRate = pricing?.formworkBoardPerM2 ?? 68;
  const braceRate = pricing?.formworkBraceBrl ?? 28;
  const area = getFormworkBoardAreaM2(type, dims);
  const braceCount =
    typeof bracedOrCount === 'number'
      ? bracedOrCount
      : bracedOrCount
        ? getRequiredBracesCount(type, dims)
        : 0;
  return Math.round(area * boardRate + braceCount * braceRate);
}

export function getPieceCostBrl(
  piece: PlacedPiece,
  pricing?: PricingConfig,
): number {
  const item = PIECE_CATALOG[piece.type];
  if (item.isFormwork) {
    const braceNum =
      typeof piece.braceCount === 'number'
        ? piece.braceCount
        : piece.braced
          ? getRequiredBracesCount(piece.type, piece.customDimensions)
          : 0;
    return getFormworkCostBrl(piece.type, piece.customDimensions, braceNum, pricing);
  }
  if (item.isScreed) {
    return getScreedCostBrl(piece.customDimensions, pricing);
  }
  return pricing?.pieceUnitPrices[piece.type] ?? item.costBrl;
}

export function getPieceTotalValueBrl(
  piece: PlacedPiece,
  pricing: PricingConfig,
): number {
  const baseCost = getPieceCostBrl(piece, pricing);
  const steelCost = Math.round(getPieceSteelKg(piece) * pricing.steelRebarPerKg);
  const fArea = getCoatedFaceAreaM2(piece);
  const chapiscoCost = piece.coating?.hasChapisco ? Math.round(fArea * pricing.chapiscoPerM2) : 0;
  const rebocoCost = piece.coating?.hasReboco ? Math.round(fArea * pricing.rebocoPerM2) : 0;
  return baseCost + steelCost + chapiscoCost + rebocoCost;
}

export function evaluateConcreteMix(
  recipe: ConcreteMixRecipe,
  pricing?: PricingConfig,
): {
  strengthMPa: number;
  qualityLabel: string;
  qualityClass: 'strong' | 'moderate' | 'weak';
  ratioText: string;
  yieldLiters: number;
  batchCostBrl: number;
} {
  const c = Math.max(1, recipe.cementBags);
  const sandRatio = recipe.sandParts / c;
  const gravelRatio = recipe.gravelParts / c;
  const waterPerBag = recipe.waterLiters / c;

  const sandPenalty = Math.abs(sandRatio - 2.0) * 3.8;
  const gravelPenalty = Math.abs(gravelRatio - 3.0) * 3.2;
  const waterPenalty =
    waterPerBag > 24
      ? (waterPerBag - 24) * 1.15
      : waterPerBag < 16
        ? (16 - waterPerBag) * 1.4
        : 0;

  const rawMPa = Math.max(
    7,
    Math.min(34, Math.round(31 - sandPenalty - gravelPenalty - waterPenalty)),
  );
  const ratioText = `1 : ${sandRatio.toFixed(1)} : ${gravelRatio.toFixed(1)}`;
  const yieldLiters = Math.round(
    c * 45 + recipe.sandParts * 32 + recipe.gravelParts * 38 + recipe.waterLiters * 0.7,
  );

  const cementPrice = pricing?.cementBagBrl ?? 38;
  const sandPrice = pricing?.sandPartBrl ?? 14;
  const gravelPrice = pricing?.gravelPartBrl ?? 18;
  const waterPrice = pricing?.waterLiterBrl ?? 0.15;

  const batchCostBrl = Math.round(
    recipe.cementBags * cementPrice +
      recipe.sandParts * sandPrice +
      recipe.gravelParts * gravelPrice +
      recipe.waterLiters * waterPrice,
  );

  if (rawMPa >= 23) {
    return {
      strengthMPa: rawMPa,
      qualityLabel: `Estrutural (${rawMPa} MPa)`,
      qualityClass: 'strong',
      ratioText,
      yieldLiters,
      batchCostBrl,
    };
  }
  if (rawMPa >= 15) {
    return {
      strengthMPa: rawMPa,
      qualityLabel: `Médio (${rawMPa} MPa)`,
      qualityClass: 'moderate',
      ratioText,
      yieldLiters,
      batchCostBrl,
    };
  }
  return {
    strengthMPa: rawMPa,
    qualityLabel: waterPerBag > 24 ? `Traço Aguado (${rawMPa} MPa)` : `Traço Fraco (${rawMPa} MPa)`,
    qualityClass: 'weak',
    ratioText,
    yieldLiters,
    batchCostBrl,
  };
}

export function computeCostBreakdown(
  terrain: TerrainState,
  pieces: PlacedPiece[],
  mixerUsage: MixerUsageTotals,
  pricing: PricingConfig,
  demolitionLossBrl = 0,
): CostBreakdown {
  const step = terrain.sizeMeters / (terrain.gridResolution - 1);
  const cellArea = step * step;
  let excavatedVolumeM3 = 0;
  let lastroCount = 0;

  for (let i = 0; i < terrain.heights.length; i++) {
    const h = terrain.heights[i];
    if (h < -0.01) {
      excavatedVolumeM3 += -h * cellArea;
    }
    if (terrain.prepared[i]) {
      lastroCount++;
    }
  }

  const excavationBrl = Math.round(
    excavatedVolumeM3 * pricing.excavationPerM3 + lastroCount * pricing.lastroPerCell,
  );

  let foundationsBrl = 0;
  let masonryBrl = 0;
  let formworkBrl = 0;
  let woodRoofBrl = 0;
  let screedBrl = 0;
  let screedAreaM2 = 0;
  let chapiscoAreaM2 = 0;
  let rebocoAreaM2 = 0;
  let steelKg = 0;
  let estimatedLaborHours = excavatedVolumeM3 * 0.45 + lastroCount * 0.04;

  for (const pc of pieces) {
    const item = PIECE_CATALOG[pc.type];
    const cost = getPieceCostBrl(pc, pricing);
    steelKg += getPieceSteelKg(pc);

    if (item.isFormwork) {
      formworkBrl += cost;
      estimatedLaborHours += 0.85 + (pc.concrete?.filled ? 0.45 : 0);
    } else if (item.isScreed) {
      screedBrl += cost;
      const area = getScreedAreaM2(pc.customDimensions);
      screedAreaM2 += area;
      estimatedLaborHours += 0.4 + area * 0.14 + (pc.screedLeveled ? 0.35 : 0);
    } else if (item.stage === 'foundation') {
      foundationsBrl += cost;
      estimatedLaborHours += 0.9;
    } else if (item.stage === 'brick') {
      masonryBrl += cost;
      estimatedLaborHours +=
        pc.type === 'window_frame' ? 0.7 : pc.type === 'brick_course' ? 0.22 : 0.06;
    } else if (item.stage === 'wood') {
      woodRoofBrl += cost;
      estimatedLaborHours += 0.5 + (pc.nailedToIds?.length ?? 0) * 0.08;
    }

    if (pc.coating?.hasChapisco) {
      const fArea = getCoatedFaceAreaM2(pc);
      chapiscoAreaM2 += fArea;
      estimatedLaborHours += fArea * 0.12;
    }
    if (pc.coating?.hasReboco) {
      const fArea = getCoatedFaceAreaM2(pc);
      rebocoAreaM2 += fArea;
      estimatedLaborHours += fArea * 0.24;
    }
  }

  const coatingBrl = Math.round(
    chapiscoAreaM2 * pricing.chapiscoPerM2 + rebocoAreaM2 * pricing.rebocoPerM2,
  );

  const concreteMixerBrl = Math.round(
    mixerUsage.cementBags * pricing.cementBagBrl +
      mixerUsage.sandParts * pricing.sandPartBrl +
      mixerUsage.gravelParts * pricing.gravelPartBrl +
      mixerUsage.waterLiters * pricing.waterLiterBrl,
  );

  const steelBrl = Math.round(steelKg * pricing.steelRebarPerKg);
  const roundedEstHours = Number(estimatedLaborHours.toFixed(1));
  const laborHours =
    pricing.laborHoursOverride !== null
      ? Math.max(0, pricing.laborHoursOverride)
      : roundedEstHours;
  const laborBrl = Math.round(laborHours * pricing.laborHourlyRateBrl);

  const totalSpentBrl =
    excavationBrl +
    foundationsBrl +
    masonryBrl +
    formworkBrl +
    concreteMixerBrl +
    woodRoofBrl +
    coatingBrl +
    screedBrl +
    steelBrl +
    laborBrl +
    Math.max(0, Math.round(demolitionLossBrl));
  const budgetBrl = pricing.budgetBrl;
  const remainingBrl = budgetBrl - totalSpentBrl;

  return {
    excavationBrl,
    excavatedVolumeM3: Number(excavatedVolumeM3.toFixed(2)),
    lastroCount,
    foundationsBrl,
    masonryBrl,
    formworkBrl,
    concreteMixerBrl,
    woodRoofBrl,
    coatingBrl,
    chapiscoAreaM2: Number(chapiscoAreaM2.toFixed(1)),
    rebocoAreaM2: Number(rebocoAreaM2.toFixed(1)),
    screedBrl,
    screedAreaM2: Number(screedAreaM2.toFixed(1)),
    steelKg,
    steelBrl,
    laborHours,
    estimatedLaborHours: roundedEstHours,
    laborBrl,
    demolitionLossBrl: Math.max(0, Math.round(demolitionLossBrl)),
    totalSpentBrl,
    budgetBrl,
    remainingBrl,
    overBudget: remainingBrl < 0,
  };
}
