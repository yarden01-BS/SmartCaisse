import { Fingerprint } from 'lucide-react';

export default function EmpreinteVerification({
  client,
  isScanning,
  empreinteValidee,
  feedback,
  feedbackErreur,
  onVerifier,
  onAnnuler,
}) {
  const classeFeedback = feedbackErreur
    ? 'bg-red-500/10 border border-red-500/30 text-red-300'
    : empreinteValidee
      ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
      : 'bg-slate-900 border border-slate-800 text-slate-400';

  return (
    <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
      <span className="text-xs font-semibold text-slate-300 flex items-center gap-2">
        <Fingerprint className="w-4 h-4 text-emerald-400" />
        Authentification par Empreinte Digitale
      </span>

      {client && (
        <span className="text-xs text-emerald-400 block font-medium">
          Bénéficiaire : {client.nom}
        </span>
      )}

      <button
        type="button"
        disabled={isScanning || !client}
        onClick={onVerifier}
        className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 py-2.5 px-4 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:cursor-not-allowed text-white"
      >
        {isScanning ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-emerald-300 border-t-transparent" />
        ) : (
          <Fingerprint className="w-4 h-4" />
        )}
        {isScanning
          ? 'En attente du capteur biométrique...'
          : 'Scanner l’empreinte digitale'}
      </button>

      {isScanning && (
        <div
          role="status"
          aria-live="polite"
          className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-[11px] text-amber-200 space-y-1"
        >
          <p className="font-bold text-amber-300">
            ⏳ Validation en attente du serveur biométrique local
          </p>
          <p>
            Posez le doigt sur le lecteur. Aucune commande ne sera validée avant
            la réponse explicite du capteur.
          </p>
          <button
            type="button"
            onClick={onAnnuler}
            className="text-amber-300 underline hover:text-amber-200 cursor-pointer"
          >
            Annuler l’attente
          </button>
        </div>
      )}

      <div role="status" aria-live="polite" className={`p-2.5 rounded-xl text-xs font-medium text-center ${classeFeedback}`}>
        {feedback ||
          (client
            ? 'En attente de la vérification biométrique du client'
            : 'Sélectionnez d’abord un travailleur ci-dessus')}
      </div>
    </div>
  );
}
