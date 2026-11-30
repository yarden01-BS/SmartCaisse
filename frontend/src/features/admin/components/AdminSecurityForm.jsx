import { useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import { changerMotDePasse } from '../api';

function strength(password) {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

export default function AdminSecurityForm({ onAnnuler }) {
  const [form, setForm] = useState({
    current: '',
    next: '',
    confirm: '',
  });
  const [show, setShow] = useState({ current: false, next: false, confirm: false });
  const [errors, setErrors] = useState({});
  const [touched, setTouched] = useState({});
  const [chargement, setChargement] = useState(false);
  const [succes, setSucces] = useState('');

  const valider = (values) => {
    const e = {};
    if (!values.current) e.current = 'Mot de passe actuel requis';
    if (!values.next || values.next.length < 8 || !/[A-Za-z]/.test(values.next) || !/\d/.test(values.next)) {
      e.next = 'Au moins 8 caractères, lettres et chiffres';
    }
    if (values.next && values.next === values.current) e.next = 'Doit être différent de l’actuel';
    if (values.confirm !== values.next) e.confirm = 'La confirmation ne correspond pas';
    return e;
  };

  const validateField = (champ) => {
    const e = valider(form);
    setErrors((prev) => ({ ...prev, [champ]: e[champ] }));
  };

  const isValid = Object.keys(valider(form)).length === 0;

  const maj = (champ) => (e) => {
    const v = e.target.value;
    setForm((f) => ({ ...f, [champ]: v }));
    if (touched[champ]) {
      const e2 = valider({ ...form, [champ]: v });
      setErrors((prev) => ({ ...prev, [champ]: e2[champ] }));
    }
  };

  const blur = (champ) => () => {
    setTouched((t) => ({ ...t, [champ]: true }));
    validateField(champ);
  };

  const submit = async (e) => {
    e.preventDefault();
    const e2 = valider(form);
    setErrors(e2);
    setTouched({ current: true, next: true, confirm: true });
    if (Object.keys(e2).length) return;
    setChargement(true);
    try {
      await changerMotDePasse({
        currentPassword: form.current,
        newPassword: form.next,
        confirmPassword: form.confirm,
      });
      setSucces('Mot de passe modifié avec succès.');
      setForm({ current: '', next: '', confirm: '' });
      setErrors({});
      setTouched({});
    } catch (err) {
      const msg = err?.message || 'Erreur réseau';
      if (msg.toLowerCase().includes('current')) setErrors({ current: 'Mot de passe actuel incorrect' });
      else setErrors({ current: msg });
    } finally {
      setChargement(false);
    }
  };

  const score = strength(form.next);
  const scoreLabel = ['Faible', 'Faible', 'Moyen', 'Bon', 'Excellent'][score];
  const scoreColor = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-blue-500', 'bg-emerald-500'][score];

  const champ = (key, label, autoComplete) => (
    <div>
      <label className="block text-slate-400 mb-1" htmlFor={key}>{label}</label>
      <div className="relative">
        <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
        <input
          id={key}
          type={show[key] ? 'text' : 'password'}
          value={form[key]}
          onChange={maj(key)}
          onBlur={blur(key)}
          autoComplete={autoComplete}
          aria-invalid={Boolean(errors[key])}
          aria-describedby={errors[key] ? `${key}-error` : undefined}
          className={`w-full bg-slate-950 border rounded-xl pl-10 pr-10 py-3 text-white focus:outline-none text-sm ${
            errors[key] ? 'border-red-500' : 'border-slate-800 focus:border-blue-500'
          }`}
        />
        <button
          type="button"
          onClick={() => setShow((s) => ({ ...s, [key]: !s[key] }))}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400"
          aria-label={show[key] ? 'Masquer' : 'Afficher'}
        >
          {show[key] ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      {errors[key] && (
        <p id={`${key}-error`} className="mt-1 text-xs text-red-400">{errors[key]}</p>
      )}
    </div>
  );

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 shadow-xl">
      <h2 className="text-xl font-bold mb-1">Sécurité</h2>
      <p className="text-xs text-slate-400 mb-6">Changez votre mot de passe.</p>

      {succes && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs">
          {succes}
        </div>
      )}

      <form onSubmit={submit} className="space-y-4 text-xs">
        {champ('current', 'Mot de passe actuel', 'current-password')}
        {champ('next', 'Nouveau mot de passe', 'new-password')}
        {form.next && (
          <div className="space-y-1">
            <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
              <div className={`h-full ${scoreColor}`} style={{ width: `${(score / 4) * 100}%` }} />
            </div>
            <p className="text-[11px] text-slate-500">Force : {scoreLabel}</p>
          </div>
        )}
        {champ('confirm', 'Confirmer le nouveau mot de passe', 'new-password')}

        <div className="flex gap-3 pt-2">
          {onAnnuler && (
            <button
              type="button"
              onClick={onAnnuler}
              className="px-6 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 font-semibold text-sm cursor-pointer text-white"
            >
              Annuler
            </button>
          )}
          <button
            type="submit"
            disabled={!isValid || chargement}
            className={`flex-1 py-3.5 px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors text-white ${
              !isValid || chargement ? 'bg-slate-700 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-500 cursor-pointer'
            }`}
          >
            {chargement ? 'Enregistrement…' : 'Changer le mot de passe'}
          </button>
        </div>
      </form>
    </div>
  );
}
