import { useState } from 'react';
import BonPdfModal from '../components/BonPdfModal';
import CaisseHeader from '../components/CaisseHeader';
import CommandeSection from '../components/CommandeSection';
import LoginScreen from '../components/LoginScreen';
import ProfilSection from '../components/ProfilSection';
import RapportSection from '../components/RapportSection';
import useCaisseAuth from '../hooks/useCaisseAuth';
import useCommandeSaisie from '../hooks/useCommandeSaisie';
import useCommandes from '../hooks/useCommandes';
import useRapport from '../hooks/useRapport';
import { imprimerBonPdf } from '../utils';

export default function CaissePage() {
  const [sectionActive, setSectionActive] = useState('commande');
  const [bonPdfSelectionne, setBonPdfSelectionne] = useState(null);
  const [showEmailModal, setShowEmailModal] = useState(false);

  const auth = useCaisseAuth();
  const commandes = useCommandes(Boolean(auth.caissiere));
  const rapport = useRapport(Boolean(auth.caissiere) && sectionActive === 'rapport');
  const saisie = useCommandeSaisie({ ajouterCommande: commandes.ajouterCommande });

  const changerSection = (section) => {
    setBonPdfSelectionne(null);
    setShowEmailModal(false);
    setSectionActive(section);
  };

  if (auth.restaurationEnCours) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        Vérification de la session caissière...
      </div>
    );
  }

  if (!auth.caissiere) {
    return <LoginScreen onLogin={auth.connecter} erreur={auth.erreurLogin} />;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <CaisseHeader
        caissiere={auth.caissiere}
        sectionActive={sectionActive}
        onChangeSection={changerSection}
        onLogout={auth.deconnecter}
      />

      {sectionActive === 'commande' && (
        <CommandeSection
          personnel={auth.personnel}
          commandes={commandes.commandes}
          chargement={commandes.chargement}
          erreur={commandes.erreur}
          erreurPersonnel={auth.erreurPersonnel}
          saisie={saisie}
          onAnnulerAttente={commandes.annulerAttenteBiometrie}
          onOuvrirBon={setBonPdfSelectionne}
          onImprimerBon={(bon) => imprimerBonPdf(bon, auth.caissiere.nom)}
        />
      )}

      {sectionActive === 'rapport' && (
        <RapportSection
          rapport={rapport}
          showEmail={showEmailModal}
          onOuvrirEmail={() => setShowEmailModal(true)}
          onFermerEmail={() => setShowEmailModal(false)}
        />
      )}

      {sectionActive === 'profil' && (
        <ProfilSection caissiere={auth.caissiere} onLogout={auth.deconnecter} />
      )}

      {bonPdfSelectionne && (
        <BonPdfModal
          bon={bonPdfSelectionne}
          caissiereNom={auth.caissiere.nom}
          onClose={() => setBonPdfSelectionne(null)}
        />
      )}
    </div>
  );
}
