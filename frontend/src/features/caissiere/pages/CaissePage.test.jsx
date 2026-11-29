import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import CaissePage from './CaissePage';

vi.mock('../api', () => ({
  login: vi.fn(),
  getBeneficiaires: vi.fn(),
  getTransaction: vi.fn(),
  annulerTransaction: vi.fn(),
}));

vi.mock('../hooks/useCommandes', () => ({
  default: vi.fn(() => ({
    commandes: [],
    ajouterCommande: vi.fn(),
    annulerAttenteBiometrie: vi.fn(),
    recharger: vi.fn(),
  })),
}));

describe('CaissePage', () => {
  beforeEach(() => {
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
      screen.getByPlaceholderText('Ex: caissiere@smartcaisse.com'),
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
});
