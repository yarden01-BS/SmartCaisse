import { useCallback, useEffect, useRef, useState } from 'react';
import {
  annulerEnrolement,
  creerBeneficiaire,
  demarrerEnrolement,
  getBeneficiaire,
  getBeneficiairesEnAttente,
  getBeneficiairesValides,
  modifierBeneficiaire as apiModifierBeneficiaire,
  reactiverBeneficiaire,
  supprimerBeneficiaire as apiSupprimerBeneficiaire,
  suspendreBeneficiaire,
} from '../api';

const POLL_INTERVAL_MS = 500;
// Le backend clôt une opération biométrique après 15s ; on laisse une marge
// pour que le statut final soit visible via le polling.
const POLL_TIMEOUT_MS = 25_000;
const STATUTS_TERMINAUX = ['validated', 'failed', 'cancelled'];

function messageErreur(error, fallback) {
  return error?.message || fallback;
}

function messageEnrolement(statut) {
  if (statut === 'failed') {
    return 'L’enrôlement a échoué : le capteur n’a pas confirmé l’empreinte.';
  }
  if (statut === 'cancelled') return 'Enrôlement annulé.';
  return 'L’enrôlement n’a pas abouti avant la fin du délai.';
}

export default function useBeneficiaires(notifier, sessionActive = true) {
  // `beneficiaires` contient uniquement les bénéficiaires validés, comme la
  // liste proposée au caissier. Les autres sont dans `beneficiairesEnAttente`.
  const [beneficiaires, setBeneficiaires] = useState([]);
  const [beneficiairesEnAttente, setBeneficiairesEnAttente] = useState([]);
  const [chargementApi, setChargementApi] = useState(true);
  const [enrolement, setEnrolement] = useState(null);
  const enrolementRef = useRef(null);

  // Déplace un bénéficiaire entre la liste validée et la liste d'attente
  // selon le statut renvoyé par le backend.
  const placerBeneficiaire = useCallback((beneficiaire) => {
    const valide = beneficiaire.fingerStatus === 'validated';
    setBeneficiaires((prev) => {
      const reste = prev.filter((b) => b.id !== beneficiaire.id);
      return valide ? [beneficiaire, ...reste] : reste;
    });
    setBeneficiairesEnAttente((prev) => {
      const reste = prev.filter((b) => b.id !== beneficiaire.id);
      return valide ? reste : [beneficiaire, ...reste];
    });
  }, []);

  useEffect(() => {
    if (!sessionActive) return undefined;

    let actif = true;
    Promise.all([getBeneficiairesValides(), getBeneficiairesEnAttente()])
      .then(([valides, enAttente]) => {
        if (actif) {
          setBeneficiaires(valides);
          setBeneficiairesEnAttente(enAttente);
        }
      })
      .catch((error) => {
        if (actif) {
          notifier(
            'erreur',
            'Chargement impossible',
            messageErreur(error, 'Impossible de charger les bénéficiaires.')
          );
        }
      })
      .finally(() => {
        if (actif) setChargementApi(false);
      });
    return () => {
      actif = false;
    };
  }, [notifier, sessionActive]);

  const ajouterBeneficiaire = useCallback(
    async (values) => {
      try {
        const nouveau = await creerBeneficiaire(values);
        // Une création ne valide jamais une empreinte : elle rejoint la liste
        // d'attente jusqu'à ce que l'agent biométrique confirme la capture.
        placerBeneficiaire(nouveau);
        notifier(
          'succes',
          'Bénéficiaire enregistré',
          `${nouveau.prenom} ${nouveau.nom} (${nouveau.matricule} • ${nouveau.situation}) a été enregistré. Empreinte en attente d'enrôlement.`
        );
        return nouveau;
      } catch (error) {
        notifier(
          'erreur',
          'Enregistrement impossible',
          messageErreur(error, "Le bénéficiaire n'a pas pu être enregistré.")
        );
        return false;
      }
    },
    [notifier, placerBeneficiaire]
  );

  const majBeneficiaire = useCallback((beneficiaire) => {
    setBeneficiaires((prev) =>
      prev.map((item) => (item.id === beneficiaire.id ? beneficiaire : item))
    );
  }, []);

  const modifierBeneficiaire = useCallback(
    async (values) => {
      try {
        const modifie = await apiModifierBeneficiaire(values);
        placerBeneficiaire(modifie);
        notifier(
          'succes',
          'Bénéficiaire modifié',
          `La fiche de ${modifie.prenom} ${modifie.nom} (${modifie.matricule}) a été mise à jour.`
        );
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Modification impossible',
          messageErreur(error, "La fiche n'a pas pu être modifiée.")
        );
        return false;
      }
    },
    [notifier, placerBeneficiaire]
  );

  const suspendre = useCallback(
    async (beneficiaire) => {
      try {
        const modifie = await suspendreBeneficiaire(beneficiaire.id);
        placerBeneficiaire(modifie);
        notifier(
          'succes',
          'Bénéficiaire suspendu',
          `${modifie.prenom} ${modifie.nom} ne fait plus partie de la liste active.`
        );
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Suspension impossible',
          messageErreur(error, 'Le bénéficiaire n’a pas pu être suspendu.')
        );
        return false;
      }
    },
    [notifier, placerBeneficiaire]
  );

  const reactiver = useCallback(
    async (beneficiaire) => {
      try {
        const modifie = await reactiverBeneficiaire(beneficiaire.id);
        placerBeneficiaire(modifie);
        notifier(
          'succes',
          'Bénéficiaire réactivé',
          `${modifie.prenom} ${modifie.nom} est de nouveau actif.`
        );
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Réactivation impossible',
          messageErreur(error, 'Le bénéficiaire n’a pas pu être réactivé.')
        );
        return false;
      }
    },
    [notifier, placerBeneficiaire]
  );

  const supprimerBeneficiaire = useCallback(
    async (beneficiaire) => {
      try {
        await apiSupprimerBeneficiaire(beneficiaire.id);
        setBeneficiaires((prev) => prev.filter((b) => b.id !== beneficiaire.id));
        setBeneficiairesEnAttente((prev) =>
          prev.filter((b) => b.id !== beneficiaire.id)
        );
        notifier(
          'succes',
          'Bénéficiaire supprimé',
          `${beneficiaire.prenom} ${beneficiaire.nom} a été retiré de la liste.`
        );
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Suppression impossible',
          messageErreur(error, "Le bénéficiaire n'a pas pu être supprimé.")
        );
        return false;
      }
    },
    [notifier]
  );

  const enrouler = useCallback(
    async (beneficiaire) => {
      let dernier = beneficiaire;
      let statut = beneficiaire.fingerStatus || 'finger_pending';
      let demarre = false;

      try {
        const reponse = await demarrerEnrolement(beneficiaire.id);
        demarre = true;
        dernier = reponse;
        statut = reponse.fingerStatus || 'enrolling';
        enrolementRef.current = { id: beneficiaire.id, annule: false };
        placerBeneficiaire(dernier);
        setEnrolement({
          id: beneficiaire.id,
          nom: `${beneficiaire.prenom} ${beneficiaire.nom}`,
          statut,
        });

        const expiration = Date.now() + POLL_TIMEOUT_MS;
        while (!STATUTS_TERMINAUX.includes(statut) && Date.now() < expiration) {
          await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
          dernier = await getBeneficiaire(beneficiaire.id);
          statut = dernier.fingerStatus;
          placerBeneficiaire(dernier);
          setEnrolement({
            id: beneficiaire.id,
            nom: `${beneficiaire.prenom} ${beneficiaire.nom}`,
            statut,
          });
          if (enrolementRef.current?.annule) {
            throw new Error('Enrôlement annulé.');
          }
        }

        // Filet côté interface : sans réponse du backend dans le délai, on
        // arrête l'attente et on affiche l'échec. Le backend applique lui aussi
        // son propre timeout et clôt l'opération côté serveur.
        if (!STATUTS_TERMINAUX.includes(statut)) {
          await annulerEnrolement(beneficiaire.id).catch(() => null);
          statut = 'failed';
          dernier = { ...dernier, fingerStatus: statut };
          placerBeneficiaire(dernier);
        }

        if (statut !== 'validated') {
          throw new Error(messageEnrolement(statut));
        }

        placerBeneficiaire(dernier);
        notifier(
          'succes',
          'Empreinte enrôlée',
          `L’empreinte de ${dernier.prenom} ${dernier.nom} a été confirmée par le capteur.`
        );
        return true;
      } catch (error) {
        const sessionExpiree = error?.status === 401;
        if (demarre && statut !== 'validated') placerBeneficiaire(dernier);
        notifier(
          'erreur',
          sessionExpiree ? 'Session expirée' : 'Enrôlement impossible',
          sessionExpiree
            ? 'Reconnectez-vous à l’espace administrateur puis réessayez.'
            : messageErreur(error, 'Le serveur biométrique n’a pas répondu.')
        );
        return false;
      } finally {
        enrolementRef.current = null;
        setEnrolement(null);
      }
    },
    [notifier, placerBeneficiaire]
  );

  const annulerEnrolementEnCours = useCallback(async () => {
    const enCours = enrolementRef.current;
    if (!enCours) return false;
    enCours.annule = true;
    try {
      const annule = await annulerEnrolement(enCours.id);
      if (annule) placerBeneficiaire(annule);
      return true;
    } catch (error) {
      if (error.status === 409) return true;
      notifier(
        'erreur',
        'Annulation impossible',
        messageErreur(error, 'Impossible d’annuler l’enrôlement.')
      );
      return false;
    }
  }, [notifier, placerBeneficiaire]);

  return {
    beneficiaires,
    beneficiairesEnAttente,
    chargement: sessionActive ? chargementApi : false,
    enrolement,
    ajouterBeneficiaire,
    majBeneficiaire,
    modifierBeneficiaire,
    suspendreBeneficiaire: suspendre,
    reactiverBeneficiaire: reactiver,
    supprimerBeneficiaire,
    enrouler,
    annulerEnrolementEnCours,
  };
}
