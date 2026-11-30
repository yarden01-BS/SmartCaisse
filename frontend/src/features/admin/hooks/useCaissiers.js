import { useCallback, useEffect, useState } from 'react';
import {
  creerCaissier as apiCreerCaissier,
  getCaissiers,
  modifierCaissier as apiModifierCaissier,
  supprimerCaissier as apiSupprimerCaissier,
} from '../api';

function messageErreur(error, fallback) {
  return error?.message || fallback;
}

export default function useCaissiers(notifier, sessionActive = true) {
  const [caissiers, setCaissiers] = useState([]);
  const [chargementApi, setChargementApi] = useState(true);

  useEffect(() => {
    if (!sessionActive) return undefined;

    let actif = true;
    getCaissiers()
      .then((liste) => {
        if (actif) setCaissiers(liste);
      })
      .catch((error) => {
        if (actif) {
          notifier(
            'erreur',
            'Chargement impossible',
            messageErreur(error, 'Impossible de charger les caissiers.')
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

  const ajouterCaissier = useCallback(
    async (values) => {
      try {
        const caissier = await apiCreerCaissier(values);
        setCaissiers((prev) => [...prev, caissier]);
        notifier(
          'succes',
          'Caissier enregistré',
          `${caissier.prenom} ${caissier.nom} (${caissier.societe}) a été enregistré.`
        );
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Enregistrement impossible',
          messageErreur(error, "Le caissier n'a pas pu être enregistré.")
        );
        return false;
      }
    },
    [notifier]
  );

  const modifierCaissier = useCallback(
    async (caissier) => {
      try {
        const modifie = await apiModifierCaissier(caissier);
        setCaissiers((prev) =>
          prev.map((c) => (c.id === modifie.id ? modifie : c))
        );
        notifier(
          'succes',
          'Caissier modifié',
          `Les informations de ${modifie.prenom} ${modifie.nom} ont été enregistrées.`
        );
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Modification impossible',
          messageErreur(error, "Le caissier n'a pas pu être modifié.")
        );
        return false;
      }
    },
    [notifier]
  );

  const supprimerCaissier = useCallback(
    async (caissier) => {
      try {
        await apiSupprimerCaissier(caissier.id);
        setCaissiers((prev) => prev.filter((c) => c.id !== caissier.id));
        notifier(
          'succes',
          'Caissier supprimé',
          `${caissier.prenom} ${caissier.nom} a été retiré de la liste.`
        );
        return true;
      } catch (error) {
        notifier(
          'erreur',
          'Suppression impossible',
          messageErreur(error, "Le caissier n'a pas pu être supprimé.")
        );
        return false;
      }
    },
    [notifier]
  );

  return {
    caissiers,
    chargement: sessionActive ? chargementApi : false,
    ajouterCaissier,
    modifierCaissier,
    supprimerCaissier,
  };
}
