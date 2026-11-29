import { AlertTriangle, Fingerprint, RotateCcw } from 'lucide-react';
import EnrolementEnCours from './EnrolementEnCours';

const STATUTS = {
  finger_pending: {
    libelle: 'Empreinte non enrôlée',
    classe: 'bg-amber-500/10 border-amber-500/30 text-amber-300',
  },
  enrolling: {
    libelle: 'En attente du capteur',
    classe: 'bg-blue-500/10 border-blue-500/30 text-blue-300',
  },
  failed: {
    libelle: 'Échec biométrique',
    classe: 'bg-red-500/10 border-red-500/30 text-red-300',
  },
  cancelled: {
    libelle: 'Enrôlement annulé',
    classe: 'bg-slate-800 border-slate-700 text-slate-300',
  },
};

function badgeStatut(statut) {
  return STATUTS[statut] || STATUTS.finger_pending;
}

export default function BeneficiairesEnAttenteSection({
  beneficiaires,
  onEnrouler,
  onAnnulerEnrolement,
  enrolement = null,
  chargement = false,
}) {
  return (
    <div className="max-w-6xl mx-auto space-y-5">
      <div>
        <h2 className="text-xl font-bold">
          Bénéficiaires en attente d’enrôlement
        </h2>
        <p className="text-xs text-slate-400 mt-1">
          Ces bénéficiaires ne sont pas encore valides : ils n’apparaissent ni
          dans la liste principale ni chez le caissier. Demandez l’enrôlement
          ici, sans ressaisir leurs informations.
        </p>
      </div>

      <EnrolementEnCours
        enrolement={enrolement}
        onAnnuler={onAnnulerEnrolement}
      />

      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
        <div className="flex items-center justify-between gap-3 mb-4">
          <p className="text-sm font-semibold text-slate-200">
            {beneficiaires.length} en attente
          </p>
          <p className="text-[11px] text-slate-500">
            Délai de capture : 15 secondes, puis passage en échec.
          </p>
        </div>

        <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
          {chargement ? (
            <p className="text-center text-slate-500 text-sm py-12">
              Chargement des bénéficiaires en attente...
            </p>
          ) : beneficiaires.length === 0 ? (
            <div className="text-center py-12 space-y-3">
              <AlertTriangle className="w-8 h-8 mx-auto text-emerald-400" />
              <p className="text-slate-500 text-sm">
                Aucun bénéficiaire en attente d’enrôlement.
              </p>
            </div>
          ) : (
            beneficiaires.map((beneficiaire) => {
              const statut = badgeStatut(beneficiaire.fingerStatus);
              const enCours =
                beneficiaire.fingerStatus === 'enrolling' ||
                (enrolement?.id === beneficiaire.id && Boolean(enrolement));

              return (
                <div
                  key={beneficiaire.id}
                  className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm text-white">
                        {beneficiaire.prenom} {beneficiaire.nom}
                      </strong>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-slate-900 border border-slate-700 text-slate-300">
                        {beneficiaire.matricule}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${statut.classe}`}
                      >
                        {statut.libelle}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">
                      Service : {beneficiaire.profession || '—'}
                    </p>
                  </div>

                  <button
                    onClick={() => onEnrouler(beneficiaire)}
                    disabled={enCours}
                    className="flex items-center gap-2 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-400 disabled:cursor-not-allowed text-white px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {beneficiaire.fingerStatus === 'finger_pending' ? (
                      <Fingerprint className="w-4 h-4" />
                    ) : (
                      <RotateCcw className="w-4 h-4" />
                    )}
                    {enCours
                      ? 'Enrôlement en cours…'
                      : beneficiaire.fingerStatus === 'finger_pending'
                        ? 'Enrôler l’empreinte'
                        : 'Réessayer l’enrôlement'}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
