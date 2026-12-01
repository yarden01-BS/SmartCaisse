import { FileText, Printer, Receipt } from 'lucide-react';
import { libelleStatutBiometrique } from '../utils';

export default function HistoriqueBons({
  commandes,
  chargement,
  erreur,
  onOuvrirBon,
  onImprimerBon,
}) {
  return (
    <section className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-col">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
        <Receipt className="w-5 h-5 text-emerald-400" />
        Bons de Commande Récents
      </h2>

      <div className="space-y-3 overflow-y-auto max-h-[600px] pr-1">
        {chargement && (
          <p className="text-center text-slate-500 text-sm py-8">
            Chargement des bons depuis l'API...
          </p>
        )}
        {erreur && (
          <p className="text-center text-red-400 text-xs py-4">{erreur}</p>
        )}
        {!chargement && !erreur && commandes.length === 0 && (
          <p className="text-center text-slate-500 text-sm py-8">
            Aucun bon enregistré pour cette caissière.
          </p>
        )}
        {commandes.map((bon) => (
          <div
            key={bon.id ?? bon.numBon}
            className="bg-slate-950 border border-slate-800 rounded-2xl p-4 flex flex-col gap-2"
          >
            <div className="flex justify-between items-start gap-2">
              <div>
                <span className="text-sm font-bold text-white">
                  Bon N°{bon.numBon} — {bon.client.nom}
                </span>
                <span className="block text-xs text-slate-400">
                  {bon.client.matricule} • {bon.client.service} • {bon.date}
                </span>
              </div>
              <strong className="text-sm font-mono text-emerald-400">
                {bon.prixTotal.toLocaleString()} FCFA
              </strong>
            </div>

            <div className="flex justify-between text-xs text-slate-400 pt-1 border-t border-slate-900">
              <span>SIAT : {bon.partEntreprise.toLocaleString()} FCFA</span>
              <span>Client : {bon.partClient.toLocaleString()} FCFA</span>
            </div>

            {bon.fingerStatus && (
              <span
                className={`self-start px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  bon.fingerStatus === 'validated'
                    ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-400'
                    : 'bg-amber-500/10 border border-amber-500/30 text-amber-300'
                }`}
              >
                {libelleStatutBiometrique(bon.fingerStatus)}
              </span>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOuvrirBon(bon)}
                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-medium text-slate-300 flex items-center gap-1.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                Aperçu
              </button>
              <button
                type="button"
                onClick={() => onImprimerBon(bon)}
                className="px-3 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/30 text-xs font-semibold text-blue-300 flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Imprimer PDF
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
