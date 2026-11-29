import { Fingerprint, LoaderCircle, RotateCcw, X } from 'lucide-react';

const LIBELLES = {
  pret: 'Prêt à capturer',
  enrolling: 'Enrôlement en cours',
  validated: 'Empreinte validée',
  failed: 'Enrôlement échoué',
  cancelled: 'Enrôlement annulé',
};

const COULEURS = {
  pret: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
  enrolling: 'bg-blue-500/10 border-blue-500/30 text-blue-300',
  validated: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300',
  failed: 'bg-red-500/10 border-red-500/30 text-red-300',
  cancelled: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
};

export default function EnrolementModal({
  etat,
  onFermer,
  onAnnuler,
  onReessayer,
  onDemarrer,
}) {
  if (!etat.beneficiaire) return null;

  const libelle = LIBELLES[etat.statut] || 'Enrôlement';
  const couleur = COULEURS[etat.statut] || COULEURS.enrolling;
  const enCours = etat.statut === 'enrolling';
  const estPret = etat.statut === 'pret';

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl max-w-md w-full p-7 shadow-2xl text-center space-y-5">
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/15 text-emerald-400 mx-auto flex items-center justify-center">
          <Fingerprint className="w-9 h-9" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-bold text-white">{libelle}</h3>
          <p className="text-sm text-slate-300">
            {etat.beneficiaire.prenom} {etat.beneficiaire.nom} •{' '}
            {etat.beneficiaire.matricule}
          </p>
        </div>
        <div className={`p-3 rounded-xl border text-xs ${couleur}`}>
          {enCours && <LoaderCircle className="w-3.5 h-3.5 inline mr-1 animate-spin" />}
          {etat.message}
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          {estPret && (
            <button
              type="button"
              onClick={onDemarrer}
              className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
            >
              <Fingerprint className="w-4 h-4 inline mr-1" /> Démarrer la capture
            </button>
          )}
          {enCours && (
            <button
              type="button"
              onClick={onAnnuler}
              className="flex-1 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm cursor-pointer"
            >
              <X className="w-4 h-4 inline mr-1" /> Annuler
            </button>
          )}
          {!enCours && !estPret && (
            <button
              type="button"
              onClick={onReessayer}
              className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 inline mr-1" /> Réessayer
            </button>
          )}
          <button
            type="button"
            onClick={onFermer}
            className="flex-1 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
