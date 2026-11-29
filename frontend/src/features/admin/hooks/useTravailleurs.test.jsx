import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import useBeneficiaires from './useTravailleurs';

vi.mock('../api', () => ({
  annulerEnrolement: vi.fn(),
  creerBeneficiaire: vi.fn(),
  demarrerEnrolement: vi.fn(),
  getBeneficiaire: vi.fn(),
  getBeneficiairesEnAttente: vi.fn(),
  getBeneficiairesValides: vi.fn(),
  modifierBeneficiaire: vi.fn(),
  reactiverBeneficiaire: vi.fn(),
  supprimerBeneficiaire: vi.fn(),
  suspendreBeneficiaire: vi.fn(),
}));

const beneficiaire = {
  id: 1,
  prenom: 'Jane',
  nom: 'Doe',
  fingerStatus: 'finger_pending',
};

describe('useBeneficiaires — enrôlement biométrique', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getBeneficiairesValides).mockResolvedValue([]);
    vi.mocked(api.getBeneficiairesEnAttente).mockResolvedValue([]);
    vi.mocked(api.demarrerEnrolement).mockResolvedValue({
      ...beneficiaire,
      fingerStatus: 'enrolling',
    });
  });

  it('sépare les bénéficiaires validés des bénéficiaires en attente', async () => {
    const valide = { ...beneficiaire, id: 2, fingerStatus: 'validated' };
    vi.mocked(api.getBeneficiairesValides).mockResolvedValue([valide]);
    vi.mocked(api.getBeneficiairesEnAttente).mockResolvedValue([beneficiaire]);

    const { result } = renderHook(() => useBeneficiaires(vi.fn(), true));

    await waitFor(() => expect(result.current.beneficiaires).toEqual([valide]));
    expect(result.current.beneficiairesEnAttente).toEqual([beneficiaire]);
  });

  it('attend la validation du capteur avant de marquer l’empreinte validée', async () => {
    let resolu;
    const statut = new Promise((resolve) => {
      resolu = resolve;
    });
    vi.mocked(api.getBeneficiaire).mockReturnValue(statut);
    const notifier = vi.fn();

    const { result } = renderHook(() => useBeneficiaires(notifier, false));
    const promesse = result.current.enrouler(beneficiaire);

    await waitFor(() => expect(api.getBeneficiaire).toHaveBeenCalledWith(1));
    expect(result.current.enrolement).toMatchObject({
      id: 1,
      statut: 'enrolling',
    });
    expect(result.current.beneficiairesEnAttente).toMatchObject([
      { id: 1, fingerStatus: 'enrolling' },
    ]);
    expect(result.current.beneficiaires).toEqual([]);

    await act(async () => {
      resolu({ ...beneficiaire, fingerStatus: 'validated' });
      await promesse;
    });

    await expect(promesse).resolves.toBe(true);
    expect(result.current.enrolement).toBeNull();
    expect(result.current.beneficiaires).toMatchObject([
      { id: 1, fingerStatus: 'validated' },
    ]);
    expect(result.current.beneficiairesEnAttente).toEqual([]);
    expect(notifier).toHaveBeenCalledWith(
      'succes',
      'Empreinte enrôlée',
      expect.stringContaining('Jane')
    );
  });

  it('signale un échec sans laisser le bénéficiaire validé', async () => {
    vi.mocked(api.getBeneficiaire).mockResolvedValue({
      ...beneficiaire,
      fingerStatus: 'failed',
    });
    const notifier = vi.fn();

    const { result } = renderHook(() => useBeneficiaires(notifier, false));
    let termine;
    await act(async () => {
      termine = await result.current.enrouler(beneficiaire);
    });

    expect(termine).toBe(false);
    expect(notifier).toHaveBeenCalledWith(
      'erreur',
      'Enrôlement impossible',
      expect.stringContaining('capteur')
    );
    expect(result.current.beneficiaires).toEqual([]);
    expect(result.current.beneficiairesEnAttente).toMatchObject([
      { id: 1, fingerStatus: 'failed' },
    ]);
  });

  it('relance l’enrôlement d’un bénéficiaire en échec sans ressaisie', async () => {
    vi.mocked(api.getBeneficiaire).mockResolvedValue({
      ...beneficiaire,
      fingerStatus: 'validated',
    });
    const notifier = vi.fn();
    const enEchec = { ...beneficiaire, fingerStatus: 'failed' };

    const { result } = renderHook(() => useBeneficiaires(notifier, false));
    let termine;
    await act(async () => {
      termine = await result.current.enrouler(enEchec);
    });

    expect(termine).toBe(true);
    expect(api.demarrerEnrolement).toHaveBeenCalledWith(1);
    expect(api.demarrerEnrolement).toHaveBeenCalledTimes(1);
    expect(api.getBeneficiaire).toHaveBeenCalledWith(1);
    expect(result.current.beneficiaires).toMatchObject([
      { id: 1, fingerStatus: 'validated' },
    ]);
  });

  it('annonce une session expirée au lieu d’une erreur de capteur', async () => {
    const erreur = Object.assign(new Error('Session expirée.'), { status: 401 });
    vi.mocked(api.demarrerEnrolement).mockRejectedValueOnce(erreur);
    const notifier = vi.fn();

    const { result } = renderHook(() => useBeneficiaires(notifier, false));
    let termine;
    await act(async () => {
      termine = await result.current.enrouler(beneficiaire);
    });

    expect(termine).toBe(false);
    expect(notifier).toHaveBeenCalledWith(
      'erreur',
      'Session expirée',
      expect.stringContaining('Reconnectez-vous')
    );
  });
});
