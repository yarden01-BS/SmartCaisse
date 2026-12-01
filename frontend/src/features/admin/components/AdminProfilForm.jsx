import { useState } from 'react';

const CHAMP =
  'w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-blue-500';
const LIBELLE = 'block text-[11px] text-slate-400 mb-1';

export default function AdminProfilForm({ compte, onSoumettre, onAnnuler }) {
  const [form, setForm] = useState({
    prenom: compte?.prenom ?? '',
    nom: compte?.nom?.split(' ').slice(1).join(' ') ?? '',
    matricule: compte?.matricule ?? '',
    profession: compte?.profession ?? '',
    email: compte?.email ?? '',
  });

  const maj = (champ) => (e) => setForm({ ...form, [champ]: e.target.value });

  const handleSubmit = (e) => {
    e.preventDefault();
    onSoumettre({
      ...compte,
      nom: `${form.prenom} ${form.nom}`.trim(),
      email: form.email,
      matricule: form.matricule,
      profession: form.profession,
      statut: compte?.statut ?? 'actif',
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full bg-slate-900 border border-slate-800 rounded-3xl p-5 shadow-xl"
    >
      <div className="pr-8 mb-4">
        <h2 className="text-lg font-bold">Modifier mon profil</h2>
        <p className="text-[11px] text-slate-400">
          Mettez à jour vos informations personnelles.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
        <div>
          <label className={LIBELLE}>Prénom</label>
          <input
            type="text"
            value={form.prenom}
            onChange={maj('prenom')}
            className={CHAMP}
          />
        </div>
        <div>
          <label className={LIBELLE}>Nom</label>
          <input
            type="text"
            value={form.nom}
            onChange={maj('nom')}
            className={CHAMP}
          />
        </div>
        <div>
          <label className={LIBELLE}>Matricule</label>
          <input
            type="text"
            value={form.matricule}
            onChange={maj('matricule')}
            className={CHAMP}
          />
        </div>
        <div>
          <label className={LIBELLE}>Profession</label>
          <input
            type="text"
            value={form.profession}
            onChange={maj('profession')}
            className={CHAMP}
          />
        </div>
        <div>
          <label className={LIBELLE}>Adresse e-mail</label>
          <input
            type="email"
            value={form.email}
            onChange={maj('email')}
            className={CHAMP}
          />
        </div>
        <div>
          <label className={LIBELLE}>Rôle</label>
          <input
            type="text"
            value={compte?.role === 'Administrateur' ? 'Administrateur' : 'Caissière'}
            readOnly
            className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-slate-400 text-sm cursor-not-allowed"
          />
        </div>
      </div>

      <div className="flex gap-2 pt-4">
        <button
          type="button"
          onClick={onAnnuler}
          className="px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 font-semibold text-sm cursor-pointer text-white"
        >
          Annuler
        </button>
        <button
          type="submit"
          className="flex-1 py-2.5 rounded-lg font-bold text-sm cursor-pointer text-white bg-blue-600 hover:bg-blue-500"
        >
          Valider
        </button>
      </div>
    </form>
  );
}
