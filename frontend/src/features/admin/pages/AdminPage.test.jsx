import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from '../api';
import AdminPage from './AdminPage';

vi.mock('../api', () => ({
  loginAdmin: vi.fn(),
  restoreAdminSession: vi.fn(),
  logoutAdmin: vi.fn(),
  getComptes: vi.fn(),
  getBeneficiaires: vi.fn(),
  getBeneficiairesEnAttente: vi.fn(),
  getBeneficiairesValides: vi.fn(),
  creerCompte: vi.fn(),
  modifierCompte: vi.fn(),
  supprimerCompte: vi.fn(),
  getCaissiers: vi.fn(),
  creerCaissier: vi.fn(),
  modifierCaissier: vi.fn(),
  supprimerCaissier: vi.fn(),
  modifierProfilCaissier: vi.fn(),
  getCaissiersNonLies: vi.fn(),
  getBeneficiairesNonLies: vi.fn(),
  creerBeneficiaire: vi.fn(),
  modifierBeneficiaire: vi.fn(),
  suspendreBeneficiaire: vi.fn(),
  reactiverBeneficiaire: vi.fn(),
  supprimerBeneficiaire: vi.fn(),
  getBeneficiaire: vi.fn(),
  demarrerEnrolement: vi.fn(),
  annulerEnrolement: vi.fn(),
  demarrerEnrolementBeneficiaire: vi.fn(),
  annulerEnrolementBeneficiaire: vi.fn(),
}));

const admin = {
  accountId: 1,
  email: 'admin@smartcaisse.com',
  role: 'admin',
  prenom: 'Danielle',
  nom: 'Danielle Johnson',
};

const comptes = [
  {
    id: 1,
    nom: 'Danielle Johnson',
    prenom: 'Danielle',
    email: 'admin@smartcaisse.com',
    role: 'Administrateur',
    statut: 'actif',
  },
];

const beneficiaires = [
  {
    id: 1,
    matricule: 'SIAT-001',
    nom: 'Doe',
    prenom: 'Jane',
    profession: 'Teacher',
    situation: 'permanent',
    isActive: true,
  },
];

function renderAdminPage() {
  return render(
    <MemoryRouter>
      <AdminPage />
    </MemoryRouter>
  );
}

async function connecter() {
  const user = userEvent.setup();
  const champEmail = await screen.findByPlaceholderText('admin@smartcaisse.com');
  await user.type(champEmail, 'admin@smartcaisse.com');
  await user.type(screen.getByPlaceholderText('Mot de passe'), 'password123');
  await user.click(screen.getByRole('button', { name: 'Se connecter' }));
  return user;
}

describe('AdminPage', () => {
  beforeEach(() => {
    vi.mocked(api.restoreAdminSession).mockResolvedValue(null);
    vi.mocked(api.loginAdmin).mockResolvedValue(admin);
    vi.mocked(api.logoutAdmin).mockResolvedValue();
    vi.mocked(api.getComptes).mockResolvedValue(comptes);
    vi.mocked(api.getCaissiers).mockResolvedValue([]);
    vi.mocked(api.getCaissiersNonLies).mockResolvedValue([]);
    vi.mocked(api.getBeneficiairesNonLies).mockResolvedValue([]);
    vi.mocked(api.getBeneficiaires).mockResolvedValue(beneficiaires);
    vi.mocked(api.getBeneficiairesValides).mockResolvedValue([
      { ...beneficiaires[0], fingerStatus: 'validated' },
    ]);
    vi.mocked(api.getBeneficiairesEnAttente).mockResolvedValue([
      {
        ...beneficiaires[0],
        id: 2,
        matricule: 'SIAT-002',
        fingerStatus: 'failed',
      },
    ]);
    vi.mocked(api.getBeneficiaire).mockResolvedValue({
      ...beneficiaires[0],
      fingerStatus: 'validated',
    });
    vi.mocked(api.demarrerEnrolement).mockResolvedValue({
      ...beneficiaires[0],
      fingerStatus: 'enrolling',
    });
    vi.mocked(api.annulerEnrolement).mockResolvedValue({
      ...beneficiaires[0],
      fingerStatus: 'finger_pending',
    });
    vi.mocked(api.creerBeneficiaire).mockResolvedValue({
      id: 2,
      matricule: 'SIAT-010',
      nom: 'Doe',
      prenom: 'Jane',
      profession: 'Teacher',
      situation: 'permanent',
      isActive: true,
      fingerStatus: 'finger_pending',
    });
    vi.mocked(api.getBeneficiaire).mockResolvedValue({
      id: 2,
      matricule: 'SIAT-010',
      nom: 'Doe',
      prenom: 'Jane',
      profession: 'Teacher',
      situation: 'permanent',
      isActive: true,
      fingerStatus: 'enrolling',
    });
    vi.mocked(api.demarrerEnrolementBeneficiaire).mockResolvedValue({
      id: 2,
      matricule: 'SIAT-010',
      nom: 'Doe',
      prenom: 'Jane',
      fingerStatus: 'enrolling',
    });
    vi.mocked(api.annulerEnrolementBeneficiaire).mockResolvedValue({
      id: 2,
      fingerStatus: 'finger_pending',
    });
    vi.mocked(api.supprimerBeneficiaire).mockResolvedValue(null);
  });

  it('ne charge aucune donnée de gestion tant que la session admin est fermée', async () => {
    renderAdminPage();

    expect(
      await screen.findByPlaceholderText('admin@smartcaisse.com')
    ).toBeInTheDocument();
    expect(api.getComptes).not.toHaveBeenCalled();
    expect(api.getCaissiers).not.toHaveBeenCalled();
    expect(api.getBeneficiairesValides).not.toHaveBeenCalled();
    expect(api.getBeneficiairesEnAttente).not.toHaveBeenCalled();
    expect(screen.queryByText('Chargement impossible')).not.toBeInTheDocument();
  });

  it('affiche l’erreur de connexion en ligne sans ouvrir de popup', async () => {
    vi.mocked(api.loginAdmin).mockRejectedValueOnce(
      new Error('Email ou mot de passe incorrect.')
    );
    renderAdminPage();

    await connecter();

    expect(
      await screen.findByText('Email ou mot de passe incorrect.')
    ).toBeInTheDocument();
    expect(api.getComptes).not.toHaveBeenCalled();
    expect(screen.queryByText('Chargement impossible')).not.toBeInTheDocument();
  });

  it('charge les comptes et les bénéficiaires depuis l’API après connexion', async () => {
    renderAdminPage();

    await connecter();

    expect(
      await screen.findByRole('heading', { name: 'Comptes Utilisateurs' })
    ).toBeInTheDocument();
    await screen.findAllByText('admin@smartcaisse.com');

    expect(api.loginAdmin).toHaveBeenCalledTimes(1);
    expect(api.getComptes).toHaveBeenCalledTimes(1);
    expect(api.getBeneficiairesValides).toHaveBeenCalledTimes(1);
    expect(api.getBeneficiairesEnAttente).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Chargement impossible')).not.toBeInTheDocument();
  });

  it('restaure une session existante avant de charger les données', async () => {
    vi.mocked(api.restoreAdminSession).mockResolvedValue(admin);
    renderAdminPage();

    expect(
      await screen.findByRole('heading', { name: 'Comptes Utilisateurs' })
    ).toBeInTheDocument();
    expect(api.loginAdmin).not.toHaveBeenCalled();
    expect(api.getComptes).toHaveBeenCalledTimes(1);
    expect(api.getBeneficiairesValides).toHaveBeenCalledTimes(1);
    expect(api.getBeneficiairesEnAttente).toHaveBeenCalledTimes(1);
  });

  it('signale une erreur de chargement uniquement après connexion', async () => {
    vi.mocked(api.getComptes).mockRejectedValue(new Error('API indisponible'));
    renderAdminPage();

    await connecter();

    expect(await screen.findByText('Chargement impossible')).toBeInTheDocument();
    expect(screen.getByText('API indisponible')).toBeInTheDocument();
  });

  it('crée un bénéficiaire via l’API et ferme le formulaire', async () => {
    renderAdminPage();
    const user = await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });
    await user.click(
      screen.getByRole('button', { name: 'Gestion des bénéficiaires' })
    );
    await user.click(
      await screen.findByRole('button', { name: 'Nouveau bénéficiaire' })
    );

    await user.type(screen.getByPlaceholderText('Ex: SA7206'), 'SA7206');
    await user.type(screen.getByPlaceholderText('Ex: Makosso'), 'Doe');
    await user.type(screen.getByPlaceholderText('Ex: Jean'), 'Jane');
    await user.type(screen.getByPlaceholderText('Ex: Comptable'), 'Teacher');
    await user.click(
      screen.getByRole('button', { name: 'Enregistrer le bénéficiaire' })
    );

    expect(api.creerBeneficiaire).toHaveBeenCalledWith({
      matricule: 'SA7206',
      nom: 'Doe',
      prenom: 'Jane',
      profession: 'Teacher',
      situation: 'permanent',
    });
    expect(
      await screen.findByText('Bénéficiaire enregistré')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', {
        name: 'Bénéficiaires en attente d’enrôlement',
      })
    ).toBeInTheDocument();
  });

  it('relance l’enrôlement depuis la section des bénéficiaires en attente', async () => {
    renderAdminPage();
    const user = await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });
    await user.click(
      screen.getByRole('button', { name: 'Bénéficiaires en attente' })
    );

    const bouton = await screen.findByRole('button', {
      name: 'Réessayer l’enrôlement',
    });
    await user.click(bouton);

    expect(api.demarrerEnrolement).toHaveBeenCalledWith(2);
  });

  it('démarre la capture biométrique juste après la création', async () => {
    renderAdminPage();
    const user = await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });
    await user.click(
      screen.getByRole('button', { name: 'Gestion des bénéficiaires' })
    );
    await user.click(
      await screen.findByRole('button', { name: 'Nouveau bénéficiaire' })
    );
    await user.type(screen.getByPlaceholderText('Ex: SA7206'), 'SA7206');
    await user.type(screen.getByPlaceholderText('Ex: Makosso'), 'Doe');
    await user.type(screen.getByPlaceholderText('Ex: Jean'), 'Jane');
    await user.click(
      screen.getByRole('button', { name: 'Enregistrer le bénéficiaire' })
    );

    expect(
      await screen.findByRole('heading', { name: 'Prêt à capturer' })
    ).toBeInTheDocument();
    expect(api.demarrerEnrolementBeneficiaire).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /Démarrer la capture/ }));

    expect(api.demarrerEnrolementBeneficiaire).toHaveBeenCalledWith(2);
    expect(
      await screen.findByRole('heading', { name: 'Enrôlement en cours' })
    ).toBeInTheDocument();
  });

  it('supprime un bénéficiaire depuis le menu d’actions', async () => {
    renderAdminPage();
    const user = await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });
    await user.click(
      screen.getByRole('button', { name: 'Gestion des bénéficiaires' })
    );
    await screen.findByRole('heading', { name: 'Liste des bénéficiaires validés' });

    const confirmer = vi.spyOn(window, 'confirm').mockReturnValue(true);
    await user.click(screen.getByTitle('Options'));
    await user.click(screen.getByRole('button', { name: /Supprimer/ }));

    expect(confirmer).toHaveBeenCalledTimes(1);
    expect(api.supprimerBeneficiaire).toHaveBeenCalledWith(1);
    expect(await screen.findByText('Bénéficiaire supprimé')).toBeInTheDocument();
    confirmer.mockRestore();
  });

  it("ouvre le formulaire de profil depuis la carte compte admin de la section Affichage des comptes", async () => {
    renderAdminPage();
    const user = await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });
    await user.click(screen.getByTitle('Modifier ce compte'));

    const popup = await screen.findByRole('dialog');
    expect(
      within(popup).getByRole('heading', { name: 'Modifier mon profil' })
    ).toBeInTheDocument();
    expect(within(popup).getAllByRole('textbox')).toHaveLength(6);
    expect(screen.queryByText('Modifier le Compte')).not.toBeInTheDocument();

    await user.click(within(popup).getByRole('button', { name: 'Annuler' }));
    expect(
      await screen.findByRole('heading', { name: 'Comptes Utilisateurs' })
    ).toBeInTheDocument();
  });

  it("n'affiche ni suppression ni suspension sur la carte du compte admin", async () => {
    renderAdminPage();
    await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });

    expect(screen.queryByTitle('Supprimer ce compte')).not.toBeInTheDocument();
    expect(screen.queryByTitle('Suspendre ce compte')).not.toBeInTheDocument();
  });

  it('ne propose aucune suppression de compte dans la section Affichage des comptes', async () => {
    vi.mocked(api.getComptes).mockResolvedValue([
      ...comptes,
      {
        id: 2,
        nom: 'Jane Doe',
        prenom: 'Jane',
        email: 'jane.doe@smartcaisse.com',
        role: 'Caissière',
        statut: 'actif',
      },
    ]);
    renderAdminPage();
    await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });

    expect(screen.queryByTitle('Supprimer ce compte')).not.toBeInTheDocument();
  });

  it('liste les caissiers depuis la section de gestion dédiée', async () => {
    vi.mocked(api.getCaissiers).mockResolvedValue([
      {
        id: 4,
        prenom: 'Nadia',
        nom: 'Malonga',
        societe: 'SmartCaisse',
        isActive: true,
        hasAccount: false,
      },
    ]);
    renderAdminPage();
    const user = await connecter();

    await user.click(
      screen.getByRole('button', { name: 'Gestion caissière' })
    );

    expect(
      await screen.findByRole('heading', { name: 'Gestion caissière' })
    ).toBeInTheDocument();
    expect(screen.getByText('Nadia Malonga')).toBeInTheDocument();
    const carteCaissier = screen
      .getByText('Nadia Malonga')
      .closest('div.rounded-3xl');
    expect(within(carteCaissier).getByText('SmartCaisse')).toBeInTheDocument();
    expect(within(carteCaissier).getByText('Sans compte')).toBeInTheDocument();
  });

  it('préremplit le formulaire de modification d’un caissier', async () => {
    vi.mocked(api.getCaissiers).mockResolvedValue([
      {
        id: 4,
        prenom: 'Nadia',
        nom: 'Malonga',
        societe: 'SmartCaisse',
        isActive: true,
        hasAccount: false,
      },
    ]);
    renderAdminPage();
    const user = await connecter();

    await user.click(
      screen.getByRole('button', { name: 'Gestion caissière' })
    );
    await user.click(await screen.findByTitle('Modifier ce caissier'));

    const popup = await screen.findByRole('dialog');
    expect(
      within(popup).getByRole('heading', { name: 'Modifier le caissier' })
    ).toBeInTheDocument();
    expect(within(popup).getByDisplayValue('Nadia')).toBeInTheDocument();
    expect(within(popup).getByDisplayValue('Malonga')).toBeInTheDocument();
    expect(within(popup).getByDisplayValue('SmartCaisse')).toBeInTheDocument();

    await user.click(within(popup).getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Gestion caissière' })
    ).toBeInTheDocument();
  });

  it('ouvre la création d’un caissier dans un popup avec un bouton Annuler', async () => {
    vi.mocked(api.getCaissiers).mockResolvedValue([]);
    renderAdminPage();
    const user = await connecter();

    await user.click(
      screen.getByRole('button', { name: 'Gestion caissière' })
    );
    await user.click(
      await screen.findByRole('button', { name: 'Nouveau caissier' })
    );

    const popup = await screen.findByRole('dialog');
    expect(
      within(popup).getByRole('heading', { name: 'Créer un nouveau caissier' })
    ).toBeInTheDocument();

    await user.click(within(popup).getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Gestion caissière' })
    ).toBeInTheDocument();
  });

  it('ouvre un formulaire prérempli pour un compte caissier, sans statut ni mot de passe', async () => {
    vi.mocked(api.getComptes).mockResolvedValue([
      ...comptes,
      {
        id: 2,
        nom: 'Nadia Malonga',
        prenom: 'Nadia',
        email: 'nadia@siat.cg',
        societe: 'SmartCaisse',
        role: 'Caissière',
        statut: 'actif',
      },
    ]);
    renderAdminPage();
    const user = await connecter();

    await screen.findByRole('heading', { name: 'Comptes Utilisateurs' });
    const boutonsModifier = screen.getAllByTitle('Modifier ce compte');
    await user.click(boutonsModifier[1]);

    const popup = await screen.findByRole('dialog');
    expect(
      within(popup).getByRole('heading', { name: 'Modifier le profil caissier' })
    ).toBeInTheDocument();
    expect(within(popup).getByDisplayValue('Nadia')).toBeInTheDocument();
    expect(within(popup).getByDisplayValue('Malonga')).toBeInTheDocument();
    expect(within(popup).getByDisplayValue('SmartCaisse')).toBeInTheDocument();
    expect(within(popup).getByDisplayValue('nadia@siat.cg')).toBeInTheDocument();
    expect(within(popup).queryByText('Statut')).not.toBeInTheDocument();
    expect(
      within(popup).queryByText('Nouveau mot de passe (optionnel)')
    ).not.toBeInTheDocument();

    await user.click(within(popup).getByRole('button', { name: 'Annuler' }));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Comptes Utilisateurs' })
    ).toBeInTheDocument();
  });

  it('propose les bénéficiaires et les caissiers dans le sélecteur de profil', async () => {
    vi.mocked(api.getBeneficiairesNonLies).mockResolvedValue([
      { id: 1, first_name: 'Jane', last_name: 'Doe' },
    ]);
    vi.mocked(api.getCaissiersNonLies).mockResolvedValue([
      {
        id: 4,
        prenom: 'Nadia',
        nom: 'Malonga',
        societe: 'SmartCaisse',
        isActive: true,
        hasAccount: false,
      },
    ]);
    renderAdminPage();
    const user = await connecter();

    await user.click(screen.getByRole('button', { name: 'Création de compte' }));
    expect(
      await screen.findByRole('heading', { name: "Création d'un Compte" })
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Bénéficiaire (admin)' }));
    await user.click(await screen.findByRole('option', { name: 'Caissier' }));

    await user.click(screen.getByRole('button', { name: 'Sélectionner un profil' }));
    expect(
      await screen.findByRole('option', { name: 'Nadia Malonga' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Annuler' }));

    expect(
      screen.getByRole('heading', { name: 'Comptes Utilisateurs' })
    ).toBeInTheDocument();
  });

  it('ne réaffiche pas un ancien popup après déconnexion puis reconnexion', async () => {
    vi.mocked(api.getComptes).mockRejectedValueOnce(new Error('API indisponible'));
    renderAdminPage();

    await connecter();
    expect(await screen.findByText('Chargement impossible')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Déconnexion' }));

    expect(
      await screen.findByPlaceholderText('admin@smartcaisse.com')
    ).toBeInTheDocument();
    await connecter();

    expect(
      await screen.findByRole('heading', { name: 'Comptes Utilisateurs' })
    ).toBeInTheDocument();
    expect(screen.queryByText('Chargement impossible')).not.toBeInTheDocument();
  });
});
