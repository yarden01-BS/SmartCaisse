import { useCallback, useEffect, useRef, useState } from 'react';
import {
  annulerTransaction,
  creerBon,
  getBons,
  getTransaction,
  payerBon,
} from '../api';

const POLL_INTERVAL_MS = 500;
const POLL_TIMEOUT_MS = 130_000;
const STATUTS_TERMINAUX = ['validated', 'failed', 'cancelled'];

function messageStatut(transaction) {
  if (transaction?.finger_status === 'failed') {
    return 'Vérification biométrique échouée : le lecteur n’a pas confirmé l’empreinte. Réessayez.';
  }
  if (transaction?.finger_status === 'cancelled') {
    return 'Vérification biométrique annulée.';
  }
  return 'Vérification biométrique terminée sans validation.';
}

export default function useCommandes(actif = false) {
  const [commandes, setCommandes] = useState([]);
  const [charge, setCharge] = useState(false);
  const [erreur, setErreur] = useState('');
  const verificationRef = useRef(null);

  const chargement = actif && !charge;

  const recharger = useCallback(() => {
    return getBons()
      .then((bons) => {
        setCommandes(bons);
        setErreur('');
        setCharge(true);
        return bons;
      })
      .catch((error) => {
        setErreur(error.message);
        setCharge(true);
        return [];
      });
  }, []);

  useEffect(() => {
    if (actif) recharger();
  }, [actif, recharger]);

  const attendreValidation = useCallback(async (transactionId, onStatus) => {
    const expiration = Date.now() + POLL_TIMEOUT_MS;

    while (Date.now() < expiration) {
      let transaction;
      try {
        transaction = await getTransaction(transactionId);
      } catch (error) {
        if (error?.status === 404) {
          throw new Error('Vérification biométrique annulée.');
        }
        throw error;
      }
      onStatus?.(transaction);

      if (transaction.finger_status === 'validated') return transaction;
      if (STATUTS_TERMINAUX.includes(transaction.finger_status)) {
        throw new Error(messageStatut(transaction));
      }
      if (verificationRef.current?.annule) {
        throw new Error('Vérification biométrique annulée.');
      }

      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
    }

    throw new Error(
      'Le lecteur biométrique n’a pas répondu à temps. La commande n’a pas été validée.'
    );
  }, []);

  const ajouterCommande = useCallback(
    async ({ client, prixTotal, onStatus }) => {
      const order = await creerBon({
        beneficiaryId: client.id,
        amount: prixTotal,
      });
      const transaction = await payerBon(order.id);

      verificationRef.current = { transactionId: transaction.id, annule: false };
      try {
        if (transaction.finger_status === 'validated') {
          onStatus?.(transaction);
        } else {
          // Le statut ne devient `validated` que lorsque l'agent biométrique
          // a renvoyé son résultat au backend.
          await attendreValidation(transaction.id, onStatus);
        }

        const bons = await recharger();
        const bon = bons.find((item) => item.id === order.id);
        if (!bon) throw new Error('Bon enregistré mais introuvable dans la liste.');
        return bon;
      } finally {
        verificationRef.current = null;
      }
    },
    [attendreValidation, recharger]
  );

  const annulerAttenteBiometrie = useCallback(async () => {
    const enCours = verificationRef.current;
    if (!enCours) return false;
    enCours.annule = true;
    try {
      await annulerTransaction(enCours.transactionId);
      return true;
    } catch (error) {
      // Une opération déjà terminée ne peut plus être annulée : l'attente
      // s'arrêtera de toute façon sur le statut définitif renvoyé au polling.
      if (error.status === 409) return true;
      throw error;
    }
  }, []);

  return {
    commandes,
    chargement,
    erreur,
    recharger,
    ajouterCommande,
    annulerAttenteBiometrie,
  };
}
