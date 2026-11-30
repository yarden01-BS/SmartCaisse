import { Building2, Edit3, Link2, Trash2, UserCheck, UserPlus, UserX } from 'lucide-react';

export default function CaissiersListSection({
  caissiers,
  onAjouter,
  onModifier,
  onSupprimer,
  chargement = false,
}) {
  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-wrap justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-bold mb-1">Gestion des caissiers</h2>
          <p className="text-xs text-slate-400">
            {caissiers.length} caissier{caissiers.length > 1 ? 's' : ''} enregistré
            {caissiers.length > 1 ? 's' : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={onAjouter}
          className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 text-white font-bold px-5 py-3 rounded-xl transition-colors cursor-pointer text-sm"
        >
          <UserPlus className="w-4 h-4" />
          Nouveau caissier
        </button>
      </div>

      {chargement ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center text-slate-500 text-sm">
          Chargement des caissiers depuis l'API...
        </div>
      ) : caissiers.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-3xl p-12 text-center text-slate-500 text-sm">
          Aucun caissier enregistré. Utilisez « Nouveau caissier » pour en ajouter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {caissiers.map((caissier) => (
            <div
              key={caissier.id}
              className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between gap-4 shadow-lg"
            >
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-2xl bg-blue-500/15 text-blue-400 flex items-center justify-center shrink-0">
                  <UserCheck className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-white">
                    {caissier.prenom} {caissier.nom}
                  </h3>
                  <span className="text-xs text-slate-400">Caissier</span>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-950 px-3 py-2 rounded-xl border border-slate-800/60">
                <Building2 className="w-3.5 h-3.5 text-slate-500" />
                <span>{caissier.societe || '—'}</span>
              </div>

              <div className="flex justify-between items-center pt-2 border-t border-slate-800/80">
                <span
                  className={`px-3 py-1 rounded-full text-xs font-semibold flex items-center gap-1 ${
                    caissier.hasAccount
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : 'bg-slate-500/10 text-slate-400 border border-slate-500/30'
                  }`}
                >
                  {caissier.hasAccount ? (
                    <Link2 className="w-3 h-3" />
                  ) : (
                    <UserX className="w-3 h-3" />
                  )}
                  {caissier.hasAccount ? 'Compte lié' : 'Sans compte'}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onModifier(caissier)}
                    className="p-2 rounded-xl bg-blue-500/10 hover:bg-blue-600 text-blue-400 hover:text-white transition-colors cursor-pointer"
                    title="Modifier ce caissier"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {!caissier.hasAccount && (
                    <button
                      onClick={() => onSupprimer(caissier)}
                      className="p-2 rounded-xl bg-red-500/10 hover:bg-red-600 text-red-400 hover:text-white transition-colors cursor-pointer"
                      title="Supprimer ce caissier"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
