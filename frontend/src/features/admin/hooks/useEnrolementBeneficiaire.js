import { useCallback, useEffect, useRef, useState } from 'react';
import {
  annulerEnrolementBeneficiaire,
  demarrerEnrolementBeneficiaire,
  getBeneficiaire,
} from '../api';

const ETAT_ATTENTE = {
  beneficiaire: null,
  statut: 'idle',
  message: '',
};

const STATUTS_TERMINAUX = ['validated', 'failed', 'cancelled'];

function messageStatut(beneficiaire) {
  if (beneficiaire.fingerStatus === 'validated') {
    return `Empreinte de ${beneficiaire.prenom} ${beneficiaire.nom} enregistrée avec succès.`;
  }
  if (beneficiaire.fingerStatus === 'failed') {
    return "L'enrôlement a échoué. Posez le doigt à nouveau sur le lecteur.";
  }
  if (beneficiaire.fingerStatus === 'cancelled') {
    return "Enrôlement annulé. Vous pouvez réessayer.";
  }
  return 'Posez le doigt sur le lecteur biométrique et maintenez-le jusqu’à la validation.';
}

export default function useEnrolementBeneficiaire(notifier, onStatut) {
  const [etat, setEtat] = useState(ETAT_ATTENTE);
  const intervalleRef = useRef(null);
  const actifRef = useRef(false);

  const arreter = useCallback(() => {
    actifRef.current = false;
    if (intervalleRef.current) {
      clearInterval(intervalleRef.current);
      intervalleRef.current = null;
    }
  }, []);

  useEffect(() => arreter, [arreter]);

  const surveiller = useCallback(
    (beneficiaire) => {
      arreter();
      actifRef.current = true;
      setEtat({
        beneficiaire,
        statut: beneficiaire.fingerStatus || 'enrolling',
        message: messageStatut(beneficiaire),
      });

      const verifier = async () => {
        if (!actifRef.current) return;
        try {
          const aJour = await getBeneficiaire(beneficiaire.id);
          onStatut?.(aJour);
          if (!actifRef.current) return;

          const terminal = STATUTS_TERMINAUX.includes(aJour.fingerStatus);
          if (terminal) arreter();
          setEtat({
            beneficiaire: aJour,
            statut: aJour.fingerStatus,
            message: messageStatut(aJour),
          });
          if (terminal) {
            notifier(
              aJour.fingerStatus === 'validated' ? 'succes' : 'erreur',
              aJour.fingerStatus === 'validated'
                ? 'Empreinte enregistrée'
                : 'Enrôlement terminé',
              messageStatut(aJour)
            );
          }
        } catch (error) {
          arreter();
          setEtat({
            beneficiaire,
            statut: 'failed',
            message: error?.message || 'Suivi de l’enrôlement impossible.',
          });
          notifier('erreur', 'Suivi impossible', error?.message || '');
        }
      };

      verifier();
      intervalleRef.current = setInterval(verifier, 1000);
    },
    [arreter, notifier, onStatut]
  );

  const preparer = useCallback((beneficiaire) => {
    arreter();
    setEtat({
      beneficiaire,
      statut: 'pret',
      message: 'Posez le doigt sur le lecteur, puis cliquez sur Démarrer la capture.',
    });
  }, [arreter]);

  const demarrer = useCallback(
    async (beneficiaire) => {
      try {
        const enrolement = await demarrerEnrolementBeneficiaire(beneficiaire.id);
        onStatut?.(enrolement);
        surveiller(enrolement);
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Enrôlement impossible',
          error?.message || "Le lecteur biométrique n'est pas disponible."
        );
        return false;
      }
    },
    [notifier, onStatut, surveiller]
  );

  const annuler = useCallback(async (beneficiaire) => {
    const cible = beneficiaire || etat.beneficiaire;
    if (!cible) return;
    arreter();
    try {
      const annule = await annulerEnrolementBeneficiaire(cible.id);
      onStatut?.(annule);
      setEtat({
        beneficiaire: annule,
        statut: 'cancelled',
        message: 'Enrôlement annulé.',
      });
    } catch (error) {
      notifier('erreur', 'Annulation impossible', error?.message || '');
    }
  }, [arreter, etat.beneficiaire, notifier, onStatut]);

  const fermer = useCallback(() => {
    arreter();
    setEtat(ETAT_ATTENTE);
  }, [arreter]);

  return { etat, preparer, demarrer, annuler, fermer };
}
