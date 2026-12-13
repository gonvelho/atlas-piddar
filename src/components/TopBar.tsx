import { Compass, Layers } from 'lucide-react';
import type { PiddarProject, ViewMode } from '../types/piddar';
import { formatEurCompact } from '../utils/format';

interface TopBarProps {
  filtered: PiddarProject[];
  viewMode: ViewMode;
  onViewModeChange: (mode: ViewMode) => void;
}

export function TopBar({ filtered, viewMode, onViewModeChange }: TopBarProps) {
  const totalPorExecutar = filtered.reduce((acc, p) => acc + p.porExecutar2026, 0);
  const totalProg2027 = filtered.reduce((acc, p) => acc + p.programado2027, 0);
  const delayedOnly = filtered.filter((p) => p.delayYears > 0);
  const avgDelay =
    delayedOnly.length > 0
      ? delayedOnly.reduce((acc, p) => acc + p.delayYears, 0) / delayedOnly.length
      : 0;

  return (
    <header className="topbar">
      <div className="brand-block">
        <span className="brand-kicker">RAM · PIDDAR 2016–2027</span>
        <h1 className="brand-title">Atlas dos Projetos Adiados</h1>
        <span className="brand-subtitle">
          Série histórica 2016–2027 · Derrapagem temporal, execução zero e reprogramações plurianuais
        </span>
      </div>

      <div className="kpi-strip">
        <div className="kpi-card">
          <span className="kpi-label">Projetos no Filtro</span>
          <span className="kpi-value">{filtered.length}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Por Executar 2026</span>
          <span className="kpi-value coral">{formatEurCompact(totalPorExecutar)}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Programado 2027</span>
          <span className="kpi-value amber">{formatEurCompact(totalProg2027)}</span>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Atraso Médio</span>
          <span className="kpi-value sky">
            {avgDelay > 0 ? `+${avgDelay.toFixed(1).replace('.', ',')} anos` : '—'}
          </span>
        </div>
      </div>

      <nav className="view-switcher" aria-label="Modo de visualização">
        <button
          type="button"
          className={`view-btn ${viewMode === 'atlas' ? 'active' : ''}`}
          onClick={() => onViewModeChange('atlas')}
        >
          <Compass size={15} />
          Atlas Geográfico
        </button>
        <button
          type="button"
          className={`view-btn ${viewMode === 'observatory' ? 'active' : ''}`}
          onClick={() => onViewModeChange('observatory')}
        >
          <Layers size={15} />
          Observatório (100%)
        </button>
      </nav>
    </header>
  );
}
