import { useState } from 'react';
import { AlertTriangle, CalendarClock, ExternalLink, FileText, History, Landmark, Layers, MapPin, Repeat2, X } from 'lucide-react';
import type { FundingSourceKey, PiddarProject } from '../types/piddar';
import {
  formatEurCompact,
  formatEurFull,
  formatPct,
  formatSignedEurCompact,
  FUNDING_META,
  getBudgetOverrun,
  getInitialTotalPiddar,
  SEVERITY_META,
  titleCasePt,
} from '../utils/format';

interface ProjectXRayDrawerProps {
  project: PiddarProject | null;
  onClose: () => void;
}

const PLURI_KEYS = ['2024', '2025', '2026', '2027', '2028', '2029', '2030', '>2030'] as const;
const FUNDING_KEYS: FundingSourceKey[] = ['comunitario', 'nacional', 'regional'];

export function ProjectXRayDrawer({ project, onClose }: ProjectXRayDrawerProps) {
  const [fundingScope, setFundingScope] = useState<'y2027' | 'totalPiddar'>('y2027');

  if (!project) return null;

  const sev = SEVERITY_META[project.severity];
  const execPct = Math.min(100, Math.max(0, project.taxaExecucao2026));
  const activeFunding =
    fundingScope === 'y2027' && project.funding.y2027.total > 0
      ? project.funding.y2027
      : fundingScope === 'y2027'
        ? project.funding.y2027
        : project.funding.totalPiddar;
  const primaryFundingMeta = FUNDING_META[project.funding.primarySource];

  // Plurianual bar chart scale
  const pluriValues = project.plurianual
    ? PLURI_KEYS.map((k) => ({ year: k, val: project.plurianual!.years[k] }))
    : [];
  const maxPluri = Math.max(1, ...pluriValues.map((d) => d.val));

  // Timeline slippage proportion
  const totalSpan = Math.max(1, project.end2027 - project.startYear + 1);
  const origSpan = Math.max(1, project.end2026 - project.startYear + 1);
  const origPct = Math.min(100, (origSpan / totalSpan) * 100);
  const delayPct = Math.max(0, 100 - origPct);

  return (
    <>
      <div className="xray-backdrop" onClick={onClose} />
      <aside className="xray-drawer" aria-label="Ficha de Raio-X do Projeto">
        <div className="xray-header">
          <div>
            <div className="xray-code">
              PIDDAR #{project.code} · {project.deptShort} · {project.entidade}
            </div>
            <h2 className="xray-title">{titleCasePt(project.titulo)}</h2>
          </div>
          <button type="button" className="xray-close" onClick={onClose} aria-label="Fechar">
            <X size={17} />
          </button>
        </div>

        <div className="xray-body">
          {/* Status Badges */}
          <div className="badge-row">
            <span className="status-badge" style={{ background: sev.bg, color: sev.color, border: `1px solid ${sev.color}55` }}>
              <AlertTriangle size={12} />
              {sev.shortLabel}
            </span>
            {project.delayYears > 0 && (
              <span
                className="status-badge"
                style={{
                  background: 'rgba(251, 191, 36, 0.14)',
                  color: '#fbbf24',
                  border: '1px solid rgba(251, 191, 36, 0.35)',
                }}
              >
                <CalendarClock size={12} />
                +{project.delayYears} {project.delayYears === 1 ? 'ano adiado' : 'anos adiados'}
              </span>
            )}
            <span
              className="status-badge"
              style={{
                background: 'rgba(56, 189, 248, 0.12)',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.3)',
              }}
            >
              <MapPin size={12} />
              {project.geo.concelho}
            </span>
            <span
              className="status-badge"
              style={{
                background: primaryFundingMeta.bg,
                color: primaryFundingMeta.color,
                border: `1px solid ${primaryFundingMeta.color}55`,
              }}
            >
              <Landmark size={12} />
              {primaryFundingMeta.shortLabel}
            </span>
            {project.funding.isPrr && (
              <span
                className="status-badge"
                style={{
                  background: 'rgba(16, 185, 129, 0.16)',
                  color: '#34d399',
                  border: '1px solid rgba(52, 211, 153, 0.45)',
                }}
              >
                PRR
              </span>
            )}
            {project.portarias.length > 0 && (
              <span
                className="status-badge"
                style={{
                  background: 'rgba(129, 140, 248, 0.14)',
                  color: '#a5b4fc',
                  border: '1px solid rgba(129, 140, 248, 0.35)',
                }}
              >
                <FileText size={12} />
                {project.portarias.length} {project.portarias.length === 1 ? 'portaria' : 'portarias'}
              </span>
            )}
            {project.rebrand && (
              <span
                className="status-badge"
                style={{
                  background: 'rgba(168, 85, 247, 0.18)',
                  color: '#d8b4fe',
                  border: '1px solid rgba(168, 85, 247, 0.45)',
                }}
              >
                <Repeat2 size={12} />
                Rebatizado (ex-#{project.rebrand.predecessorCode})
              </span>
            )}
            {project.phaseStatus && (
              <span
                className="status-badge"
                style={{
                  background: 'rgba(20, 184, 166, 0.16)',
                  color: '#2dd4bf',
                  border: '1px solid rgba(45, 212, 191, 0.4)',
                }}
              >
                <Layers size={12} />
                1.ª fase concluída ({project.phaseStatus.completedDate})
              </span>
            )}
            {project.history?.isNeverExecuted && (
              <span
                className="status-badge"
                style={{
                  background: 'rgba(244, 63, 94, 0.18)',
                  color: '#fb7185',
                  border: '1px solid rgba(244, 63, 94, 0.45)',
                }}
              >
                <History size={12} />
                0 € desde {project.history.firstYear}
              </span>
            )}
            {project.history && project.history.cumulativeDelay > 0 && (
              <span
                className="status-badge"
                style={{
                  background: 'rgba(249, 115, 22, 0.14)',
                  color: '#fb923c',
                  border: '1px solid rgba(249, 115, 22, 0.35)',
                }}
              >
                <History size={12} />
                +{project.history.cumulativeDelay}a ({project.history.yearsInPiddar} orç.)
              </span>
            )}
          </div>

          {/* 0. Alerta de Rebatismo / Recodificação */}
          {project.rebrand && (
            <section
              className="xray-section"
              style={{
                background: 'rgba(168, 85, 247, 0.08)',
                border: '1px solid rgba(168, 85, 247, 0.35)',
                borderRadius: 10,
                padding: '11px 13px',
              }}
            >
              <div className="xray-section-title" style={{ marginBottom: 6 }}>
                <span style={{ color: '#d8b4fe', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Repeat2 size={13} />
                  Rebatismo / Recodificação PIDDAR
                </span>
                <span style={{ color: '#c084fc', fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
                  #{project.rebrand.predecessorCode} → #{project.code}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-primary)', marginBottom: 5, fontWeight: 500 }}>
                Antecessor ({project.rebrand.predecessorYears}):{' '}
                <span style={{ color: '#e9d5ff' }}>
                  {project.rebrand.predecessorCode} – {titleCasePt(project.rebrand.predecessorTitle)}
                </span>
              </div>
              <p style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-secondary)', margin: 0 }}>
                {project.rebrand.note}
              </p>
            </section>
          )}

          {/* 0b. Nota de Obra Faseada (1.ª Fase Concluída na Imprensa) */}
          {project.phaseStatus && (
            <section
              className="xray-section"
              style={{
                background: 'rgba(20, 184, 166, 0.08)',
                border: '1px solid rgba(45, 212, 191, 0.35)',
                borderRadius: 10,
                padding: '11px 13px',
              }}
            >
              <div className="xray-section-title" style={{ marginBottom: 6 }}>
                <span style={{ color: '#2dd4bf', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <Layers size={13} />
                  Obra Faseada · 1.ª Fase Concluída
                </span>
                <span style={{ color: '#5eead4', fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
                  {project.phaseStatus.completedDate}
                </span>
              </div>
              <p style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-primary)', margin: '0 0 5px' }}>
                <strong style={{ color: '#99f6e4' }}>Já concluído:</strong> {project.phaseStatus.completedPhase}
              </p>
              <p style={{ fontSize: 11.5, lineHeight: 1.5, color: 'var(--text-secondary)', margin: 0 }}>
                <strong style={{ color: 'var(--text-primary)' }}>Em falta no PIDDAR:</strong> {project.phaseStatus.pendingWork}
              </p>
              {project.phaseStatus.sourceLabel && (
                <div style={{ marginTop: 6, fontSize: 10.5, color: '#5eead4' }}>
                  {project.phaseStatus.sourceUrl ? (
                    <a
                      href={project.phaseStatus.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        color: '#5eead4',
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      Fonte: {project.phaseStatus.sourceLabel}
                      <ExternalLink size={10} />
                    </a>
                  ) : (
                    <span>Fonte: {project.phaseStatus.sourceLabel}</span>
                  )}
                </div>
              )}
            </section>
          )}

          {/* 1. Derrapagem Temporal */}
          <section className="xray-section">
            <div className="xray-section-title">
              <span>Derrapagem Temporal (2026 → 2027)</span>
              <span style={{ color: '#fbbf24' }}>
                {project.periodo2026} → {project.periodo2027}
              </span>
            </div>

            <div style={{ display: 'flex', height: 14, borderRadius: 7, overflow: 'hidden', background: 'rgba(15, 29, 50, 0.9)' }}>
              <div
                style={{
                  width: `${origPct}%`,
                  background: 'rgba(148, 184, 224, 0.35)',
                  borderRight: project.delayYears > 0 ? '2px solid #07101d' : 'none',
                }}
                title={`Horizonte PIDDAR 2026: ${project.periodo2026}`}
              />
              {project.delayYears > 0 && (
                <div
                  style={{
                    width: `${delayPct}%`,
                    background: `linear-gradient(90deg, #f97316, ${sev.color})`,
                  }}
                  title={`Extensão no PIDDAR 2027: +${project.delayYears} anos`}
                />
              )}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginTop: 7,
                fontFamily: 'var(--font-mono)',
                fontSize: 10.5,
                color: 'var(--text-secondary)',
              }}
            >
              <span>Início: {project.startYear}</span>
              <span>Previsto 2026: {project.end2026}</span>
              <span style={{ color: project.delayYears > 0 ? sev.color : '#34d399', fontWeight: 600 }}>
                Novo Fim: {project.end2027}
              </span>
            </div>
          </section>

          {/* 1B. Série Histórica PIDDAR (2016–2027) */}
          {project.history && project.history.timeline.length > 0 && (() => {
            const hist = project.history;
            const maxBar = Math.max(
              1,
              ...hist.timeline.map((pt) => Math.max(pt.previsto, pt.pagamentos ?? 0))
            );
            const nPts = hist.timeline.length;
            const chartW = 380;
            const slotW = Math.min(34, (chartW - 16) / Math.max(1, nPts));
            const totalW = slotW * nPts;
            const offsetX = Math.max(8, (chartW - totalW) / 2);
            const barW = Math.max(4, Math.min(11, (slotW - 6) / 2));

            return (
              <section className="xray-section">
                <div className="xray-section-title">
                  <span>Série Histórica ({hist.firstYear}–2027 · {hist.yearsInPiddar} orç.)</span>
                  <span style={{ color: hist.execAcumulada === 0 ? '#fb7185' : hist.taxaExecGlobal < 10 ? '#fbbf24' : '#34d399' }}>
                    Exec. Global: {formatPct(hist.taxaExecGlobal)}
                  </span>
                </div>

                {/* Evolução do Ano Fim */}
                {hist.fimProgression.length > 1 && (
                  <div
                    style={{
                      marginBottom: 10,
                      padding: '6px 9px',
                      borderRadius: 7,
                      background: 'rgba(15, 29, 50, 0.75)',
                      border: '1px solid var(--border-subtle)',
                      fontFamily: 'var(--font-mono)',
                      fontSize: 10.5,
                      color: 'var(--text-secondary)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span>
                      Fim: <strong style={{ color: '#fbbf24' }}>{hist.fimProgression.join(' → ')}</strong>
                    </span>
                    {hist.cumulativeDelay > 0 && (
                      <span style={{ color: '#fb7185', fontWeight: 600 }}>
                        +{hist.cumulativeDelay}a acumulados
                      </span>
                    )}
                  </div>
                )}

                {/* Gráfico Previsto vs Pago (2016–2027) */}
                <svg width="100%" height={108} viewBox={`0 0 ${chartW} 108`} style={{ display: 'block', marginBottom: 8 }}>
                  {hist.timeline.map((pt, i) => {
                    const cx = offsetX + i * slotW + slotW / 2;
                    const hPrev = pt.previsto > 0 ? Math.max(3, (pt.previsto / maxBar) * 68) : 1.5;
                    const pagVal = pt.pagamentos ?? 0;
                    const hPag = pagVal > 0 ? Math.max(3, (pagVal / maxBar) * 68) : 1.5;
                    const is2027 = pt.year === 2027;
                    return (
                      <g key={pt.year}>
                        <rect
                          x={is2027 ? cx - barW / 2 : cx - barW - 1}
                          y={80 - hPrev}
                          width={barW}
                          height={hPrev}
                          rx={2}
                          fill={is2027 ? '#fbbf24' : '#38bdf8'}
                          fillOpacity={pt.previsto > 0 ? 0.85 : 0.16}
                        >
                          <title>{`${pt.year} — Previsto: ${formatEurFull(pt.previsto)}${pt.fim ? ` (Fim: ${pt.fim})` : ''}`}</title>
                        </rect>
                        {!is2027 && (
                          <rect
                            x={cx + 1}
                            y={80 - hPag}
                            width={barW}
                            height={hPag}
                            rx={2}
                            fill="#34d399"
                            fillOpacity={pagVal > 0 ? 0.9 : 0.14}
                          >
                            <title>{`${pt.year} — Pago: ${pt.pagamentos !== null ? formatEurFull(pt.pagamentos) : 'N/D'}`}</title>
                          </rect>
                        )}
                        <text
                          x={cx}
                          y={97}
                          textAnchor="middle"
                          fontFamily="var(--font-mono)"
                          fontSize={8.5}
                          fill={is2027 ? '#fbbf24' : '#94a3b8'}
                        >
                          {String(pt.year).slice(2)}
                        </text>
                      </g>
                    );
                  })}
                </svg>

                <div
                  style={{
                    display: 'flex',
                    gap: 12,
                    fontSize: 10,
                    color: 'var(--text-muted)',
                    marginBottom: 10,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: '#38bdf8', display: 'inline-block' }} />
                    Previsto anual
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: '#34d399', display: 'inline-block' }} />
                    Pago
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ width: 8, height: 8, borderRadius: 2, background: '#fbbf24', display: 'inline-block' }} />
                    Prog. 2027
                  </span>
                </div>

                <div className="meta-grid">
                  <div>
                    <div className="meta-label">Soma Prev. (16–26)</div>
                    <div className="meta-val" style={{ fontFamily: 'var(--font-mono)' }}>
                      {formatEurFull(hist.sumPrevisto1626)}
                    </div>
                  </div>
                  <div>
                    <div className="meta-label">Exec. Acumulada</div>
                    <div
                      className="meta-val"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        color: hist.execAcumulada === 0 ? '#fb7185' : '#34d399',
                      }}
                    >
                      {formatEurFull(hist.execAcumulada)}
                    </div>
                  </div>
                  <div>
                    <div className="meta-label">Total PIDDAR 2027</div>
                    <div className="meta-val" style={{ fontFamily: 'var(--font-mono)', color: '#38bdf8' }}>
                      {formatEurFull(hist.totalPiddar2027)}
                    </div>
                  </div>
                  <div>
                    <div className="meta-label">Por Executar Global</div>
                    <div className="meta-val" style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>
                      {formatEurFull(Math.max(0, hist.totalPiddar2027 - hist.execAcumulada))}
                    </div>
                  </div>
                  {(() => {
                    const initTot = getInitialTotalPiddar(project);
                    const overrun = getBudgetOverrun(project);
                    if (!initTot || overrun === null) return null;
                    return (
                      <>
                        <div>
                          <div className="meta-label">Total Inicial ({initTot.year})</div>
                          <div className="meta-val" style={{ fontFamily: 'var(--font-mono)' }}>
                            {formatEurFull(initTot.total)}
                          </div>
                        </div>
                        <div>
                          <div className="meta-label">Derrapagem Orçamental</div>
                          <div
                            className="meta-val"
                            style={{
                              fontFamily: 'var(--font-mono)',
                              color: overrun > 0 ? '#fb7185' : overrun < 0 ? '#34d399' : 'var(--text-secondary)',
                            }}
                          >
                            {formatSignedEurCompact(overrun)}
                          </div>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </section>
            );
          })()}

          {/* 2. Raio-X Financeiro 2026 -> 2027 */}
          <section className="xray-section">
            <div className="xray-section-title">
              <span>Execução 2026 &amp; Programação 2027</span>
              <span style={{ color: project.isZeroExec ? '#fb7185' : '#34d399' }}>
                Taxa 2026: {formatPct(project.taxaExecucao2026)}
              </span>
            </div>

            {/* Execution Progress Bar */}
            <div style={{ marginBottom: 14 }}>
              <div
                style={{
                  height: 8,
                  borderRadius: 99,
                  background: 'rgba(244, 63, 94, 0.18)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${execPct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #10b981, #34d399)',
                    borderRadius: 99,
                  }}
                />
              </div>
            </div>

            <div className="meta-grid">
              <div>
                <div className="meta-label">Previsto 2026</div>
                <div className="meta-val" style={{ fontFamily: 'var(--font-mono)' }}>
                  {formatEurFull(project.previsto2026)}
                </div>
              </div>
              <div>
                <div className="meta-label">Executado 2026</div>
                <div
                  className="meta-val"
                  style={{
                    fontFamily: 'var(--font-mono)',
                    color: project.isZeroExec ? '#fb7185' : '#34d399',
                  }}
                >
                  {formatEurFull(project.executado2026)}
                </div>
              </div>
              <div>
                <div className="meta-label">Por Executar 2026</div>
                <div className="meta-val" style={{ fontFamily: 'var(--font-mono)', color: '#fb7185' }}>
                  {formatEurFull(project.porExecutar2026)}
                </div>
              </div>
              <div>
                <div className="meta-label">Programado 2027</div>
                <div className="meta-val" style={{ fontFamily: 'var(--font-mono)', color: '#fbbf24' }}>
                  {formatEurFull(project.programado2027)}
                </div>
              </div>
            </div>
          </section>

          {/* 2B. Fontes de Financiamento Previstas (Mapa III 2027) */}
          <section className="xray-section">
            <div className="xray-section-title">
              <span>Fontes de Financiamento (Mapa III)</span>
              <div style={{ display: 'inline-flex', gap: 4 }}>
                <button
                  type="button"
                  onClick={() => setFundingScope('y2027')}
                  style={{
                    border: '1px solid var(--border-medium)',
                    background: fundingScope === 'y2027' ? 'rgba(251, 191, 36, 0.18)' : 'transparent',
                    color: fundingScope === 'y2027' ? '#fbbf24' : 'var(--text-muted)',
                    borderRadius: 5,
                    padding: '2px 7px',
                    fontSize: 9.5,
                    fontFamily: 'var(--font-mono)',
                    cursor: 'pointer',
                  }}
                >
                  2027
                </button>
                <button
                  type="button"
                  onClick={() => setFundingScope('totalPiddar')}
                  style={{
                    border: '1px solid var(--border-medium)',
                    background: fundingScope === 'totalPiddar' ? 'rgba(56, 189, 248, 0.18)' : 'transparent',
                    color: fundingScope === 'totalPiddar' ? '#38bdf8' : 'var(--text-muted)',
                    borderRadius: 5,
                    padding: '2px 7px',
                    fontSize: 9.5,
                    fontFamily: 'var(--font-mono)',
                    cursor: 'pointer',
                  }}
                >
                  Total PIDDAR
                </button>
              </div>
            </div>

            {activeFunding.total > 0 ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    height: 11,
                    borderRadius: 99,
                    overflow: 'hidden',
                    background: 'rgba(15, 29, 50, 0.9)',
                    marginBottom: 12,
                  }}
                >
                  {FUNDING_KEYS.map((k) => {
                    const val = activeFunding[k];
                    if (val <= 0) return null;
                    const pct = (val / activeFunding.total) * 100;
                    return (
                      <div
                        key={k}
                        style={{
                          width: `${pct}%`,
                          background: FUNDING_META[k].color,
                        }}
                        title={`${FUNDING_META[k].label}: ${formatEurFull(val)} (${formatPct(pct)})`}
                      />
                    );
                  })}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {FUNDING_KEYS.map((k) => {
                    const val = activeFunding[k];
                    const pct = activeFunding.total > 0 ? (val / activeFunding.total) * 100 : 0;
                    return (
                      <div
                        key={k}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          fontSize: 11.5,
                          opacity: val > 0 ? 1 : 0.42,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: FUNDING_META[k].color,
                              display: 'inline-block',
                            }}
                          />
                          <span style={{ color: 'var(--text-primary)' }}>{FUNDING_META[k].label}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, fontFamily: 'var(--font-mono)' }}>
                          <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                            {formatEurFull(val)}
                          </span>
                          <span style={{ color: 'var(--text-muted)', fontSize: 10.5, minWidth: 42, textAlign: 'right' }}>
                            {formatPct(pct)}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                Sem dotação prevista em 2027 (selecione <strong>Total PIDDAR</strong> para ver o financiamento plurianual).
              </div>
            )}
          </section>

          {/* 3. Perfil Plurianual das Portarias (2024-2030+) */}
          {project.plurianual && (
            <section className="xray-section">
              <div className="xray-section-title">
                <span>Perfil Plurianual (Portarias Vigentes)</span>
                <span style={{ color: '#38bdf8' }}>
                  Total: {formatEurCompact(project.plurianual.totalProgramadoPortarias)}
                </span>
              </div>
              <svg width="100%" height={116} viewBox="0 0 380 116">
                {pluriValues.map((d, i) => {
                  const barW = 32;
                  const gap = 14;
                  const x = 12 + i * (barW + gap);
                  const h = d.val > 0 ? Math.max(4, (d.val / maxPluri) * 70) : 2;
                  const y = 86 - h;
                  return (
                    <g key={d.year}>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={h}
                        rx={4}
                        fill={d.year === '2026' ? '#fb7185' : d.year === '2027' ? '#fbbf24' : '#38bdf8'}
                        fillOpacity={d.val > 0 ? 0.85 : 0.18}
                      />
                      {d.val > 0 && (
                        <text
                          x={x + barW / 2}
                          y={y - 5}
                          textAnchor="middle"
                          fontFamily="var(--font-mono)"
                          fontSize={8.5}
                          fill="#cbd5e1"
                        >
                          {formatEurCompact(d.val).replace(' €', '').replace('€', '')}
                        </text>
                      )}
                      <text
                        x={x + barW / 2}
                        y={104}
                        textAnchor="middle"
                        fontFamily="var(--font-mono)"
                        fontSize={9.5}
                        fill="#94a3b8"
                      >
                        {d.year}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </section>
          )}

          {/* 4. Cronologia das Portarias de Reprogramação */}
          {project.portarias.length > 0 && (
            <section className="xray-section">
              <div className="xray-section-title">
                <span>Rasto de Portarias &amp; Reprogramações</span>
                <span>{project.portarias.length} registo(s)</span>
              </div>
              <div>
                {project.portarias.map((pt, idx) => {
                  const isVigente = pt.estado === 'Vigente';
                  return (
                    <div key={`${pt.diploma}-${idx}`} className="portaria-item">
                      <span
                        className="portaria-dot"
                        style={{
                          background: isVigente ? '#34d399' : '#f97316',
                          boxShadow: isVigente ? '0 0 8px rgba(52,211,153,0.6)' : 'none',
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                        <strong style={{ fontSize: 12, color: '#f8fafc' }}>{pt.diploma}</strong>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--text-muted)' }}>
                          {pt.data}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: isVigente ? '#34d399' : '#fb923c',
                          fontFamily: 'var(--font-mono)',
                          marginTop: 2,
                        }}
                      >
                        {pt.estado}
                        {pt.substituidaPor ? ` → ${pt.substituidaPor}` : ''}
                        {pt.total > 0 ? ` · ${formatEurCompact(pt.total)}` : ''}
                      </div>
                      {pt.objeto && (
                        <p style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4, lineHeight: 1.4 }}>
                          {pt.objeto}
                        </p>
                      )}
                      {pt.pdf && (
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: 9.5, color: 'var(--text-muted)', marginTop: 3 }}>
                          JORAM: {pt.pdf}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* 5. Enquadramento Institucional */}
          <section className="xray-section">
            <div className="xray-section-title">
              <span>Enquadramento Orçamental</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 12 }}>
              <div>
                <div className="meta-label">Secretaria Regional</div>
                <div className="meta-val">{project.deptRaw} — {project.deptName}</div>
              </div>
              <div>
                <div className="meta-label">Programa</div>
                <div className="meta-val">{titleCasePt(project.programa)}</div>
              </div>
              <div>
                <div className="meta-label">Medida</div>
                <div className="meta-val">{titleCasePt(project.medida)}</div>
              </div>
            </div>
          </section>
        </div>
      </aside>
    </>
  );
}
