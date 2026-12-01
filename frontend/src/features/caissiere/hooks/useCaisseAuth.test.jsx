import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import useCaisseAuth from './useCaisseAuth';

vi.mock('../api', () => ({
  login: vi.fn(),
  restoreSession: vi.fn(),
  logout: vi.fn(),
  getBeneficiaires: vi.fn(),
}));

const caissiere = {
  nom: 'Caissière Test',
  email: 'cashier@smartcaisse.com',
  role: 'Caissière',
  isActive: true,
};

const personnel = [
  {
    id: 1,
    nom: 'Jane Doe',
    matricule: 'SIAT-001',
    service: 'Comptable',
    statut: 'Travailleur',
  },
];

describe('useCaisseAuth', () => {
  beforeEach(() => {
    vi.mocked(api.restoreSession).mockResolvedValue(null);
    vi.mocked(api.login).mockResolvedValue(caissiere);
    vi.mocked(api.logout).mockResolvedValue(undefined);
    vi.mocked(api.getBeneficiaires).mockResolvedValue(personnel);
  });

  it('restaure la session et charge le personnel', async () => {
    vi.mocked(api.restoreSession).mockResolvedValue(caissiere);
    const { result } = renderHook(() => useCaisseAuth());

    await waitFor(() => expect(result.current.restaurationEnCours).toBe(false));
    expect(result.current.caissiere).toEqual(caissiere);
    expect(result.current.personnel).toEqual(personnel);
    expect(api.getBeneficiaires).toHaveBeenCalledTimes(1);
  });

  it('connecte la caissière et charge le personnel', async () => {
    const { result } = renderHook(() => useCaisseAuth());
    await waitFor(() => expect(result.current.restaurationEnCours).toBe(false));

    await act(async () => {
      await result.current.connecter(' cashier@smartcaisse.com ', 'password123');
    });

    expect(api.login).toHaveBeenCalledWith('cashier@smartcaisse.com', 'password123');
    expect(result.current.caissiere).toEqual(caissiere);
    expect(result.current.personnel).toEqual(personnel);
  });

  it('ferme la session même si la déconnexion API échoue', async () => {
    vi.mocked(api.restoreSession).mockResolvedValue(caissiere);
    vi.mocked(api.logout).mockRejectedValue(new Error('API indisponible'));
    const { result } = renderHook(() => useCaisseAuth());
    await waitFor(() => expect(result.current.caissiere).toEqual(caissiere));

    await act(async () => {
      await result.current.deconnecter();
    });

    expect(api.logout).toHaveBeenCalledTimes(1);
    expect(result.current.caissiere).toBeNull();
    expect(result.current.personnel).toEqual([]);
  });
});
