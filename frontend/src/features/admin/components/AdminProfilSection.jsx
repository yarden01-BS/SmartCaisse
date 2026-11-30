import { AtSign, BadgeCheck, Briefcase, IdCard, LogOut, ShieldCheck, UserRound } from 'lucide-react';

export default function AdminProfilSection({ adminUser, onLogout, onModifier }) {
  const infos = [
    { Icon: UserRound, label: 'Prénom', valeur: adminUser.prenom || '—' },
    { Icon: UserRound, label: 'Nom', valeur: adminUser.nom || '—' },
    { Icon: IdCard, label: 'Matricule', valeur: adminUser.matricule || '—' },
    { Icon: Briefcase, label: 'Profession', valeur: adminUser.profession || '—' },
    { Icon: AtSign, label: 'Email', valeur: adminUser.email },
    { Icon: ShieldCheck, label: 'Rôle', valeur: adminUser.role, readonly: true },
  ];

  return (
    <main className="flex-1 p-6 flex items-center justify-center">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-800 rounded-3xl p-8 flex flex-col items-center text-center shadow-xl">
        <div className="w-24 h-24 rounded-full bg-blue-600/20 border-2 border-blue-500 flex items-center justify-center text-blue-400 text-3xl font-bold mb-4">
          {adminUser.nom?.charAt(0)?.toUpperCase() || 'A'}
        </div>

        <h2 className="text-2xl font-bold mb-1">{adminUser.nom}</h2>
        <p className="text-sm text-slate-400 mb-4">Compte administrateur SmartCaisse</p>

        <div className="w-full space-y-3 text-left bg-slate-950 border border-slate-800 rounded-2xl p-5 mb-6 text-sm">
          {infos.map(({ Icon, label, valeur, readonly }, i) => (
            <div
              key={label}
              className={`flex justify-between items-center gap-4 ${
                i < infos.length - 1 ? 'pb-3 border-b border-slate-900' : ''
              }`}
            >
              <span className="text-slate-400 flex items-center gap-2">
                <Icon className="w-4 h-4 text-blue-400" /> {label}
              </span>
              <span className="font-semibold text-white break-all flex items-center gap-2">
                {valeur}
                {readonly && <BadgeCheck className="w-4 h-4 text-slate-500" />}
              </span>
            </div>
          ))}
        </div>

        <div className="flex w-full gap-3">
          <button
            onClick={onModifier}
            className="flex-1 bg-blue-600 hover:bg-blue-500 text-white font-bold px-6 py-3 rounded-xl transition-colors cursor-pointer"
          >
            Modifier mon profil
          </button>
          <button
            onClick={onLogout}
            className="flex-1 bg-red-600 hover:bg-red-500 text-white font-bold px-6 py-3 rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            Déconnexion
          </button>
        </div>
      </div>
    </main>
  );
}
