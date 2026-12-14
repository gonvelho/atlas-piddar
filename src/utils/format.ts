import type { FundingSourceKey, PiddarProject, ProjectFunding, SeverityTier } from '../types/piddar';

export function formatEurCompact(val: number): string {
  const abs = Math.abs(val);
  const sign = val < 0 ? '−' : '';
  if (abs >= 1_000_000_000) {
    return `${sign}${(abs / 1_000_000_000).toFixed(2).replace('.', ',')} mil M€`;
  }
  if (abs >= 1_000_000) {
    return `${sign}${(abs / 1_000_000).toFixed(2).replace('.', ',')} M€`;
  }
  if (abs >= 1_000) {
    return `${sign}${(abs / 1_000).toFixed(0)} mil €`;
  }
  return `${sign}${Math.round(abs).toLocaleString('pt-PT')} €`;
}

export function formatSignedEurCompact(val: number): string {
  if (val > 0) return `+${formatEurCompact(val)}`;
  return formatEurCompact(val);
}

export function getInitialTotalPiddar(p: PiddarProject): { year: number; total: number } | null {
  const tl = p.history?.timeline;
  if (!tl || tl.length === 0) return null;
  const first = tl.find((pt) => pt.total !== null && pt.total > 0);
  if (!first || first.total === null) return null;
  return { year: first.year, total: first.total };
}

export function getBudgetOverrun(p: PiddarProject): number | null {
  const hist = p.history;
  if (!hist) return null;
  // Only count as budget overrun if the project has been in PIDDAR for >= 3 budgets
  // or already has prior execution (avoids newly created projects jumping from seed to full tender).
  if (hist.yearsInPiddar < 3 && hist.execAcumulada <= 0) return null;
  const init = getInitialTotalPiddar(p);
  const current = hist.totalPiddar2027 || p.funding.totalPiddar.total;
  if (!init || !current || current <= 0) return null;
  return current - init.total;
}

export function formatEurFull(val: number): string {
  return new Intl.NumberFormat('pt-PT', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(val);
}

export function formatPct(val: number): string {
  return `${val.toFixed(1).replace('.', ',')}%`;
}

export const SEVERITY_META: Record<
  SeverityTier,
  { label: string; shortLabel: string; color: string; glow: string; bg: string }
> = {
  critical: {
    label: 'Adiamento Crítico (Prazo + 0 €)',
    shortLabel: 'Crítico',
    color: '#fb7185',
    glow: 'rgba(244, 63, 94, 0.55)',
    bg: 'rgba(244, 63, 94, 0.16)',
  },
  severe_delay: {
    label: 'Derrapagem Severa (+3 a +8 anos)',
    shortLabel: '+3–8 anos',
    color: '#f97316',
    glow: 'rgba(249, 115, 22, 0.5)',
    bg: 'rgba(249, 115, 22, 0.16)',
  },
  delayed: {
    label: 'Prazo Adiado (+1 a +2 anos)',
    shortLabel: '+1–2 anos',
    color: '#fbbf24',
    glow: 'rgba(251, 191, 36, 0.45)',
    bg: 'rgba(251, 191, 36, 0.15)',
  },
  zero_exec: {
    label: 'Execução Zero em 2026',
    shortLabel: '0 € em 2026',
    color: '#818cf8',
    glow: 'rgba(129, 140, 248, 0.45)',
    bg: 'rgba(129, 140, 248, 0.16)',
  },
  normal: {
    label: 'Em Execução Regular',
    shortLabel: 'Regular',
    color: '#34d399',
    glow: 'rgba(52, 211, 153, 0.35)',
    bg: 'rgba(52, 211, 153, 0.14)',
  },
};

export const FUNDING_META: Record<
  FundingSourceKey,
  { label: string; shortLabel: string; color: string; bg: string }
> = {
  comunitario: {
    label: 'Financiamento Comunitário (UE)',
    shortLabel: 'Comunitário (UE)',
    color: '#38bdf8',
    bg: 'rgba(56, 189, 248, 0.16)',
  },
  nacional: {
    label: 'Financiamento Nacional (OE)',
    shortLabel: 'Nacional',
    color: '#a78bfa',
    bg: 'rgba(167, 139, 250, 0.16)',
  },
  regional: {
    label: 'Financiamento Regional (RAM)',
    shortLabel: 'Regional (RAM)',
    color: '#fbbf24',
    bg: 'rgba(251, 191, 36, 0.16)',
  },
};

export function formatFundingSummary(funding: ProjectFunding): string {
  const src = funding.y2027.total > 0 ? funding.y2027 : funding.totalPiddar;
  if (src.total <= 0) return 'Sem dotação prevista';
  const parts: string[] = [];
  if (src.comunitario > 0) parts.push(`${Math.round((src.comunitario / src.total) * 100)}% UE`);
  if (src.nacional > 0) parts.push(`${Math.round((src.nacional / src.total) * 100)}% Nac.`);
  if (src.regional > 0) parts.push(`${Math.round((src.regional / src.total) * 100)}% RAM`);
  const base = parts.join(' · ');
  return funding.isPrr ? `${base} (PRR)` : base;
}

export function titleCasePt(text: string): string {
  if (!text) return '';
  // Keep acronyms uppercase if <= 4 chars or known acronyms
  const acronyms = new Set([
    'RAM', 'PRR', 'IHM', 'IMT', 'DFCI', 'ICT', 'DR', 'SREI', 'SRTAC',
    'SREC', 'SRAP', 'SRS', 'SRF', 'SRE', 'PGR', 'SRITJ', 'PIDDAR',
    'SESARAM', 'ARM', 'APRAM', 'GESBA', 'IVA', 'TI', 'SI', 'UE',
  ]);
  const lowerWords = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'no', 'na', 'nos', 'nas', 'ao', 'aos', 'à', 'às', 'por', 'para', 'com', 'a', 'o', 'os', 'as', 'ou']);
  const words = text.trim().split(/\s+/);
  return words
    .map((w, idx) => {
      const clean = w.replace(/[^A-Za-zÀ-ÿ]/g, '');
      if (acronyms.has(clean.toUpperCase()) && clean.length >= 2) {
        return w.toUpperCase();
      }
      const low = w.toLowerCase();
      if (idx > 0 && lowerWords.has(low)) {
        return low;
      }
      return low.charAt(0).toUpperCase() + low.slice(1);
    })
    .join(' ');
}
