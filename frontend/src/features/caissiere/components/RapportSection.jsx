import { FileSpreadsheet, Mail, PieChart, Printer } from 'lucide-react';
import {
  imprimerTableauTable,
  telechargerTableauExcel,
} from '../utils';
import EmailModal from './EmailModal';
import RapportChart from './RapportChart';
import RapportTable from './RapportTable';

export default function RapportSection({
  rapport,
  showEmail,
  onOuvrirEmail,
  onFermerEmail,
}) {
  const { periode, lignes, totaux, libellePeriode, chargement, erreur, setPeriode } = rapport;

  return (
    <main className="flex-1 p-6 max-w-7xl mx-auto w-full space-y-6">
      <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 flex flex-wrap justify-between items-center gap-4">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <PieChart className="w-5 h-5 text-blue-400" />
            État Financier & Consommation
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Période active : {libellePeriode}
          </p>
          {chargement && <p className="text-xs text-slate-400 mt-1">Chargement du rapport...</p>}
          {erreur && <p className="text-xs text-red-400 mt-1">{erreur}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'jour', label: 'Jour' },
            { id: 'mois', label: 'Mois' },
          ].map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setPeriode(id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                periode === id
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-950 text-slate-400 border border-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => imprimerTableauTable(lignes, totaux, periode)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            PDF Tableau
          </button>
          <button
            type="button"
            onClick={() => telechargerTableauExcel(lignes, totaux, periode)}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white flex items-center gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Excel (CSV)
          </button>
          <button
            type="button"
            onClick={onOuvrirEmail}
            className="px-3.5 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-500 text-white flex items-center gap-1.5 cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            Envoyer E-mail
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: 'Total Consommé', valeur: totaux.ventes, classe: 'text-white' },
          { label: 'Part Clients', valeur: totaux.client, classe: 'text-amber-400' },
          { label: 'Subvention SIAT', valeur: totaux.siat, classe: 'text-sky-400' },
        ].map(({ label, valeur, classe }) => (
          <div key={label} className="bg-slate-900 border border-slate-800 rounded-2xl p-4">
            <span className="text-xs text-slate-400">{label}</span>
            <div className={`text-xl font-bold font-mono mt-1 ${classe}`}>
              {(valeur || 0).toLocaleString()} FCFA
            </div>
          </div>
        ))}
      </div>

      <RapportTable lignes={lignes} totaux={totaux} />
      <RapportChart lignes={lignes} />

      {showEmail && (
        <EmailModal
          objetParDefaut={`État Financier SmartCaisse SIAT — ${libellePeriode}`}
          nbTravailleurs={lignes.length}
          totaux={totaux}
          onClose={onFermerEmail}
        />
      )}
    </main>
  );
}
