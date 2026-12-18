import { create } from 'zustand';
import { api } from '../api/client';
import type { BrandingDto } from '../api/types';

export const DEFAULT_BRAND_COLOR = '#4F46E5';

export function normalizeHex(hex: string | null | undefined): string {
  if (!hex) return DEFAULT_BRAND_COLOR;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toUpperCase();
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) return `#${trimmed.toUpperCase()}`;
  return DEFAULT_BRAND_COLOR;
}

export function darkenHex(hex: string, ratio = 0.12): string {
  const clean = normalizeHex(hex).slice(1);
  const r = Math.max(0, Math.round(parseInt(clean.slice(0, 2), 16) * (1 - ratio)));
  const g = Math.max(0, Math.round(parseInt(clean.slice(2, 4), 16) * (1 - ratio)));
  const b = Math.max(0, Math.round(parseInt(clean.slice(4, 6), 16) * (1 - ratio)));
  const toHex = (n: number) => n.toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function applyBrandColor(hex: string | null | undefined) {
  if (typeof document === 'undefined') return;
  const primary = normalizeHex(hex);
  const hover = darkenHex(primary, 0.12);
  const root = document.documentElement.style;
  root.setProperty('--brand-primary', primary);
  root.setProperty('--color-indigo-600', primary);
  root.setProperty('--color-indigo-700', hover);
}

interface BrandingState {
  branding: BrandingDto | null;
  loading: boolean;
  fetchBranding: () => Promise<BrandingDto | null>;
  setBranding: (branding: BrandingDto | null) => void;
  reset: () => void;
}

export const useBrandingStore = create<BrandingState>((set) => ({
  branding: null,
  loading: false,
  fetchBranding: async () => {
    set({ loading: true });
    try {
      const res = await api.get<BrandingDto>('/tenants/current/branding');
      applyBrandColor(res.data.primaryColorHex);
      set({ branding: res.data, loading: false });
      return res.data;
    } catch {
      applyBrandColor(DEFAULT_BRAND_COLOR);
      set({ loading: false });
      return null;
    }
  },
  setBranding: (branding) => {
    applyBrandColor(branding?.primaryColorHex ?? DEFAULT_BRAND_COLOR);
    set({ branding });
  },
  reset: () => {
    applyBrandColor(DEFAULT_BRAND_COLOR);
    set({ branding: null, loading: false });
  },
}));
