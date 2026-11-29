import { ArrowRight, BriefcaseBusiness, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';

const ESPACES = [
  {
    titre: 'Administration',
    description:
      'Gérez les comptes, les bénéficiaires et les enrôlements biométriques.',
    chemin: '/admin',
    Icone: ShieldCheck,
    accent: 'text-emerald-400',
    bordure: 'hover:border-emerald-500/60',
    fond: 'bg-emerald-500/15',
    bouton: 'bg-emerald-600 hover:bg-emerald-500',
  },
  {
    titre: 'Caisse',
    description:
      'Préparez les commandes et validez les paiements par empreinte digitale.',
    chemin: '/caisse',
    Icone: BriefcaseBusiness,
    accent: 'text-blue-400',
    bordure: 'hover:border-blue-500/60',
    fond: 'bg-blue-500/15',
    bouton: 'bg-blue-600 hover:bg-blue-500',
  },
];

export default function AccueilPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col">
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex justify-between items-center">
        <span className="text-lg font-bold text-emerald-400">SmartCaisse</span>
        <span className="text-xs text-slate-400">
          Gestion des subsides des employés
        </span>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center p-6">
        <div className="text-center mb-10">
          <h1 className="text-3xl md:text-4xl font-bold mb-3">
            Bienvenue sur SmartCaisse
          </h1>
          <p className="text-sm text-slate-400">
            Choisissez l&apos;espace dans lequel vous souhaitez travailler.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 w-full max-w-5xl">
          {ESPACES.map(({ titre, description, chemin, Icone, accent, bordure, fond, bouton }) => (
            <Link
              key={chemin}
              to={chemin}
              className={`group bg-slate-900 border border-slate-800 ${bordure} rounded-3xl p-8 shadow-xl transition-colors`}
            >
              <div
                className={`w-16 h-16 rounded-2xl ${fond} ${accent} flex items-center justify-center mb-6`}
              >
                <Icone className="w-8 h-8" />
              </div>
              <h2 className="text-2xl font-bold mb-2">{titre}</h2>
              <p className="text-sm text-slate-400 leading-relaxed mb-6">
                {description}
              </p>
              <span
                className={`inline-flex items-center gap-2 ${bouton} text-white font-semibold text-sm px-5 py-3 rounded-xl transition-colors`}
              >
                Accéder à l&apos;espace
                <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </span>
            </Link>
          ))}
        </div>

        <p className="text-xs text-slate-500 mt-10 text-center">
          Administration à gauche • Caisse à droite
        </p>
      </main>
    </div>
  );
}
