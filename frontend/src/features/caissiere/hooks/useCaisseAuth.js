import { useCallback, useEffect, useState } from 'react';
import { getBeneficiaires, login, logout, restoreSession } from '../api';

export default function useCaisseAuth() {
  const [caissiere, setCaissiere] = useState(null);
  const [personnel, setPersonnel] = useState([]);
  const [chargementPersonnel, setChargementPersonnel] = useState(false);
  const [erreurPersonnel, setErreurPersonnel] = useState('');
  const [restaurationEnCours, setRestaurationEnCours] = useState(true);
  const [erreurLogin, setErreurLogin] = useState('');

  const chargerPersonnel = useCallback(async () => {
    setChargementPersonnel(true);
    setErreurPersonnel('');
    try {
      const beneficiaires = await getBeneficiaires();
      setPersonnel(beneficiaires);
      return beneficiaires;
    } catch (error) {
      setErreurPersonnel(error.message || 'Impossible de charger les bénéficiaires.');
      return [];
    } finally {
      setChargementPersonnel(false);
    }
  }, []);

  useEffect(() => {
    let actif = true;
    restoreSession()
      .then(async (utilisateur) => {
        if (!actif || !utilisateur) return;
        setCaissiere(utilisateur);
        await chargerPersonnel();
      })
      .finally(() => {
        if (actif) setRestaurationEnCours(false);
      });
    return () => {
      actif = false;
    };
  }, [chargerPersonnel]);

  const connecter = useCallback(
    async (email, motDePasse) => {
      setErreurLogin('');
      try {
        const utilisateur = await login(email.trim(), motDePasse);
        setCaissiere(utilisateur);
        await chargerPersonnel();
        return utilisateur;
      } catch (error) {
        setErreurLogin(error.message || 'Connexion impossible.');
        throw error;
      }
    },
    [chargerPersonnel]
  );

  const deconnecter = useCallback(async () => {
    setCaissiere(null);
    setPersonnel([]);
    setErreurLogin('');
    setErreurPersonnel('');
    try {
      await logout();
    } catch {
      // La session locale est toujours fermée même si l'appel réseau échoue.
    }
  }, []);

  return {
    caissiere,
    personnel,
    chargementPersonnel,
    erreurPersonnel,
    restaurationEnCours,
    erreurLogin,
    connecter,
    deconnecter,
  };
}
