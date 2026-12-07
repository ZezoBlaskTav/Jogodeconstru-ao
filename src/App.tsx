import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConstructionViewport } from './components/ConstructionViewport';
import { EngineeringHUD } from './components/EngineeringHUD';
import {
  computeCostBreakdown,
  createDefaultPricingConfig,
  createStarterBlueprint,
  DEFAULT_FORMWORK_SIZES,
  DEFAULT_SCREED_SIZE,
  evaluateConcreteMix,
  getFormworkConcreteLiters,
  getPieceTotalValueBrl,
  getRequiredBracesCount,
  PIECE_CATALOG,
  SCREED_LIMITS,
  STAGE_PIECES,
} from './data/catalog';
import { createFlatTerrain, createStarterSiteProject } from './data/sampleProject';
import { audioSynth } from './engine/audioSynth';
import { restoreExcavationIndices } from './engine/siteEnvironment';
import {
  ActiveTool,
  AppMode,
  BlueprintPlan,
  ConcreteMixRecipe,
  ConstructionStage,
  FormworkPieceType,
  LateralTab,
  MeasurementRecord,
  MixerUsageTotals,
  PieceType,
  PlacedPiece,
  PricingConfig,
  ProjectFileV3,
  ProjectMetrics,
  SimTool,
  SiteSelection,
  TerrainState,
  WindLevel,
} from './types/construction';

const BLUEPRINT_STORAGE_KEY = 'archistruct_blueprint_v1';

function loadSavedBlueprint(): BlueprintPlan {
  try {
    const raw = localStorage.getItem(BLUEPRINT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<BlueprintPlan>;
      if (
        parsed &&
        Array.isArray(parsed.pillars) &&
        Array.isArray(parsed.beams) &&
        Array.isArray(parsed.walls) &&
        Array.isArray(parsed.screedZones)
      ) {
        return {
          name: typeof parsed.name === 'string' ? parsed.name : 'Planta Salva',
          pillars: parsed.pillars,
          beams: parsed.beams,
          walls: parsed.walls,
          screedZones: parsed.screedZones,
        };
      }
    }
  } catch {
    // Fallback to starter blueprint
  }
  return createStarterBlueprint();
}

export default function App() {
  const [starter] = useState(() => createStarterSiteProject());
  const [terrain, setTerrain] = useState<TerrainState>(starter.terrain);
  const [pieces, setPieces] = useState<PlacedPiece[]>(starter.pieces);
  const [mode, setMode] = useState<AppMode>('build');
  const [stage, setStage] = useState<ConstructionStage>('dig');
  const [activeTool, setActiveTool] = useState<ActiveTool>('dig_trench');
  const [lateralTab, setLateralTab] = useState<LateralTab>('tools');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  const [selectedType, setSelectedType] = useState<PieceType>('foundation_beam');
  const [rotationQuarter, setRotationQuarter] = useState<0 | 1 | 2 | 3>(0);
  const [smartSnap, setSmartSnap] = useState<boolean>(true);
  const [simTool, setSimTool] = useState<SimTool>('impact');
  const [windLevel, setWindLevel] = useState<WindLevel>(0);
  const [muted, setMuted] = useState<boolean>(false);
  const [ghostHint, setGhostHint] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const [pricing, setPricing] = useState<PricingConfig>(() => createDefaultPricingConfig());
  const [mixerUsage, setMixerUsage] = useState<MixerUsageTotals>({
    cementBags: 1,
    sandParts: 2,
    gravelParts: 3,
    waterLiters: 20,
  });

  const [mixRecipe, setMixRecipe] = useState<ConcreteMixRecipe>({
    cementBags: 1,
    sandParts: 2,
    gravelParts: 3,
    waterLiters: 20,
  });
  const [isMixing, setIsMixing] = useState<boolean>(false);
  const [readyConcreteLiters, setReadyConcreteLiters] = useState<number>(240);
  const [readyConcreteMPa, setReadyConcreteMPa] = useState<number>(28);

  const [formworkSizes, setFormworkSizes] = useState<
    Record<FormworkPieceType, [number, number, number]>
  >(() => ({
    formwork_foundation: [...DEFAULT_FORMWORK_SIZES.formwork_foundation],
    formwork_column: [...DEFAULT_FORMWORK_SIZES.formwork_column],
    formwork_beam: [...DEFAULT_FORMWORK_SIZES.formwork_beam],
    formwork_slab: [...DEFAULT_FORMWORK_SIZES.formwork_slab],
  }));
  const [screedSize, setScreedSize] = useState<[number, number, number]>(() => [
    ...DEFAULT_SCREED_SIZE,
  ]);
  const [selectedFormworkId, setSelectedFormworkId] = useState<string | null>(null);
  const [selection, setSelection] = useState<SiteSelection | null>(null);
  const [demolitionLossBrl, setDemolitionLossBrl] = useState<number>(0);

  const [blueprint, setBlueprint] = useState<BlueprintPlan>(() => loadSavedBlueprint());
  const [gabaritoVisible, setGabaritoVisible] = useState<boolean>(true);

  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);

  const [metrics, setMetrics] = useState<ProjectMetrics>({
    totalMassKg: 0,
    totalCostBrl: 0,
    pieceCount: 0,
    unnailedWoodCount: 0,
    unbondedBrickCount: 0,
    uncuredConcreteCount: 0,
    detachedRebocoCount: 0,
    unstableCount: 0,
    brokenGlassCount: 0,
  });

  const costBreakdown = useMemo(
    () => computeCostBreakdown(terrain, pieces, mixerUsage, pricing, demolitionLossBrl),
    [terrain, pieces, mixerUsage, pricing, demolitionLossBrl],
  );

  const showBanner = useCallback((msg: string) => {
    setStatusBanner(msg);
  }, []);

  useEffect(() => {
    if (!statusBanner) return;
    const t = window.setTimeout(() => setStatusBanner(null), 3200);
    return () => window.clearTimeout(t);
  }, [statusBanner]);

  // Progressive curing timer in build mode
  useEffect(() => {
    if (mode !== 'build') return;
    const timer = window.setInterval(() => {
      setPieces((prev) => {
        let changed = false;
        const next = prev.map((p) => {
          if (p.concrete?.filled && p.concrete.curePercent < 100) {
            changed = true;
            return {
              ...p,
              concrete: {
                ...p.concrete,
                curePercent: Math.min(100, p.concrete.curePercent + 6),
              },
            };
          }
          return p;
        });
        return changed ? next : prev;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  const handleAddPiece = useCallback((piece: PlacedPiece) => {
    setPieces((prev) => [...prev, piece]);
  }, []);

  const handleRemovePiece = useCallback(
    (id: string) => {
      const target = pieces.find((p) => p.id === id);
      if (target && pricing.demolitionLossPercent > 0) {
        const val = getPieceTotalValueBrl(target, pricing);
        const loss = Math.round(val * (pricing.demolitionLossPercent / 100));
        if (loss > 0) setDemolitionLossBrl((prev) => prev + loss);
      }
      if (selectedFormworkId === id) setSelectedFormworkId(null);
      setSelection((prev) => (prev?.kind === 'piece' && prev.id === id ? null : prev));
      setPieces((prev) =>
        prev
          .filter((p) => p.id !== id)
          .map((p) =>
            p.nailedToIds?.includes(id)
              ? { ...p, nailedToIds: p.nailedToIds.filter((nid) => nid !== id) }
              : p,
          ),
      );
    },
    [pieces, pricing, selectedFormworkId],
  );

  const handleStripCoating = useCallback(
    (id: string) => {
      audioSynth.playRemove();
      setPieces((prev) =>
        prev.map((p) => (p.id === id ? { ...p, coating: undefined } : p)),
      );
      setSelection((prev) =>
        prev?.kind === 'piece' && prev.id === id ? { ...prev, hitCoating: null } : prev,
      );
      showBanner('Revestimento removido — superfície pronta para novo chapisco e reboco');
    },
    [showBanner],
  );

  const handleNailPiece = useCallback(
    (id: string, localNailPos: [number, number, number], neighborIds: string[]) => {
      setPieces((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const mergedLinks = Array.from(new Set([...(p.nailedToIds ?? []), ...neighborIds]));
          const nextNails = [...(p.nailLocalPositions ?? []), localNailPos];
          return {
            ...p,
            nailedToIds: mergedLinks,
            nailLocalPositions: nextNails,
          };
        }),
      );
      showBanner(
        neighborIds.length > 0
          ? `Madeira pregada e travada em ${neighborIds.length} apoio(s)`
          : 'Prego aplicado (sem apoio encostado para travar)',
      );
    },
    [showBanner],
  );

  const handleBraceFormwork = useCallback(
    (id: string) => {
      let msg = 'Travamento aplicado na caixaria';
      setPieces((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const req = getRequiredBracesCount(p.type, p.customDimensions);
          const nextCount = Math.min(req, (p.braceCount ?? (p.braced ? req : 0)) + 1);
          const complete = nextCount >= req;
          msg = complete
            ? `Caixaria totalmente travada (${nextCount}/${req}) — pronta para concretagem!`
            : `Travamento ${nextCount}/${req} aplicado — adicione mais ${req - nextCount} para suportar o concreto líquido`;
          return {
            ...p,
            braceCount: nextCount,
            braced: complete,
          };
        }),
      );
      showBanner(msg);
    },
    [showBanner],
  );

  const handleUpdateFormworkSize = useCallback(
    (type: FormworkPieceType, axisIndex: 0 | 1 | 2, value: number) => {
      if (selectedFormworkId) {
        setPieces((prev) =>
          prev.map((p) => {
            if (p.id !== selectedFormworkId || p.concrete?.filled) return p;
            const curDims = [...(p.customDimensions ?? PIECE_CATALOG[p.type].dimensions)] as [
              number,
              number,
              number,
            ];
            curDims[axisIndex] = Number(value.toFixed(2));
            const reqL = getFormworkConcreteLiters(p.type, curDims);
            const reqB = getRequiredBracesCount(p.type, curDims);
            const appB = p.braceCount ?? (p.braced ? reqB : 0);
            return {
              ...p,
              customDimensions: curDims,
              braced: appB >= reqB,
              concrete: p.concrete
                ? { ...p.concrete, requiredLiters: reqL }
                : {
                    filled: false,
                    pouredLiters: 0,
                    requiredLiters: reqL,
                    curePercent: 0,
                    strengthMPa: 0,
                    leaked: false,
                    stripped: false,
                  },
            };
          }),
        );
        return;
      }

      setFormworkSizes((prev) => {
        const nextArr = [...prev[type]] as [number, number, number];
        nextArr[axisIndex] = Number(value.toFixed(2));
        return { ...prev, [type]: nextArr };
      });
    },
    [selectedFormworkId],
  );

  const handleMixConcreteBatch = useCallback(() => {
    if (isMixing) return;
    const evaluation = evaluateConcreteMix(mixRecipe, pricing);
    const usedRecipe = { ...mixRecipe };
    setIsMixing(true);
    audioSynth.playMixerSpin();
    showBanner(`Misturando na betoneira (${evaluation.ratioText} · +${evaluation.yieldLiters} L)...`);

    window.setTimeout(() => {
      setIsMixing(false);
      setMixerUsage((prev) => ({
        cementBags: prev.cementBags + usedRecipe.cementBags,
        sandParts: prev.sandParts + usedRecipe.sandParts,
        gravelParts: prev.gravelParts + usedRecipe.gravelParts,
        waterLiters: prev.waterLiters + usedRecipe.waterLiters,
      }));
      setReadyConcreteLiters((prev) => {
        const total = prev + evaluation.yieldLiters;
        // Weighted average MPa when adding new batch
        setReadyConcreteMPa((prevMPa) =>
          prev <= 0
            ? evaluation.strengthMPa
            : Math.round((prevMPa * prev + evaluation.strengthMPa * evaluation.yieldLiters) / total),
        );
        return total;
      });
      setActiveTool('pour_concrete');
      showBanner(
        `Lote pronto (+${evaluation.yieldLiters} L · ${evaluation.qualityLabel}) — clique na fôrma para lançar!`,
      );
    }, 1450);
  }, [isMixing, mixRecipe, pricing, showBanner]);

  const handlePourConcrete = useCallback(
    (id: string) => {
      const target = pieces.find((p) => p.id === id);
      if (!target) return;
      const cat = PIECE_CATALOG[target.type];
      if (!cat.isFormwork && !cat.isScreed) return;

      const reqL = getFormworkConcreteLiters(target.type, target.customDimensions);
      const alreadyPoured = target.concrete?.pouredLiters ?? 0;
      const neededL = Math.max(0, reqL - alreadyPoured);

      if (neededL <= 0) {
        showBanner(
          cat.isScreed
            ? 'Este contrapiso já está preenchido — use "Sarrafear / Nivelar"!'
            : 'Esta caixaria já está 100% preenchida com concreto!',
        );
        return;
      }

      if (readyConcreteLiters <= 0) {
        showBanner('Betoneira sem mistura pronta! Clique em "Misturar" para produzir mais litros.');
        return;
      }

      const pourAmount = Math.min(neededL, readyConcreteLiters);
      const newTotalPoured = alreadyPoured + pourAmount;
      setReadyConcreteLiters((prev) => Math.max(0, prev - pourAmount));
      audioSynth.playConcretePour();

      const reqBraces = getRequiredBracesCount(target.type, target.customDimensions);
      const appliedBraces = target.braceCount ?? (target.braced ? reqBraces : 0);
      const leaked = cat.isFormwork ? appliedBraces < reqBraces : false;

      setPieces((prev) =>
        prev.map((p) => {
          if (p.id !== id) return p;
          const prevC = p.concrete;
          return {
            ...p,
            concrete: {
              filled: true,
              pouredLiters: newTotalPoured,
              requiredLiters: reqL,
              curePercent: prevC?.filled ? Math.min(prevC.curePercent, 18) : 12,
              strengthMPa: readyConcreteMPa,
              leaked: leaked || Boolean(prevC?.leaked),
              stripped: false,
            },
          };
        }),
      );

      if (leaked) {
        showBanner(
          `Atenção: fôrma com travamento insuficiente (${appliedBraces}/${reqBraces}) VAZOU/ESTUFOU concreto líquido!`,
        );
      } else if (newTotalPoured < reqL) {
        showBanner(
          `Lançado ${pourAmount} L (${newTotalPoured}/${reqL} L) — misture mais ${reqL - newTotalPoured} L na betoneira para completar!`,
        );
      } else if (cat.isScreed) {
        showBanner(
          `Contrapiso preenchido (${reqL}/${reqL} L) — agora use "Sarrafear / Nivelar"!`,
        );
      } else {
        showBanner(
          `Caixaria preenchida (${reqL}/${reqL} L · ${readyConcreteMPa} MPa) — cura iniciada`,
        );
      }
    },
    [pieces, readyConcreteLiters, readyConcreteMPa, showBanner],
  );

  const handleApplyChapisco = useCallback(
    (id: string) => {
      const target = pieces.find((p) => p.id === id);
      if (!target || !PIECE_CATALOG[target.type].canCoat) return;
      if (target.coating?.hasChapisco) {
        showBanner('Chapisco já aplicado nesta superfície — aplique o Reboco em seguida!');
        return;
      }
      if (target.coating?.hasReboco) {
        showBanner('O reboco já foi aplicado sem chapisco; remova e refaça na ordem correta.');
        return;
      }
      setPieces((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                coating: {
                  hasChapisco: true,
                  hasReboco: false,
                  rebocoDetached: false,
                },
              }
            : p,
        ),
      );
      showBanner('Etapa 1 concluída: Chapisco áspero aplicado! Agora você pode aplicar o Reboco.');
    },
    [pieces, showBanner],
  );

  const handleApplyReboco = useCallback(
    (id: string) => {
      const target = pieces.find((p) => p.id === id);
      if (!target || !PIECE_CATALOG[target.type].canCoat) return;
      if (target.coating?.hasReboco) {
        showBanner(
          target.coating.rebocoDetached
            ? 'Atenção: este reboco foi aplicado sem chapisco e irá desplacar na física!'
            : 'Reboco liso já finalizado nesta parede!',
        );
        return;
      }
      const primed = Boolean(target.coating?.hasChapisco);
      setPieces((prev) =>
        prev.map((p) =>
          p.id === id
            ? {
                ...p,
                coating: {
                  hasChapisco: primed,
                  hasReboco: true,
                  rebocoDetached: !primed,
                },
              }
            : p,
        ),
      );
      if (!primed) {
        showBanner(
          'Atenção: Reboco aplicado SEM CHAPISCO! Fissuras visíveis — irá DESPLACAR na simulação física!',
        );
      } else {
        showBanner('Etapa 2 concluída: Reboco liso aplicado sobre chapisco com aderência firme!');
      }
    },
    [pieces, showBanner],
  );

  const handleLevelScreed = useCallback(
    (id: string) => {
      const target = pieces.find((p) => p.id === id);
      if (!target || target.type !== 'floor_screed') return;
      if (!target.concrete?.filled) {
        showBanner('Contrapiso vazio — lance argamassa da betoneira antes de sarrafear!');
        return;
      }
      if (target.screedLeveled) {
        showBanner('Contrapiso já está sarrafeado e nivelado pelas mestras!');
        return;
      }
      setPieces((prev) =>
        prev.map((p) => (p.id === id ? { ...p, screedLeveled: true } : p)),
      );
      showBanner('Contrapiso sarrafeado e nivelado! Aguarde a cura para resistência total.');
    },
    [pieces, showBanner],
  );

  const handleUpdateScreedSize = useCallback((axisIndex: 0 | 1 | 2, value: number) => {
    setScreedSize((prev) => {
      const next = [...prev] as [number, number, number];
      next[axisIndex] = Number(value.toFixed(2));
      return next;
    });
  }, []);

  const handleAutoFitScreed = useCallback(() => {
    let targetW = screedSize[0];
    let targetD = screedSize[2];

    if (blueprint.screedZones.length > 0) {
      const sz = blueprint.screedZones[0];
      targetW = Math.abs(sz.x2 - sz.x1);
      targetD = Math.abs(sz.z2 - sz.z1);
    } else {
      const perimeterPieces = pieces.filter(
        (p) =>
          p.type === 'foundation_beam' ||
          p.type === 'formwork_foundation' ||
          PIECE_CATALOG[p.type].isMasonry,
      );
      if (perimeterPieces.length >= 2) {
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (const p of perimeterPieces) {
          minX = Math.min(minX, p.position[0]);
          maxX = Math.max(maxX, p.position[0]);
          minZ = Math.min(minZ, p.position[2]);
          maxZ = Math.max(maxZ, p.position[2]);
        }
        targetW = Math.max(1.2, maxX - minX - 0.3);
        targetD = Math.max(1.2, maxZ - minZ - 0.3);
      }
    }

    const clampedW = Number(
      Math.max(SCREED_LIMITS.min[0], Math.min(SCREED_LIMITS.max[0], targetW)).toFixed(2),
    );
    const clampedD = Number(
      Math.max(SCREED_LIMITS.min[2], Math.min(SCREED_LIMITS.max[2], targetD)).toFixed(2),
    );
    setScreedSize([clampedW, screedSize[1], clampedD]);
    setSelectedType('floor_screed');
    setActiveTool('place');
    showBanner(`Contrapiso ajustado para ${clampedW.toFixed(2)}×${clampedD.toFixed(2)} m conforme gabarito/ambiente`);
  }, [blueprint.screedZones, pieces, screedSize, showBanner]);

  const handleSaveBlueprint = useCallback(() => {
    try {
      localStorage.setItem(BLUEPRINT_STORAGE_KEY, JSON.stringify(blueprint));
    } catch {
      // Ignore storage quota errors
    }
    showBanner(`Planta baixa "${blueprint.name}" salva!`);
  }, [blueprint, showBanner]);

  const handleToggleGabarito = useCallback(() => {
    setGabaritoVisible((prev) => {
      const next = !prev;
      showBanner(
        next
          ? 'Gabarito da Planta Baixa projetado no terreno 3D (estacas e linhas-guia)'
          : 'Projeção do gabarito ocultada no canteiro 3D',
      );
      return next;
    });
  }, [showBanner]);

  const handleAdvanceCure = useCallback(() => {
    let anyUncured = false;
    setPieces((prev) =>
      prev.map((p) => {
        if (p.concrete?.filled && p.concrete.curePercent < 100) {
          anyUncured = true;
          return {
            ...p,
            concrete: {
              ...p.concrete,
              curePercent: Math.min(100, p.concrete.curePercent + 35),
            },
          };
        }
        return p;
      }),
    );
    showBanner(
      anyUncured
        ? 'Cura acelerada (+35%) — atinja >= 65% antes de desformar'
        : 'Não há concreto verde em cura no momento',
    );
  }, [showBanner]);

  const handleStripFormwork = useCallback(
    (id: string) => {
      const target = pieces.find((p) => p.id === id);
      if (!target?.concrete?.filled) {
        showBanner('Caixaria vazia — lance concreto antes de desformar');
        return;
      }
      if (target.concrete.stripped) {
        showBanner('Fôrma já retirada');
        return;
      }
      if (target.concrete.curePercent < 65) {
        showBanner(
          `Cura em ${Math.round(target.concrete.curePercent)}% (mín. 65%) — aguarde ou avance a cura antes de desformar!`,
        );
        return;
      }

      audioSynth.playPlaceWood();
      setPieces((prev) =>
        prev.map((p) =>
          p.id === id && p.concrete
            ? { ...p, concrete: { ...p.concrete, stripped: true } }
            : p,
        ),
      );
      showBanner('Caixaria retirada — peça concretada curada nas dimensões finais!');
    },
    [pieces, showBanner],
  );

  const handleAddMeasurement = useCallback(
    (record: MeasurementRecord) => {
      setMeasurements((prev) => [...prev, record]);
      showBanner(
        `Medida #${measurements.length + 1}: ${record.distanceM.toFixed(2)} m (Horiz: ${record.horizontalM.toFixed(2)} m · ΔY: ${record.deltaYM >= 0 ? '+' : ''}${record.deltaYM.toFixed(2)} m)`,
      );
    },
    [measurements.length, showBanner],
  );

  const handleRemoveMeasurement = useCallback((id: string) => {
    setMeasurements((prev) => prev.filter((m) => m.id !== id));
    setSelection((prev) => (prev?.kind === 'measurement' && prev.id === id ? null : prev));
  }, []);

  const handleClearMeasurements = useCallback(() => {
    setMeasurements([]);
    setSelection((prev) => (prev?.kind === 'measurement' ? null : prev));
    showBanner('Medições da trena limpas');
  }, [showBanner]);

  const handleDeleteSelected = useCallback(() => {
    if (!selection) return;
    if (selection.kind === 'piece') {
      const target = pieces.find((p) => p.id === selection.id);
      audioSynth.playRemove();
      handleRemovePiece(selection.id);
      if (target) {
        const label = PIECE_CATALOG[target.type].shortLabel;
        showBanner(
          pricing.demolitionLossPercent > 0
            ? `${label} demolida (perda de ${pricing.demolitionLossPercent}% contabilizada no orçamento)`
            : `${label} excluída com estorno integral no orçamento`,
        );
      }
    } else if (selection.kind === 'measurement') {
      audioSynth.playRemove();
      handleRemoveMeasurement(selection.id);
      showBanner('Linha de medição da trena excluída');
    } else if (selection.kind === 'excavation') {
      audioSynth.playDigDirt();
      const indices = selection.vertexIndices;
      setTerrain((prev) => restoreExcavationIndices(prev, indices));
      setSelection(null);
      showBanner('Vala / escavação aterrada e valor estornado no orçamento');
    }
  }, [selection, pieces, pricing.demolitionLossPercent, handleRemovePiece, handleRemoveMeasurement, showBanner]);

  const handleRotate = useCallback(() => {
    audioSynth.playRotate();
    setRotationQuarter((prev) => ((prev + 1) % 4) as 0 | 1 | 2 | 3);
  }, []);

  const handleSelectStage = useCallback((nextStage: ConstructionStage) => {
    setStage(nextStage);
    setLateralTab('tools');
    if (nextStage === 'dig') {
      setActiveTool('dig_trench');
    } else {
      setActiveTool('place');
      const firstPiece = STAGE_PIECES[nextStage][0];
      setSelectedType(firstPiece);
    }
  }, []);

  const handleSelectType = useCallback((type: PieceType) => {
    setSelectedType(type);
    setActiveTool('place');
  }, []);

  const handleToggleMode = useCallback(() => {
    setMode((prev) => {
      const next = prev === 'build' ? 'simulate' : 'build';
      if (next === 'simulate') {
        setWindLevel(0);
        showBanner(
          'Simulação Física ativada — fundações, amarração, fôrmas e pregos em teste real',
        );
      } else {
        setWindLevel(0);
        showBanner('Obra restaurada para continuar construção');
      }
      return next;
    });
  }, [showBanner]);

  const handleResetPricing = useCallback(() => {
    setPricing(createDefaultPricingConfig());
    showBanner('Tabela de valores, mão de obra e orçamento restaurados para o padrão');
  }, [showBanner]);

  const handleLoadSample = useCallback(() => {
    const sample = createStarterSiteProject();
    setMode('build');
    setWindLevel(0);
    setTerrain(sample.terrain);
    setPieces(sample.pieces);
    setReadyConcreteLiters(240);
    setReadyConcreteMPa(28);
    setMixerUsage({ cementBags: 1, sandParts: 2, gravelParts: 3, waterLiters: 20 });
    setSelectedFormworkId(null);
    setSelection(null);
    setDemolitionLossBrl(0);
    setMeasurements([]);
    showBanner('Obra modelo carregada com valas regularizadas, broca profunda e caixaria pronta');
  }, [showBanner]);

  const handleResetSite = useCallback(() => {
    setMode('build');
    setWindLevel(0);
    setTerrain(createFlatTerrain());
    setPieces([]);
    setReadyConcreteLiters(240);
    setReadyConcreteMPa(28);
    setMixerUsage({ cementBags: 0, sandParts: 0, gravelParts: 0, waterLiters: 0 });
    setSelectedFormworkId(null);
    setSelection(null);
    setDemolitionLossBrl(0);
    setMeasurements([]);
    setStage('dig');
    setActiveTool('dig_trench');
    showBanner('Terreno nivelado e canteiro zerado — comece medindo ou cavando as valas!');
  }, [showBanner]);

  const handleExportJson = useCallback(() => {
    const payload: ProjectFileV3 = {
      version: 3,
      app: 'ArchiStruct3D',
      exportedAt: new Date().toISOString(),
      budgetBrl: pricing.budgetBrl,
      mixerSpentBrl: costBreakdown.concreteMixerBrl,
      demolitionLossBrl,
      mixerUsage,
      pricing,
      blueprint,
      terrainHeights: terrain.heights,
      terrainPrepared: terrain.prepared,
      pieces,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `obra-archistruct-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showBanner('Projeto, planta baixa, terreno e tabela de valores exportados em JSON');
  }, [
    pricing,
    costBreakdown.concreteMixerBrl,
    mixerUsage,
    blueprint,
    pieces,
    terrain.heights,
    terrain.prepared,
    showBanner,
  ]);

  const handleImportJson = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result)) as Partial<ProjectFileV3>;
          if (!parsed || !Array.isArray(parsed.pieces)) {
            showBanner('Arquivo JSON inválido');
            return;
          }
          const validPieces: PlacedPiece[] = parsed.pieces.filter(
            (p): p is PlacedPiece =>
              Boolean(p) &&
              typeof p.id === 'string' &&
              p.type in PIECE_CATALOG &&
              Array.isArray(p.position) &&
              p.position.length === 3 &&
              [0, 1, 2, 3].includes(p.rotationQuarter),
          );
          const nextTerrain = createFlatTerrain();
          if (
            Array.isArray(parsed.terrainHeights) &&
            parsed.terrainHeights.length === nextTerrain.heights.length
          ) {
            nextTerrain.heights = parsed.terrainHeights.map((v) =>
              typeof v === 'number' ? v : 0,
            );
          }
          if (
            Array.isArray(parsed.terrainPrepared) &&
            parsed.terrainPrepared.length === nextTerrain.prepared.length
          ) {
            nextTerrain.prepared = parsed.terrainPrepared.map((v) => Boolean(v));
          }
          const basePricing = createDefaultPricingConfig();
          if (parsed.pricing && typeof parsed.pricing === 'object') {
            setPricing({
              ...basePricing,
              ...parsed.pricing,
              pieceUnitPrices: {
                ...basePricing.pieceUnitPrices,
                ...(parsed.pricing.pieceUnitPrices ?? {}),
              },
            });
          } else if (typeof parsed.budgetBrl === 'number' && parsed.budgetBrl >= 0) {
            setPricing({ ...basePricing, budgetBrl: parsed.budgetBrl });
          }
          if (parsed.mixerUsage && typeof parsed.mixerUsage === 'object') {
            setMixerUsage({
              cementBags: Number(parsed.mixerUsage.cementBags) || 0,
              sandParts: Number(parsed.mixerUsage.sandParts) || 0,
              gravelParts: Number(parsed.mixerUsage.gravelParts) || 0,
              waterLiters: Number(parsed.mixerUsage.waterLiters) || 0,
            });
          }
          if (
            parsed.blueprint &&
            Array.isArray(parsed.blueprint.pillars) &&
            Array.isArray(parsed.blueprint.beams) &&
            Array.isArray(parsed.blueprint.walls) &&
            Array.isArray(parsed.blueprint.screedZones)
          ) {
            setBlueprint(parsed.blueprint);
          }
          setMode('build');
          setWindLevel(0);
          setTerrain(nextTerrain);
          setPieces(validPieces);
          setSelectedFormworkId(null);
          setSelection(null);
          setDemolitionLossBrl(typeof parsed.demolitionLossBrl === 'number' ? parsed.demolitionLossBrl : 0);
          showBanner(`Obra importada (${validPieces.length} peças)`);
        } catch {
          showBanner('Erro ao ler arquivo JSON');
        }
      };
      reader.readAsText(file);
    },
    [showBanner],
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      audioSynth.setMuted(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'KeyR' && mode === 'build') {
        e.preventDefault();
        handleRotate();
      } else if (e.code === 'KeyV' && mode === 'build') {
        e.preventDefault();
        setActiveTool((prev) => (prev === 'select' ? 'place' : 'select'));
      } else if (e.code === 'Escape' && mode === 'build' && lateralTab !== 'drafting') {
        e.preventDefault();
        if (activeTool !== 'select') {
          setActiveTool('select');
        } else if (selection) {
          setSelection(null);
        }
      } else if (
        (e.key === 'Delete' || e.key === 'Backspace') &&
        mode === 'build' &&
        lateralTab !== 'drafting' &&
        selection
      ) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.code === 'KeyX' && mode === 'build') {
        e.preventDefault();
        setActiveTool((prev) => (prev === 'demolish' ? 'place' : 'demolish'));
      } else if (e.code === 'KeyM' && mode === 'build') {
        e.preventDefault();
        setActiveTool((prev) => (prev === 'measure' ? 'place' : 'measure'));
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        setSidebarCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, lateralTab, activeTool, selection, handleRotate, handleDeleteSelected]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <ConstructionViewport
        terrain={terrain}
        pieces={pieces}
        blueprint={blueprint}
        gabaritoVisible={gabaritoVisible}
        mode={mode}
        activeTool={activeTool}
        selectedType={selectedType}
        rotationQuarter={rotationQuarter}
        smartSnap={smartSnap}
        simTool={simTool}
        windLevel={windLevel}
        isMixing={isMixing}
        formworkSizes={formworkSizes}
        screedSize={screedSize}
        selectedFormworkId={selectedFormworkId}
        selection={selection}
        pricing={pricing}
        measurements={measurements}
        onTerrainChange={(nextT) => {
          setTerrain(nextT);
          setSelection((prev) => (prev?.kind === 'excavation' ? null : prev));
        }}
        onAddPiece={handleAddPiece}
        onRemovePiece={handleRemovePiece}
        onNailPiece={handleNailPiece}
        onBraceFormwork={handleBraceFormwork}
        onPourConcrete={handlePourConcrete}
        onStripFormwork={handleStripFormwork}
        onApplyChapisco={handleApplyChapisco}
        onApplyReboco={handleApplyReboco}
        onLevelScreed={handleLevelScreed}
        onAddMeasurement={handleAddMeasurement}
        onSelectFormwork={setSelectedFormworkId}
        onSelectSiteObject={setSelection}
        onMetricsChange={setMetrics}
        onGhostHintChange={setGhostHint}
      />

      <EngineeringHUD
        mode={mode}
        stage={stage}
        activeTool={activeTool}
        lateralTab={lateralTab}
        sidebarCollapsed={sidebarCollapsed}
        metrics={metrics}
        costBreakdown={costBreakdown}
        pricing={pricing}
        mixerUsage={mixerUsage}
        pieces={pieces}
        blueprint={blueprint}
        gabaritoVisible={gabaritoVisible}
        selectedType={selectedType}
        rotationQuarter={rotationQuarter}
        smartSnap={smartSnap}
        simTool={simTool}
        windLevel={windLevel}
        muted={muted}
        ghostHint={ghostHint}
        statusBanner={statusBanner}
        mixRecipe={mixRecipe}
        isMixing={isMixing}
        readyConcreteLiters={readyConcreteLiters}
        readyConcreteMPa={readyConcreteMPa}
        formworkSizes={formworkSizes}
        screedSize={screedSize}
        selectedFormworkId={selectedFormworkId}
        selection={selection}
        measurements={measurements}
        onToggleMode={handleToggleMode}
        onSelectLateralTab={setLateralTab}
        onToggleSidebar={() => setSidebarCollapsed((v) => !v)}
        onSelectStage={handleSelectStage}
        onSelectTool={setActiveTool}
        onSelectType={handleSelectType}
        onRotate={handleRotate}
        onToggleSmartSnap={() => setSmartSnap((v) => !v)}
        onSelectSimTool={setSimTool}
        onSelectWindLevel={setWindLevel}
        onUpdateMixRecipe={setMixRecipe}
        onMixConcreteBatch={handleMixConcreteBatch}
        onAdvanceCure={handleAdvanceCure}
        onUpdateFormworkSize={handleUpdateFormworkSize}
        onUpdateScreedSize={handleUpdateScreedSize}
        onAutoFitScreed={handleAutoFitScreed}
        onSelectFormwork={setSelectedFormworkId}
        onClearSelection={() => setSelection(null)}
        onDeleteSelected={handleDeleteSelected}
        onStripFormwork={handleStripFormwork}
        onStripCoating={handleStripCoating}
        onResetDemolitionLoss={() => {
          setDemolitionLossBrl(0);
          showBanner('Perdas acumuladas de demolição zeradas');
        }}
        onChangeBlueprint={setBlueprint}
        onToggleGabarito={handleToggleGabarito}
        onSaveBlueprint={handleSaveBlueprint}
        onUpdatePricing={setPricing}
        onResetPricing={handleResetPricing}
        onRemoveMeasurement={handleRemoveMeasurement}
        onClearMeasurements={handleClearMeasurements}
        onLoadSample={handleLoadSample}
        onResetSite={handleResetSite}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onToggleMute={handleToggleMute}
      />
    </main>
  );
}
