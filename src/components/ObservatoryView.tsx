import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { CalendarRange, Sparkles } from 'lucide-react';
import type { GroupByMode, ObservatorySubMode, PiddarProject } from '../types/piddar';
import {
  formatEurCompact,
  formatFundingSummary,
  formatSignedEurCompact,
  FUNDING_META,
  getBudgetOverrun,
  SEVERITY_META,
  titleCasePt,
} from '../utils/format';

interface ObservatoryViewProps {
  projects: PiddarProject[];
  selectedProject: PiddarProject | null;
  onSelectProject: (project: PiddarProject) => void;
}

interface ForceNode extends d3.SimulationNodeDatum {
  project: PiddarProject;
  r: number;
  groupKey: string;
  targetX: number;
  targetY: number;
}

function getGroupKey(p: PiddarProject, mode: GroupByMode): string | null {
  if (mode === 'dept') return p.deptShort;
  if (mode === 'scope') return p.geo.scope === 'local' ? p.geo.concelho : 'Âmbito Regional';
  if (mode === 'funding') return FUNDING_META[p.funding.primarySource].shortLabel;
  if (p.delayYears >= 4) return '+4 a +8 anos';
  if (p.delayYears === 3) return '+3 anos';
  if (p.delayYears === 2) return '+2 anos';
  if (p.delayYears === 1) return '+1 ano';
  return null;
}

export function ObservatoryView({
  projects,
  selectedProject,
  onSelectProject,
}: ObservatoryViewProps) {
  const [subMode, setSubMode] = useState<ObservatorySubMode>('constellation');
  const [groupBy, setGroupBy] = useState<GroupByMode>('dept');
  const [timelineSort, setTimelineSort] = useState<'delay' | 'overrun'>('delay');
  const [hovered, setHovered] = useState<{ project: PiddarProject; x: number; y: number } | null>(null);

  const canvasRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 1200, height: 640 });

  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) {
        if (e.contentRect.width > 100 && e.contentRect.height > 100) {
          setSize({ width: e.contentRect.width, height: e.contentRect.height });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const isMobile = size.width < 700;

  const constellationProjects = useMemo(
    () => (groupBy === 'delay' ? projects.filter((p) => p.delayYears > 0) : projects),
    [projects, groupBy]
  );

  // Compute deterministic static layout via synchronous d3.forceSimulation
  const { nodes, clusterCenters, svgHeight } = useMemo(() => {
    if (subMode !== 'constellation' || constellationProjects.length === 0) {
      return {
        nodes: [] as ForceNode[],
        clusterCenters: [] as { key: string; x: number; y: number; count: number; total: number }[],
        svgHeight: size.height,
      };
    }

    const grouped = d3.group(constellationProjects, (p) => getGroupKey(p, groupBy) ?? '');
    const keys = Array.from(grouped.keys()).filter(Boolean).sort((a, b) => {
      if (groupBy === 'delay') {
        const order = ['+4 a +8 anos', '+3 anos', '+2 anos', '+1 ano'];
        return order.indexOf(a) - order.indexOf(b);
      }
      return (grouped.get(b)?.length ?? 0) - (grouped.get(a)?.length ?? 0);
    });

    const cols = isMobile ? 2 : keys.length <= 5 ? keys.length : Math.min(5, Math.ceil(keys.length / 2));
    const rows = Math.ceil(keys.length / cols);
    const padX = isMobile ? 12 : 44;
    const padTop = isMobile ? 18 : 26;
    const padBottom = 22;
    const cellW = (size.width - padX * 2) / Math.max(1, cols);
    const cellH = isMobile ? 195 : (size.height - padTop - padBottom) / Math.max(1, rows);
    const totalHeight = Math.max(size.height, padTop + padBottom + rows * cellH);

    const centers = new Map<string, { x: number; y: number; minX: number; maxX: number; minY: number; maxY: number }>();
    const centerList: { key: string; x: number; y: number; count: number; total: number }[] = [];

    keys.forEach((key, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const cellLeft = padX + cellW * col;
      const cellTop = padTop + cellH * row;
      const x = cellLeft + cellW * 0.5;
      const y = cellTop + 44 + (cellH - 54) * 0.5;
      centers.set(key, {
        x,
        y,
        minX: cellLeft + 10,
        maxX: cellLeft + cellW - 10,
        minY: cellTop + 44,
        maxY: cellTop + cellH - 10,
      });
      const list = grouped.get(key) ?? [];
      centerList.push({
        key,
        x,
        y: cellTop + 16,
        count: list.length,
        total: d3.sum(list, (p) => Math.max(p.porExecutar2026, p.programado2027)),
      });
    });

    const maxBudget = d3.max(constellationProjects, (p) => Math.max(p.porExecutar2026, p.programado2027, 25_000)) ?? 10_000_000;
    const rScale = d3
      .scaleSqrt()
      .domain([0, maxBudget])
      .range(isMobile ? [2.2, 12] : [2.6, Math.min(18, Math.max(12, cellW * 0.085))]);

    const simNodes: ForceNode[] = constellationProjects.map((p) => {
      const gk = getGroupKey(p, groupBy) ?? '';
      const c = centers.get(gk) ?? { x: size.width / 2, y: totalHeight / 2, minX: 20, maxX: size.width - 20, minY: 40, maxY: totalHeight - 20 };
      return {
        project: p,
        r: rScale(Math.max(p.porExecutar2026, p.programado2027, 25_000)),
        groupKey: gk,
        targetX: c.x,
        targetY: c.y,
        x: c.x + (Math.random() - 0.5) * 20,
        y: c.y + (Math.random() - 0.5) * 20,
      };
    });

    const sim = d3
      .forceSimulation(simNodes)
      .force('x', d3.forceX<ForceNode>((d) => d.targetX).strength(0.24))
      .force('y', d3.forceY<ForceNode>((d) => d.targetY).strength(0.28))
      .force('collide', d3.forceCollide<ForceNode>((d) => d.r + 1.1).iterations(3))
      .stop();

    for (let i = 0; i < 120; i++) {
      sim.tick();
      for (const n of simNodes) {
        const b = centers.get(n.groupKey);
        if (b && n.x !== undefined && n.y !== undefined) {
          n.x = Math.max(b.minX + n.r, Math.min(b.maxX - n.r, n.x));
          n.y = Math.max(b.minY + n.r, Math.min(b.maxY - n.r, n.y));
        }
      }
    }

    return { nodes: simNodes, clusterCenters: centerList, svgHeight: totalHeight };
  }, [constellationProjects, groupBy, size, subMode, isMobile]);

  // Sorted list for Slippage Timeline
  const timelineProjects = useMemo(() => {
    const list = [...projects];
    if (timelineSort === 'delay') {
      list.sort(
        (a, b) =>
          b.delayYears - a.delayYears ||
          (getBudgetOverrun(b) ?? Number.NEGATIVE_INFINITY) - (getBudgetOverrun(a) ?? Number.NEGATIVE_INFINITY)
      );
    } else {
      list.sort(
        (a, b) =>
          (getBudgetOverrun(b) ?? Number.NEGATIVE_INFINITY) - (getBudgetOverrun(a) ?? Number.NEGATIVE_INFINITY) ||
          b.delayYears - a.delayYears
      );
    }
    return list.slice(0, 120);
  }, [projects, timelineSort]);

  const minYear = 2016;
  const maxYear = 2031;
  const yearTicks = [2016, 2018, 2020, 2022, 2024, 2026, 2028, 2030];
  const pctForYear = (y: number) =>
    Math.max(0, Math.min(100, ((y - minYear) / (maxYear - minYear)) * 100));

  return (
    <div className="observatory-container">
      <div className="obs-toolbar">
        <div className="obs-tabs">
          <button
            type="button"
            className={`obs-tab ${subMode === 'constellation' ? 'active' : ''}`}
            onClick={() => setSubMode('constellation')}
          >
            <Sparkles size={14} />
            Constelação de Projetos ({constellationProjects.length})
          </button>
          <button
            type="button"
            className={`obs-tab ${subMode === 'timeline' ? 'active' : ''}`}
            onClick={() => setSubMode('timeline')}
          >
            <CalendarRange size={14} />
            Linha Temporal de Derrapagem
          </button>
        </div>

        {subMode === 'constellation' ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Agrupar por:</span>
            <select
              className="select-dark"
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupByMode)}
            >
              <option value="dept">Secretaria Regional</option>
              <option value="delay">Anos de Atraso</option>
              <option value="funding">Fonte de Financiamento Principal</option>
              <option value="scope">Concelho vs. Âmbito Regional</option>
            </select>
          </div>
        ) : (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Ordenar:</span>
            <select
              className="select-dark"
              value={timelineSort}
              onChange={(e) => setTimelineSort(e.target.value as 'delay' | 'overrun')}
            >
              <option value="delay">Maior Atraso Temporal (Anos)</option>
              <option value="overrun">Maior Derrapagem Orçamental (€)</option>
            </select>
          </div>
        )}
      </div>

      <div ref={canvasRef} className="obs-canvas-card" style={subMode === 'constellation' && isMobile ? { overflowY: 'auto' } : undefined}>
        {subMode === 'constellation' ? (
          <svg width={size.width} height={svgHeight} style={{ display: 'block' }}>
            <defs>
              <filter id="obsGlow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="2.5" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Cluster Headers */}
            {clusterCenters.map((c) => (
              <g key={c.key} transform={`translate(${c.x}, ${c.y})`}>
                <text
                  textAnchor="middle"
                  fontFamily="var(--font-sans)"
                  fontSize={12}
                  fontWeight={700}
                  fill="#e2e8f0"
                  letterSpacing="0.06em"
                >
                  {c.key}
                </text>
                <text
                  y={15}
                  textAnchor="middle"
                  fontFamily="var(--font-mono)"
                  fontSize={10}
                  fill="#94a3b8"
                >
                  {c.count} proj. · {formatEurCompact(c.total)}
                </text>
              </g>
            ))}

            {/* Project Nodes */}
            {nodes.map((n) => {
              const p = n.project;
              const sev = SEVERITY_META[p.severity];
              const isSel = selectedProject?.code === p.code;
              return (
                <circle
                  key={p.code}
                  cx={n.x}
                  cy={n.y}
                  r={isSel ? n.r + 2.5 : n.r}
                  fill={sev.color}
                  fillOpacity={isSel ? 0.95 : 0.72}
                  stroke={isSel ? '#ffffff' : '#07101d'}
                  strokeWidth={isSel ? 2 : 0.9}
                  filter={n.r >= 10 || isSel ? 'url(#obsGlow)' : undefined}
                  style={{ cursor: 'pointer', transition: 'fill-opacity 0.15s ease' }}
                  onClick={() => onSelectProject(p)}
                  onMouseMove={(e) => setHovered({ project: p, x: e.clientX, y: e.clientY })}
                  onMouseLeave={() => setHovered(null)}
                />
              );
            })}
          </svg>
        ) : (
          <div className="timeline-scroll">
            {/* Timeline Header Axis */}
            {!isMobile && (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '340px 1fr 110px',
                  alignItems: 'center',
                  gap: 16,
                  paddingBottom: 10,
                  marginBottom: 8,
                  borderBottom: '1px solid var(--border-medium)',
                  position: 'sticky',
                  top: 0,
                  background: 'rgba(8, 16, 30, 0.96)',
                  zIndex: 5,
                }}
              >
                <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                  Projeto PIDDAR (Top {timelineProjects.length})
                </div>
                <div style={{ position: 'relative', height: 20 }}>
                  {yearTicks.map((yr) => (
                    <span
                      key={yr}
                      style={{
                        position: 'absolute',
                        left: `${pctForYear(yr)}%`,
                        transform: 'translateX(-50%)',
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        color: yr === 2026 ? '#fbbf24' : 'var(--text-muted)',
                        fontWeight: yr === 2026 ? 700 : 400,
                      }}
                    >
                      {yr}
                    </span>
                  ))}
                </div>
                <div
                  style={{
                    fontFamily: 'var(--font-mono)',
                    fontSize: 10,
                    color: 'var(--text-muted)',
                    textTransform: 'uppercase',
                    textAlign: 'right',
                  }}
                >
                  {timelineSort === 'overrun' ? 'Derrapagem €' : 'Por Exec. / 27'}
                </div>
              </div>
            )}

            {timelineProjects.map((p) => {
              const sev = SEVERITY_META[p.severity];
              const leftOrig = pctForYear(Math.max(minYear, p.startYear));
              const rightOrig = pctForYear(Math.min(maxYear, p.end2026));
              const rightNew = pctForYear(Math.min(maxYear, p.end2027));
              const isSel = selectedProject?.code === p.code;

              if (isMobile) {
                return (
                  <div
                    key={p.code}
                    onClick={() => onSelectProject(p)}
                    style={{
                      padding: '10px 8px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      background: isSel ? 'rgba(251, 113, 133, 0.14)' : 'transparent',
                      borderBottom: '1px solid rgba(148, 184, 224, 0.08)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 500, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                        {titleCasePt(p.titulo)}
                      </div>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11.5,
                          fontWeight: 600,
                          color:
                            timelineSort === 'overrun'
                              ? (getBudgetOverrun(p) ?? 0) > 0
                                ? '#fb7185'
                                : (getBudgetOverrun(p) ?? 0) < 0
                                  ? '#34d399'
                                  : 'var(--text-muted)'
                              : '#fbbf24',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {timelineSort === 'overrun'
                          ? (() => {
                              const ov = getBudgetOverrun(p);
                              return ov !== null ? formatSignedEurCompact(ov) : 'N/D';
                            })()
                          : formatEurCompact(Math.max(p.porExecutar2026, p.programado2027))}
                      </span>
                    </div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
                      #{p.code} · {p.deptShort} · {p.periodo2026} → {p.end2027}
                      {p.delayYears > 0 && <span style={{ color: sev.color, marginLeft: 6 }}>+{p.delayYears}a</span>}
                    </div>
                    <div style={{ position: 'relative', height: 12 }}>
                      <div
                        style={{
                          position: 'absolute',
                          left: `${leftOrig}%`,
                          width: `${Math.max(2, rightOrig - leftOrig)}%`,
                          top: 3,
                          height: 6,
                          borderRadius: 3,
                          background: 'rgba(148, 184, 224, 0.3)',
                        }}
                      />
                      {p.delayYears > 0 && (
                        <div
                          style={{
                            position: 'absolute',
                            left: `${rightOrig}%`,
                            width: `${Math.max(3, rightNew - rightOrig)}%`,
                            top: 2,
                            height: 8,
                            borderRadius: '0 4px 4px 0',
                            background: sev.color,
                          }}
                        />
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={p.code}
                  onClick={() => onSelectProject(p)}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '340px 1fr 110px',
                    alignItems: 'center',
                    gap: 16,
                    padding: '8px 8px',
                    borderRadius: 8,
                    cursor: 'pointer',
                    background: isSel ? 'rgba(251, 113, 133, 0.14)' : 'transparent',
                    borderBottom: '1px solid rgba(148, 184, 224, 0.06)',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 500,
                        color: 'var(--text-primary)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {titleCasePt(p.titulo)}
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-mono)',
                        fontSize: 10,
                        color: 'var(--text-muted)',
                        marginTop: 2,
                      }}
                    >
                      #{p.code} · {p.deptShort} · {p.geo.concelho}
                      {p.delayYears > 0 && (
                        <span style={{ color: sev.color, marginLeft: 6 }}>+{p.delayYears} anos</span>
                      )}
                    </div>
                  </div>

                  {/* Slippage Bar Track */}
                  <div style={{ position: 'relative', height: 18 }}>
                    {/* 2026 reference vertical line */}
                    <div
                      style={{
                        position: 'absolute',
                        left: `${pctForYear(2026)}%`,
                        top: 0,
                        bottom: 0,
                        width: 1,
                        background: 'rgba(251, 191, 36, 0.25)',
                      }}
                    />
                    {/* Original Period Bar */}
                    <div
                      style={{
                        position: 'absolute',
                        left: `${leftOrig}%`,
                        width: `${Math.max(1.5, rightOrig - leftOrig)}%`,
                        top: 5,
                        height: 8,
                        borderRadius: 4,
                        background: 'rgba(148, 184, 224, 0.28)',
                        border: '1px solid rgba(148, 184, 224, 0.45)',
                      }}
                    />
                    {/* Postponed Extension Bar */}
                    {p.delayYears > 0 && (
                      <div
                        style={{
                          position: 'absolute',
                          left: `${rightOrig}%`,
                          width: `${Math.max(2, rightNew - rightOrig)}%`,
                          top: 4,
                          height: 10,
                          borderRadius: '0 5px 5px 0',
                          background: sev.color,
                          boxShadow: `0 0 10px ${sev.glow}`,
                        }}
                      />
                    )}
                  </div>

                  <div
                    style={{
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11.5,
                      fontWeight: 600,
                      color:
                        timelineSort === 'overrun'
                          ? (getBudgetOverrun(p) ?? 0) > 0
                            ? '#fb7185'
                            : (getBudgetOverrun(p) ?? 0) < 0
                              ? '#34d399'
                              : 'var(--text-muted)'
                          : '#fbbf24',
                      textAlign: 'right',
                    }}
                  >
                    {timelineSort === 'overrun'
                      ? (() => {
                          const ov = getBudgetOverrun(p);
                          return ov !== null ? formatSignedEurCompact(ov) : 'N/D';
                        })()
                      : formatEurCompact(Math.max(p.porExecutar2026, p.programado2027))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Hover Tooltip */}
      {hovered && (
        <div
          className="map-tooltip"
          style={{
            left: Math.min(window.innerWidth - 340, hovered.x + 16),
            top: Math.max(12, Math.min(window.innerHeight - 180, hovered.y - 16)),
          }}
        >
          <div className="tooltip-kicker">
            PIDDAR #{hovered.project.code} · {hovered.project.deptShort} · {hovered.project.geo.concelho}
          </div>
          <div className="tooltip-title">{titleCasePt(hovered.project.titulo)}</div>
          <div className="tooltip-grid">
            <div>
              <div className="tooltip-kv-label">Prazo 26 → 27</div>
              <div className="tooltip-kv-val" style={{ color: '#fbbf24' }}>
                {hovered.project.periodo2026} → {hovered.project.end2027}
                {hovered.project.delayYears > 0 ? ` (+${hovered.project.delayYears}a)` : ''}
              </div>
            </div>
            <div>
              <div className="tooltip-kv-label">Execução 2026</div>
              <div className="tooltip-kv-val" style={{ color: hovered.project.isZeroExec ? '#fb7185' : '#34d399' }}>
                {formatEurCompact(hovered.project.executado2026)} ({hovered.project.taxaExecucao2026}%)
              </div>
            </div>
            <div>
              <div className="tooltip-kv-label">Por Executar 26</div>
              <div className="tooltip-kv-val">{formatEurCompact(hovered.project.porExecutar2026)}</div>
            </div>
            <div>
              <div className="tooltip-kv-label">Programado 27</div>
              <div className="tooltip-kv-val">{formatEurCompact(hovered.project.programado2027)}</div>
            </div>
            <div style={{ gridColumn: '1 / -1', paddingTop: 4, borderTop: '1px solid var(--border-subtle)' }}>
              <div className="tooltip-kv-label">Financiamento Previsto</div>
              <div className="tooltip-kv-val" style={{ color: '#38bdf8', fontSize: 10.5 }}>
                {formatFundingSummary(hovered.project.funding)}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
