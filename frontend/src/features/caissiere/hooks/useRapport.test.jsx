import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import useRapport from './useRapport';

vi.mock('../api', () => ({
  getRapport: vi.fn(),
  formaterRapport: vi.fn(),
}));

describe('useRapport', () => {
  beforeEach(() => {
    vi.mocked(api.getRapport).mockResolvedValue({ period: 'daily' });
    vi.mocked(api.formaterRapport).mockReturnValue({
      totaux: { nbBons: 2, ventes: 5000, client: 3000, siat: 2000 },
      lignes: [{ matricule: 'SIAT-001', nom: 'Jane Doe' }],
    });
  });

  it('charge le rapport de la période active', async () => {
    const { result } = renderHook(() => useRapport(true));

    await waitFor(() => expect(result.current.chargement).toBe(false));
    expect(api.getRapport).toHaveBeenCalledWith('jour');
    expect(result.current.lignes).toHaveLength(1);
    expect(result.current.totaux.ventes).toBe(5000);
  });

  it('recharge le rapport quand la période change', async () => {
    const { result } = renderHook(() => useRapport(true));
    await waitFor(() => expect(result.current.chargement).toBe(false));

    act(() => result.current.setPeriode('mois'));

    await waitFor(() => expect(api.getRapport).toHaveBeenCalledWith('mois'));
    expect(api.getRapport).toHaveBeenCalledTimes(2);
  });

  it('signale une erreur de chargement', async () => {
    vi.mocked(api.getRapport).mockRejectedValue(new Error('Rapport indisponible'));
    const { result } = renderHook(() => useRapport(true));

    await waitFor(() => expect(result.current.erreur).toBe('Rapport indisponible'));
  });
});
