import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConstructionViewport } from './components/ConstructionViewport';
import { EngineeringHUD } from './components/EngineeringHUD';
import {
  computeCostBreakdown,
  createDefaultPricingConfig,
  DEFAULT_FORMWORK_SIZES,
  evaluateConcreteMix,
  getFormworkConcreteLiters,
  getRequiredBracesCount,
  PIECE_CATALOG,
  STAGE_PIECES,
} from './data/catalog';
import { createFlatTerrain, createStarterSiteProject } from './data/sampleProject';
import { audioSynth } from './engine/audioSynth';
import {
  ActiveTool,
  AppMode,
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
  TerrainState,
  WindLevel,
} from './types/construction';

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
  const [selectedFormworkId, setSelectedFormworkId] = useState<string | null>(null);

  const [measurements, setMeasurements] = useState<MeasurementRecord[]>([]);

  const [metrics, setMetrics] = useState<ProjectMetrics>({
    totalMassKg: 0,
    totalCostBrl: 0,
    pieceCount: 0,
    unnailedWoodCount: 0,
    unbondedBrickCount: 0,
    uncuredConcreteCount: 0,
    unstableCount: 0,
    brokenGlassCount: 0,
  });

  const costBreakdown = useMemo(
    () => computeCostBreakdown(terrain, pieces, mixerUsage, pricing),
    [terrain, pieces, mixerUsage, pricing],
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
      if (selectedFormworkId === id) setSelectedFormworkId(null);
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
    [selectedFormworkId],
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
      if (!target || !PIECE_CATALOG[target.type].isFormwork) return;

      const reqL = getFormworkConcreteLiters(target.type, target.customDimensions);
      const alreadyPoured = target.concrete?.pouredLiters ?? 0;
      const neededL = Math.max(0, reqL - alreadyPoured);

      if (neededL <= 0) {
        showBanner('Esta caixaria já está 100% preenchida com concreto!');
        return;
      }

      if (readyConcreteLiters <= 0) {
        showBanner('Betoneira sem concreto pronto! Clique em "Misturar" para produzir mais litros.');
        return;
      }

      const pourAmount = Math.min(neededL, readyConcreteLiters);
      const newTotalPoured = alreadyPoured + pourAmount;
      setReadyConcreteLiters((prev) => Math.max(0, prev - pourAmount));
      audioSynth.playConcretePour();

      const reqBraces = getRequiredBracesCount(target.type, target.customDimensions);
      const appliedBraces = target.braceCount ?? (target.braced ? reqBraces : 0);
      const leaked = appliedBraces < reqBraces;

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
      } else {
        showBanner(
          `Caixaria preenchida (${reqL}/${reqL} L · ${readyConcreteMPa} MPa) — cura iniciada`,
        );
      }
    },
    [pieces, readyConcreteLiters, readyConcreteMPa, showBanner],
  );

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
  }, []);

  const handleClearMeasurements = useCallback(() => {
    setMeasurements([]);
    showBanner('Medições da trena limpas');
  }, [showBanner]);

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
      mixerUsage,
      pricing,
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
    showBanner('Projeto, terreno e tabela de valores exportados em JSON');
  }, [
    pricing,
    costBreakdown.concreteMixerBrl,
    mixerUsage,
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
          setMode('build');
          setWindLevel(0);
          setTerrain(nextTerrain);
          setPieces(validPieces);
          setSelectedFormworkId(null);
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
  }, [mode, handleRotate]);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950">
      <ConstructionViewport
        terrain={terrain}
        pieces={pieces}
        mode={mode}
        activeTool={activeTool}
        selectedType={selectedType}
        rotationQuarter={rotationQuarter}
        smartSnap={smartSnap}
        simTool={simTool}
        windLevel={windLevel}
        isMixing={isMixing}
        formworkSizes={formworkSizes}
        selectedFormworkId={selectedFormworkId}
        measurements={measurements}
        onTerrainChange={setTerrain}
        onAddPiece={handleAddPiece}
        onRemovePiece={handleRemovePiece}
        onNailPiece={handleNailPiece}
        onBraceFormwork={handleBraceFormwork}
        onPourConcrete={handlePourConcrete}
        onStripFormwork={handleStripFormwork}
        onAddMeasurement={handleAddMeasurement}
        onSelectFormwork={setSelectedFormworkId}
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
        selectedFormworkId={selectedFormworkId}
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
        onSelectFormwork={setSelectedFormworkId}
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
