import { useMemo, useState } from 'react';
import piddarRaw from './data/piddar_data.json';
import { FilterDock } from './components/FilterDock';
import { MadeiraAtlasMap } from './components/MadeiraAtlasMap';
import { ObservatoryView } from './components/ObservatoryView';
import { ProjectXRayDrawer } from './components/ProjectXRayDrawer';
import { TopBar } from './components/TopBar';
import type { FilterState, PiddarDataset, PiddarProject, ViewMode } from './types/piddar';

const dataset = piddarRaw as unknown as PiddarDataset;

const CONCELHOS_RAM = [
  'Funchal',
  'Câmara de Lobos',
  'Ribeira Brava',
  'Ponta do Sol',
  'Calheta',
  'Porto Moniz',
  'São Vicente',
  'Santana',
  'Machico',
  'Santa Cruz',
  'Porto Santo',
];

const INITIAL_FILTERS: FilterState = {
  preset: 'adiados_ou_zero',
  dept: 'ALL',
  concelho: 'ALL',
  funding: 'ALL',
  minDelay: 0,
  search: '',
};

export function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('atlas');
  const [filters, setFilters] = useState<FilterState>(INITIAL_FILTERS);
  const [selectedProject, setSelectedProject] = useState<PiddarProject | null>(null);

  const filteredProjects = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return dataset.projects.filter((p) => {
      if (filters.preset === 'adiados_ou_zero' && !(p.isDelayed || p.isZeroExec)) return false;
      if (filters.preset === 'criticos' && !p.isCritical) return false;
      if (filters.preset === 'nunca_executadas' && !p.history?.isNeverExecuted) return false;
      if (filters.preset === 'cronicos' && !p.history?.isChronicallyStalled) return false;
      if (filters.preset === 'prazo_adiado' && !p.isDelayed) return false;
      if (filters.preset === 'execucao_zero' && !p.isZeroExec) return false;
      if (filters.preset === 'reprogramados' && !p.hasReprogramacao) return false;
      if (filters.preset === 'rebatizados' && !p.rebrand) return false;

      if (filters.dept !== 'ALL' && p.deptRaw !== filters.dept) return false;
      if (filters.concelho !== 'ALL' && p.geo.concelho !== filters.concelho) return false;
      if (filters.funding === 'comunitario' && !p.funding.hasComunitario) return false;
      if (filters.funding === 'nacional' && !p.funding.hasNacional) return false;
      if (filters.funding === 'regional' && !p.funding.hasRegional) return false;
      if (filters.funding === 'prr' && !p.funding.isPrr) return false;
      if (filters.minDelay > 0 && p.delayYears < filters.minDelay) return false;

      if (q) {
        const hay = `${p.code} ${p.titulo} ${p.entidade} ${p.deptShort} ${p.geo.concelho} ${p.programa} ${p.rebrand?.predecessorCode ?? ''} ${p.rebrand?.predecessorTitle ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filters]);

  return (
    <div className="app-shell">
      <TopBar filtered={filteredProjects} viewMode={viewMode} onViewModeChange={setViewMode} />
      <FilterDock
        meta={dataset.meta}
        departments={dataset.departments}
        concelhos={CONCELHOS_RAM}
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(INITIAL_FILTERS)}
      />

      <main className="main-stage">
        {viewMode === 'atlas' ? (
          <MadeiraAtlasMap
            projects={filteredProjects}
            selectedConcelho={filters.concelho}
            selectedProject={selectedProject}
            onSelectConcelho={(c) => setFilters((prev) => ({ ...prev, concelho: c }))}
            onSelectProject={setSelectedProject}
          />
        ) : (
          <ObservatoryView
            projects={filteredProjects}
            selectedProject={selectedProject}
            onSelectProject={setSelectedProject}
          />
        )}
      </main>

      <ProjectXRayDrawer project={selectedProject} onClose={() => setSelectedProject(null)} />
    </div>
  );
}

export default App;
