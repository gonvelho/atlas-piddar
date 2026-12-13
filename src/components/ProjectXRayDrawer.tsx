import { AlertTriangle, CalendarClock, FileText, MapPin, X } from 'lucide-react';
import type { PiddarProject } from '../types/piddar';
import { formatEurCompact, formatEurFull, formatPct, SEVERITY_META, titleCasePt } from '../utils/format';

interface ProjectXRayDrawerProps {
  project: PiddarProject | null;
  onClose: () => void;
}

const PLURI_KEYS = ['2024', '2025', '2026', '2027', '2028', '2029', '2030', '>2030'] as const;

export function ProjectXRayDrawer({ project, onClose }: ProjectXRayDrawerProps) {
  if (!project) return null;

  const sev = SEVERITY_META[project.severity];
  const execPct = Math.min(100, Math.max(0, project.taxaExecucao2026));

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
          </div>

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
