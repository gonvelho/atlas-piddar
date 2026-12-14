import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { ChevronDown, ChevronUp, Globe2, Info, Maximize2, Minus, Plus } from 'lucide-react';
import madeiraGeoRaw from '../data/madeira_geo.json';
import type { PiddarProject } from '../types/piddar';
import {
  formatEurCompact,
  formatFundingSummary,
  formatSignedEurCompact,
  getBudgetOverrun,
  SEVERITY_META,
  titleCasePt,
} from '../utils/format';

interface MadeiraAtlasMapProps {
  projects: PiddarProject[];
  selectedConcelho: string;
  selectedProject: PiddarProject | null;
  onSelectConcelho: (concelho: string) => void;
  onSelectProject: (project: PiddarProject) => void;
}

interface GeoFeature {
  type: 'Feature';
  properties: { concelho: string; ilha: string };
  geometry: GeoJSON.Geometry;
}

interface GeoCollection {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

const geoData = madeiraGeoRaw as unknown as GeoCollection;

export function MadeiraAtlasMap({
  projects,
  selectedConcelho,
  selectedProject,
  onSelectConcelho,
  onSelectProject,
}: MadeiraAtlasMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const zoomGroupRef = useRef<SVGGElement>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);

  const [size, setSize] = useState({ width: 1280, height: 740 });
  const isMobile = size.width < 768;
  const [hoveredProject, setHoveredProject] = useState<{
    project: PiddarProject;
    x: number;
    y: number;
  } | null>(null);
  const [hoveredConcelho, setHoveredConcelho] = useState<{
    name: string;
    count: number;
    porExecutar: number;
    prog27: number;
    x: number;
    y: number;
  } | null>(null);
  const [dockCollapsed, setDockCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const [legendOpenMobile, setLegendOpenMobile] = useState(false);
  const [dockScope, setDockScope] = useState<'all' | 'regional'>('all');
  const [dockSort, setDockSort] = useState<'overrun' | 'delay'>('overrun');

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 100 && height > 100) {
          setSize({ width, height });
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Split features into Madeira (10 municipalities) and Porto Santo (1)
  const madeiraFeatures = useMemo(
    () => geoData.features.filter((f) => f.properties.ilha === 'Madeira'),
    []
  );
  const portoSantoFeatures = useMemo(
    () => geoData.features.filter((f) => f.properties.ilha === 'Porto Santo'),
    []
  );

  // Aggregate stats per concelho
  const concelhoStats = useMemo(() => {
    const map = new Map<string, { count: number; porExecutar: number; prog27: number }>();
    for (const p of projects) {
      if (p.geo.scope !== 'local') continue;
      const cur = map.get(p.geo.concelho) ?? { count: 0, porExecutar: 0, prog27: 0 };
      cur.count += 1;
      cur.porExecutar += p.porExecutar2026;
      cur.prog27 += p.programado2027;
      map.set(p.geo.concelho, cur);
    }
    return map;
  }, [projects]);

  const maxConcelhoCount = useMemo(() => {
    let m = 1;
    concelhoStats.forEach((v) => {
      if (v.count > m) m = v.count;
    });
    return m;
  }, [concelhoStats]);

  // Projections
  const { madeiraProj, madeiraPath, psProj, psPath, insetBox } = useMemo(() => {
    const mobile = size.width < 768;
    const padLeft = mobile ? 14 : Math.max(60, size.width * 0.14);
    const padRight = mobile ? 14 : Math.max(60, size.width * 0.14);
    const padTop = mobile ? 105 : 58;
    const padBottom = mobile ? 76 : 68;

    const madeiraCollection: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: madeiraFeatures as unknown as GeoJSON.Feature[],
    };
    const mProj = d3
      .geoMercator()
      .fitExtent(
        [
          [padLeft, padTop],
          [size.width - padRight, size.height - padBottom],
        ],
        madeiraCollection
      );
    const mPath = d3.geoPath(mProj);

    const insetW = mobile ? 124 : Math.min(250, Math.max(185, size.width * 0.18));
    const insetH = mobile ? 96 : Math.min(195, Math.max(150, size.height * 0.26));
    const insetX = size.width - insetW - (mobile ? 12 : 22);
    const insetY = mobile ? 12 : 20;

    const psCollection: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: portoSantoFeatures as unknown as GeoJSON.Feature[],
    };
    const pProj = d3
      .geoMercator()
      .fitExtent(
        [
          [insetX + (mobile ? 12 : 26), insetY + (mobile ? 24 : 34)],
          [insetX + insetW - (mobile ? 12 : 26), insetY + insetH - (mobile ? 12 : 22)],
        ],
        psCollection
      );
    const pPath = d3.geoPath(pProj);

    return {
      madeiraProj: mProj,
      madeiraPath: mPath,
      psProj: pProj,
      psPath: pPath,
      insetBox: { x: insetX, y: insetY, w: insetW, h: insetH },
    };
  }, [size, madeiraFeatures, portoSantoFeatures]);

  // D3 Zoom for Madeira main canvas
  useEffect(() => {
    const svgEl = svgRef.current;
    const gEl = zoomGroupRef.current;
    if (!svgEl || !gEl) return;

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.85, 5.5])
      .on('zoom', (event) => {
        d3.select(gEl).attr('transform', event.transform.toString());
      });

    d3.select(svgEl).call(zoom);
    zoomBehaviorRef.current = zoom;

    return () => {
      d3.select(svgEl).on('.zoom', null);
    };
  }, []);

  const handleZoom = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current).transition().duration(260).call(zoomBehaviorRef.current.scaleBy, factor);
  };

  const handleResetZoom = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(320)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  };

  // Pin radius scale
  const radiusScale = useMemo(() => {
    const maxVal = d3.max(projects, (p) => Math.max(p.porExecutar2026, p.programado2027, 50_000)) ?? 10_000_000;
    return d3.scaleSqrt().domain([0, maxVal]).range([4.5, 19]);
  }, [projects]);

  // Choropleth fill
  const concelhoFill = (name: string) => {
    const stat = concelhoStats.get(name);
    const count = stat?.count ?? 0;
    if (selectedConcelho === name) return '#274063';
    if (count === 0) return '#0f1d30';
    const t = Math.min(1, count / maxConcelhoCount);
    return d3.interpolateRgb('#13253e', '#3a2a3b')(t);
  };

  const madeiraPins = useMemo(
    () =>
      projects
        .filter((p) => p.geo.scope === 'local' && p.geo.ilha === 'Madeira' && p.geo.lon != null && p.geo.lat != null)
        .sort((a, b) => Math.max(b.porExecutar2026, b.programado2027) - Math.max(a.porExecutar2026, a.programado2027)),
    [projects]
  );

  const portoSantoPins = useMemo(
    () =>
      projects
        .filter((p) => p.geo.scope === 'local' && p.geo.ilha === 'Porto Santo' && p.geo.lon != null && p.geo.lat != null)
        .sort((a, b) => Math.max(b.porExecutar2026, b.programado2027) - Math.max(a.porExecutar2026, a.programado2027)),
    [projects]
  );

  const dockProjects = useMemo(() => {
    const list = dockScope === 'regional' ? projects.filter((p) => p.geo.scope === 'regional') : projects;
    if (dockSort === 'delay') {
      return [...list].sort(
        (a, b) =>
          b.delayYears - a.delayYears ||
          (getBudgetOverrun(b) ?? Number.NEGATIVE_INFINITY) - (getBudgetOverrun(a) ?? Number.NEGATIVE_INFINITY)
      );
    }
    return [...list].sort(
      (a, b) =>
        (getBudgetOverrun(b) ?? Number.NEGATIVE_INFINITY) - (getBudgetOverrun(a) ?? Number.NEGATIVE_INFINITY) ||
        b.delayYears - a.delayYears
    );
  }, [projects, dockScope, dockSort]);

  // Graticule lines for editorial cartographic texture
  const graticulePath = useMemo(() => {
    const grat = d3.geoGraticule().step([0.1, 0.1]).extent([[-17.5, 32.4], [-16.5, 33.1]]);
    return madeiraPath(grat()) ?? '';
  }, [madeiraPath]);

  return (
    <div ref={containerRef} className="atlas-container">
      <svg ref={svgRef} className="atlas-svg" viewBox={`0 0 ${size.width} ${size.height}`}>
        <defs>
          <radialGradient id="oceanGlow" cx="50%" cy="48%" r="60%">
            <stop offset="0%" stopColor="#122744" stopOpacity="0.85" />
            <stop offset="65%" stopColor="#081425" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#050b14" stopOpacity="1" />
          </radialGradient>

          <filter id="bathyBlur1" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
          <filter id="bathyBlur2" x="-25%" y="-25%" width="150%" height="150%">
            <feGaussianBlur stdDeviation="18" />
          </filter>
          <filter id="pinGlow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3.2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Deep Ocean Background */}
        <rect x={0} y={0} width={size.width} height={size.height} fill="url(#oceanGlow)" />

        {/* Zoomable Madeira Layer */}
        <g ref={zoomGroupRef}>
          {/* Editorial Graticule */}
          <path d={graticulePath} fill="none" stroke="rgba(148, 184, 224, 0.065)" strokeWidth={0.8} strokeDasharray="3 4" />

          {/* Bathymetric Contour Rings around Madeira */}
          <g opacity={0.55} pointerEvents="none">
            {madeiraFeatures.map((f) => {
              const d = madeiraPath(f as unknown as GeoJSON.Feature) ?? '';
              return (
                <g key={`bathy-${f.properties.concelho}`}>
                  <path d={d} fill="none" stroke="#1e3a5f" strokeWidth={34} strokeLinejoin="round" filter="url(#bathyBlur2)" opacity={0.35} />
                  <path d={d} fill="none" stroke="#38bdf8" strokeWidth={14} strokeLinejoin="round" filter="url(#bathyBlur1)" opacity={0.14} />
                  <path d={d} fill="none" stroke="rgba(125, 211, 252, 0.16)" strokeWidth={6} strokeLinejoin="round" />
                </g>
              );
            })}
          </g>

          {/* 10 Madeira Municipalities */}
          <g>
            {madeiraFeatures.map((f) => {
              const name = f.properties.concelho;
              const d = madeiraPath(f as unknown as GeoJSON.Feature) ?? '';
              const stat = concelhoStats.get(name) ?? { count: 0, porExecutar: 0, prog27: 0 };
              const isSelected = selectedConcelho === name;
              return (
                <path
                  key={name}
                  d={d}
                  className="concelho-path"
                  fill={concelhoFill(name)}
                  stroke={isSelected ? '#fbbf24' : 'rgba(148, 197, 240, 0.36)'}
                  strokeWidth={isSelected ? 1.8 : 0.9}
                  onClick={() => onSelectConcelho(isSelected ? 'ALL' : name)}
                  onMouseMove={(e) =>
                    setHoveredConcelho({
                      name,
                      count: stat.count,
                      porExecutar: stat.porExecutar,
                      prog27: stat.prog27,
                      x: e.clientX,
                      y: e.clientY,
                    })
                  }
                  onMouseLeave={() => setHoveredConcelho(null)}
                />
              );
            })}
          </g>

          {/* Municipality Labels */}
          <g pointerEvents="none">
            {madeiraFeatures.map((f) => {
              const centroid = madeiraPath.centroid(f as unknown as GeoJSON.Feature);
              if (!centroid || Number.isNaN(centroid[0])) return null;
              const name = f.properties.concelho;
              const count = concelhoStats.get(name)?.count ?? 0;
              return (
                <g key={`lbl-${name}`} transform={`translate(${centroid[0]}, ${centroid[1]})`}>
                  <text className="concelho-label" y={-2}>
                    {name}
                  </text>
                  {count > 0 && (
                    <text
                      y={10}
                      textAnchor="middle"
                      fontFamily="var(--font-mono)"
                      fontSize={9}
                      fill="#fbbf24"
                      opacity={0.85}
                    >
                      {count}
                    </text>
                  )}
                </g>
              );
            })}
          </g>

          {/* Project Pins on Madeira */}
          <g>
            {madeiraPins.map((p) => {
              const coords = madeiraProj([p.geo.lon!, p.geo.lat!]);
              if (!coords) return null;
              const [cx, cy] = coords;
              const meta = SEVERITY_META[p.severity];
              const r = radiusScale(Math.max(p.porExecutar2026, p.programado2027, 50_000));
              const isSelected = selectedProject?.code === p.code;
              return (
                <g
                  key={p.code}
                  transform={`translate(${cx}, ${cy})`}
                  style={{ cursor: 'pointer' }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectProject(p);
                  }}
                  onMouseMove={(e) =>
                    setHoveredProject({ project: p, x: e.clientX, y: e.clientY })
                  }
                  onMouseLeave={() => setHoveredProject(null)}
                >
                  {p.isCritical && (
                    <circle
                      r={r + 2}
                      fill="none"
                      stroke={meta.color}
                      strokeWidth={1.2}
                      className="pin-pulse"
                    />
                  )}
                  <circle
                    r={isSelected ? r + 3 : r}
                    fill={meta.color}
                    fillOpacity={isSelected ? 0.92 : 0.68}
                    stroke={isSelected ? '#ffffff' : '#07101d'}
                    strokeWidth={isSelected ? 2 : 1.1}
                    filter="url(#pinGlow)"
                  />
                  <circle r={Math.max(1.8, r * 0.25)} fill="#ffffff" fillOpacity={0.85} pointerEvents="none" />
                </g>
              );
            })}
          </g>
        </g>

        {/* Fixed Porto Santo Cartographic Inset (Top-Right) */}
        <g>
          <rect
            x={insetBox.x}
            y={insetBox.y}
            width={insetBox.w}
            height={insetBox.h}
            rx={12}
            fill="rgba(7, 15, 29, 0.86)"
            stroke="rgba(148, 184, 224, 0.28)"
            strokeWidth={1}
          />
          <text
            x={insetBox.x + (isMobile ? 9 : 14)}
            y={insetBox.y + (isMobile ? 16 : 20)}
            fontFamily="var(--font-mono)"
            fontSize={isMobile ? 8.5 : 10}
            letterSpacing="0.1em"
            fill="#fbbf24"
          >
            PORTO SANTO
          </text>
          {!isMobile && (
            <text
              x={insetBox.x + insetBox.w - 14}
              y={insetBox.y + 20}
              textAnchor="end"
              fontFamily="var(--font-mono)"
              fontSize={10}
              fill="#94a3b8"
            >
              {concelhoStats.get('Porto Santo')?.count ?? 0} proj.
            </text>
          )}

          {/* Porto Santo Bathymetry + Polygon */}
          {portoSantoFeatures.map((f) => {
            const d = psPath(f as unknown as GeoJSON.Feature) ?? '';
            const stat = concelhoStats.get('Porto Santo') ?? { count: 0, porExecutar: 0, prog27: 0 };
            const isSelected = selectedConcelho === 'Porto Santo';
            return (
              <g key="porto-santo-poly">
                <path d={d} fill="none" stroke="#38bdf8" strokeWidth={10} opacity={0.14} filter="url(#bathyBlur1)" />
                <path
                  d={d}
                  className="concelho-path"
                  fill={concelhoFill('Porto Santo')}
                  stroke={isSelected ? '#fbbf24' : 'rgba(148, 197, 240, 0.45)'}
                  strokeWidth={isSelected ? 1.8 : 1}
                  onClick={() => onSelectConcelho(isSelected ? 'ALL' : 'Porto Santo')}
                  onMouseMove={(e) =>
                    setHoveredConcelho({
                      name: 'Porto Santo',
                      count: stat.count,
                      porExecutar: stat.porExecutar,
                      prog27: stat.prog27,
                      x: e.clientX,
                      y: e.clientY,
                    })
                  }
                  onMouseLeave={() => setHoveredConcelho(null)}
                />
              </g>
            );
          })}

          {/* Porto Santo Pins */}
          {portoSantoPins.map((p) => {
            const coords = psProj([p.geo.lon!, p.geo.lat!]);
            if (!coords) return null;
            const [cx, cy] = coords;
            const meta = SEVERITY_META[p.severity];
            const r = Math.min(13, radiusScale(Math.max(p.porExecutar2026, p.programado2027, 50_000)) * 0.82);
            const isSelected = selectedProject?.code === p.code;
            return (
              <g
                key={p.code}
                transform={`translate(${cx}, ${cy})`}
                style={{ cursor: 'pointer' }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectProject(p);
                }}
                onMouseMove={(e) => setHoveredProject({ project: p, x: e.clientX, y: e.clientY })}
                onMouseLeave={() => setHoveredProject(null)}
              >
                <circle
                  r={isSelected ? r + 2.5 : r}
                  fill={meta.color}
                  fillOpacity={0.78}
                  stroke={isSelected ? '#fff' : '#07101d'}
                  strokeWidth={isSelected ? 1.8 : 1}
                  filter="url(#pinGlow)"
                />
              </g>
            );
          })}

          {!isMobile && (
            <text
              x={insetBox.x + 14}
              y={insetBox.y + insetBox.h - 10}
              fontFamily="var(--font-mono)"
              fontSize={9}
              fill="#64748b"
            >
              33°04&apos;N · 16°20&apos;W
            </text>
          )}
        </g>

        {/* Minimalist Compass & Coordinates Footer (Centered, Desktop only) */}
        {!isMobile && (
          <g transform={`translate(${size.width / 2}, ${size.height - 14})`} pointerEvents="none" opacity={0.5}>
            <text textAnchor="middle" fontFamily="var(--font-mono)" fontSize={9.5} fill="#94a3b8" letterSpacing="0.08em">
              32°45&apos;N 17°00&apos;W · CAOP / DGT · WGS84
            </text>
          </g>
        )}
      </svg>

      {/* Zoom Controls */}
      <div className="map-zoom-controls">
        <button type="button" className="zoom-btn" onClick={() => handleZoom(1.35)} title="Aproximar">
          <Plus size={16} />
        </button>
        <button type="button" className="zoom-btn" onClick={() => handleZoom(0.75)} title="Afastar">
          <Minus size={16} />
        </button>
        <button type="button" className="zoom-btn" onClick={handleResetZoom} title="Centrar Arquipélago">
          <Maximize2 size={15} />
        </button>
        {isMobile && (
          <button
            type="button"
            className="zoom-btn"
            style={legendOpenMobile ? { borderColor: '#fbbf24', color: '#fbbf24' } : undefined}
            onClick={() => setLegendOpenMobile((v) => !v)}
            title="Legenda"
          >
            <Info size={15} />
          </button>
        )}
      </div>

      {/* Projects Dock (Bottom-Left) */}
      <aside className={`floating-panel regional-dock ${dockCollapsed ? 'collapsed' : ''}`}>
        <div className="dock-header" onClick={() => setDockCollapsed((c) => !c)}>
          <div className="dock-title-wrap">
            <Globe2 size={15} color="#fbbf24" />
            <span className="dock-title">
              {dockScope === 'regional'
                ? 'Âmbito Regional (RAM)'
                : selectedConcelho !== 'ALL'
                  ? selectedConcelho
                  : 'Todos os Concelhos'}
            </span>
            <span className="dock-badge">{dockProjects.length}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            {!dockCollapsed && (
              <>
                <button
                  type="button"
                  className="reset-btn"
                  style={{ padding: '2px 7px', fontSize: 10 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDockScope((s) => (s === 'all' ? 'regional' : 'all'));
                  }}
                  title="Alternar entre Todos os Concelhos e apenas Âmbito Regional (RAM)"
                >
                  {dockScope === 'all' ? 'Só RAM' : 'Todos'}
                </button>
                <button
                  type="button"
                  className="reset-btn"
                  style={{ padding: '2px 7px', fontSize: 10 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    setDockSort((s) => (s === 'overrun' ? 'delay' : 'overrun'));
                  }}
                >
                  {dockSort === 'overrun' ? 'Ordenar: Derrapagem' : 'Ordenar: Atraso'}
                </button>
              </>
            )}
            {dockCollapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </div>
        </div>

        {!dockCollapsed && (
          <div className="dock-list">
            {dockProjects.slice(0, 60).map((p) => {
              const sev = SEVERITY_META[p.severity];
              const isSel = selectedProject?.code === p.code;
              return (
                <button
                  key={p.code}
                  type="button"
                  className={`dock-item ${isSel ? 'selected' : ''}`}
                  onClick={() => onSelectProject(p)}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="dock-item-title">{titleCasePt(p.titulo)}</div>
                    <div className="dock-item-meta">
                      <span
                        style={{
                          width: 7,
                          height: 7,
                          borderRadius: '50%',
                          background: sev.color,
                          display: 'inline-block',
                        }}
                      />
                      <span>{p.deptShort}</span>
                      {dockScope === 'all' && p.geo.scope === 'local' && (
                        <span style={{ color: '#94a3b8' }}>{p.geo.concelho}</span>
                      )}
                      {p.delayYears > 0 && <span style={{ color: sev.color }}>+{p.delayYears}a</span>}
                      {p.isZeroExec && <span style={{ color: '#fb7185' }}>0 €</span>}
                      {p.hasReprogramacao && <span style={{ color: '#38bdf8' }}>Portaria</span>}
                    </div>
                  </div>
                  <span
                    className="dock-item-amount"
                    style={
                      dockSort === 'overrun'
                        ? {
                            color:
                              (getBudgetOverrun(p) ?? 0) > 0
                                ? '#fb7185'
                                : (getBudgetOverrun(p) ?? 0) < 0
                                  ? '#34d399'
                                  : 'var(--text-muted)',
                          }
                        : undefined
                    }
                    title={
                      dockSort === 'overrun'
                        ? 'Derrapagem orçamental (Total PIDDAR 2027 − Total Inicial)'
                        : 'Montante por executar 2026 / programado 2027'
                    }
                  >
                    {dockSort === 'overrun'
                      ? (() => {
                          const ov = getBudgetOverrun(p);
                          return ov !== null ? formatSignedEurCompact(ov) : 'N/D';
                        })()
                      : formatEurCompact(Math.max(p.porExecutar2026, p.programado2027))}
                  </span>
                </button>
              );
            })}
            {dockProjects.length > 60 && (
              <div style={{ padding: '8px 10px', fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>
                A mostrar os top 60 de {dockProjects.length} projetos{dockScope === 'regional' ? ' regionais' : ''}. Use a vista <strong>Observatório (100%)</strong> para explorar todos.
              </div>
            )}
            {dockProjects.length === 0 && (
              <div style={{ padding: '14px 10px', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
                Sem projetos {dockScope === 'regional' ? 'de âmbito regional ' : ''}neste filtro.
              </div>
            )}
          </div>
        )}
      </aside>

      {/* Legend (Bottom-Right on Desktop, Toggleable Popover on Mobile) */}
      {(!isMobile || legendOpenMobile) && (
        <aside className="floating-panel map-legend">
          <div className="legend-title">Severidade do Adiamento</div>
          {(['critical', 'severe_delay', 'delayed', 'zero_exec'] as const).map((key) => (
            <div key={key} className="legend-row">
              <span
                className="legend-dot"
                style={{
                  background: SEVERITY_META[key].color,
                  boxShadow: `0 0 8px ${SEVERITY_META[key].glow}`,
                }}
              />
              <span>{SEVERITY_META[key].label}</span>
            </div>
          ))}
          <div
            style={{
              marginTop: 8,
              paddingTop: 7,
              borderTop: '1px solid var(--border-subtle)',
              fontSize: 10.5,
              color: 'var(--text-muted)',
              lineHeight: 1.4,
            }}
          >
            Tamanho proporcional ao montante. Toque num concelho para filtrar ou num pin para abrir o Raio-X.
          </div>
        </aside>
      )}

      {/* Rich Hover Tooltip for Project Pin */}
      {hoveredProject && (
        <div
          className="map-tooltip"
          style={{
            left: Math.min(window.innerWidth - 340, hoveredProject.x + 16),
            top: Math.max(12, Math.min(window.innerHeight - 190, hoveredProject.y - 16)),
          }}
        >
          <div className="tooltip-kicker">
            PIDDAR #{hoveredProject.project.code} · {hoveredProject.project.geo.concelho} ·{' '}
            {hoveredProject.project.deptShort}
          </div>
          <div className="tooltip-title">{titleCasePt(hoveredProject.project.titulo)}</div>
          <div className="tooltip-grid">
            <div>
              <div className="tooltip-kv-label">Horizonte</div>
              <div className="tooltip-kv-val" style={{ color: '#fbbf24' }}>
                {hoveredProject.project.periodo2026} → {hoveredProject.project.end2027}
                {hoveredProject.project.delayYears > 0 ? ` (+${hoveredProject.project.delayYears}a)` : ''}
              </div>
            </div>
            <div>
              <div className="tooltip-kv-label">Execução 2026</div>
              <div className="tooltip-kv-val" style={{ color: hoveredProject.project.isZeroExec ? '#fb7185' : '#34d399' }}>
                {formatEurCompact(hoveredProject.project.executado2026)} ({hoveredProject.project.taxaExecucao2026}%)
              </div>
            </div>
            <div>
              <div className="tooltip-kv-label">Por Executar 2026</div>
              <div className="tooltip-kv-val">{formatEurCompact(hoveredProject.project.porExecutar2026)}</div>
            </div>
            <div>
              <div className="tooltip-kv-label">Programado 2027</div>
              <div className="tooltip-kv-val">{formatEurCompact(hoveredProject.project.programado2027)}</div>
            </div>
            <div style={{ gridColumn: '1 / -1', paddingTop: 4, borderTop: '1px solid var(--border-subtle)' }}>
              <div className="tooltip-kv-label">Financiamento Previsto</div>
              <div className="tooltip-kv-val" style={{ color: '#38bdf8', fontSize: 10.5 }}>
                {formatFundingSummary(hoveredProject.project.funding)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Hover Tooltip for Concelho */}
      {!hoveredProject && hoveredConcelho && (
        <div
          className="map-tooltip"
          style={{
            left: Math.min(window.innerWidth - 260, hoveredConcelho.x + 14),
            top: Math.max(12, hoveredConcelho.y - 14),
            maxWidth: 240,
          }}
        >
          <div className="tooltip-kicker">Concelho · Clique para filtrar</div>
          <div className="tooltip-title" style={{ marginBottom: 6 }}>
            {hoveredConcelho.name}
          </div>
          <div className="tooltip-grid">
            <div>
              <div className="tooltip-kv-label">Obras Locais</div>
              <div className="tooltip-kv-val" style={{ color: '#fbbf24' }}>
                {hoveredConcelho.count}
              </div>
            </div>
            <div>
              <div className="tooltip-kv-label">Por Executar 26</div>
              <div className="tooltip-kv-val">{formatEurCompact(hoveredConcelho.porExecutar)}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
