import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Compass,
  Crosshair,
  Download,
  Droplets,
  FastForward,
  Hammer,
  HardHat,
  HelpCircle,
  Home,
  Layers,
  Magnet,
  Maximize2,
  MousePointer2,
  Package,
  Paintbrush,
  PenTool,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Ruler,
  Shovel,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Wallet,
  Wind,
  X,
} from 'lucide-react';
import {
  evaluateConcreteMix,
  FORMWORK_LIMITS,
  getFormworkBoardAreaM2,
  getFormworkConcreteLiters,
  getFormworkCostBrl,
  getPieceBaseDimensions,
  getPieceCostBrl,
  getPieceTotalValueBrl,
  getRequiredBracesCount,
  getScreedAreaM2,
  getScreedCostBrl,
  PIECE_CATALOG,
  SCREED_LIMITS,
  STAGE_LABELS,
  STAGE_ORDER,
  STAGE_PIECES,
  WIND_LABELS,
} from '../data/catalog';
import {
  ActiveTool,
  AppMode,
  BlueprintPlan,
  ConcreteMixRecipe,
  ConstructionStage,
  CostBreakdown,
  FormworkPieceType,
  LateralTab,
  MeasurementRecord,
  MixerUsageTotals,
  PieceType,
  PlacedPiece,
  PricingConfig,
  ProjectMetrics,
  SimTool,
  SiteSelection,
  WindLevel,
} from '../types/construction';
import { DraftingBoard2D } from './DraftingBoard2D';
import { PieceIcon } from './PieceIcons';

interface EngineeringHUDProps {
  mode: AppMode;
  stage: ConstructionStage;
  activeTool: ActiveTool;
  lateralTab: LateralTab;
  sidebarCollapsed: boolean;
  metrics: ProjectMetrics;
  costBreakdown: CostBreakdown;
  pricing: PricingConfig;
  mixerUsage: MixerUsageTotals;
  pieces: PlacedPiece[];
  blueprint: BlueprintPlan;
  gabaritoVisible: boolean;
  selectedType: PieceType;
  rotationQuarter: 0 | 1 | 2 | 3;
  smartSnap: boolean;
  simTool: SimTool;
  windLevel: WindLevel;
  muted: boolean;
  ghostHint: string | null;
  statusBanner: string | null;
  mixRecipe: ConcreteMixRecipe;
  isMixing: boolean;
  readyConcreteLiters: number;
  readyConcreteMPa: number;
  formworkSizes: Record<FormworkPieceType, [number, number, number]>;
  screedSize: [number, number, number];
  selectedFormworkId: string | null;
  selection: SiteSelection | null;
  measurements: MeasurementRecord[];
  onToggleMode: () => void;
  onSelectLateralTab: (tab: LateralTab) => void;
  onToggleSidebar: () => void;
  onSelectStage: (stage: ConstructionStage) => void;
  onSelectTool: (tool: ActiveTool) => void;
  onSelectType: (type: PieceType) => void;
  onRotate: () => void;
  onToggleSmartSnap: () => void;
  onSelectSimTool: (tool: SimTool) => void;
  onSelectWindLevel: (level: WindLevel) => void;
  onUpdateMixRecipe: (next: ConcreteMixRecipe) => void;
  onMixConcreteBatch: () => void;
  onAdvanceCure: () => void;
  onUpdateFormworkSize: (
    type: FormworkPieceType,
    axisIndex: 0 | 1 | 2,
    value: number,
  ) => void;
  onUpdateScreedSize: (axisIndex: 0 | 1 | 2, value: number) => void;
  onAutoFitScreed: () => void;
  onSelectFormwork: (id: string | null) => void;
  onClearSelection: () => void;
  onDeleteSelected: () => void;
  onStripFormwork: (id: string) => void;
  onStripCoating: (id: string) => void;
  onResetDemolitionLoss: () => void;
  onChangeBlueprint: (next: BlueprintPlan) => void;
  onToggleGabarito: () => void;
  onSaveBlueprint: () => void;
  onUpdatePricing: (updater: (prev: PricingConfig) => PricingConfig) => void;
  onResetPricing: () => void;
  onRemoveMeasurement: (id: string) => void;
  onClearMeasurements: () => void;
  onLoadSample: () => void;
  onResetSite: () => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onToggleMute: () => void;
}

function formatMass(kg: number): string {
  if (kg >= 10000) {
    return `${(kg / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} t`;
  }
  return `${kg.toLocaleString('pt-BR')} kg`;
}

function formatCurrency(brl: number, decimals = 0): string {
  return brl.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

interface PriceInputRowProps {
  label: string;
  unit?: string;
  value: number;
  step?: number;
  onChange: (next: number) => void;
}

const PriceInputRow: React.FC<PriceInputRowProps> = ({
  label,
  unit = 'R$',
  value,
  step = 1,
  onChange,
}) => (
  <label className="flex items-center justify-between gap-2 rounded bg-slate-950/90 px-2 py-1 text-[11px]">
    <span className="text-slate-300 truncate">{label}</span>
    <div className="flex items-center gap-1 shrink-0">
      <span className="text-[10px] text-slate-500">{unit}</span>
      <input
        type="number"
        min={0}
        step={step}
        value={Number.isFinite(value) ? value : 0}
        onChange={(e) => {
          const v = parseFloat(e.target.value);
          if (!Number.isNaN(v) && v >= 0) {
            onChange(v);
          } else if (e.target.value === '') {
            onChange(0);
          }
        }}
        className="w-20 rounded border border-slate-700/90 bg-slate-900 px-1.5 py-0.5 text-right font-mono text-[11px] text-white tabular-nums focus:border-emerald-400 focus:outline-none"
      />
    </div>
  </label>
);

export const EngineeringHUD: React.FC<EngineeringHUDProps> = ({
  mode,
  stage,
  activeTool,
  lateralTab,
  sidebarCollapsed,
  metrics,
  costBreakdown,
  pricing,
  mixerUsage,
  pieces,
  blueprint,
  gabaritoVisible,
  selectedType,
  rotationQuarter,
  smartSnap,
  simTool,
  windLevel,
  muted,
  ghostHint,
  statusBanner,
  mixRecipe,
  isMixing,
  readyConcreteLiters,
  readyConcreteMPa,
  formworkSizes,
  screedSize,
  selectedFormworkId,
  selection,
  measurements,
  onToggleMode,
  onSelectLateralTab,
  onToggleSidebar,
  onSelectStage,
  onSelectTool,
  onSelectType,
  onRotate,
  onToggleSmartSnap,
  onSelectSimTool,
  onSelectWindLevel,
  onUpdateMixRecipe,
  onMixConcreteBatch,
  onAdvanceCure,
  onUpdateFormworkSize,
  onUpdateScreedSize,
  onAutoFitScreed,
  onSelectFormwork,
  onClearSelection,
  onDeleteSelected,
  onStripFormwork,
  onStripCoating,
  onResetDemolitionLoss,
  onChangeBlueprint,
  onToggleGabarito,
  onSaveBlueprint,
  onUpdatePricing,
  onResetPricing,
  onRemoveMeasurement,
  onClearMeasurements,
  onLoadSample,
  onResetSite,
  onExportJson,
  onImportJson,
  onToggleMute,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [priceSection, setPriceSection] = useState<'all' | 'inputs' | 'pieces'>('all');
  const mixEval = evaluateConcreteMix(mixRecipe, pricing);

  const stepMix = (
    key: keyof ConcreteMixRecipe,
    delta: number,
    min: number,
    max: number,
  ) => {
    onUpdateMixRecipe({
      ...mixRecipe,
      [key]: Math.max(min, Math.min(max, mixRecipe[key] + delta)),
    });
  };

  // Determine active formwork type and dimensions (either selected placed piece or template)
  const selectedFormworkPiece = useMemo(
    () =>
      selectedFormworkId
        ? pieces.find((p) => p.id === selectedFormworkId && PIECE_CATALOG[p.type].isFormwork) ?? null
        : null,
    [pieces, selectedFormworkId],
  );

  const activeFormworkType: FormworkPieceType = selectedFormworkPiece
    ? (selectedFormworkPiece.type as FormworkPieceType)
    : PIECE_CATALOG[selectedType].isFormwork
      ? (selectedType as FormworkPieceType)
      : 'formwork_column';

  const activeFormworkDims = selectedFormworkPiece
    ? getPieceBaseDimensions(selectedFormworkPiece)
    : formworkSizes[activeFormworkType];

  const activeFormworkLimits = FORMWORK_LIMITS[activeFormworkType];
  const activeReqLiters = getFormworkConcreteLiters(activeFormworkType, activeFormworkDims);
  const activeReqBraces = getRequiredBracesCount(activeFormworkType, activeFormworkDims);
  const activeBoardArea = getFormworkBoardAreaM2(activeFormworkType, activeFormworkDims);
  const activeBraceInput = selectedFormworkPiece
    ? (selectedFormworkPiece.braceCount ?? (selectedFormworkPiece.braced ? activeReqBraces : 0))
    : false;
  const activeEstCost = getFormworkCostBrl(
    activeFormworkType,
    activeFormworkDims,
    activeBraceInput,
    pricing,
  );

  const placedFormworks = useMemo(
    () => pieces.filter((p) => PIECE_CATALOG[p.type].isFormwork),
    [pieces],
  );

  const itemizedSummary = useMemo(() => {
    const counts = new Map<PieceType, { count: number; costBrl: number }>();
    for (const pc of pieces) {
      const prev = counts.get(pc.type) ?? { count: 0, costBrl: 0 };
      counts.set(pc.type, {
        count: prev.count + 1,
        costBrl: prev.costBrl + getPieceCostBrl(pc, pricing),
      });
    }
    return Array.from(counts.entries()).sort((a, b) => b[1].costBrl - a[1].costBrl);
  }, [pieces, pricing]);

  const budgetPercent =
    costBreakdown.budgetBrl > 0
      ? Math.min(100, Math.round((costBreakdown.totalSpentBrl / costBreakdown.budgetBrl) * 100))
      : 100;

  const inspectorData = useMemo(() => {
    if (!selection || mode !== 'build') return null;

    if (selection.kind === 'measurement') {
      const m = measurements.find((rec) => rec.id === selection.id);
      if (!m) return null;
      return {
        kindLabel: 'Medição (Trena 3D)',
        title: `Medição ${m.distanceM.toFixed(2)} m`,
        dimensions: `Total: ${m.distanceM.toFixed(2)} m · Horiz: ${m.horizontalM.toFixed(2)} m · ΔY: ${m.deltaYM >= 0 ? '+' : ''}${m.deltaYM.toFixed(2)} m`,
        material: 'Linha de Cota / Trena Laser 3D',
        state: 'Registrada no canteiro',
        stateTone: 'text-amber-300',
        costBrl: 0,
        lossBrl: 0,
        refundBrl: 0,
        deleteLabel: 'Excluir Medição (Del)',
        canStripFormwork: false,
        stripFormworkReady: false,
        canStripCoating: false,
        pieceId: null as string | null,
      };
    }

    if (selection.kind === 'excavation') {
      return {
        kindLabel: 'Terreno Escavado',
        title: 'Vala / Cava no Solo',
        dimensions: `${selection.widthM.toFixed(2)} × ${selection.depthSpanM.toFixed(2)} m · Prof. máx -${selection.minDepthM.toFixed(2)} m`,
        material:
          selection.lastroCount > 0 ? 'Solo Escavado + Lastro de Brita' : 'Solo Escavado Natural',
        state: `Vol: ${selection.volumeM3.toFixed(2)} m³ · Área: ${selection.areaM2.toFixed(2)} m² · ${
          selection.lastroCount > 0
            ? `Lastro em ${selection.lastroCount} pts`
            : 'Sem lastro de brita'
        }`,
        stateTone: selection.lastroCount > 0 ? 'text-emerald-300' : 'text-amber-300',
        costBrl: selection.costBrl,
        lossBrl: 0,
        refundBrl: selection.costBrl,
        deleteLabel: 'Aterrar / Excluir Vala (Del)',
        canStripFormwork: false,
        stripFormworkReady: false,
        canStripCoating: false,
        pieceId: null as string | null,
      };
    }

    const piece = pieces.find((p) => p.id === selection.id);
    if (!piece) return null;
    const item = PIECE_CATALOG[piece.type];
    const [W, H, D] = getPieceBaseDimensions(piece);
    const totalBrl = getPieceTotalValueBrl(piece, pricing);
    const lossBrl = Math.round(totalBrl * (pricing.demolitionLossPercent / 100));
    const refundBrl = Math.max(0, totalBrl - lossBrl);

    let material = 'Concreto Armado';
    let state = 'Assentado no canteiro';
    let stateTone = 'text-slate-200';
    let canStripFormwork = false;
    let stripFormworkReady = false;

    if (item.isFormwork) {
      const reqB = getRequiredBracesCount(piece.type, piece.customDimensions);
      const appB = piece.braceCount ?? (piece.braced ? reqB : 0);
      const reqL = getFormworkConcreteLiters(piece.type, piece.customDimensions);
      const pouredL = piece.concrete?.pouredLiters ?? 0;

      if (piece.concrete?.stripped) {
        material = 'Concreto Armado Curado (Desformado)';
        state = `Concretado e curado (${Math.round(piece.concrete.curePercent)}% · ${piece.concrete.strengthMPa} MPa)`;
        stateTone = 'text-emerald-300';
      } else if (piece.concrete?.filled) {
        material = 'Caixaria Compensado + Concreto';
        canStripFormwork = true;
        stripFormworkReady = piece.concrete.curePercent >= 65;
        if (piece.concrete.leaked) {
          state = `Concreto vazou/estufou (${Math.round(piece.concrete.curePercent)}% · ${piece.concrete.strengthMPa} MPa)`;
          stateTone = 'text-rose-300';
        } else if (piece.concrete.curePercent < 65) {
          state = `Concreto curando (${pouredL}/${reqL} L · ${Math.round(piece.concrete.curePercent)}% · ${piece.concrete.strengthMPa} MPa)`;
          stateTone = 'text-amber-300';
        } else {
          state = `Curado (${Math.round(piece.concrete.curePercent)}% · ${piece.concrete.strengthMPa} MPa) — pronto p/ desformar`;
          stateTone = 'text-emerald-300';
        }
      } else {
        material = 'Caixaria (Tábuas + Armadura CA-50)';
        state = `Caixaria vazia · Travas ${appB}/${reqB} · Volume ${reqL} L`;
        stateTone = appB >= reqB ? 'text-sky-300' : 'text-amber-300';
      }
    } else if (item.isScreed) {
      material = 'Argamassa de Contrapiso';
      if (!piece.concrete?.filled) {
        state = 'Placa demarcada (vazia)';
        stateTone = 'text-amber-300';
      } else if (!piece.screedLeveled) {
        state = `Preenchido (${Math.round(piece.concrete.curePercent)}%) — falta sarrafear`;
        stateTone = 'text-amber-300';
      } else {
        state = `Sarrafeado e nivelado (${Math.round(piece.concrete.curePercent)}% · ${piece.concrete.strengthMPa} MPa)`;
        stateTone = 'text-emerald-300';
      }
    } else if (item.isFoundation) {
      material = 'Concreto Armado Estrutural';
      state = `Base mínima -${(item.minDepthMeters ?? 0.25).toFixed(2)} m · Cap. ${((item.loadCapacityKg ?? 4500) / 1000).toFixed(1)} t`;
      stateTone = 'text-emerald-300';
    } else if (item.isMasonry) {
      material =
        piece.type === 'window_frame'
          ? 'Aço Galvanizado + Vidro Temperado'
          : 'Tijolo Cerâmico + Argamassa';
      if (piece.coating?.hasReboco && piece.coating.rebocoDetached) {
        state = 'Reboco aplicado SEM chapisco (desplaca na física)';
        stateTone = 'text-rose-300';
      } else if (piece.coating?.hasReboco) {
        state = 'Alvenaria com Chapisco + Reboco liso';
        stateTone = 'text-emerald-300';
      } else if (piece.coating?.hasChapisco) {
        state = 'Alvenaria com Chapisco (pronta p/ Reboco)';
        stateTone = 'text-amber-300';
      } else {
        state = 'Alvenaria aparente (sem revestimento)';
        stateTone = 'text-slate-200';
      }
    } else if (item.isWood) {
      material = 'Madeira Maciça Estrutural';
      const nails = piece.nailLocalPositions?.length ?? 0;
      const supports = piece.nailedToIds?.length ?? 0;
      state =
        nails > 0
          ? `Pregada (${nails} prego(s) · ${supports} apoio(s))`
          : 'Madeira solta (use Martelo para pregar)';
      stateTone = nails > 0 ? 'text-emerald-300' : 'text-amber-300';
    } else if (piece.type === 'roof_tiles') {
      material = 'Telha Cerâmica';
      state = 'Cobertura posicionada';
      stateTone = 'text-emerald-300';
    }

    if (item.canCoat && !item.isMasonry && (piece.coating?.hasChapisco || piece.coating?.hasReboco)) {
      if (piece.coating.hasReboco && piece.coating.rebocoDetached) {
        state += ' · Reboco s/ chapisco!';
        stateTone = 'text-rose-300';
      } else if (piece.coating.hasReboco) {
        state += ' · Rebocado';
      } else if (piece.coating.hasChapisco) {
        state += ' · Chapiscado';
      }
    }

    const hitLayerTag =
      selection.hitCoating === 'reboco'
        ? ' · Camada: Reboco'
        : selection.hitCoating === 'chapisco'
          ? ' · Camada: Chapisco'
          : '';

    return {
      kindLabel: `${STAGE_LABELS[item.stage]?.label ?? 'Estrutura'}${hitLayerTag}`,
      title: item.label,
      dimensions: `${W.toFixed(2)} × ${H.toFixed(2)} × ${D.toFixed(2)} m · ${piece.rotationQuarter * 90}°`,
      material,
      state,
      stateTone,
      costBrl: totalBrl,
      lossBrl,
      refundBrl,
      deleteLabel: canStripFormwork
        ? 'Demolir / Excluir peça inteira (Del)'
        : 'Excluir Objeto (Del)',
      canStripFormwork,
      stripFormworkReady,
      canStripCoating: Boolean(piece.coating?.hasChapisco || piece.coating?.hasReboco),
      pieceId: piece.id,
    };
  }, [selection, mode, measurements, pieces, pricing]);

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3">
      {/* Top Compact Engineering Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-xl border border-slate-700/80 bg-slate-950/95 px-3 py-2 shadow-lg">
          <div className="flex items-center gap-2 pr-2 border-r border-slate-800">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-400">
              <HardHat className="h-4 w-4" />
            </div>
            <div className="leading-tight">
              <div className="text-xs font-bold tracking-wide text-slate-100 whitespace-nowrap">
                ArchiStruct 3D
              </div>
              <div className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
                {mode === 'build' ? 'Execução em Etapas' : 'Física Rapier3D'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div>
              <div className="text-[10px] text-slate-400">Peso Obra</div>
              <div className="font-mono font-semibold text-slate-100 tabular-nums">
                {formatMass(metrics.totalMassKg)}
              </div>
            </div>
            <div className="h-6 w-px bg-slate-800" />
            <button
              type="button"
              onClick={() => {
                onSelectLateralTab('budget');
                if (sidebarCollapsed) onToggleSidebar();
              }}
              className="text-left hover:opacity-85 cursor-pointer"
              title="Abrir aba de Valores e Orçamento"
            >
              <div className="text-[10px] text-slate-400">Gasto / Orçamento</div>
              <div
                className={`font-mono font-semibold tabular-nums ${
                  costBreakdown.overBudget ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {formatCurrency(costBreakdown.totalSpentBrl)} /{' '}
                {formatCurrency(costBreakdown.budgetBrl)}
              </div>
            </button>
            <div className="h-6 w-px bg-slate-800" />
            <div>
              <div className="text-[10px] text-slate-400">Peças</div>
              <div className="font-mono font-semibold text-slate-100 tabular-nums">
                {metrics.pieceCount}
              </div>
            </div>
            {metrics.unbondedBrickCount > 0 && mode === 'build' && (
              <>
                <div className="h-6 w-px bg-slate-800" />
                <div>
                  <div className="text-[10px] text-amber-400">Juntas s/ Amarr.</div>
                  <div className="font-mono font-semibold text-amber-300 tabular-nums">
                    {metrics.unbondedBrickCount}
                  </div>
                </div>
              </>
            )}
            {metrics.detachedRebocoCount > 0 && mode === 'build' && (
              <>
                <div className="h-6 w-px bg-slate-800" />
                <div>
                  <div className="text-[10px] text-rose-400">Reboco s/ Chap.</div>
                  <div className="font-mono font-semibold text-rose-300 tabular-nums">
                    {metrics.detachedRebocoCount}
                  </div>
                </div>
              </>
            )}
            {mode === 'simulate' && (
              <>
                <div className="h-6 w-px bg-slate-800" />
                <div>
                  <div className="text-[10px] text-slate-400">Instáveis</div>
                  <div
                    className={`font-mono font-semibold tabular-nums ${
                      metrics.unstableCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                    }`}
                  >
                    {metrics.unstableCount}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Mode Toggle & Project Utilities */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleMode}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold tracking-wide shadow-lg transition-colors cursor-pointer border whitespace-nowrap ${
              mode === 'build'
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 border-amber-300/60'
                : 'bg-sky-500 hover:bg-sky-400 text-slate-950 border-sky-300/60'
            }`}
          >
            {mode === 'build' ? (
              <>
                <Play className="h-3.5 w-3.5 fill-current" />
                Testar Física
              </>
            ) : (
              <>
                <Hammer className="h-3.5 w-3.5" />
                Voltar p/ Obra
              </>
            )}
          </button>

          <div className="flex items-center gap-1 rounded-xl border border-slate-700/80 bg-slate-950/95 p-1 shadow-lg">
            <button
              type="button"
              onClick={onLoadSample}
              title="Carregar Obra Modelo"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Home className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden md:inline">Obra Modelo</span>
            </button>

            <button
              type="button"
              onClick={onResetSite}
              title="Resetar Terreno e Obra"
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-rose-950/70 hover:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Resetar</span>
            </button>

            <div className="h-4 w-px bg-slate-800 mx-0.5" />

            <button
              type="button"
              onClick={onExportJson}
              title="Exportar Projeto JSON"
              className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5 text-sky-400" />
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Importar Projeto JSON"
              className="rounded-lg p-1.5 text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-emerald-400" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportJson(file);
                  e.target.value = '';
                }
              }}
            />

            <div className="h-4 w-px bg-slate-800 mx-0.5" />

            <button
              type="button"
              onClick={onToggleMute}
              title={muted ? 'Ativar Áudio' : 'Silenciar Áudio'}
              className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {muted ? (
                <VolumeX className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowHelp((v) => !v)}
              title="Controles e Ajuda"
              className={`rounded-lg p-1.5 transition-colors cursor-pointer ${
                showHelp ? 'bg-slate-800 text-amber-400' : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Middle Area: Collapsible Left Lateral Panel + Clear 3D Center */}
      <div className="relative flex-1 flex items-start justify-between my-2 min-h-0">
        {mode === 'build' && (
          <aside className="pointer-events-auto flex items-start gap-1.5 max-h-full">
            {!sidebarCollapsed && (
              <div
                className={`flex flex-col max-w-[90vw] max-h-[calc(100vh-120px)] rounded-xl border border-slate-700/85 bg-slate-950/96 shadow-2xl overflow-hidden transition-all ${
                  lateralTab === 'drafting' ? 'w-[430px]' : 'w-[350px]'
                }`}
              >
                {/* Lateral Panel Main Tabs: Obra, Prancheta 2D, Valores */}
                <div className="grid grid-cols-3 border-b border-slate-800 bg-slate-900/90 p-1 gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectLateralTab('tools')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                      lateralTab === 'tools'
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Hammer className="h-3.5 w-3.5" />
                    <span>Obra</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectLateralTab('drafting')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                      lateralTab === 'drafting'
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <PenTool className="h-3.5 w-3.5" />
                    <span>Prancheta</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectLateralTab('budget')}
                    className={`flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-semibold cursor-pointer transition-colors ${
                      lateralTab === 'budget'
                        ? 'bg-emerald-500 text-slate-950'
                        : costBreakdown.overBudget
                          ? 'text-rose-300 hover:bg-slate-800'
                          : 'text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    <Wallet className="h-3.5 w-3.5" />
                    <span>Valores</span>
                    {costBreakdown.overBudget && (
                      <AlertTriangle className="h-3 w-3 text-rose-400" />
                    )}
                  </button>
                </div>

                {/* Lateral Scrollable Content */}
                <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
                  {lateralTab === 'drafting' ? (
                    <DraftingBoard2D
                      blueprint={blueprint}
                      gabaritoVisible={gabaritoVisible}
                      onChangeBlueprint={onChangeBlueprint}
                      onToggleGabarito={onToggleGabarito}
                      onSaveBlueprint={onSaveBlueprint}
                    />
                  ) : lateralTab === 'tools' ? (
                    <>
                      {/* Quick Global Site Tools: Selecionar/Inspecionar + Trena, Girar, Snap, Demolir */}
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onSelectTool(activeTool === 'select' ? 'place' : 'select')
                          }
                          title="Selecionar, inspecionar ficha técnica e excluir objetos no canteiro (Tecla V ou Esc)"
                          className={`flex w-full items-center justify-center gap-2 rounded-lg border py-1.5 px-2.5 text-[11px] font-bold cursor-pointer transition-colors ${
                            activeTool === 'select'
                              ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                              : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/50'
                          }`}
                        >
                          <MousePointer2 className="h-3.5 w-3.5 text-cyan-300" />
                          <span>Selecionar / Inspecionar (V · Esc)</span>
                        </button>

                        <div className="grid grid-cols-4 gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              onSelectTool(activeTool === 'measure' ? 'place' : 'measure')
                            }
                            title="Trena 3D para medir distâncias e cotas (Tecla M)"
                            className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                              activeTool === 'measure'
                                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                            }`}
                          >
                            <Ruler className="h-3.5 w-3.5 mb-0.5 text-amber-400" />
                            Trena (M)
                          </button>

                          <button
                            type="button"
                            onClick={onRotate}
                            title="Rotacionar peça 90° (Tecla R)"
                            className="flex flex-col items-center justify-center rounded-lg border border-slate-800 bg-slate-900 py-1.5 text-[10px] font-semibold text-slate-300 hover:bg-slate-800 cursor-pointer"
                          >
                            <RotateCw className="h-3.5 w-3.5 mb-0.5 text-sky-400" />
                            {rotationQuarter * 90}° (R)
                          </button>

                          <button
                            type="button"
                            onClick={onToggleSmartSnap}
                            title="Encaixe arquitetônico inteligente"
                            className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                              smartSnap
                                ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-300'
                                : 'border-slate-800 bg-slate-900 text-slate-400'
                            }`}
                          >
                            <Magnet className="h-3.5 w-3.5 mb-0.5" />
                            Snap
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              onSelectTool(activeTool === 'demolish' ? 'place' : 'demolish')
                            }
                            title="Remover peça (Tecla X)"
                            className={`flex flex-col items-center justify-center rounded-lg border py-1.5 text-[10px] font-semibold cursor-pointer transition-colors ${
                              activeTool === 'demolish'
                                ? 'border-rose-500 bg-rose-500/20 text-rose-200'
                                : 'border-slate-800 bg-slate-900 text-slate-300 hover:text-rose-300'
                            }`}
                          >
                            <Trash2 className="h-3.5 w-3.5 mb-0.5" />
                            Demolir (X)
                          </button>
                        </div>
                      </div>

                      {/* Tape Measure Readings Panel when active or when measurements exist */}
                      {(activeTool === 'measure' || measurements.length > 0) && (
                        <div className="rounded-lg border border-amber-500/35 bg-slate-900/90 p-2 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-300">
                              <Ruler className="h-3.5 w-3.5" />
                              <span>Medições da Trena ({measurements.length})</span>
                            </div>
                            {measurements.length > 0 && (
                              <button
                                type="button"
                                onClick={onClearMeasurements}
                                className="text-[10px] font-medium text-slate-400 hover:text-rose-300 cursor-pointer"
                              >
                                Limpar tudo
                              </button>
                            )}
                          </div>

                          {measurements.length === 0 ? (
                            <p className="text-[11px] text-slate-400 leading-snug">
                              Clique em dois pontos (solo, vala, fundação ou parede) para medir vãos e desníveis em 3D.
                            </p>
                          ) : (
                            <div className="space-y-1 max-h-28 overflow-y-auto">
                              {measurements.map((m, idx) => (
                                <div
                                  key={m.id}
                                  className="flex items-center justify-between rounded bg-slate-950/90 px-2 py-1 text-[11px]"
                                >
                                  <div className="font-mono tabular-nums text-slate-200">
                                    <span className="text-amber-400 font-bold">#{idx + 1}</span>{' '}
                                    {m.distanceM.toFixed(2)} m{' '}
                                    <span className="text-slate-400 text-[10px]">
                                      (H: {m.horizontalM.toFixed(2)}m · ΔY:{' '}
                                      {m.deltaYM >= 0 ? '+' : ''}
                                      {m.deltaYM.toFixed(2)}m)
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => onRemoveMeasurement(m.id)}
                                    className="text-slate-500 hover:text-rose-400 cursor-pointer"
                                    title="Remover medição"
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* 5 Construction Stages Selector */}
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Etapas da Construção
                        </div>
                        <div className="flex flex-col gap-1">
                          {STAGE_ORDER.map((st) => {
                            const active =
                              stage === st &&
                              activeTool !== 'demolish' &&
                              activeTool !== 'measure' &&
                              activeTool !== 'select';
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() => onSelectStage(st)}
                                className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold cursor-pointer transition-colors ${
                                  active
                                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                    : 'border-slate-800/90 bg-slate-900/70 text-slate-300 hover:bg-slate-800'
                                }`}
                              >
                                <span>{STAGE_LABELS[st].label}</span>
                                <ChevronRight
                                  className={`h-3.5 w-3.5 ${
                                    active ? 'text-amber-300' : 'text-slate-600'
                                  }`}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Stage-Specific Tools & Pieces */}
                      <div className="border-t border-slate-800 pt-2.5 space-y-2.5">
                        {stage === 'dig' ? (
                          <div className="space-y-2">
                            <button
                              type="button"
                              onClick={() => onSelectTool('dig_trench')}
                              className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                                activeTool === 'dig_trench'
                                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <Shovel className="h-4 w-4 text-amber-400 shrink-0" />
                              <div className="text-left">
                                <div>Cavar Valas / Buracos (Pá)</div>
                                <div className="text-[10px] font-normal text-slate-400">
                                  Limite técnico: -1,50 m
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => onSelectTool('prepare_bed')}
                              className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                                activeTool === 'prepare_bed'
                                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <Layers className="h-4 w-4 text-emerald-400 shrink-0" />
                              <div className="text-left">
                                <div>Regularizar / Lastro (Brita)</div>
                                <div className="text-[10px] font-normal text-slate-400">
                                  Prepara fundo firme da cava
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => onSelectTool('backfill')}
                              className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                                activeTool === 'backfill'
                                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800'
                              }`}
                            >
                              <RotateCcw className="h-4 w-4 text-sky-400 shrink-0" />
                              <div className="text-left">
                                <div>Aterrar Solo</div>
                                <div className="text-[10px] font-normal text-slate-400">
                                  Recompõe nível do terreno
                                </div>
                              </div>
                            </button>
                          </div>
                        ) : stage === 'concrete' ? (
                          <div className="space-y-2.5">
                            {/* Formwork Pieces Grid */}
                            <div className="grid grid-cols-2 gap-1.5">
                              {STAGE_PIECES.concrete.map((type) => {
                                const item = PIECE_CATALOG[type];
                                const isSelected = activeTool === 'place' && selectedType === type;
                                return (
                                  <button
                                    key={type}
                                    type="button"
                                    onClick={() => {
                                      onSelectFormwork(null);
                                      onSelectType(type);
                                    }}
                                    className={`flex items-center gap-2 rounded-lg border px-2 py-2 text-left transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                                        : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
                                    }`}
                                  >
                                    <PieceIcon
                                      type={type}
                                      className={`h-5 w-5 shrink-0 ${
                                        isSelected ? 'text-amber-400' : 'text-slate-300'
                                      }`}
                                    />
                                    <div className="min-w-0">
                                      <div className="text-[11px] font-semibold truncate">
                                        {item.shortLabel}
                                      </div>
                                      <div className="text-[10px] text-slate-400 font-mono">
                                        {formatCurrency(
                                          getFormworkCostBrl(
                                            type,
                                            formworkSizes[type as FormworkPieceType],
                                            false,
                                            pricing,
                                          ),
                                        )}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Resizable Formwork Dimensions Editor */}
                            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2 space-y-2">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-sky-300">
                                  <Sliders className="h-3.5 w-3.5" />
                                  <span>
                                    {selectedFormworkPiece
                                      ? `Editando ${PIECE_CATALOG[selectedFormworkPiece.type].shortLabel}`
                                      : `Tamanho: ${PIECE_CATALOG[activeFormworkType].shortLabel}`}
                                  </span>
                                </div>
                                {selectedFormworkPiece && (
                                  <button
                                    type="button"
                                    onClick={() => onSelectFormwork(null)}
                                    className="text-[10px] text-amber-400 hover:underline cursor-pointer"
                                  >
                                    Nova fôrma
                                  </button>
                                )}
                              </div>

                              {([0, 1, 2] as const).map((axis) => (
                                <div key={axis} className="space-y-0.5">
                                  <div className="flex justify-between text-[10px] text-slate-300">
                                    <span>{activeFormworkLimits.labels[axis]}</span>
                                    <span className="font-mono font-semibold tabular-nums text-white">
                                      {activeFormworkDims[axis].toFixed(2)} m
                                    </span>
                                  </div>
                                  <input
                                    type="range"
                                    min={activeFormworkLimits.min[axis]}
                                    max={activeFormworkLimits.max[axis]}
                                    step={activeFormworkLimits.step[axis]}
                                    value={activeFormworkDims[axis]}
                                    disabled={Boolean(selectedFormworkPiece?.concrete?.filled)}
                                    onChange={(e) =>
                                      onUpdateFormworkSize(
                                        activeFormworkType,
                                        axis,
                                        parseFloat(e.target.value),
                                      )
                                    }
                                    className="w-full accent-amber-400 cursor-pointer disabled:opacity-40"
                                  />
                                </div>
                              ))}

                              <div className="flex items-center justify-between pt-1 border-t border-slate-800 text-[10px] font-mono tabular-nums text-slate-300">
                                <span>{activeBoardArea} m² tab. · {activeReqLiters} L</span>
                                <span>Travas: {activeReqBraces}x</span>
                                <span className="text-emerald-400">
                                  {formatCurrency(activeEstCost)}
                                </span>
                              </div>
                            </div>

                            {/* Placed Formwork Quick Selector */}
                            {placedFormworks.length > 0 && (
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold text-slate-400">
                                  Fôrmas na obra (clique p/ redimensionar):
                                </div>
                                <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                                  {placedFormworks.map((fw, idx) => {
                                    const reqB = getRequiredBracesCount(
                                      fw.type,
                                      fw.customDimensions,
                                    );
                                    const appB = fw.braceCount ?? (fw.braced ? reqB : 0);
                                    const reqL = getFormworkConcreteLiters(
                                      fw.type,
                                      fw.customDimensions,
                                    );
                                    const poured = fw.concrete?.pouredLiters ?? 0;
                                    const isSel = selectedFormworkId === fw.id;
                                    return (
                                      <button
                                        key={fw.id}
                                        type="button"
                                        onClick={() => onSelectFormwork(isSel ? null : fw.id)}
                                        className={`rounded border px-2 py-1 text-[10px] font-mono tabular-nums cursor-pointer ${
                                          isSel
                                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                            : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
                                        }`}
                                      >
                                        #{idx + 1} {PIECE_CATALOG[fw.type].shortLabel} · T:{appB}/{reqB} ·{' '}
                                        {poured}/{reqL}L
                                        {fw.concrete?.filled
                                          ? ` (${Math.round(fw.concrete.curePercent)}%)`
                                          : ''}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Formwork Execution Actions */}
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectTool(activeTool === 'nail' ? 'place' : 'nail')
                                }
                                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                                  activeTool === 'nail'
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                    : 'border-amber-500/40 bg-amber-950/35 text-amber-300 hover:bg-amber-900/40'
                                }`}
                              >
                                <Hammer className="h-3.5 w-3.5 shrink-0" />
                                Travar Fôrma
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  onSelectTool(
                                    activeTool === 'pour_concrete' ? 'place' : 'pour_concrete',
                                  )
                                }
                                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                                  activeTool === 'pour_concrete'
                                    ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                                    : 'border-sky-500/40 bg-sky-950/35 text-sky-300 hover:bg-sky-900/40'
                                }`}
                              >
                                <Droplets className="h-3.5 w-3.5 shrink-0" />
                                Lançar ({readyConcreteLiters}L)
                              </button>

                              <button
                                type="button"
                                onClick={onAdvanceCure}
                                className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                              >
                                <FastForward className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                Avançar Cura
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  onSelectTool(
                                    activeTool === 'strip_formwork' ? 'place' : 'strip_formwork',
                                  )
                                }
                                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                                  activeTool === 'strip_formwork'
                                    ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                <Unlock className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                Desformar
                              </button>
                            </div>

                            {/* Concrete Mixer Proportion Controls (Betoneira) */}
                            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2 space-y-2 text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="font-bold text-amber-400">
                                  Betoneira ({mixEval.ratioText})
                                </span>
                                <span
                                  className={`font-mono font-semibold ${
                                    mixEval.qualityClass === 'strong'
                                      ? 'text-emerald-400'
                                      : mixEval.qualityClass === 'moderate'
                                        ? 'text-amber-300'
                                        : 'text-rose-400'
                                  }`}
                                >
                                  {mixEval.qualityLabel}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <div className="flex items-center justify-between rounded bg-slate-950 px-2 py-1">
                                  <span className="text-slate-400">Cimento</span>
                                  <div className="flex items-center gap-1 font-mono">
                                    <button
                                      type="button"
                                      onClick={() => stepMix('cementBags', -1, 1, 4)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <span className="w-7 text-center tabular-nums">
                                      {mixRecipe.cementBags}sc
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => stepMix('cementBags', 1, 1, 4)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between rounded bg-slate-950 px-2 py-1">
                                  <span className="text-slate-400">Areia</span>
                                  <div className="flex items-center gap-1 font-mono">
                                    <button
                                      type="button"
                                      onClick={() => stepMix('sandParts', -1, 1, 6)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <span className="w-6 text-center tabular-nums">
                                      {mixRecipe.sandParts}p
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => stepMix('sandParts', 1, 1, 6)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between rounded bg-slate-950 px-2 py-1">
                                  <span className="text-slate-400">Brita</span>
                                  <div className="flex items-center gap-1 font-mono">
                                    <button
                                      type="button"
                                      onClick={() => stepMix('gravelParts', -1, 1, 6)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <span className="w-6 text-center tabular-nums">
                                      {mixRecipe.gravelParts}p
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => stepMix('gravelParts', 1, 1, 6)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>

                                <div className="flex items-center justify-between rounded bg-slate-950 px-2 py-1">
                                  <span className="text-slate-400">Água</span>
                                  <div className="flex items-center gap-1 font-mono">
                                    <button
                                      type="button"
                                      onClick={() => stepMix('waterLiters', -4, 12, 48)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      -
                                    </button>
                                    <span className="w-7 text-center tabular-nums">
                                      {mixRecipe.waterLiters}L
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => stepMix('waterLiters', 4, 12, 48)}
                                      className="h-4 w-4 rounded bg-slate-800 text-slate-200 cursor-pointer"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center justify-between text-[10px] text-slate-400 font-mono tabular-nums">
                                <span>Rende: {mixEval.yieldLiters} L</span>
                                <span>Custo traço: {formatCurrency(mixEval.batchCostBrl)}</span>
                              </div>

                              <button
                                type="button"
                                disabled={isMixing}
                                onClick={onMixConcreteBatch}
                                className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 py-1.5 font-bold text-slate-950 cursor-pointer transition-colors"
                              >
                                <RefreshCw
                                  className={`h-3.5 w-3.5 ${isMixing ? 'animate-spin' : ''}`}
                                />
                                {isMixing
                                  ? 'Misturando na Betoneira...'
                                  : `Misturar (+${mixEval.yieldLiters} L)`}
                              </button>

                              <div className="flex justify-between text-[10px] text-sky-300 font-mono tabular-nums">
                                <span>Concreto pronto: {readyConcreteLiters} L</span>
                                <span>Resistência: {readyConcreteMPa} MPa</span>
                              </div>
                            </div>
                          </div>
                        ) : stage === 'finish' ? (
                          /* Stage 6: Sequential Wall Coating (Chapisco -> Reboco) & Contrapiso */
                          <div className="space-y-2.5">
                            {/* Sequential 2-Stage Coating */}
                            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold text-amber-300">
                                  Revestimento em 2 Etapas
                                </span>
                                <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                                  {costBreakdown.chapiscoAreaM2}m² / {costBreakdown.rebocoAreaM2}m²
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectTool(
                                      activeTool === 'apply_chapisco' ? 'place' : 'apply_chapisco',
                                    )
                                  }
                                  className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left cursor-pointer transition-colors ${
                                    activeTool === 'apply_chapisco'
                                      ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                      : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-amber-500/50'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                                    <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                                    <span>1. Chapisco</span>
                                  </div>
                                  <span className="text-[9px] text-slate-400 mt-0.5">
                                    Camada áspera aderente
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectTool(
                                      activeTool === 'apply_reboco' ? 'place' : 'apply_reboco',
                                    )
                                  }
                                  className={`flex flex-col items-start rounded-lg border px-2.5 py-2 text-left cursor-pointer transition-colors ${
                                    activeTool === 'apply_reboco'
                                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                      : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-emerald-500/50'
                                  }`}
                                >
                                  <div className="flex items-center gap-1.5 text-[11px] font-bold">
                                    <Paintbrush className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                                    <span>2. Reboco</span>
                                  </div>
                                  <span className="text-[9px] text-slate-400 mt-0.5">
                                    Exige chapisco antes
                                  </span>
                                </button>
                              </div>

                              {metrics.detachedRebocoCount > 0 && (
                                <div className="flex items-start gap-1.5 rounded border border-rose-500/50 bg-rose-950/60 px-2 py-1.5 text-[10px] text-rose-200">
                                  <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
                                  <span>
                                    {metrics.detachedRebocoCount} parede(s) com reboco sem chapisco —
                                    desplacará na simulação física!
                                  </span>
                                </div>
                              )}
                            </div>

                            {/* Floor Screed (Contrapiso) */}
                            <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 space-y-2">
                              <div className="flex items-center justify-between">
                                <span className="text-[11px] font-bold text-emerald-300">
                                  Contrapiso Nivelado
                                </span>
                                <span className="text-[10px] font-mono text-emerald-400 tabular-nums">
                                  {formatCurrency(getScreedCostBrl(screedSize, pricing))}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => onSelectType('floor_screed')}
                                className={`flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                                  activeTool === 'place' && selectedType === 'floor_screed'
                                    ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                    : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-slate-500'
                                }`}
                              >
                                <PieceIcon
                                  type="floor_screed"
                                  className="h-5 w-5 text-emerald-400 shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-semibold">
                                    Posicionar Placa de Contrapiso
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                                    {getScreedAreaM2(screedSize)} m² ·{' '}
                                    {getFormworkConcreteLiters('floor_screed', screedSize)} L
                                  </div>
                                </div>
                              </button>

                              {/* Screed Size Sliders + Auto-Fit */}
                              <div className="space-y-1.5 pt-1">
                                {([0, 1, 2] as const).map((axis) => (
                                  <div key={axis} className="space-y-0.5">
                                    <div className="flex justify-between text-[10px] text-slate-300">
                                      <span>{SCREED_LIMITS.labels[axis]}</span>
                                      <span className="font-mono font-semibold text-white tabular-nums">
                                        {screedSize[axis].toFixed(2)} m
                                      </span>
                                    </div>
                                    <input
                                      type="range"
                                      min={SCREED_LIMITS.min[axis]}
                                      max={SCREED_LIMITS.max[axis]}
                                      step={SCREED_LIMITS.step[axis]}
                                      value={screedSize[axis]}
                                      onChange={(e) =>
                                        onUpdateScreedSize(axis, parseFloat(e.target.value))
                                      }
                                      className="w-full accent-emerald-400 cursor-pointer"
                                    />
                                  </div>
                                ))}

                                <button
                                  type="button"
                                  onClick={onAutoFitScreed}
                                  className="flex w-full items-center justify-center gap-1.5 rounded border border-sky-500/40 bg-sky-950/40 py-1 text-[10px] font-semibold text-sky-200 hover:bg-sky-900/50 cursor-pointer"
                                >
                                  <Maximize2 className="h-3 w-3" />
                                  Ajustar ao Ambiente / Gabarito
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-800">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectTool(
                                      activeTool === 'pour_concrete' ? 'place' : 'pour_concrete',
                                    )
                                  }
                                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10px] font-semibold cursor-pointer ${
                                    activeTool === 'pour_concrete'
                                      ? 'border-sky-400 bg-sky-500/25 text-sky-200'
                                      : 'border-sky-500/40 bg-sky-950/35 text-sky-300 hover:bg-sky-900/40'
                                  }`}
                                >
                                  <Droplets className="h-3.5 w-3.5 shrink-0" />
                                  Lançar ({readyConcreteLiters}L)
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    onSelectTool(
                                      activeTool === 'level_screed' ? 'place' : 'level_screed',
                                    )
                                  }
                                  className={`flex items-center justify-center gap-1 rounded-lg border py-1.5 text-[10px] font-semibold cursor-pointer ${
                                    activeTool === 'level_screed'
                                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                                      : 'border-emerald-500/40 bg-emerald-950/35 text-emerald-300 hover:bg-emerald-900/40'
                                  }`}
                                >
                                  <Layers className="h-3.5 w-3.5 shrink-0" />
                                  Sarrafear / Nivelar
                                </button>

                                <button
                                  type="button"
                                  disabled={isMixing}
                                  onClick={onMixConcreteBatch}
                                  className="flex items-center justify-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/15 py-1.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/25 cursor-pointer disabled:opacity-50"
                                >
                                  <RefreshCw
                                    className={`h-3 w-3 ${isMixing ? 'animate-spin' : ''}`}
                                  />
                                  Betoneira (+{mixEval.yieldLiters}L)
                                </button>

                                <button
                                  type="button"
                                  onClick={onAdvanceCure}
                                  className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-950 py-1.5 text-[10px] font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
                                >
                                  <FastForward className="h-3 w-3 text-emerald-400" />
                                  Avançar Cura
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          /* Foundation / Brick / Wood Piece Selection */
                          <div className="space-y-2">
                            {stage === 'wood' && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectTool(activeTool === 'nail' ? 'place' : 'nail')
                                }
                                className={`flex w-full items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer transition-colors ${
                                  activeTool === 'nail'
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                                    : 'border-amber-500/40 bg-amber-950/35 text-amber-300 hover:bg-amber-900/40'
                                }`}
                              >
                                <Hammer className="h-4 w-4 text-amber-400 shrink-0" />
                                <div className="text-left">
                                  <div>Pregar Madeiras (Martelo)</div>
                                  <div className="text-[10px] font-normal text-amber-200/80">
                                    Fixar junções antes do telhado
                                  </div>
                                </div>
                              </button>
                            )}

                            <div className="grid grid-cols-1 gap-1.5">
                              {STAGE_PIECES[stage].map((type) => {
                                const item = PIECE_CATALOG[type];
                                const isSelected =
                                  activeTool === 'place' && selectedType === type;
                                return (
                                  <button
                                    key={type}
                                    type="button"
                                    onClick={() => onSelectType(type)}
                                    className={`flex items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors cursor-pointer ${
                                      isSelected
                                        ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                                        : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-600'
                                    }`}
                                  >
                                    <PieceIcon
                                      type={type}
                                      className={`h-6 w-6 shrink-0 ${
                                        isSelected ? 'text-amber-400' : 'text-slate-300'
                                      }`}
                                    />
                                    <div className="flex-1 min-w-0">
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-xs font-semibold truncate">
                                          {item.label}
                                        </span>
                                        <span className="font-mono text-[11px] font-semibold text-emerald-400 tabular-nums shrink-0">
                                          {formatCurrency(pricing.pieceUnitPrices[type] ?? item.costBrl)}
                                        </span>
                                      </div>
                                      <div className="text-[10px] text-slate-400 truncate">
                                        {item.isFoundation
                                          ? `Mín -${(item.minDepthMeters ?? 0.25).toFixed(2)}m · Cap ${((item.loadCapacityKg ?? 4500) / 1000).toFixed(1)}t`
                                          : `${item.dimensions[0].toFixed(2)}×${item.dimensions[1].toFixed(2)}×${item.dimensions[2].toFixed(2)}m · ${item.massKg}kg`}
                                      </div>
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    /* Dedicated Editable "Valores" (Budget, Unit Prices & Financial Parameters) Tab */
                    <div className="space-y-2.5 text-xs">
                      {/* Editable Budget Ceiling */}
                      <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-200">Orçamento Inicial / Limite</span>
                          <span className="font-mono font-bold text-white tabular-nums">
                            {formatCurrency(costBreakdown.budgetBrl)}
                          </span>
                        </div>

                        <div className="grid grid-cols-4 gap-1">
                          {[10000, 15000, 25000, 40000].map((val) => (
                            <button
                              key={val}
                              type="button"
                              onClick={() =>
                                onUpdatePricing((prev) => ({ ...prev, budgetBrl: val }))
                              }
                              className={`rounded border py-1 font-mono text-[10px] font-semibold cursor-pointer tabular-nums ${
                                costBreakdown.budgetBrl === val
                                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {val / 1000}k
                            </button>
                          ))}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-400 whitespace-nowrap">
                            Limite (R$):
                          </span>
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={pricing.budgetBrl}
                            onChange={(e) => {
                              const parsed = parseFloat(e.target.value);
                              if (!Number.isNaN(parsed) && parsed >= 0) {
                                onUpdatePricing((prev) => ({ ...prev, budgetBrl: parsed }));
                              } else if (e.target.value === '') {
                                onUpdatePricing((prev) => ({ ...prev, budgetBrl: 0 }));
                              }
                            }}
                            className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono text-xs text-white tabular-nums focus:border-emerald-400 focus:outline-none"
                          />
                        </div>
                      </div>

                      {/* Real-Time Financial KPI Summary */}
                      <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 space-y-2">
                        <div className="flex justify-between items-baseline">
                          <span className="text-slate-400">Gasto Total em Tempo Real</span>
                          <span className="font-mono text-sm font-bold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.totalSpentBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between items-baseline">
                          <span className="text-slate-400">Saldo Disponível</span>
                          <span
                            className={`font-mono text-sm font-bold tabular-nums ${
                              costBreakdown.overBudget ? 'text-rose-400' : 'text-emerald-400'
                            }`}
                          >
                            {formatCurrency(costBreakdown.remainingBrl)}
                          </span>
                        </div>

                        <div className="h-2 w-full rounded-full bg-slate-950 overflow-hidden border border-slate-800">
                          <div
                            className={`h-full transition-all ${
                              costBreakdown.overBudget
                                ? 'bg-rose-500'
                                : budgetPercent > 80
                                  ? 'bg-amber-400'
                                  : 'bg-emerald-500'
                            }`}
                            style={{ width: `${budgetPercent}%` }}
                          />
                        </div>

                        {costBreakdown.overBudget && (
                          <div className="flex items-start gap-2 rounded-lg border border-rose-500/60 bg-rose-950/60 p-2 text-[11px] text-rose-200">
                            <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                            <span>
                              Orçamento excedido em{' '}
                              <strong className="font-mono tabular-nums">
                                {formatCurrency(Math.abs(costBreakdown.remainingBrl))}
                              </strong>
                              . Ajuste o limite ou renegocie os valores unitários.
                            </span>
                          </div>
                        )}
                      </div>

                      {/* Cost Breakdown by Stage */}
                      <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                          Resumo por Etapa / Recurso
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">
                            Escavação ({costBreakdown.excavatedVolumeM3} m³) &amp; Lastro (
                            {costBreakdown.lastroCount})
                          </span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.excavationBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">Fundações &amp; Pré-Moldados</span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.foundationsBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">Alvenaria &amp; Esquadrias</span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.masonryBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">Caixarias (Tábuas &amp; Gravatas)</span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.formworkBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">
                            Betoneira ({mixerUsage.cementBags}sc cim.)
                          </span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.concreteMixerBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">
                            Ferro / Armadura ({costBreakdown.steelKg} kg)
                          </span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.steelBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">Madeiramento &amp; Cobertura</span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.woodRoofBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">
                            Chapisco ({costBreakdown.chapiscoAreaM2} m²) &amp; Reboco (
                            {costBreakdown.rebocoAreaM2} m²)
                          </span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.coatingBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px]">
                          <span className="text-slate-300">
                            Contrapiso ({costBreakdown.screedAreaM2} m²)
                          </span>
                          <span className="font-mono font-semibold text-slate-100 tabular-nums">
                            {formatCurrency(costBreakdown.screedBrl)}
                          </span>
                        </div>

                        <div className="flex justify-between text-[11px] pt-1 border-t border-slate-800/80">
                          <span className="text-amber-300">
                            Mão de Obra ({costBreakdown.laborHours.toFixed(1)} h)
                          </span>
                          <span className="font-mono font-semibold text-amber-300 tabular-nums">
                            {formatCurrency(costBreakdown.laborBrl)}
                          </span>
                        </div>

                        {costBreakdown.demolitionLossBrl > 0 && (
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-rose-300">Perda c/ demolições</span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono font-semibold text-rose-300 tabular-nums">
                                {formatCurrency(costBreakdown.demolitionLossBrl)}
                              </span>
                              <button
                                type="button"
                                onClick={onResetDemolitionLoss}
                                className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-slate-300 hover:text-white cursor-pointer"
                                title="Zerar perdas acumuladas de demolição"
                              >
                                Zerar
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* Editable Unit Prices & Financial Parameters */}
                      <div className="rounded-lg border border-emerald-500/35 bg-slate-900/95 p-2.5 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-emerald-300">
                            Tabela Editável de Valores
                          </span>
                          <button
                            type="button"
                            onClick={onResetPricing}
                            className="flex items-center gap-1 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:border-amber-400 hover:text-amber-300 cursor-pointer"
                            title="Restaurar todos os valores padrão"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Restaurar Padrão
                          </button>
                        </div>

                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              ['all', 'Todos'],
                              ['inputs', 'Insumos'],
                              ['pieces', 'Peças'],
                            ] as const
                          ).map(([key, lbl]) => (
                            <button
                              key={key}
                              type="button"
                              onClick={() => setPriceSection(key)}
                              className={`rounded border py-1 text-[10px] font-semibold cursor-pointer ${
                                priceSection === key
                                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>

                        {(priceSection === 'all' || priceSection === 'inputs') && (
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Mão de Obra &amp; Escavação
                            </div>
                            <PriceInputRow
                              label="Mão de obra / hora"
                              unit="R$/h"
                              step={5}
                              value={pricing.laborHourlyRateBrl}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, laborHourlyRateBrl: v }))
                              }
                            />
                            <div className="flex items-center justify-between gap-2 rounded bg-slate-950/90 px-2 py-1 text-[11px]">
                              <span className="text-slate-300 truncate">
                                Horas de obra
                                {pricing.laborHoursOverride === null ? ' (auto)' : ''}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {pricing.laborHoursOverride !== null && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onUpdatePricing((p) => ({
                                        ...p,
                                        laborHoursOverride: null,
                                      }))
                                    }
                                    className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-semibold text-sky-300 hover:bg-slate-700 cursor-pointer"
                                    title={`Voltar para estimativa automática (${costBreakdown.estimatedLaborHours} h)`}
                                  >
                                    Auto
                                  </button>
                                )}
                                <span className="text-[10px] text-slate-500">h</span>
                                <input
                                  type="number"
                                  min={0}
                                  step={0.5}
                                  value={costBreakdown.laborHours}
                                  onChange={(e) => {
                                    const v = parseFloat(e.target.value);
                                    if (!Number.isNaN(v) && v >= 0) {
                                      onUpdatePricing((p) => ({
                                        ...p,
                                        laborHoursOverride: v,
                                      }));
                                    } else if (e.target.value === '') {
                                      onUpdatePricing((p) => ({
                                        ...p,
                                        laborHoursOverride: 0,
                                      }));
                                    }
                                  }}
                                  className="w-20 rounded border border-slate-700/90 bg-slate-900 px-1.5 py-0.5 text-right font-mono text-[11px] text-white tabular-nums focus:border-emerald-400 focus:outline-none"
                                />
                              </div>
                            </div>
                            <PriceInputRow
                              label="Escavação solo"
                              unit="R$/m³"
                              step={5}
                              value={pricing.excavationPerM3}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, excavationPerM3: v }))
                              }
                            />
                            <PriceInputRow
                              label="Lastro de brita"
                              unit="R$/pt"
                              step={1}
                              value={pricing.lastroPerCell}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, lastroPerCell: v }))
                              }
                            />

                            <div className="rounded bg-slate-950/90 px-2 py-1.5 space-y-1">
                              <div className="flex items-center justify-between text-[11px]">
                                <span className="text-slate-300">Perda material na demolição</span>
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    max={100}
                                    step={5}
                                    value={pricing.demolitionLossPercent}
                                    onChange={(e) => {
                                      const v = parseFloat(e.target.value);
                                      if (!Number.isNaN(v)) {
                                        onUpdatePricing((p) => ({
                                          ...p,
                                          demolitionLossPercent: Math.max(0, Math.min(100, v)),
                                        }));
                                      }
                                    }}
                                    className="w-14 rounded border border-slate-700/90 bg-slate-900 px-1.5 py-0.5 text-right font-mono text-[11px] text-white tabular-nums focus:border-emerald-400 focus:outline-none"
                                  />
                                  <span className="text-[10px] text-slate-500">%</span>
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-1 text-[9px] text-slate-400">
                                <span>0% = estorno integral</span>
                                <div className="flex gap-1">
                                  {[0, 25, 50].map((pct) => (
                                    <button
                                      key={pct}
                                      type="button"
                                      onClick={() =>
                                        onUpdatePricing((p) => ({
                                          ...p,
                                          demolitionLossPercent: pct,
                                        }))
                                      }
                                      className={`rounded px-1.5 py-0.5 font-mono cursor-pointer ${
                                        pricing.demolitionLossPercent === pct
                                          ? 'bg-emerald-500/25 text-emerald-200'
                                          : 'bg-slate-800 text-slate-400 hover:text-white'
                                      }`}
                                    >
                                      {pct}%
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>

                            <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Caixaria &amp; Ferro / Armadura
                            </div>
                            <PriceInputRow
                              label="Tábuas p/ caixaria"
                              unit="R$/m²"
                              step={2}
                              value={pricing.formworkBoardPerM2}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, formworkBoardPerM2: v }))
                              }
                            />
                            <PriceInputRow
                              label="Gravata / escora"
                              unit="R$/un"
                              step={2}
                              value={pricing.formworkBraceBrl}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, formworkBraceBrl: v }))
                              }
                            />
                            <PriceInputRow
                              label="Ferro / armadura CA-50"
                              unit="R$/kg"
                              step={0.5}
                              value={pricing.steelRebarPerKg}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, steelRebarPerKg: v }))
                              }
                            />

                            <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Betoneira (Concreto Líquido)
                            </div>
                            <PriceInputRow
                              label="Saco de cimento (50 kg)"
                              unit="R$/sc"
                              step={1}
                              value={pricing.cementBagBrl}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, cementBagBrl: v }))
                              }
                            />
                            <PriceInputRow
                              label="Areia lavada"
                              unit="R$/pt"
                              step={1}
                              value={pricing.sandPartBrl}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, sandPartBrl: v }))
                              }
                            />
                            <PriceInputRow
                              label="Brita 1"
                              unit="R$/pt"
                              step={1}
                              value={pricing.gravelPartBrl}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, gravelPartBrl: v }))
                              }
                            />
                            <PriceInputRow
                              label="Água"
                              unit="R$/L"
                              step={0.05}
                              value={pricing.waterLiterBrl}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, waterLiterBrl: v }))
                              }
                            />

                            <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Revestimento &amp; Contrapiso
                            </div>
                            <PriceInputRow
                              label="Chapisco (etapa 1)"
                              unit="R$/m²"
                              step={1}
                              value={pricing.chapiscoPerM2}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, chapiscoPerM2: v }))
                              }
                            />
                            <PriceInputRow
                              label="Reboco liso (etapa 2)"
                              unit="R$/m²"
                              step={1}
                              value={pricing.rebocoPerM2}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, rebocoPerM2: v }))
                              }
                            />
                            <PriceInputRow
                              label="Contrapiso nivelado"
                              unit="R$/m²"
                              step={2}
                              value={pricing.screedPerM2}
                              onChange={(v) =>
                                onUpdatePricing((p) => ({ ...p, screedPerM2: v }))
                              }
                            />
                          </div>
                        )}

                        {(priceSection === 'all' || priceSection === 'pieces') && (
                          <div className="space-y-1.5">
                            <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Alvenaria &amp; Esquadrias
                            </div>
                            {(['brick_full', 'brick_half', 'brick_course', 'window_frame'] as PieceType[]).map(
                              (type) => (
                                <PriceInputRow
                                  key={type}
                                  label={PIECE_CATALOG[type].label}
                                  unit="R$/un"
                                  step={type === 'window_frame' ? 10 : 1}
                                  value={pricing.pieceUnitPrices[type]}
                                  onChange={(v) =>
                                    onUpdatePricing((p) => ({
                                      ...p,
                                      pieceUnitPrices: { ...p.pieceUnitPrices, [type]: v },
                                    }))
                                  }
                                />
                              ),
                            )}

                            <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Fundações &amp; Pré-Moldados
                            </div>
                            {(
                              [
                                'foundation_beam',
                                'foundation_pad',
                                'foundation_pile',
                                'concrete_column',
                                'concrete_lintel',
                              ] as PieceType[]
                            ).map((type) => (
                              <PriceInputRow
                                key={type}
                                label={PIECE_CATALOG[type].shortLabel}
                                unit="R$/un"
                                step={10}
                                value={pricing.pieceUnitPrices[type]}
                                onChange={(v) =>
                                  onUpdatePricing((p) => ({
                                    ...p,
                                    pieceUnitPrices: { ...p.pieceUnitPrices, [type]: v },
                                  }))
                                }
                              />
                            ))}

                            <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                              Madeiramento &amp; Cobertura
                            </div>
                            {(
                              [
                                'wood_post',
                                'wood_beam',
                                'wood_rafter',
                                'wood_lath',
                                'roof_tiles',
                              ] as PieceType[]
                            ).map((type) => (
                              <PriceInputRow
                                key={type}
                                label={PIECE_CATALOG[type].shortLabel}
                                unit="R$/un"
                                step={5}
                                value={pricing.pieceUnitPrices[type]}
                                onChange={(v) =>
                                  onUpdatePricing((p) => ({
                                    ...p,
                                    pieceUnitPrices: { ...p.pieceUnitPrices, [type]: v },
                                  }))
                                }
                              />
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Itemized Material Quantities */}
                      {itemizedSummary.length > 0 && (
                        <div className="rounded-lg border border-slate-800 bg-slate-900/90 p-2.5 space-y-1">
                          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                            Quantitativo de Peças ({metrics.pieceCount})
                          </div>
                          <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
                            {itemizedSummary.map(([type, data]) => (
                              <div
                                key={type}
                                className="flex justify-between text-[11px] text-slate-300"
                              >
                                <span className="truncate pr-2">
                                  {data.count}× {PIECE_CATALOG[type].shortLabel}
                                </span>
                                <span className="font-mono tabular-nums text-slate-100 shrink-0">
                                  {formatCurrency(data.costBrl)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Lateral Panel Collapse / Expand Button */}
            <button
              type="button"
              onClick={onToggleSidebar}
              title={sidebarCollapsed ? 'Expandir Painel (H)' : 'Recolher Painel (H)'}
              className="flex items-center justify-center h-10 w-8 rounded-xl border border-slate-700/85 bg-slate-950/95 text-slate-200 hover:text-amber-400 shadow-lg cursor-pointer"
            >
              {sidebarCollapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </aside>
        )}

        {/* Right Contextual Column: Help Popover & Selected Object Inspector */}
        <div className="pointer-events-none ml-auto flex flex-col items-end gap-2">
          {showHelp && (
            <div className="pointer-events-auto w-84 rounded-xl border border-slate-700 bg-slate-950/96 p-3.5 text-xs text-slate-200 shadow-2xl">
              <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5 font-semibold text-amber-400">
                <span>Etapas Técnicas &amp; Controles</span>
                <button
                  type="button"
                  onClick={() => setShowHelp(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  Fechar
                </button>
              </div>
              <ul className="space-y-1.5 text-[11px] text-slate-300">
                <li>
                  <strong className="text-white">Câmera:</strong> Esq. gira · Scroll aproxima · Dir. / WASD move
                </li>
                <li>
                  <strong className="text-white">Selecionar (V / Esc):</strong> Inspecione qualquer peça, vala ou medição, desforme ou exclua com Del.
                </li>
                <li>
                  <strong className="text-white">Trena (M):</strong> Clique em 2 pontos (solo, valas ou peças) para medir distâncias em 3D.
                </li>
                <li>
                  <strong className="text-white">Cavar &amp; Lastro:</strong> Limite técnico -1,50 m. Regularize com brita antes da fundação.
                </li>
                <li>
                  <strong className="text-white">Caixaria Ajustável:</strong> Altere C × A × L; o tamanho muda travamentos, litros de concreto e preço.
                </li>
                <li>
                  <strong className="text-white">Valores:</strong> Orçamento, preços unitários e perdas de demolição totalmente editáveis.
                </li>
                <li>
                  <strong className="text-white">Prancheta 2D:</strong> Desenhe, selecione e apague traços da planta projetada no terreno 3D.
                </li>
                <li>
                  <strong className="text-white">Teclas:</strong> V / Esc (Selecionar) · Del (Excluir) · M (Trena) · R (Girar) · X (Demolir) · H (Painel)
                </li>
              </ul>
            </div>
          )}

          {inspectorData && (
            <div className="pointer-events-auto w-80 max-w-[86vw] rounded-xl border border-cyan-500/60 bg-slate-950/96 p-3 text-xs text-slate-200 shadow-2xl space-y-2.5">
              <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-cyan-300 truncate">
                    {inspectorData.kindLabel}
                  </div>
                  <div className="text-sm font-bold text-white leading-tight truncate">
                    {inspectorData.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearSelection}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer shrink-0"
                  title="Fechar inspeção (Esc)"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-1.5 text-[11px]">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400 shrink-0">Dimensões</span>
                  <span className="font-mono text-right text-slate-100 tabular-nums">
                    {inspectorData.dimensions}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400 shrink-0">Material</span>
                  <span className="text-right text-slate-200">{inspectorData.material}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-400 shrink-0">Estado</span>
                  <span className={`text-right font-medium ${inspectorData.stateTone}`}>
                    {inspectorData.state}
                  </span>
                </div>
                <div className="flex justify-between gap-2 pt-1 border-t border-slate-800/80">
                  <span className="text-slate-400">Custo calculado</span>
                  <span className="font-mono font-bold text-emerald-400 tabular-nums">
                    {formatCurrency(inspectorData.costBrl)}
                  </span>
                </div>
                {inspectorData.costBrl > 0 && inspectorData.lossBrl > 0 && (
                  <div className="flex justify-between gap-2 text-[10px] text-slate-400">
                    <span>Estorno ({100 - pricing.demolitionLossPercent}%)</span>
                    <span className="font-mono text-amber-300 tabular-nums">
                      +{formatCurrency(inspectorData.refundBrl)} (perda {formatCurrency(inspectorData.lossBrl)})
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-1.5 pt-1 border-t border-slate-800">
                {inspectorData.canStripFormwork && inspectorData.pieceId && (
                  <button
                    type="button"
                    onClick={() => onStripFormwork(inspectorData.pieceId!)}
                    className={`flex w-full items-center justify-center gap-1.5 rounded-lg border py-1.5 px-2.5 text-[11px] font-bold cursor-pointer transition-colors ${
                      inspectorData.stripFormworkReady
                        ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                        : 'border-amber-500/50 bg-amber-950/40 text-amber-200 hover:bg-amber-900/40'
                    }`}
                  >
                    <Unlock className="h-3.5 w-3.5 shrink-0" />
                    <span>Desformar (manter concreto)</span>
                  </button>
                )}

                {inspectorData.canStripCoating && inspectorData.pieceId && (
                  <button
                    type="button"
                    onClick={() => onStripCoating(inspectorData.pieceId!)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 py-1.5 px-2.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer transition-colors"
                  >
                    <Paintbrush className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                    <span>Remover apenas revestimento</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onDeleteSelected}
                  className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-500/75 bg-rose-500/20 py-1.5 px-2.5 text-[11px] font-bold text-rose-200 hover:bg-rose-500/35 cursor-pointer transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5 shrink-0" />
                  <span>{inspectorData.deleteLabel}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Hint & Physics Test Bar */}
      <div className="flex flex-col items-center gap-2 mt-auto">
        {(statusBanner || ghostHint) && (
          <div
            className={`pointer-events-none rounded-lg border px-3 py-1.5 text-xs font-medium shadow-md ${
              (statusBanner ?? ghostHint)?.includes('Limite') ||
              (statusBanner ?? ghostHint)?.startsWith('Colisão') ||
              (statusBanner ?? ghostHint)?.startsWith('Fora') ||
              (statusBanner ?? ghostHint)?.startsWith('Atenção') ||
              (statusBanner ?? ghostHint)?.includes('VAZOU') ||
              (statusBanner ?? ghostHint)?.includes('SEM CHAPISCO') ||
              (statusBanner ?? ghostHint)?.includes('DESPLACAR')
                ? 'border-amber-500/70 bg-slate-950/95 text-amber-200'
                : 'border-slate-700 bg-slate-950/94 text-slate-200'
            }`}
          >
            {statusBanner ?? ghostHint}
          </div>
        )}

        {mode === 'simulate' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-3 rounded-xl border border-slate-700/85 bg-slate-950/95 px-3 py-2 shadow-2xl">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold text-sky-400 mr-1">Testes:</span>
              <button
                type="button"
                onClick={() => onSelectSimTool('orbit')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  simTool === 'orbit'
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Compass className="h-3.5 w-3.5" />
                Inspecionar
              </button>
              <button
                type="button"
                onClick={() => onSelectSimTool('impact')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  simTool === 'impact'
                    ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Crosshair className="h-3.5 w-3.5" />
                Impacto (355 kg)
              </button>
              <button
                type="button"
                onClick={() => onSelectSimTool('load')}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  simTool === 'load'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <Package className="h-3.5 w-3.5" />
                Soltar Carga (500 kg)
              </button>
            </div>

            <div className="h-5 w-px bg-slate-800 hidden sm:block" />

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="flex items-center gap-1 text-xs font-semibold text-slate-300 mr-1">
                <Wind className="h-3.5 w-3.5 text-sky-400" />
                <span>Vento:</span>
              </div>
              {([0, 1, 2, 3] as WindLevel[]).map((lvl) => {
                const info = WIND_LABELS[lvl];
                const active = windLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => onSelectWindLevel(lvl)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium cursor-pointer transition-colors tabular-nums ${
                      active
                        ? lvl === 0
                          ? 'border-slate-500 bg-slate-800 text-white'
                          : 'border-sky-400 bg-sky-500/25 text-sky-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {lvl === 0 ? 'Off' : `${info.speedKmh} km/h`}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
