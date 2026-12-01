import { X } from 'lucide-react';

export default function FormulaireModal({ children, onFermer, elargi = false }) {
  return (
    <div
      className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onFermer();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Formulaire d'administration"
        className={`relative w-full ${elargi ? 'max-w-5xl' : 'max-w-3xl'} max-h-[90vh] overflow-y-auto`}
      >
        <button
          type="button"
          onClick={onFermer}
          aria-label="Fermer le formulaire"
          className="absolute right-4 top-4 p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
        {children}
      </div>
    </div>
  );
}
