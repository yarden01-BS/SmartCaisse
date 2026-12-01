import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import useCommandeSaisie from './useCommandeSaisie';

const client = { id: 1, nom: 'Jane Doe' };
const bon = { numBon: '12', partClient: 1500, partEntreprise: 1000 };

describe('useCommandeSaisie', () => {
  it('valide la commande seulement après confirmation biométrique', async () => {
    const ajouterCommande = vi.fn().mockResolvedValue(bon);
    const { result } = renderHook(() => useCommandeSaisie({ ajouterCommande }));

    act(() => result.current.changerClient(client));
    act(() => result.current.setMontantInput('2500'));

    await act(async () => {
      await result.current.verifierEmpreinte();
    });

    expect(result.current.empreinteValidee).toBe(true);
    expect(result.current.feedback).toMatch(/confirmée par le serveur biométrique/);

    act(() => result.current.validerCommande());

    expect(result.current.statusMessage).toMatch(/Bon N°12 validé pour Jane Doe/);
    expect(result.current.montantInput).toBe('');
    expect(result.current.bonValide).toBeNull();
  });

  it('signale un montant invalide sans appeler l’API', async () => {
    const ajouterCommande = vi.fn();
    const { result } = renderHook(() => useCommandeSaisie({ ajouterCommande }));

    act(() => result.current.changerClient(client));
    await act(async () => {
      await result.current.verifierEmpreinte();
    });

    expect(result.current.feedbackErreur).toBe(true);
    expect(result.current.feedback).toMatch(/montant valide/);
    expect(ajouterCommande).not.toHaveBeenCalled();
  });

  it('transmet l’annulation au hook de commandes', async () => {
    const annuler = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() =>
      useCommandeSaisie({ ajouterCommande: vi.fn() })
    );

    await act(async () => {
      await result.current.annulerAttente(annuler);
    });

    expect(annuler).toHaveBeenCalledTimes(1);
    expect(result.current.feedback).toMatch(/Demande d’annulation envoyée/);
  });
});
