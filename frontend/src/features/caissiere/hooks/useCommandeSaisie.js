import { useState } from 'react';
import { calculerRepartitionSiat } from '../utils';

export default function useCommandeSaisie({ ajouterCommande }) {
  const [client, setClient] = useState(null);
  const [montantInput, setMontantInput] = useState('');
  const [isScanning, setIsScanning] = useState(false);
  const [empreinteValidee, setEmpreinteValidee] = useState(false);
  const [bonValide, setBonValide] = useState(null);
  const [feedback, setFeedback] = useState('');
  const [feedbackErreur, setFeedbackErreur] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [statusErreur, setStatusErreur] = useState(false);

  const { partEntreprise, partClient } = calculerRepartitionSiat(montantInput);

  const reinitialiserSaisie = () => {
    setMontantInput('');
    setEmpreinteValidee(false);
    setBonValide(null);
    setFeedback('');
    setFeedbackErreur(false);
    setStatusErreur(false);
    setStatusMessage('');
  };

  const changerClient = (person) => {
    setClient(person);
    setEmpreinteValidee(false);
    setBonValide(null);
    setFeedback('');
    setFeedbackErreur(false);
    setStatusErreur(false);
    setStatusMessage('');
  };

  const verifierEmpreinte = async () => {
    if (!client || isScanning) return;
    const montant = parseFloat(montantInput);
    if (isNaN(montant) || montant <= 0) {
      setFeedbackErreur(true);
      setFeedback('Saisissez d’abord un montant valide.');
      return;
    }

    setIsScanning(true);
    setEmpreinteValidee(false);
    setBonValide(null);
    setFeedbackErreur(false);
    setStatusErreur(false);
    setStatusMessage('');
    setFeedback(
      'En attente du capteur biométrique… Posez le doigt sur le lecteur. La commande ne sera validée qu’après la réponse du serveur local.'
    );

    try {
      const bon = await ajouterCommande({
        client,
        prixTotal: montant,
        onStatus: (transaction) => {
          if (transaction.finger_status === 'enrolling') {
            const tentative = Number(transaction.verification_attempts || 0) + 1;
            setFeedback(
              `En attente du capteur biométrique… lecture en cours (tentative ${tentative}/3). Ne retirez pas le doigt.`
            );
          }
        },
      });
      setBonValide(bon);
      setEmpreinteValidee(true);
      setFeedback(
        `✔ Empreinte de ${client.nom} confirmée par le serveur biométrique. Vous pouvez valider la commande.`
      );
    } catch (error) {
      setFeedbackErreur(true);
      setEmpreinteValidee(false);
      setBonValide(null);
      setFeedback(error.message || 'Vérification biométrique impossible.');
    } finally {
      setIsScanning(false);
    }
  };

  const annulerAttente = async (annulerAttenteBiometrie) => {
    try {
      await annulerAttenteBiometrie();
      setFeedback('Demande d’annulation envoyée au serveur biométrique…');
    } catch (error) {
      setFeedbackErreur(true);
      setFeedback(error.message || 'Impossible d’annuler la vérification.');
    }
  };

  const validerCommande = () => {
    if (!empreinteValidee || !bonValide || !client) return;
    const message = `Bon N°${bonValide.numBon} validé pour ${client.nom} ! Client : ${bonValide.partClient.toLocaleString()} FCFA | SIAT : ${bonValide.partEntreprise.toLocaleString()} FCFA`;
    reinitialiserSaisie();
    setStatusMessage(message);
    setStatusErreur(false);
  };

  return {
    client,
    montantInput,
    setMontantInput,
    partEntreprise,
    partClient,
    isScanning,
    empreinteValidee,
    bonValide,
    feedback,
    feedbackErreur,
    statusMessage,
    statusErreur,
    changerClient,
    verifierEmpreinte,
    annulerAttente,
    validerCommande,
  };
}
