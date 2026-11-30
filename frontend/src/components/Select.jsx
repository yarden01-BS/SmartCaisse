import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export default function Select({
  value,
  onChange,
  options = [],
  placeholder = 'Sélectionner…',
  disabled = false,
  error = false,
  searchable,
  clearable = false,
  groups = null,
}) {
  const id = useId();
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlight, setHighlight] = useState(0);
  const [placement, setPlacement] = useState('bottom');
  const [coords, setCoords] = useState({ left: 0, top: 0, width: 0 });

  const flatOptions = useMemo(() => {
    if (groups) {
      return groups.flatMap((g) => g.options.map((o) => ({ ...o, group: g.label })));
    }
    return options;
  }, [options, groups]);

  const showSearch = searchable ?? flatOptions.length > 7;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return flatOptions;
    return flatOptions.filter((o) =>
      String(o.label).toLowerCase().includes(q)
    );
  }, [flatOptions, query]);

  const selected = flatOptions.find((o) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const idx = filtered.findIndex((o) => o.value === value);
    setHighlight(idx >= 0 ? idx : 0);
    setQuery('');
    // position
    const rect = triggerRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const menuHeight = 280;
    const isMobile = window.innerWidth < 640;
    if (isMobile) {
      setPlacement('bottom-sheet');
    } else {
      setPlacement(spaceBelow < menuHeight ? 'top' : 'bottom');
      setCoords({ left: rect.left + window.scrollX, top: rect.bottom + window.scrollY + 4, width: rect.width });
    }
    setTimeout(() => searchRef.current?.focus(), 0);
  }, [open, value, filtered]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (menuRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open || !menuRef.current) return;
    const el = menuRef.current.querySelector(`[data-index="${highlight}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [highlight, open]);

  const handleKeyDown = (e) => {
    if (disabled) return;
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setHighlight(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setHighlight(filtered.length - 1);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const opt = filtered[highlight];
      if (opt && !opt.disabled) {
        onChange?.(opt.value);
        setOpen(false);
      }
    }
  };

  const selectOption = (opt) => {
    if (opt.disabled) return;
    onChange?.(opt.value);
    setOpen(false);
  };

  const triggerClasses = [
    'w-full flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm transition-colors',
    'bg-slate-950 text-white',
    error ? 'border-red-500' : 'border-slate-800',
    disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:border-slate-700',
    'focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40',
  ].join(' ');

  const menu = open && (
    <div
      ref={menuRef}
      className={
        placement === 'bottom-sheet'
          ? 'fixed inset-x-0 bottom-0 z-[9999] bg-slate-900 border-t border-slate-800 rounded-t-2xl shadow-2xl max-h-[70vh] flex flex-col'
          : 'absolute z-[9999] bg-slate-900 border border-slate-800 rounded-xl shadow-2xl flex flex-col'
      }
      style={
        placement === 'bottom-sheet'
          ? undefined
          : {
              left: coords.left,
              top: placement === 'top' ? coords.top - 284 : coords.top,
              width: coords.width,
              maxHeight: 280,
            }
      }
      role="listbox"
      aria-labelledby={id}
    >
      {showSearch && (
        <div className="p-2 border-b border-slate-800">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher…"
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500"
            />
          </div>
        </div>
      )}
      <div className="overflow-y-auto flex-1 py-1">
        {clearable && value !== undefined && value !== null && value !== '' && (
          <button
            type="button"
            onClick={() => {
              onChange?.('');
              setOpen(false);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-sm text-slate-400 hover:bg-slate-800"
          >
            <X className="w-4 h-4" /> Effacer
          </button>
        )}
        {filtered.length === 0 && (
          <div className="px-3 py-4 text-sm text-slate-500 text-center">Aucun résultat</div>
        )}
        {filtered.map((opt, i) => (
          <button
            key={opt.value}
            type="button"
            data-index={i}
            onClick={() => selectOption(opt)}
            onMouseEnter={() => setHighlight(i)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm transition-colors ${
              i === highlight ? 'bg-slate-800 text-white' : 'text-slate-200 hover:bg-slate-800'
            } ${opt.disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
            role="option"
            aria-selected={opt.value === value}
          >
            <span className="flex items-center gap-2">
              {opt.icon}
              <span>{opt.label}</span>
              {opt.description && (
                <span className="text-xs text-slate-500">{opt.description}</span>
              )}
            </span>
            {opt.value === value && <Check className="w-4 h-4 text-blue-400" />}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setOpen((o) => !o)}
        onKeyDown={handleKeyDown}
        className={triggerClasses}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={selected ? 'text-white' : 'text-slate-500'}>
          {selected ? selected.label : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-slate-400 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {error && typeof error === 'string' && (
        <p className="mt-1 text-xs text-red-400">{error}</p>
      )}
      {open && createPortal(menu, document.body)}
    </div>
  );
}
