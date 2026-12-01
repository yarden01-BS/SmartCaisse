import { CheckCircle2, Receipt } from 'lucide-react';
import ClientSelect from './ClientSelect';
import EmpreinteVerification from './EmpreinteVerification';
import HistoriqueBons from './HistoriqueBons';

export default function CommandeSection({
  personnel,
  commandes,
  chargement,
  erreur,
  erreurPersonnel,
  saisie,
  onAnnulerAttente,
  onOuvrirBon,
  onImprimerBon,
}) {
  const handleSubmit = (event) => {
    event.preventDefault();
    saisie.validerCommande();
  };

  return (
    <main className="flex-1 p-6 grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-7xl mx-auto w-full">
      <section className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col justify-between">
        <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
          <Receipt className="w-5 h-5 text-blue-400" />
          Saisie d'une Commande
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4 flex-1 flex flex-col">
          <div onClick={(e) => e.stopPropagation()}>
            <ClientSelect
              personnel={personnel}
              value={saisie.client}
              onChange={saisie.changerClient}
              chargement={chargement}
              erreur={erreurPersonnel}
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">
              Montant Total de la commande (FCFA)
            </label>
            <input
              type="number"
              min="1"
              placeholder="Ex: 2500"
              value={saisie.montantInput}
              onChange={(e) => saisie.setMontantInput(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-3 text-white text-lg font-bold focus:outline-none focus:border-blue-500"
            />
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-2 text-xs">
            <span className="font-semibold text-slate-300 block mb-1">
              Répartition automatique (Plafond SIAT : 1 000 FCFA)
            </span>
            <div className="flex justify-between">
              <span className="text-slate-400">Part Entreprise (SIAT) :</span>
              <strong className="text-sky-400 font-mono">
                {saisie.partEntreprise.toLocaleString()} FCFA
              </strong>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Part à payer par le Client :</span>
              <strong className="text-amber-400 font-mono">
                {saisie.partClient.toLocaleString()} FCFA
              </strong>
            </div>
          </div>

          <EmpreinteVerification
            client={saisie.client}
            isScanning={saisie.isScanning}
            empreinteValidee={saisie.empreinteValidee}
            feedback={saisie.feedback}
            feedbackErreur={saisie.feedbackErreur}
            onVerifier={saisie.verifierEmpreinte}
            onAnnuler={() => saisie.annulerAttente(onAnnulerAttente)}
          />

          <button
            type="submit"
            disabled={!saisie.empreinteValidee || !saisie.bonValide || saisie.isScanning}
            className="mt-auto w-full py-3.5 px-4 rounded-xl font-bold flex items-center justify-center gap-2 transition-all bg-blue-600 hover:bg-blue-500 text-white disabled:bg-slate-800 disabled:text-slate-500 cursor-pointer disabled:cursor-not-allowed"
          >
            <CheckCircle2 className="w-4 h-4" />
            Valider la Commande
          </button>

          {saisie.statusMessage && (
            <div
              role="status"
              className={`p-3 rounded-xl text-xs ${
                saisie.statusErreur
                  ? 'bg-red-500/10 border border-red-500/30 text-red-300'
                  : 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-300'
              }`}
            >
              {saisie.statusMessage}
            </div>
          )}
        </form>
      </section>

      <HistoriqueBons
        commandes={commandes}
        chargement={chargement}
        erreur={erreur}
        onOuvrirBon={onOuvrirBon}
        onImprimerBon={onImprimerBon}
      />
    </main>
  );
}
