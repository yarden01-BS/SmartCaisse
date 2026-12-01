import {
  Fingerprint,
  ShieldCheck,
  User,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";

const LIENS_COMPTES = [
  {
    id: "comptes-liste",
    label: "Comptes utilisateurs",
    Icon: Users,
    actif: ["comptes-liste", "comptes-modifier"],
  },
  {
    id: "comptes-creer",
    label: "Création de compte",
    Icon: UserPlus,
    actif: ["comptes-creer"],
  },
];

const LIENS_CAISSIERS = [
  {
    id: "caissiers-liste",
    label: "Gestion caissière",
    Icon: UserCheck,
    actif: ["caissiers-liste", "caissiers-modifier"],
  },
];

const LIENS_BENEFICIAIRES = [
  {
    id: "beneficiaires-liste",
    label: "Gestion des bénéficiaires",
    Icon: Users,
    actif: ["beneficiaires-liste", "beneficiaires-modifier"],
  },
  {
    id: "beneficiaires-en-attente",
    label: "Bénéficiaires en attente",
    Icon: Fingerprint,
    actif: ["beneficiaires-en-attente"],
  },
];

function GroupeLiens({
  titre,
  liens,
  sousPage,
  onChangeSousPage,
  avecBordure,
}) {
  return (
    <div
      className={`space-y-2 ${avecBordure ? "pt-4 border-t border-slate-800" : ""}`}
    >
      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block px-3">
        {titre}
      </span>
      {liens.map(({ id, label, Icon, actif }) => (
        <button
          key={id}
          onClick={() => onChangeSousPage(id)}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold cursor-pointer transition-colors ${
            actif.includes(sousPage)
              ? "bg-emerald-600 text-white"
              : "text-slate-300 hover:bg-slate-800"
          }`}
        >
          <Icon className="w-4 h-4 shrink-0" />
          <span className="text-left leading-tight">{label}</span>
        </button>
      ))}
    </div>
  );
}

export default function AdminSidebar({ sousPage, onChangeSousPage }) {
  return (
    <aside className="w-full md:w-72 bg-slate-900 border-r border-slate-800 p-6 space-y-6">
      <GroupeLiens
        titre="Gestion des Comptes"
        liens={LIENS_COMPTES}
        sousPage={sousPage}
        onChangeSousPage={onChangeSousPage}
      />
      <GroupeLiens
        titre="Gestion caissière"
        liens={LIENS_CAISSIERS}
        sousPage={sousPage}
        onChangeSousPage={onChangeSousPage}
        avecBordure
      />
      <GroupeLiens
        titre="Gestion des bénéficiaires"
        liens={LIENS_BENEFICIAIRES}
        sousPage={sousPage}
        onChangeSousPage={onChangeSousPage}
        avecBordure
      />
      <GroupeLiens
        titre="Profil"
        liens={[
          {
            id: "profil",
            label: "Mon profil",
            Icon: User,
            actif: ["profil", "profil-modifier"],
          },
          {
            id: "securite",
            label: "Sécurité",
            Icon: ShieldCheck,
            actif: ["securite"],
          },
        ]}
        sousPage={sousPage}
        onChangeSousPage={onChangeSousPage}
        avecBordure
      />
    </aside>
  );
}
