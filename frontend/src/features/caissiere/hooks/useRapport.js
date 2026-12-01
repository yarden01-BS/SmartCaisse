import { useCallback, useEffect, useState } from 'react';
import { formaterRapport, getRapport } from '../api';
import { aujourdhuiStr, moisActuelStr } from '../utils';

export default function useRapport(actif = false) {
  const [periode, setPeriodeState] = useState('jour');
  const [rapportBrut, setRapportBrut] = useState(null);
  const [periodeChargee, setPeriodeChargee] = useState(null);
  const [erreur, setErreur] = useState('');

  const setPeriode = useCallback((valeur) => {
    setPeriodeState(valeur);
    setErreur('');
  }, []);

  const recharger = useCallback(async () => {
    try {
      const donnees = await getRapport(periode);
      setRapportBrut(donnees);
      setPeriodeChargee(periode);
      return donnees;
    } catch (error) {
      setErreur(error.message || 'Chargement du rapport impossible.');
      return null;
    }
  }, [periode]);

  useEffect(() => {
    if (actif) recharger();
  }, [actif, recharger]);

  const { totaux, lignes } = formaterRapport(rapportBrut);

  return {
    periode,
    setPeriode,
    lignes,
    totaux,
    chargement: actif && periodeChargee !== periode,
    erreur,
    libellePeriode:
      periode === 'jour' ? `Journée du ${aujourdhuiStr}` : `Mois de ${moisActuelStr}`,
    recharger,
  };
}
