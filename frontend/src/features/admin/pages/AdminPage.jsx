import { useCallback, useState } from 'react';
import useAdminAuth from '../hooks/useAdminAuth';
import useComptes from '../hooks/useComptes';
import useCaissiers from '../hooks/useCaissiers';
import useBeneficiaires from '../hooks/useTravailleurs';
import useEnrolementBeneficiaire from '../hooks/useEnrolementBeneficiaire';
import AdminLoginScreen from '../components/AdminLoginScreen';
import AdminHeader from '../components/AdminHeader';
import AdminSidebar from '../components/AdminSidebar';
import ComptesListSection from '../components/ComptesListSection';
import AdminProfilSection from '../components/AdminProfilSection';
import AdminProfilForm from '../components/AdminProfilForm';
import AdminSecurityForm from '../components/AdminSecurityForm';
import CompteForm from '../components/CompteForm';
import CaissiersListSection from '../components/CaissiersListSection';
import CaissierForm from '../components/CaissierForm';
import CaissierProfilForm from '../components/CaissierProfilForm';
import BeneficiairesListe from '../components/TravailleursSection';
import BeneficiairesEnAttenteSection from '../components/BeneficiairesEnAttenteSection';
import BeneficiaireForm from '../components/TravailleurForm';
import DialogModal from '../components/DialogModal';
import EnrolementModal from '../components/EnrolementModal';
import FormulaireModal from '../components/FormulaireModal';

const DIALOG_FERME = {
  ouvert: false,
  type: 'succes',
  titre: '',
  message: '',
};

export default function AdminPage() {
  const { adminUser, chargement: chargementAuth, login, logout } = useAdminAuth();
  const [sousPage, setSousPage] = useState('comptes-liste');
  const [editCompte, setEditCompte] = useState(null);
  const [editBeneficiaire, setEditBeneficiaire] = useState(null);
  const [dialog, setDialog] = useState(DIALOG_FERME);
  const [enrolementOuvert, setEnrolementOuvert] = useState(false);
  const [profilRetour, setProfilRetour] = useState('profil');
  const [formulaire, setFormulaire] = useState(null);
  const [creationBeneficiaireOuverte, setCreationBeneficiaireOuverte] = useState(false);

  const afficherDialog = useCallback((type, titre, message) => {
    setDialog({ ouvert: true, type, titre, message });
  }, []);

  const fermerFormulaire = useCallback(() => setFormulaire(null), []);

  const sessionActive = Boolean(adminUser);
  const gestionComptes = useComptes(afficherDialog, sessionActive);
  const gestionCaissiers = useCaissiers(afficherDialog, sessionActive);
  const gestionBeneficiaires = useBeneficiaires(afficherDialog, sessionActive);
  const enrolement = useEnrolementBeneficiaire(
    afficherDialog,
    gestionBeneficiaires.majBeneficiaire
  );

  const handleLogin = useCallback(
    async (email, motDePasse) => {
      setDialog(DIALOG_FERME);
      return login(email, motDePasse);
    },
    [login]
  );

  const handleLogout = useCallback(async () => {
    setDialog(DIALOG_FERME);
    setSousPage('comptes-liste');
    setEditCompte(null);
    setEditBeneficiaire(null);
    setFormulaire(null);
    setCreationBeneficiaireOuverte(false);
    await logout();
  }, [logout]);

  if (chargementAuth) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        Vérification de la session administrateur...
      </div>
    );
  }

  if (!adminUser) {
    return <AdminLoginScreen onLogin={handleLogin} />;
  }

  const ouvrirModificationProfil = (retour = 'profil', compteCible = null) => {
    const compte =
      compteCible ??
      gestionComptes.comptes.find((item) => item.id === adminUser?.accountId);
    if (compte) {
      setEditCompte({ ...compte });
      setProfilRetour(retour);
      setSousPage('profil-modifier');
    }
  };

  const ouvrirCreationCaissier = () => setFormulaire({ type: 'caissier-creer' });

  const ouvrirModificationCompte = (compte) => {
    if (compte.id === adminUser?.accountId && compte.role === 'Administrateur') {
      setFormulaire({ type: 'profil-admin', compte: { ...compte } });
      return;
    }
    setFormulaire({
      type: compte.role === 'Caissière' ? 'profil-caissier' : 'compte-modifier',
      compte: { ...compte },
    });
  };

  const handleChangerStatutCompte = async (compte) => {
    const statut = compte.statut === 'actif' ? 'suspendu' : 'actif';
    if (
      statut === 'suspendu' &&
      !window.confirm('Confirmer la suspension de ce compte ?')
    ) {
      return;
    }
    await gestionComptes.modifierCompte({ ...compte, statut });
  };

  const ouvrirModificationCaissier = (caissier) => {
    setFormulaire({ type: 'caissier-modifier', caissier: { ...caissier } });
  };

  const handleCreerCaissier = async (values) => {
    if (await gestionCaissiers.ajouterCaissier(values)) fermerFormulaire();
  };

  const handleModifierCaissier = async (values) => {
    if (await gestionCaissiers.modifierCaissier(values)) fermerFormulaire();
  };

  const handleSupprimerCaissier = (caissier) => {
    if (
      window.confirm(
        `Supprimer le caissier ${caissier.prenom} ${caissier.nom} ?`
      )
    ) {
      gestionCaissiers.supprimerCaissier(caissier);
    }
  };

  const handleModifierProfilCaissier = async (values) => {
    if (await gestionComptes.modifierProfilCaissier(values)) fermerFormulaire();
  };

  const handleCreerCompte = async (values) => {
    if (await gestionComptes.creerCompte(values)) setSousPage('comptes-liste');
  };

  const handleModifierCompte = async (values) => {
    if (
      values.statut === 'suspendu' &&
      formulaire?.compte?.statut !== 'suspendu' &&
      !window.confirm('Confirmer la suspension de ce compte ?')
    ) {
      return;
    }
    if (await gestionComptes.modifierCompte(values)) fermerFormulaire();
  };

  const ouvrirModificationBeneficiaire = (beneficiaire) => {
    setEditBeneficiaire({ ...beneficiaire });
    setSousPage('beneficiaires-modifier');
  };

  const handleAjouterBeneficiaire = async (values) => {
    const nouveau = await gestionBeneficiaires.ajouterBeneficiaire(values);
    if (!nouveau) return;
    setCreationBeneficiaireOuverte(false);
    // La fiche reste en attente et l'enrôlement biométrique démarre aussitôt,
    // sans ressaisir les informations.
    setSousPage('beneficiaires-en-attente');
    setEnrolementOuvert(true);
    enrolement.preparer(nouveau);
  };

  const handleDemarrerEnrolement = (beneficiaire) => {
    setEnrolementOuvert(true);
    enrolement.preparer(beneficiaire);
  };

  const handleAnnulerEnrolement = (beneficiaire) => enrolement.annuler(beneficiaire);

  const handleFermerEnrolement = () => {
    setEnrolementOuvert(false);
    enrolement.fermer();
  };

  const handleSupprimerBeneficiaire = (beneficiaire) => {
    if (
      window.confirm(
        `Supprimer ${beneficiaire.prenom} ${beneficiaire.nom} (${beneficiaire.matricule}) et toutes ses données ?`
      )
    ) {
      gestionBeneficiaires.supprimerBeneficiaire(beneficiaire);
    }
  };

  const handleModifierBeneficiaire = async (values) => {
    if (await gestionBeneficiaires.modifierBeneficiaire(values)) {
      setSousPage('beneficiaires-liste');
    }
  };

  const comptes = gestionComptes.comptes;

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <AdminHeader adminUser={adminUser} onLogout={handleLogout} />

      <div className="flex-1 flex flex-col md:flex-row">
        <AdminSidebar sousPage={sousPage} onChangeSousPage={setSousPage} />

        <main className="flex-1 p-6 overflow-y-auto">
          {sousPage === 'comptes-liste' && (
            <ComptesListSection
              comptes={gestionComptes.comptesFiltres}
              totaux={{
                actifs: comptes.filter((c) => c.statut === 'actif').length,
                suspendus: comptes.filter((c) => c.statut === 'suspendu').length,
                tous: comptes.length,
              }}
              filtreStatut={gestionComptes.filtreStatut}
              onChangerFiltre={gestionComptes.setFiltreStatut}
              onModifier={ouvrirModificationCompte}
              onChangerStatut={handleChangerStatutCompte}
              chargement={gestionComptes.chargement}
            />
          )}

          {sousPage === 'comptes-creer' && (
            <CompteForm
              onSoumettre={handleCreerCompte}
              onAnnuler={() => setSousPage('comptes-liste')}
            />
          )}

          {sousPage === 'caissiers-liste' && (
            <CaissiersListSection
              caissiers={gestionCaissiers.caissiers}
              onAjouter={ouvrirCreationCaissier}
              onModifier={ouvrirModificationCaissier}
              onSupprimer={handleSupprimerCaissier}
              chargement={gestionCaissiers.chargement}
            />
          )}

          {sousPage === 'beneficiaires-liste' && (
            <BeneficiairesListe
              beneficiaires={gestionBeneficiaires.beneficiaires}
              onAjouter={() => setCreationBeneficiaireOuverte(true)}
              onModifier={ouvrirModificationBeneficiaire}
              onSuspendre={gestionBeneficiaires.suspendreBeneficiaire}
              onReactiver={gestionBeneficiaires.reactiverBeneficiaire}
              onSupprimer={handleSupprimerBeneficiaire}
              onEnroller={handleDemarrerEnrolement}
              onAnnulerEnrolement={handleAnnulerEnrolement}
              enrolement={gestionBeneficiaires.enrolement}
              chargement={gestionBeneficiaires.chargement}
            />
          )}

          {sousPage === 'beneficiaires-en-attente' && (
            <BeneficiairesEnAttenteSection
              beneficiaires={gestionBeneficiaires.beneficiairesEnAttente}
              onEnrouler={gestionBeneficiaires.enrouler}
              onAnnulerEnrolement={gestionBeneficiaires.annulerEnrolementEnCours}
              enrolement={gestionBeneficiaires.enrolement}
              chargement={gestionBeneficiaires.chargement}
            />
          )}

          {sousPage === 'beneficiaires-modifier' && editBeneficiaire && (
            <div className="max-w-3xl mx-auto">
              <BeneficiaireForm
                beneficiaire={editBeneficiaire}
                onSoumettre={handleModifierBeneficiaire}
                onAnnuler={() => setSousPage('beneficiaires-liste')}
              />
            </div>
          )}

          {sousPage === 'profil' && adminUser && (
            <AdminProfilSection
              adminUser={adminUser}
              onLogout={handleLogout}
              onModifier={() => ouvrirModificationProfil('profil')}
            />
          )}

          {sousPage === 'profil-modifier' && editCompte && (
            <div className="max-w-3xl mx-auto">
              <AdminProfilForm
                compte={editCompte}
                onSoumettre={async (values) => {
                  if (await gestionComptes.modifierCompte(values)) {
                    setSousPage(profilRetour);
                  }
                }}
                onAnnuler={() => setSousPage(profilRetour)}
              />
            </div>
          )}

          {sousPage === 'securite' && (
            <div className="max-w-3xl mx-auto">
              <AdminSecurityForm onAnnuler={() => setSousPage('profil')} />
            </div>
          )}
        </main>
      </div>

      <DialogModal
        dialog={dialog}
        onClose={() => setDialog({ ...dialog, ouvert: false })}
      />
      {enrolementOuvert && (
        <EnrolementModal
          etat={enrolement.etat}
          onFermer={handleFermerEnrolement}
          onAnnuler={enrolement.annuler}
          onDemarrer={() => enrolement.demarrer(enrolement.etat.beneficiaire)}
          onReessayer={() => enrolement.preparer(enrolement.etat.beneficiaire)}
        />
      )}
      {formulaire && (
        <FormulaireModal
          onFermer={fermerFormulaire}
          elargi={formulaire.type === 'profil-admin'}
        >
          {formulaire.type === 'caissier-creer' && (
            <CaissierForm
              onSoumettre={handleCreerCaissier}
              onAnnuler={fermerFormulaire}
            />
          )}
          {formulaire.type === 'caissier-modifier' && (
            <CaissierForm
              caissier={formulaire.caissier}
              onSoumettre={handleModifierCaissier}
              onAnnuler={fermerFormulaire}
            />
          )}
          {formulaire.type === 'compte-modifier' && (
            <CompteForm
              compte={formulaire.compte}
              onSoumettre={handleModifierCompte}
              onAnnuler={fermerFormulaire}
            />
          )}
          {formulaire.type === 'profil-caissier' && (
            <CaissierProfilForm
              compte={formulaire.compte}
              onSoumettre={handleModifierProfilCaissier}
              onAnnuler={fermerFormulaire}
            />
          )}
          {formulaire.type === 'profil-admin' && (
            <AdminProfilForm
              compte={formulaire.compte}
              onSoumettre={async (values) => {
                if (await gestionComptes.modifierCompte(values)) fermerFormulaire();
              }}
              onAnnuler={fermerFormulaire}
            />
          )}
        </FormulaireModal>
      )}
      {creationBeneficiaireOuverte && (
        <FormulaireModal
          onFermer={() => setCreationBeneficiaireOuverte(false)}
        >
          <BeneficiaireForm
            onSoumettre={handleAjouterBeneficiaire}
            onAnnuler={() => setCreationBeneficiaireOuverte(false)}
          />
        </FormulaireModal>
      )}
    </div>
  );
}