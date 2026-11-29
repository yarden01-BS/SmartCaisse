import { useCallback, useEffect, useState } from 'react';
import { creerBon, getBons, payerBon } from '../api';

export default function useCommandes(actif = false) {
  const [commandes, setCommandes] = useState([]);
  const [charge, setCharge] = useState(false);
  const [erreur, setErreur] = useState('');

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

  const preparerCommande = async ({ client, prixTotal }) =>
    creerBon({ beneficiaryId: client.id, amount: prixTotal });

  const verifierCommande = async (orderId) => payerBon(orderId);

  const ajouterCommande = async ({ client, prixTotal }) => {
    const order = await preparerCommande({ client, prixTotal });
    const transaction = await verifierCommande(order.id);
    return { order, transaction };
  };

  return {
    commandes,
    chargement,
    erreur,
    recharger,
    preparerCommande,
    verifierCommande,
    ajouterCommande,
  };
}
