import type { SeverityTier } from '../types/piddar';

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
