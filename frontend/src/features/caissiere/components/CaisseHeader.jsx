import { BarChart3, Briefcase, LogOut, User } from 'lucide-react';

const ONGLETS = [
  { id: 'commande', label: 'Commande', Icon: Briefcase },
  { id: 'rapport', label: 'Rapport', Icon: BarChart3 },
  { id: 'profil', label: 'Profil', Icon: User },
];

export default function CaisseHeader({ caissiere, sectionActive, onChangeSection, onLogout }) {
  return (
    <header className="bg-slate-900 border-b border-slate-800 px-6 py-3.5 flex flex-wrap justify-between items-center gap-4">
      <div className="flex items-center gap-3">
        <p className="text-lg font-bold text-emerald-500">SmartCaisse</p>
      </div>

      <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-xl border border-slate-800">
        {ONGLETS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onChangeSection(id)}
            className={`flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              sectionActive === id
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="flex items-center gap-2 bg-red-600 hover:bg-red-500 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-white"
      >
        <LogOut className="w-3.5 h-3.5" />
        Déconnexion
      </button>
    </header>
  );
}
