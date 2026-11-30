import { useState } from 'react';

export default function AdminProfilForm({ compte, onSoumettre, onAnnuler }) {
  const [form, setForm] = useState({
    prenom: compte?.prenom ?? '',
    nom: compte?.nom?.split(' ').slice(1).join(' ') ?? '',
    matricule: compte?.matricule ?? '',
    profession: compte?.profession ?? '',
    email: compte?.email ?? '',
    motDePasse: '',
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
      motDePasse: form.motDePasse,
    });
  };

  return (
    <div className="max-w-lg mx-auto bg-slate-900 border border-slate-800 rounded-3xl p-8 shadow-xl">
      <h2 className="text-xl font-bold mb-1">Modifier mon profil</h2>
      <p className="text-xs text-slate-400 mb-6">
        Mettez à jour vos informations personnelles.
      </p>

      <form onSubmit={handleSubmit} className="space-y-4 text-xs">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-slate-400 mb-1">Prénom</label>
            <input
              type="text"
              value={form.prenom}
              onChange={maj('prenom')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 text-sm"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Nom</label>
            <input
              type="text"
              value={form.nom}
              onChange={maj('nom')}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Matricule</label>
          <input
            type="text"
            value={form.matricule}
            onChange={maj('matricule')}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 text-sm"
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Profession</label>
          <input
            type="text"
            value={form.profession}
            onChange={maj('profession')}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 text-sm"
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Adresse e-mail</label>
          <input
            type="email"
            value={form.email}
            onChange={maj('email')}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 text-sm"
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Rôle</label>
          <input
            type="text"
            value={compte?.role === 'Administrateur' ? 'Administrateur' : 'Caissière'}
            readOnly
            className="w-full bg-slate-900 border border-slate-800 rounded-xl px-4 py-3 text-slate-400 text-sm cursor-not-allowed"
          />
        </div>

        <div>
          <label className="block text-slate-400 mb-1">Nouveau mot de passe (optionnel)</label>
          <input
            type="password"
            value={form.motDePasse}
            onChange={maj('motDePasse')}
            className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-blue-500 text-sm"
          />
        </div>

        <div className="flex gap-3 pt-4">
          <button
            type="button"
            onClick={onAnnuler}
            className="px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 font-semibold text-sm cursor-pointer text-white"
          >
            Annuler
          </button>
          <button
            type="submit"
            className="flex-1 py-3 rounded-xl font-bold text-sm cursor-pointer text-white bg-blue-600 hover:bg-blue-500"
          >
            Valider
          </button>
        </div>
      </form>
    </div>
  );
}
