export type SeverityTier =
  | 'critical'
  | 'severe_delay'
  | 'delayed'
  | 'zero_exec'
  | 'normal';

export type FilterPreset =
  | 'adiados_ou_zero'
  | 'criticos'
  | 'nunca_executadas'
  | 'cronicos'
  | 'prazo_adiado'
  | 'execucao_zero'
  | 'reprogramados'
  | 'rebatizados'
  | 'todos';

export type ViewMode = 'atlas' | 'observatory';

export type ObservatorySubMode = 'constellation' | 'timeline';

export type GroupByMode = 'dept' | 'delay' | 'scope' | 'funding';

export type FundingSourceKey = 'comunitario' | 'nacional' | 'regional';

export type FundingFilter = 'ALL' | FundingSourceKey | 'prr';

export interface FundingBreakdown {
  nacional: number;
  comunitario: number;
  regional: number;
  total: number;
}

export interface ProjectFunding {
  y2027: FundingBreakdown;
  totalPiddar: FundingBreakdown;
  primarySource: FundingSourceKey;
  hasComunitario: boolean;
  hasNacional: boolean;
  hasRegional: boolean;
  isPrr: boolean;
}

export interface ProjectGeo {
  scope: 'local' | 'regional';
  concelho: string;
  ilha: 'Madeira' | 'Porto Santo' | 'RAM';
  lon: number | null;
  lat: number | null;
}

export interface PlurianualYears {
  '2024': number;
  '2025': number;
  '2026': number;
  '2027': number;
  '2028': number;
  '2029': number;
  '2030': number;
  '>2030': number;
}

export interface ProjectPlurianual {
  numPortarias: number;
  years: PlurianualYears;
  totalProgramadoPortarias: number;
}

export interface PortariaEntry {
  diploma: string;
  data: string;
  tipo: string;
  estado: string;
  altera: string | null;
  substituidaPor: string | null;
  objeto: string;
  total: number;
  pdf: string | null;
  years: PlurianualYears;
}

export interface HistoryYearPoint {
  year: number;
  previsto: number;
  pagamentos: number | null;
  fim: number | null;
  total: number;
  code?: string;
}

export interface ProjectRebrand {
  predecessorCode: string;
  predecessorTitle: string;
  predecessorYears: string;
  gapYears: number[];
  note: string;
}

export interface ProjectPhaseStatus {
  completedPhase: string;
  completedDate: string;
  pendingWork: string;
  sourceLabel: string;
  sourceUrl?: string | null;
}

export interface ProjectHistory {
  firstYear: number;
  yearsInPiddar: number;
  firstEndYear: number;
  cumulativeDelay: number;
  fimProgression: number[];
  sumPrevisto1626: number;
  execAcumulada: number;
  totalPiddar2027: number;
  taxaExecGlobal: number;
  isNeverExecuted: boolean;
  isChronicallyStalled: boolean;
  timeline: HistoryYearPoint[];
}

export interface PiddarProject {
  code: string;
  deptRaw: string;
  deptShort: string;
  deptName: string;
  programa: string;
  medida: string;
  titulo: string;
  entidade: string;
  periodo2026: string;
  periodo2027: string;
  startYear: number;
  end2026: number;
  end2027: number;
  delayYears: number;
  previsto2026: number;
  executado2026: number;
  porExecutar2026: number;
  taxaExecucao2026: number;
  programado2027: number;
  var2027vs2026: number;
  isDelayed: boolean;
  isZeroExec: boolean;
  isCritical: boolean;
  hasReprogramacao: boolean;
  reprogCount: number;
  severity: SeverityTier;
  geo: ProjectGeo;
  funding: ProjectFunding;
  plurianual: ProjectPlurianual | null;
  portarias: PortariaEntry[];
  history: ProjectHistory;
  rebrand?: ProjectRebrand | null;
  phaseStatus?: ProjectPhaseStatus | null;
  isFalsePositive?: boolean;
  falsePositiveReason?: string | null;
  rawDelayYears?: number;
}

export interface DepartmentMeta {
  raw: string;
  short: string;
  name: string;
}

export interface PiddarDataset {
  meta: {
    generatedFrom: string[];
    totalComuns: number;
    totalAdiadosOuZero: number;
    totalPrazoAdiado: number;
    totalExecucaoZero: number;
    totalCriticos: number;
    totalComReprogramacao: number;
    totalRebatizados: number;
    totalNuncaExecutadas: number;
    totalCronicos: number;
    totalLocalizados: number;
    totalLocalizadosAdiados: number;
  };
  departments: DepartmentMeta[];
  projects: PiddarProject[];
}

export interface FilterState {
  preset: FilterPreset;
  dept: string; // 'ALL' or deptRaw
  concelho: string; // 'ALL' or concelho name
  funding: FundingFilter;
  minDelay: number; // 0..8
  search: string;
}
