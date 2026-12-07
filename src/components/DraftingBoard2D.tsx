import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Eraser,
  Eye,
  EyeOff,
  Grid,
  Home,
  Layers,
  RotateCcw,
  Save,
  Square,
} from 'lucide-react';
import { createEmptyBlueprint, createStarterBlueprint } from '../data/catalog';
import { BlueprintPlan, DraftingTool } from '../types/construction';

interface DraftingBoard2DProps {
  blueprint: BlueprintPlan;
  gabaritoVisible: boolean;
  onChangeBlueprint: (next: BlueprintPlan) => void;
  onToggleGabarito: () => void;
  onSaveBlueprint: () => void;
}

const WORLD_MIN = -7.5;
const WORLD_MAX = 7.5;
const WORLD_SPAN = WORLD_MAX - WORLD_MIN; // 15m x 15m site
const SVG_SIZE = 360;
const SNAP_STEP = 0.25;

function toSvg(val: number): number {
  return ((val - WORLD_MIN) / WORLD_SPAN) * SVG_SIZE;
}

function toWorld(px: number): number {
  const raw = WORLD_MIN + (px / SVG_SIZE) * WORLD_SPAN;
  const snapped = Math.round(raw / SNAP_STEP) * SNAP_STEP;
  return Number(Math.max(WORLD_MIN, Math.min(WORLD_MAX, snapped)).toFixed(2));
}

function distToSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number {
  const vx = x2 - x1;
  const vz = z2 - z1;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return Math.hypot(px - x1, pz - z1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (pz - z1) * vz) / lenSq));
  return Math.hypot(px - (x1 + t * vx), pz - (z1 + t * vz));
}

const TOOL_ITEMS: Array<{
  id: DraftingTool;
  label: string;
  colorClass: string;
}> = [
  { id: 'pillar', label: 'Pilar / Sapata', colorClass: 'text-yellow-300' },
  { id: 'beam', label: 'Viga Baldrame', colorClass: 'text-orange-400' },
  { id: 'wall', label: 'Parede', colorClass: 'text-slate-100' },
  { id: 'door', label: 'Porta', colorClass: 'text-amber-300' },
  { id: 'window', label: 'Janela', colorClass: 'text-sky-300' },
  { id: 'screed', label: 'Contrapiso', colorClass: 'text-emerald-300' },
  { id: 'erase', label: 'Apagar', colorClass: 'text-rose-400' },
];

export const DraftingBoard2D: React.FC<DraftingBoard2DProps> = ({
  blueprint,
  gabaritoVisible,
  onChangeBlueprint,
  onToggleGabarito,
  onSaveBlueprint,
}) => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [tool, setTool] = useState<DraftingTool>('wall');
  const [dragStart, setDragStart] = useState<{ x: number; z: number } | null>(null);
  const [hoverPt, setHoverPt] = useState<{ x: number; z: number } | null>(null);
  const [savedFlash, setSavedFlash] = useState(false);

  const gridLines = useMemo(() => {
    const lines: Array<{ pos: number; major: boolean; label?: string }> = [];
    for (let m = -7; m <= 7; m += 0.5) {
      const major = Math.abs(m % 1) < 0.01;
      lines.push({
        pos: toSvg(m),
        major,
        label: major && m % 2 === 0 ? `${m}` : undefined,
      });
    }
    return lines;
  }, []);

  const getCoords = (e: React.MouseEvent<SVGSVGElement>): { x: number; z: number } => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, z: 0 };
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / Math.max(1, rect.width)) * SVG_SIZE;
    const py = ((e.clientY - rect.top) / Math.max(1, rect.height)) * SVG_SIZE;
    return { x: toWorld(px), z: toWorld(py) };
  };

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const pt = getCoords(e);

    if (tool === 'erase') {
      // Remove closest matching pillar, beam, wall, or screed zone
      const pillarIdx = blueprint.pillars.findIndex(
        (p) => Math.hypot(p.x - pt.x, p.z - pt.z) < 0.45,
      );
      if (pillarIdx >= 0) {
        onChangeBlueprint({
          ...blueprint,
          pillars: blueprint.pillars.filter((_, i) => i !== pillarIdx),
        });
        return;
      }

      const wallIdx = blueprint.walls.findIndex(
        (w) => distToSegment(pt.x, pt.z, w.x1, w.z1, w.x2, w.z2) < 0.35,
      );
      if (wallIdx >= 0) {
        onChangeBlueprint({
          ...blueprint,
          walls: blueprint.walls.filter((_, i) => i !== wallIdx),
        });
        return;
      }

      const beamIdx = blueprint.beams.findIndex(
        (b) => distToSegment(pt.x, pt.z, b.x1, b.z1, b.x2, b.z2) < 0.35,
      );
      if (beamIdx >= 0) {
        onChangeBlueprint({
          ...blueprint,
          beams: blueprint.beams.filter((_, i) => i !== beamIdx),
        });
        return;
      }

      const screedIdx = blueprint.screedZones.findIndex((sz) => {
        const minX = Math.min(sz.x1, sz.x2);
        const maxX = Math.max(sz.x1, sz.x2);
        const minZ = Math.min(sz.z1, sz.z2);
        const maxZ = Math.max(sz.z1, sz.z2);
        return pt.x >= minX - 0.1 && pt.x <= maxX + 0.1 && pt.z >= minZ - 0.1 && pt.z <= maxZ + 0.1;
      });
      if (screedIdx >= 0) {
        onChangeBlueprint({
          ...blueprint,
          screedZones: blueprint.screedZones.filter((_, i) => i !== screedIdx),
        });
      }
      return;
    }

    if (tool === 'pillar') {
      const exists = blueprint.pillars.some(
        (p) => Math.hypot(p.x - pt.x, p.z - pt.z) < 0.2,
      );
      if (!exists) {
        onChangeBlueprint({
          ...blueprint,
          pillars: [
            ...blueprint.pillars,
            { id: `bp_p_${Date.now()}`, x: pt.x, z: pt.z, size: 0.32 },
          ],
        });
      }
      return;
    }

    if (!dragStart) {
      setDragStart(pt);
      return;
    }

    const dx = Math.abs(pt.x - dragStart.x);
    const dz = Math.abs(pt.z - dragStart.z);
    if (dx < 0.2 && dz < 0.2) {
      setDragStart(null);
      return;
    }

    if (tool === 'screed') {
      if (dx >= 0.4 && dz >= 0.4) {
        onChangeBlueprint({
          ...blueprint,
          screedZones: [
            ...blueprint.screedZones,
            {
              id: `bp_s_${Date.now()}`,
              x1: Math.min(dragStart.x, pt.x),
              z1: Math.min(dragStart.z, pt.z),
              x2: Math.max(dragStart.x, pt.x),
              z2: Math.max(dragStart.z, pt.z),
            },
          ],
        });
      }
      setDragStart(null);
      return;
    }

    // Snap beam/wall cleanly orthogonal if nearly horizontal/vertical
    let endX = pt.x;
    let endZ = pt.z;
    if (dx > dz * 2.4) endZ = dragStart.z;
    else if (dz > dx * 2.4) endX = dragStart.x;

    if (tool === 'beam') {
      onChangeBlueprint({
        ...blueprint,
        beams: [
          ...blueprint.beams,
          { id: `bp_b_${Date.now()}`, x1: dragStart.x, z1: dragStart.z, x2: endX, z2: endZ },
        ],
      });
    } else if (tool === 'wall' || tool === 'door' || tool === 'window') {
      onChangeBlueprint({
        ...blueprint,
        walls: [
          ...blueprint.walls,
          {
            id: `bp_w_${Date.now()}`,
            x1: dragStart.x,
            z1: dragStart.z,
            x2: endX,
            z2: endZ,
            kind: tool,
          },
        ],
      });
    }

    setDragStart(null);
  };

  const previewSegment = useMemo(() => {
    if (!dragStart || !hoverPt) return null;
    const dx = Math.abs(hoverPt.x - dragStart.x);
    const dz = Math.abs(hoverPt.z - dragStart.z);
    if (tool === 'screed') {
      return {
        isRect: true,
        x1: Math.min(dragStart.x, hoverPt.x),
        z1: Math.min(dragStart.z, hoverPt.z),
        x2: Math.max(dragStart.x, hoverPt.x),
        z2: Math.max(dragStart.z, hoverPt.z),
        lenLabel: `${dx.toFixed(2)}×${dz.toFixed(2)} m`,
      };
    }
    let ex = hoverPt.x;
    let ez = hoverPt.z;
    if (dx > dz * 2.4) ez = dragStart.z;
    else if (dz > dx * 2.4) ex = dragStart.x;
    const dist = Math.hypot(ex - dragStart.x, ez - dragStart.z);
    return {
      isRect: false,
      x1: dragStart.x,
      z1: dragStart.z,
      x2: ex,
      z2: ez,
      lenLabel: `${dist.toFixed(2)} m`,
    };
  }, [dragStart, hoverPt, tool]);

  return (
    <div className="space-y-2.5 text-xs">
      {/* Header & Blueprint Title */}
      <div className="flex items-center justify-between gap-2">
        <input
          type="text"
          value={blueprint.name}
          onChange={(e) => onChangeBlueprint({ ...blueprint, name: e.target.value })}
          className="flex-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-semibold text-slate-100 focus:border-sky-400 focus:outline-none"
          placeholder="Nome da planta baixa"
        />
        <button
          type="button"
          onClick={onToggleGabarito}
          className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
            gabaritoVisible
              ? 'border-orange-400 bg-orange-500/20 text-orange-200'
              : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-slate-500'
          }`}
          title="Projetar ou ocultar gabarito (linhas e estacas) no terreno 3D"
        >
          {gabaritoVisible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
          {gabaritoVisible ? 'Gabarito Ativo' : 'Projetar 3D'}
        </button>
      </div>

      {/* Drafting Tool Palette */}
      <div className="grid grid-cols-4 gap-1">
        {TOOL_ITEMS.map((t) => {
          const active = tool === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTool(t.id);
                setDragStart(null);
              }}
              className={`flex items-center justify-center gap-1 rounded border py-1.5 px-1 text-[10px] font-semibold cursor-pointer transition-colors ${
                active
                  ? 'border-sky-400 bg-sky-500/20 text-white'
                  : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-600'
              }`}
            >
              {t.id === 'erase' ? (
                <Eraser className="h-3 w-3 text-rose-400 shrink-0" />
              ) : t.id === 'screed' ? (
                <Square className="h-3 w-3 text-emerald-400 shrink-0" />
              ) : (
                <Grid className={`h-3 w-3 shrink-0 ${t.colorClass}`} />
              )}
              <span className="truncate">{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Interactive 2D Scaled Blueprint Canvas */}
      <div className="rounded-lg border border-sky-500/40 bg-[#0b192c] p-1.5 shadow-inner">
        <div className="flex items-center justify-between text-[10px] text-sky-300/90 px-1 pb-1 font-mono tabular-nums">
          <span>Escala Real 1:100 · Grade 0,25 m</span>
          <span>
            {hoverPt
              ? `X: ${hoverPt.x.toFixed(2)}m · Z: ${hoverPt.z.toFixed(2)}m`
              : 'Clique para marcar'}
          </span>
        </div>

        <svg
          ref={svgRef}
          viewBox={`0 0 ${SVG_SIZE} ${SVG_SIZE}`}
          onClick={handleSvgClick}
          onMouseMove={(e) => setHoverPt(getCoords(e))}
          onMouseLeave={() => setHoverPt(null)}
          onContextMenu={(e) => {
            e.preventDefault();
            setDragStart(null);
          }}
          className="w-full aspect-square rounded border border-sky-900/70 bg-[#071323] cursor-crosshair select-none"
        >
          {/* Precision Grid */}
          {gridLines.map((gl, idx) => (
            <React.Fragment key={idx}>
              <line
                x1={gl.pos}
                y1={0}
                x2={gl.pos}
                y2={SVG_SIZE}
                stroke={gl.major ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.08)'}
                strokeWidth={gl.major ? 0.9 : 0.5}
              />
              <line
                x1={0}
                y1={gl.pos}
                x2={SVG_SIZE}
                y2={gl.pos}
                stroke={gl.major ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.08)'}
                strokeWidth={gl.major ? 0.9 : 0.5}
              />
              {gl.label && (
                <text
                  x={gl.pos + 2}
                  y={10}
                  fill="rgba(148, 163, 184, 0.65)"
                  fontSize="8"
                  fontFamily="monospace"
                >
                  {gl.label}m
                </text>
              )}
            </React.Fragment>
          ))}

          {/* Origin Crosshair */}
          <line
            x1={toSvg(0)}
            y1={0}
            x2={toSvg(0)}
            y2={SVG_SIZE}
            stroke="rgba(251, 191, 36, 0.25)"
            strokeDasharray="3 3"
          />
          <line
            x1={0}
            y1={toSvg(0)}
            x2={SVG_SIZE}
            y2={toSvg(0)}
            stroke="rgba(251, 191, 36, 0.25)"
            strokeDasharray="3 3"
          />

          {/* Screed Zones */}
          {blueprint.screedZones.map((sz) => {
            const x = toSvg(Math.min(sz.x1, sz.x2));
            const y = toSvg(Math.min(sz.z1, sz.z2));
            const w = Math.abs(toSvg(sz.x2) - toSvg(sz.x1));
            const h = Math.abs(toSvg(sz.z2) - toSvg(sz.z1));
            const wm = Math.abs(sz.x2 - sz.x1);
            const dm = Math.abs(sz.z2 - sz.z1);
            return (
              <g key={sz.id}>
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  fill="rgba(16, 185, 129, 0.18)"
                  stroke="#34d399"
                  strokeWidth={1.2}
                  strokeDasharray="4 2"
                />
                <text
                  x={x + w / 2}
                  y={y + h / 2}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#6ee7b7"
                  fontSize="9"
                  fontFamily="monospace"
                >
                  {wm.toFixed(2)}×{dm.toFixed(2)}m
                </text>
              </g>
            );
          })}

          {/* Foundation Beams */}
          {blueprint.beams.map((b) => {
            const x1 = toSvg(b.x1);
            const y1 = toSvg(b.z1);
            const x2 = toSvg(b.x2);
            const y2 = toSvg(b.z2);
            const len = Math.hypot(b.x2 - b.x1, b.z2 - b.z1);
            return (
              <g key={b.id}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke="#fb923c"
                  strokeWidth={4.5}
                  strokeOpacity={0.6}
                />
                <text
                  x={(x1 + x2) / 2}
                  y={(y1 + y2) / 2 - 5}
                  textAnchor="middle"
                  fill="#fdba74"
                  fontSize="8.5"
                  fontFamily="monospace"
                >
                  {len.toFixed(2)}m
                </text>
              </g>
            );
          })}

          {/* Walls, Doors & Windows */}
          {blueprint.walls.map((w) => {
            const x1 = toSvg(w.x1);
            const y1 = toSvg(w.z1);
            const x2 = toSvg(w.x2);
            const y2 = toSvg(w.z2);
            const len = Math.hypot(w.x2 - w.x1, w.z2 - w.z1);
            const stroke =
              w.kind === 'door' ? '#fbbf24' : w.kind === 'window' ? '#38bdf8' : '#f8fafc';
            return (
              <g key={w.id}>
                <line
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  stroke={stroke}
                  strokeWidth={w.kind === 'wall' ? 2.6 : 3.2}
                  strokeDasharray={w.kind === 'door' ? '5 3' : undefined}
                />
                <text
                  x={(x1 + x2) / 2}
                  y={(y1 + y2) / 2 + 10}
                  textAnchor="middle"
                  fill={stroke}
                  fontSize="8.5"
                  fontFamily="monospace"
                >
                  {w.kind === 'door' ? 'P ' : w.kind === 'window' ? 'J ' : ''}
                  {len.toFixed(2)}m
                </text>
              </g>
            );
          })}

          {/* Pillars / Pads */}
          {blueprint.pillars.map((p) => {
            const cx = toSvg(p.x);
            const cy = toSvg(p.z);
            const sz = Math.max(7, (p.size / WORLD_SPAN) * SVG_SIZE);
            return (
              <g key={p.id}>
                <rect
                  x={cx - sz / 2}
                  y={cy - sz / 2}
                  width={sz}
                  height={sz}
                  fill="#facc15"
                  fillOpacity={0.45}
                  stroke="#fef08a"
                  strokeWidth={1.3}
                />
                <circle cx={cx} cy={cy} r={1.8} fill="#fef08a" />
              </g>
            );
          })}

          {/* Active Draw Preview */}
          {previewSegment &&
            (previewSegment.isRect ? (
              <g>
                <rect
                  x={toSvg(previewSegment.x1)}
                  y={toSvg(previewSegment.z1)}
                  width={Math.abs(toSvg(previewSegment.x2) - toSvg(previewSegment.x1))}
                  height={Math.abs(toSvg(previewSegment.z2) - toSvg(previewSegment.z1))}
                  fill="rgba(52, 211, 153, 0.25)"
                  stroke="#34d399"
                  strokeWidth={1.5}
                />
                <text
                  x={(toSvg(previewSegment.x1) + toSvg(previewSegment.x2)) / 2}
                  y={(toSvg(previewSegment.z1) + toSvg(previewSegment.z2)) / 2}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {previewSegment.lenLabel}
                </text>
              </g>
            ) : (
              <g>
                <line
                  x1={toSvg(previewSegment.x1)}
                  y1={toSvg(previewSegment.z1)}
                  x2={toSvg(previewSegment.x2)}
                  y2={toSvg(previewSegment.z2)}
                  stroke="#38bdf8"
                  strokeWidth={2.5}
                  strokeDasharray="4 2"
                />
                <text
                  x={(toSvg(previewSegment.x1) + toSvg(previewSegment.x2)) / 2}
                  y={(toSvg(previewSegment.z1) + toSvg(previewSegment.z2)) / 2 - 6}
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="10"
                  fontFamily="monospace"
                >
                  {previewSegment.lenLabel}
                </text>
              </g>
            ))}

          {/* Hover Snapped Cursor */}
          {hoverPt && (
            <circle
              cx={toSvg(hoverPt.x)}
              cy={toSvg(hoverPt.z)}
              r={3.2}
              fill={tool === 'erase' ? '#f43f5e' : '#38bdf8'}
              fillOpacity={0.85}
            />
          )}
        </svg>

        <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[10px] text-slate-400">
          <span>
            {dragStart
              ? 'Clique no 2º ponto para fechar cota (Botão dir. cancela)'
              : tool === 'pillar'
                ? 'Clique na grade para posicionar pilares/sapatas'
                : tool === 'erase'
                  ? 'Clique sobre qualquer elemento da planta para apagar'
                  : 'Clique no ponto inicial e depois no final (cotas automáticas)'}
          </span>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => {
            setDragStart(null);
            onChangeBlueprint(createStarterBlueprint());
          }}
          className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 py-1.5 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 cursor-pointer"
          title="Carregar planta base 3×3m + varanda"
        >
          <Home className="h-3.5 w-3.5 text-amber-400" />
          Base 3×3m
        </button>

        <button
          type="button"
          onClick={() => {
            setDragStart(null);
            onChangeBlueprint(createEmptyBlueprint(blueprint.name));
          }}
          className="flex items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 py-1.5 text-[11px] font-semibold text-slate-200 hover:text-rose-300 cursor-pointer"
          title="Limpar todos os traços da prancheta"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Limpar
        </button>

        <button
          type="button"
          onClick={() => {
            onSaveBlueprint();
            setSavedFlash(true);
            window.setTimeout(() => setSavedFlash(false), 1400);
          }}
          className="flex items-center justify-center gap-1 rounded-lg border border-emerald-500/60 bg-emerald-500/20 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30 cursor-pointer"
        >
          {savedFlash ? <Check className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
          {savedFlash ? 'Salvo!' : 'Salvar'}
        </button>
      </div>

      <div className="flex items-center justify-between rounded bg-slate-900/90 px-2 py-1 text-[10px] text-slate-300 font-mono tabular-nums">
        <span className="flex items-center gap-1">
          <Layers className="h-3 w-3 text-sky-400" />
          Pilares: {blueprint.pillars.length} · Vigas: {blueprint.beams.length}
        </span>
        <span>
          Paredes: {blueprint.walls.length} · Contrapiso: {blueprint.screedZones.length}
        </span>
      </div>
    </div>
  );
};
