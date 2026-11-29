export default function EnrolementEnCours({ enrolement, onAnnuler }) {
  if (!enrolement) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3"
    >
      <div className="text-xs text-amber-200 space-y-1">
        <p className="font-bold text-amber-300">
          ⏳ En attente du capteur biométrique pour {enrolement.nom}
        </p>
        <p>
          Posez le doigt sur le lecteur. Sans réponse du serveur local dans les
          15 secondes, l’enrôlement sera marqué « échec ». Le bénéficiaire ne
          sera marqué « validé » qu’après confirmation du capteur.
        </p>
      </div>
      <button
        onClick={onAnnuler}
        className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-amber-500/30 text-amber-300 text-xs font-semibold cursor-pointer"
      >
        Annuler l’attente
      </button>
    </div>
  );
}
