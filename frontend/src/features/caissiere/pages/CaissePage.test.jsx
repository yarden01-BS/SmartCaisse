import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import CaissePage from './CaissePage';

vi.mock('../api', () => ({
  login: vi.fn(),
  restoreSession: vi.fn(),
  logout: vi.fn(),
  getBeneficiaires: vi.fn(),
  getRapport: vi.fn(),
  formaterRapport: vi.fn(() => ({
    totaux: { nbBons: 0, ventes: 0, client: 0, siat: 0 },
    lignes: [],
  })),
  getTransaction: vi.fn(),
  annulerTransaction: vi.fn(),
}));

vi.mock('../hooks/useCommandes', () => ({
  default: vi.fn(() => ({
    commandes: [],
    chargement: false,
    erreur: '',
    ajouterCommande: vi.fn(),
    annulerAttenteBiometrie: vi.fn(),
    recharger: vi.fn(),
  })),
}));

describe('CaissePage', () => {
  beforeEach(() => {
    vi.mocked(api.restoreSession).mockResolvedValue(null);
    vi.mocked(api.logout).mockResolvedValue(undefined);
    vi.mocked(api.login).mockResolvedValue({ nom: 'Caissière Test' });
    vi.mocked(api.getBeneficiaires).mockResolvedValue([
      {
        id: 1,
        nom: 'Doe',
        prenom: 'Jane',
        matricule: 'SA7206',
        service: 'Comptable',
        statut: 'permanent',
      },
    ]);
  });

  it('sélectionne un bénéficiaire sans erreur de rendu', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <CaissePage />
      </MemoryRouter>
    );

    await user.type(
      await screen.findByPlaceholderText('Ex: caissiere@smartcaisse.com'),
      'cashier@smartcaisse.com'
    );
    await user.type(screen.getByPlaceholderText('Mot de passe'), 'password123');
    await user.click(screen.getByRole('button', { name: 'Se connecter' }));

    await user.click(
      await screen.findByRole('button', {
        name: /Sélectionner ou rechercher un travailleur/,
      })
    );
    await user.click(await screen.findByRole('button', { name: /Doe/ }));

    expect(
      screen.getByRole('heading', { name: /Saisie d'une Commande/ })
    ).toBeInTheDocument();
    expect(screen.getAllByText(/Doe/).length).toBeGreaterThan(0);
  });

  it('restaure une session caissière existante', async () => {
    vi.mocked(api.restoreSession).mockResolvedValue({
      nom: 'Caissière Restaurée',
      email: 'cashier@smartcaisse.com',
      role: 'Caissière',
      isActive: true,
    });
    render(
      <MemoryRouter>
        <CaissePage />
      </MemoryRouter>
    );

    expect(
      await screen.findByText(/Espace Caissière :/)
    ).toBeInTheDocument();
    expect(screen.getByText('Caissière Restaurée')).toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
    expect(api.getBeneficiaires).toHaveBeenCalledTimes(1);
  });
});
