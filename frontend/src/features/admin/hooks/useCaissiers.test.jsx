import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import useCaissiers from './useCaissiers';

vi.mock('../api', () => ({
  creerCaissier: vi.fn(),
  getCaissiers: vi.fn(),
  modifierCaissier: vi.fn(),
  supprimerCaissier: vi.fn(),
}));

const caissier = {
  id: 4,
  prenom: 'Nadia',
  nom: 'Malonga',
  societe: 'SmartCaisse',
  isActive: true,
  hasAccount: false,
};

describe('useCaissiers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(api.getCaissiers).mockResolvedValue([]);
  });

  it('charge la liste des caissiers après activation de la session', async () => {
    vi.mocked(api.getCaissiers).mockResolvedValue([caissier]);
    const notifier = vi.fn();

    const { result } = renderHook(() => useCaissiers(notifier, true));

    await waitFor(() => expect(result.current.caissiers).toEqual([caissier]));
    expect(result.current.chargement).toBe(false);
    expect(api.getCaissiers).toHaveBeenCalledTimes(1);
  });

  it('ne charge rien tant que la session est fermée', async () => {
    const notifier = vi.fn();

    renderHook(() => useCaissiers(notifier, false));

    expect(api.getCaissiers).not.toHaveBeenCalled();
  });

  it('ajoute un caissier créé et notifie le succès', async () => {
    vi.mocked(api.creerCaissier).mockResolvedValue(caissier);
    const notifier = vi.fn();

    const { result } = renderHook(() => useCaissiers(notifier, true));
    let termine;
    await act(async () => {
      termine = await result.current.ajouterCaissier({
        prenom: 'Nadia',
        nom: 'Malonga',
        societe: 'SmartCaisse',
      });
    });

    expect(termine).toBe(true);
    expect(result.current.caissiers).toEqual([caissier]);
    expect(notifier).toHaveBeenCalledWith(
      'succes',
      'Caissier enregistré',
      expect.stringContaining('Nadia')
    );
  });

  it('met à jour le caissier modifié dans la liste', async () => {
    vi.mocked(api.getCaissiers).mockResolvedValue([caissier]);
    vi.mocked(api.modifierCaissier).mockResolvedValue({
      ...caissier,
      societe: 'Nouvelle société',
    });
    const notifier = vi.fn();

    const { result } = renderHook(() => useCaissiers(notifier, true));
    await waitFor(() => expect(result.current.caissiers).toHaveLength(1));

    let termine;
    await act(async () => {
      termine = await result.current.modifierCaissier({
        ...caissier,
        societe: 'Nouvelle société',
      });
    });

    expect(termine).toBe(true);
    expect(result.current.caissiers[0].societe).toBe('Nouvelle société');
  });

  it('retire le caissier supprimé de la liste', async () => {
    vi.mocked(api.getCaissiers).mockResolvedValue([caissier]);
    vi.mocked(api.supprimerCaissier).mockResolvedValue(null);
    const notifier = vi.fn();

    const { result } = renderHook(() => useCaissiers(notifier, true));
    await waitFor(() => expect(result.current.caissiers).toHaveLength(1));

    let termine;
    await act(async () => {
      termine = await result.current.supprimerCaissier(caissier);
    });

    expect(termine).toBe(true);
    expect(result.current.caissiers).toEqual([]);
    expect(api.supprimerCaissier).toHaveBeenCalledWith(4);
    expect(notifier).toHaveBeenCalledWith(
      'succes',
      'Caissier supprimé',
      expect.stringContaining('Nadia')
    );
  });

  it('signale une erreur de suppression sans retirer le caissier', async () => {
    vi.mocked(api.getCaissiers).mockResolvedValue([caissier]);
    vi.mocked(api.supprimerCaissier).mockRejectedValue(
      new Error('Caissier lié à un compte')
    );
    const notifier = vi.fn();

    const { result } = renderHook(() => useCaissiers(notifier, true));
    await waitFor(() => expect(result.current.caissiers).toHaveLength(1));

    let termine;
    await act(async () => {
      termine = await result.current.supprimerCaissier(caissier);
    });

    expect(termine).toBe(false);
    expect(result.current.caissiers).toEqual([caissier]);
    expect(notifier).toHaveBeenCalledWith(
      'erreur',
      'Suppression impossible',
      'Caissier lié à un compte'
    );
  });
});
