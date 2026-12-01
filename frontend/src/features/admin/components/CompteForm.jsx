import { useEffect, useState } from 'react';
import { getBeneficiairesNonLies, getCaissiersNonLies } from '../api';
import Select from '../../../components/Select';

export default function CompteForm({ compte, onSoumettre, onAnnuler }) {
  const estModification = Boolean(compte);

  const [profilsBeneficiaires, setProfilsBeneficiaires] = useState([]);
  const [profilsCaissiers, setProfilsCaissiers] = useState([]);
  const [chargement, setChargement] = useState(!estModification);

  const [form, setForm] = useState({
    typeProfil: 'beneficiaire',
    profilId: '',
    email: compte?.email ?? '',
    statut: compte?.statut ?? 'actif',
    motDePasse: '',
  });

  useEffect(() => {
    if (estModification) return;
    let actif = true;
    Promise.all([getBeneficiairesNonLies(), getCaissiersNonLies()])
      .then(([beneficiaires, caissiers]) => {
        if (!actif) return;
        setProfilsBeneficiaires(beneficiaires ?? []);
        setProfilsCaissiers(caissiers ?? []);
      })
      .finally(() => actif && setChargement(false));
    return () => {
      actif = false;
    };
  }, [estModification]);

  const profils =
    form.typeProfil === 'beneficiaire' ? profilsBeneficiaires : profilsCaissiers;

  const maj = (champ) => (e) => setForm({ ...form, [champ]: e.target.value });

  const handleSubmit = (e) => {
    e.preventDefault();
    if (estModification) {
      onSoumettre({
        ...compte,
        email: form.email,
        statut: form.statut,
        motDePasse: form.motDePasse,
      });
      return;
    }
    onSoumettre({
      profileType: form.typeProfil,
      profileId: Number(form.profilId),
      email: form.email,
      motDePasse: form.motDePasse,
      statut: form.statut,
    });
  };

  const libelle = estModification
    ? 'block text-slate-400 mb-1'
    : 'block text-[11px] text-slate-400 mb-1';
  const champ = estModification
    ? 'w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500 text-sm'
    : 'w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white focus:outline-none focus:border-emerald-500 text-sm';

  return (
    <div
      className={
        estModification
          ? 'max-w-lg mx-auto bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-xl'
          : 'max-w-4xl mx-auto bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl'
      }
    >
      <div className={estModification ? '' : 'pr-8 mb-4'}>
        <h2 className={estModification ? 'text-xl font-bold mb-1' : 'text-lg font-bold'}>
          {estModification ? 'Modifier le Compte' : "Création d'un Compte"}
        </h2>
        <p
          className={
            estModification
              ? 'text-xs text-slate-400 mb-6'
              : 'text-[11px] text-slate-400'
          }
        >
          {estModification
            ? `Modifiez les informations de ${compte.nom}`
            : 'Sélectionnez un profil existant puis renseignez les accès'}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className={
          estModification
            ? 'space-y-4 text-xs'
            : 'grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3 text-xs'
        }
      >
        {!estModification && (
          <>
            <div>
              <label className={libelle}>Type de profil</label>
              <Select
                value={form.typeProfil}
                onChange={(v) => setForm((f) => ({ ...f, typeProfil: v }))}
                options={[
                  { value: 'beneficiaire', label: 'Bénéficiaire (admin)' },
                  { value: 'cashier', label: 'Caissier' },
                ]}
              />
            </div>

            <div>
              <label className={libelle}>Profil</label>
              <Select
                value={form.profilId}
                onChange={(v) => setForm((f) => ({ ...f, profilId: v }))}
                disabled={chargement}
                placeholder="Sélectionner un profil"
                options={profils.map((profil) => ({
                  value: profil.id,
                  label: `${profil.prenom ?? profil.first_name} ${profil.nom ?? profil.last_name}`,
                }))}
              />
            </div>
          </>
        )}

        <div>
          <label className={libelle}>Adresse e-mail</label>
          <input
            type="email"
            value={form.email}
            onChange={maj('email')}
            className={champ}
          />
        </div>

        {estModification && (
          <div>
            <label className={libelle}>Statut</label>
            <Select
              value={form.statut}
              onChange={(v) => setForm((f) => ({ ...f, statut: v }))}
              options={[
                { value: 'actif', label: 'Actif' },
                { value: 'suspendu', label: 'Suspendu' },
              ]}
            />
          </div>
        )}

        <div>
          <label className={libelle}>
            {estModification ? 'Nouveau mot de passe (optionnel)' : 'Mot de passe'}
          </label>
          <input
            type="password"
            value={form.motDePasse}
            onChange={maj('motDePasse')}
            className={champ}
          />
        </div>

        <div
          className={
            estModification ? 'flex gap-3 pt-4' : 'sm:col-span-2 flex gap-2 pt-2'
          }
        >
          <button
            type="button"
            onClick={onAnnuler}
            className={
              estModification
                ? 'px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 font-semibold text-sm cursor-pointer text-white'
                : 'px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold text-sm cursor-pointer text-white'
            }
          >
            Annuler
          </button>
          <button
            type="submit"
            className={
              estModification
                ? 'flex-1 py-3 rounded-xl font-bold text-sm cursor-pointer text-white bg-emerald-600 hover:bg-emerald-500'
                : 'flex-1 py-2.5 rounded-lg font-bold text-sm cursor-pointer text-white bg-emerald-600 hover:bg-emerald-500'
            }
          >
            {estModification ? 'Valider' : 'Créer le compte'}
          </button>
        </div>
      </form>
    </div>
  );
}
