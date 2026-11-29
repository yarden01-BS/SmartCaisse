import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import useCommandes from './useCommandes';

vi.mock('../api', () => ({
  creerBon: vi.fn(),
  getBons: vi.fn(),
  getTransaction: vi.fn(),
  payerBon: vi.fn(),
  annulerTransaction: vi.fn(),
}));

describe('useCommandes — vérification biométrique', () => {
  beforeEach(() => {
    vi.mocked(api.creerBon).mockResolvedValue({ id: 12 });
    vi.mocked(api.payerBon).mockResolvedValue({
      id: 9,
      finger_status: 'enrolling',
    });
    vi.mocked(api.getBons).mockResolvedValue([
      { id: 12, numBon: '12', fingerStatus: 'validated', paye: true },
    ]);
  });

  it('attend la validation renvoyée par le backend avant de terminer', async () => {
    let resolu;
    const statut = new Promise((resolve) => {
      resolu = resolve;
    });
    vi.mocked(api.getTransaction).mockReturnValue(statut);

    const { result } = renderHook(() => useCommandes(false));
    const promesse = result.current.ajouterCommande({
      client: { id: 1 },
      prixTotal: 2500,
    });

    await waitFor(() => expect(api.getTransaction).toHaveBeenCalledWith(9));
    let termine = false;
    promesse.then(() => {
      termine = true;
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(termine).toBe(false);
    expect(api.getBons).not.toHaveBeenCalled();

    await act(async () => {
      resolu({ id: 9, finger_status: 'validated' });
      await promesse;
    });

    expect(termine).toBe(true);
    await expect(promesse).resolves.toMatchObject({ id: 12, paye: true });
    expect(api.getBons).toHaveBeenCalledTimes(1);
  });

  it('refuse la commande si le backend signale un échec biométrique', async () => {
    vi.mocked(api.getTransaction).mockResolvedValue({
      id: 9,
      finger_status: 'failed',
    });

    const { result } = renderHook(() => useCommandes(false));
    const promesse = result.current.ajouterCommande({
      client: { id: 1 },
      prixTotal: 2500,
    });

    await expect(promesse).rejects.toThrow(/échouée/);
    expect(api.getBons).not.toHaveBeenCalled();
  });

  it('interrompt l’attente et annule la transaction côté backend', async () => {
    let resolu;
    const statut = new Promise((resolve) => {
      resolu = resolve;
    });
    vi.mocked(api.getTransaction).mockReturnValue(statut);
    vi.mocked(api.annulerTransaction).mockResolvedValue({
      id: 9,
      finger_status: 'cancelled',
    });

    const { result } = renderHook(() => useCommandes(false));
    const promesse = result.current.ajouterCommande({
      client: { id: 1 },
      prixTotal: 2500,
    });

    await waitFor(() => expect(api.getTransaction).toHaveBeenCalledWith(9));
    await act(async () => {
      await expect(result.current.annulerAttenteBiometrie()).resolves.toBe(true);
    });

    resolu({ id: 9, finger_status: 'cancelled' });
    await expect(promesse).rejects.toThrow(/annulée/i);
    expect(api.annulerTransaction).toHaveBeenCalledWith(9);
    expect(api.getBons).not.toHaveBeenCalled();
  });

  it('ne interroge pas le statut si la transaction est déjà validée', async () => {
    vi.mocked(api.payerBon).mockResolvedValue({
      id: 9,
      finger_status: 'validated',
    });

    const { result } = renderHook(() => useCommandes(false));
    await expect(
      result.current.ajouterCommande({ client: { id: 1 }, prixTotal: 2500 })
    ).resolves.toMatchObject({ id: 12 });
    expect(api.getTransaction).not.toHaveBeenCalled();
  });
});
