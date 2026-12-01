import { Building2, Calendar, LogOut, Phone, UserRound } from 'lucide-react';

export default function ProfilSection({ caissiere, onLogout }) {
  const initiale = (caissiere.nom || caissiere.email || 'C').trim().charAt(0).toUpperCase();
  const infos = [
    { Icon: Building2, label: "Poste d'affectation", valeur: caissiere.poste || caissiere.company || '—' },
    { Icon: Phone, label: 'Téléphone', valeur: caissiere.telephone || '—' },
    {
      Icon: Calendar,
      label: 'Date de prise de service',
      valeur: caissiere.datePriseService || caissiere.dateEmbauche || '—',
    },
  ];

  return (
    <main className="flex-1 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-8 flex flex-col items-center text-center shadow-xl">
        <div className="w-16 h-16 rounded-full bg-blue-600/20 border-2 border-blue-500/50 flex items-center justify-center text-2xl font-bold text-blue-400 mb-4">
          {initiale}
        </div>

        <h2 className="text-lg font-bold text-white">{caissiere.nom}</h2>
        <p className="text-xs text-slate-400 mt-1">
          {caissiere.role || 'Opératrice de Caisse'}
          {caissiere.matricule ? ` • Matricule : ${caissiere.matricule}` : ''}
        </p>

        <span className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-medium bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          {caissiere.statut || (caissiere.isActive === false ? 'Compte inactif' : 'Compte Actif')}
        </span>

        <div className="w-full mt-6 bg-slate-950 border border-slate-800 rounded-xl divide-y divide-slate-800 text-xs">
          {infos.map(({ Icon, label, valeur }) => (
            <div key={label} className="flex items-center justify-between px-4 py-3.5 gap-3">
              <span className="flex items-center gap-2.5 text-slate-400">
                <Icon className="w-4 h-4 text-blue-400 shrink-0" />
                {label}
              </span>
              <strong className="font-semibold text-white text-right break-all">
                {valeur}
              </strong>
            </div>
          ))}
          {caissiere.email && (
            <div className="flex items-center justify-between px-4 py-3.5 gap-3">
              <span className="flex items-center gap-2.5 text-slate-400">
                <UserRound className="w-4 h-4 text-blue-400 shrink-0" />
                Email
              </span>
              <strong className="font-semibold text-white text-right break-all">
                {caissiere.email}
              </strong>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="mt-6 w-full py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Fermer la Caisse et Se Déconnecter
        </button>
      </div>
    </main>
  );
}
