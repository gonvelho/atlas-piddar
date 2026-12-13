import { useState } from 'react';
import { RotateCcw, Search, SlidersHorizontal, X } from 'lucide-react';
import type { DepartmentMeta, FilterPreset, FilterState, FundingFilter, PiddarDataset } from '../types/piddar';

interface FilterDockProps {
  meta: PiddarDataset['meta'];
  departments: DepartmentMeta[];
  concelhos: string[];
  filters: FilterState;
  onChange: (next: FilterState) => void;
  onReset: () => void;
}

const PRESETS: { id: FilterPreset; label: string; tone?: string; countKey: keyof PiddarDataset['meta'] }[] = [
  { id: 'adiados_ou_zero', label: 'Adiados ou 0 €', tone: '', countKey: 'totalAdiadosOuZero' },
  { id: 'criticos', label: 'Críticos (Prazo + 0 €)', tone: '', countKey: 'totalCriticos' },
  { id: 'nunca_executadas', label: 'Nunca Exec. (≤2023)', tone: '', countKey: 'totalNuncaExecutadas' },
  { id: 'cronicos', label: 'Crónicos <10% (≤2022)', tone: 'amber', countKey: 'totalCronicos' },
  { id: 'prazo_adiado', label: 'Prazo Adiado', tone: 'amber', countKey: 'totalPrazoAdiado' },
  { id: 'execucao_zero', label: 'Execução Zero 2026', tone: 'indigo', countKey: 'totalExecucaoZero' },
  { id: 'reprogramados', label: 'Com Portaria Reprog.', tone: 'sky', countKey: 'totalComReprogramacao' },
  { id: 'rebatizados', label: 'Rebatizados / Recodif.', tone: 'indigo', countKey: 'totalRebatizados' },
  { id: 'todos', label: 'Todos no Atlas', tone: 'sky', countKey: 'totalComuns' },
];

export function FilterDock({
  meta,
  departments,
  concelhos,
  filters,
  onChange,
  onReset,
}: FilterDockProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const activeAdvancedCount =
    (filters.dept !== 'ALL' ? 1 : 0) +
    (filters.concelho !== 'ALL' ? 1 : 0) +
    (filters.funding !== 'ALL' ? 1 : 0) +
    (filters.minDelay > 0 ? 1 : 0) +
    (filters.search.trim() !== '' ? 1 : 0);

  const isModified = filters.preset !== 'adiados_ou_zero' || activeAdvancedCount > 0;

  return (
    <div className="filter-dock">
      <div className="filter-top-row">
        <div className="preset-group">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`preset-chip ${p.tone || ''} ${filters.preset === p.id ? 'active' : ''}`}
              onClick={() => onChange({ ...filters, preset: p.id })}
            >
              <span>{p.label}</span>
              <span className="chip-count">{meta[p.countKey]}</span>
            </button>
          ))}
        </div>

        <button
          type="button"
          className={`mobile-filter-toggle ${mobileOpen || activeAdvancedCount > 0 ? 'active' : ''}`}
          onClick={() => setMobileOpen((o) => !o)}
          aria-expanded={mobileOpen}
        >
          {mobileOpen ? <X size={14} /> : <SlidersHorizontal size={14} />}
          <span>Filtros</span>
          {activeAdvancedCount > 0 && <span className="mobile-filter-badge">{activeAdvancedCount}</span>}
        </button>
      </div>

      <div className={`filter-controls ${mobileOpen ? 'mobile-open' : ''}`}>
        <select
          className="select-dark"
          aria-label="Filtrar por Secretaria Regional"
          value={filters.dept}
          onChange={(e) => onChange({ ...filters, dept: e.target.value })}
        >
          <option value="ALL">Secretaria: Todas (9)</option>
          {departments.map((d) => (
            <option key={d.raw} value={d.raw}>
              {d.short} — {d.name}
            </option>
          ))}
        </select>

        <select
          className="select-dark"
          aria-label="Filtrar por Concelho"
          value={filters.concelho}
          onChange={(e) => onChange({ ...filters, concelho: e.target.value })}
        >
          <option value="ALL">Território: Toda a RAM</option>
          <option value="Âmbito Regional">Âmbito Regional (RAM)</option>
          {concelhos.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          className="select-dark"
          aria-label="Filtrar por Fonte de Financiamento"
          value={filters.funding}
          onChange={(e) => onChange({ ...filters, funding: e.target.value as FundingFilter })}
        >
          <option value="ALL">Financiamento: Todos</option>
          <option value="comunitario">Comunitário (UE)</option>
          <option value="nacional">Nacional (OE)</option>
          <option value="regional">Regional (RAM)</option>
          <option value="prr">PRR (Explícito)</option>
        </select>

        <select
          className="select-dark"
          aria-label="Atraso mínimo em anos"
          value={filters.minDelay}
          onChange={(e) => onChange({ ...filters, minDelay: Number(e.target.value) })}
        >
          <option value={0}>Atraso: Qualquer</option>
          <option value={1}>Atraso ≥ +1 ano</option>
          <option value={2}>Atraso ≥ +2 anos</option>
          <option value={3}>Atraso ≥ +3 anos</option>
          <option value={4}>Atraso ≥ +4 anos</option>
        </select>

        <div className="search-wrap">
          <Search size={13} className="search-icon" />
          <input
            type="text"
            className="search-input"
            placeholder="Pesquisar projeto, código..."
            value={filters.search}
            onChange={(e) => onChange({ ...filters, search: e.target.value })}
          />
        </div>

        {isModified && (
          <button type="button" className="reset-btn" onClick={onReset} title="Limpar filtros">
            <RotateCcw size={13} />
            Limpar
          </button>
        )}
      </div>
    </div>
  );
}
