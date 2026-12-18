/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useRef, useState } from 'react';
import { Building2, Check, Loader2, MapPin, Search, X } from 'lucide-react';
import { CompanyLookupResult } from '@/src/types';
import { api } from '@/src/services/api';

interface CompanySearchBoxProps {
  variant?: 'light' | 'dark';
  label?: string;
  placeholder?: string;
  onSelect: (company: CompanyLookupResult) => void;
}

export const CompanySearchBox: React.FC<CompanySearchBoxProps> = ({
  variant = 'light',
  label = 'Rechercher une entreprise (Nom, SIREN ou SIRET)',
  placeholder = 'Nom de société ou n° SIRET...',
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<CompanyLookupResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [lastPickedName, setLastPickedName] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const latestQueryRef = useRef('');
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      abortControllerRef.current?.abort();
    };
  }, []);

  const executeSearch = async (searchText: string) => {
    const trimmed = searchText.trim();
    const digitsOnly = trimmed.replace(/\s+/g, '');
    const effective = /^\d{9,14}$/.test(digitsOnly) ? digitsOnly : trimmed;

    if (effective.length < 2) {
      abortControllerRef.current?.abort();
      setResults([]);
      setIsOpen(false);
      setError(null);
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    latestQueryRef.current = searchText;
    setLoading(true);
    setError(null);
    try {
      const list = await api.searchFrenchCompanies(effective, controller.signal);
      if (latestQueryRef.current !== searchText || controller.signal.aborted) return;
      setResults(list);
      setIsOpen(true);
    } catch (err: any) {
      if (err?.name === 'AbortError' || latestQueryRef.current !== searchText) return;
      setError(err?.message || 'Erreur lors de la recherche.');
      setResults([]);
      setIsOpen(true);
    } finally {
      if (latestQueryRef.current === searchText && !controller.signal.aborted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      if (trimmed.length < 2) {
        abortControllerRef.current?.abort();
        setResults([]);
        setIsOpen(false);
        setError(null);
      }
      return;
    }
    const timer = setTimeout(() => {
      executeSearch(query);
    }, 500);
    return () => clearTimeout(timer);
  }, [query]);

  const handleSelect = (company: CompanyLookupResult) => {
    onSelect(company);
    setLastPickedName(company.name);
    setIsOpen(false);
    setError(null);
  };

  const isDark = variant === 'dark';

  return (
    <div
      ref={containerRef}
      className={`relative rounded-xl border p-3 ${
        isDark
          ? 'bg-blue-950/30 border-blue-800/60 text-slate-200'
          : 'bg-blue-50/70 border-blue-200 text-slate-800'
      }`}
    >
      <div className="flex items-center gap-2 mb-1.5">
        <label
          className={`flex items-center gap-1.5 text-[11px] font-semibold ${
            isDark ? 'text-blue-300' : 'text-blue-800'
          }`}
        >
          <Building2 className="w-3.5 h-3.5 shrink-0" />
          <span>{label}</span>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none ${
              isDark ? 'text-slate-400' : 'text-slate-400'
            }`}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setLastPickedName(null);
            }}
            onFocus={() => {
              if (results.length > 0 || error) setIsOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                executeSearch(query);
              }
            }}
            placeholder={placeholder}
            className={`w-full pl-8 pr-7 py-2 rounded-lg border text-xs outline-none transition-colors ${
              isDark
                ? 'bg-slate-900 border-slate-700 text-white placeholder-slate-500 focus:border-blue-500'
                : 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 focus:border-blue-600'
            }`}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setResults([]);
                setIsOpen(false);
                setError(null);
                setLastPickedName(null);
              }}
              aria-label="Effacer la recherche"
              className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded ${
                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-700'
              }`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => executeSearch(query)}
          disabled={loading || query.trim().length < 2}
          className={`px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors disabled:opacity-50 ${
            isDark
              ? 'bg-blue-600 hover:bg-blue-500 text-white'
              : 'bg-blue-600 hover:bg-blue-700 text-white'
          }`}
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>Chercher</span>
        </button>
      </div>

      {lastPickedName && (
        <div
          className={`mt-1.5 flex items-center gap-1.5 text-[11px] font-medium ${
            isDark ? 'text-emerald-300' : 'text-emerald-700'
          }`}
        >
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{lastPickedName}</span>
        </div>
      )}

      {isOpen && (
        <div
          className={`absolute left-0 right-0 top-full mt-1.5 z-50 rounded-xl border shadow-xl max-h-64 overflow-y-auto ${
            isDark ? 'bg-slate-900 border-slate-700 text-slate-100' : 'bg-white border-slate-200 text-slate-800'
          }`}
        >
          {loading && results.length === 0 ? (
            <div className="p-3 text-xs flex items-center gap-2 text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
              <span>Recherche en cours...</span>
            </div>
          ) : error ? (
            <div className={`p-3 text-xs ${isDark ? 'text-rose-300' : 'text-rose-600'}`}>{error}</div>
          ) : results.length === 0 ? (
            <div className="p-3 text-xs text-slate-400">
              Aucune entreprise trouvée pour « {query} ». Vérifiez le nom ou le numéro SIRET.
            </div>
          ) : (
            <div className={`divide-y ${isDark ? 'divide-slate-800' : 'divide-slate-100'}`}>
              {results.map((item) => (
                <button
                  key={`${item.siret || item.siren}-${item.address}`}
                  type="button"
                  onClick={() => handleSelect(item)}
                  className={`w-full text-left px-3 py-2.5 transition-colors flex flex-col gap-0.5 ${
                    isDark ? 'hover:bg-slate-800/80' : 'hover:bg-blue-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-xs truncate">{item.name}</span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.legalForm && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded font-medium ${
                            isDark ? 'bg-slate-800 text-slate-300' : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {item.legalForm}
                        </span>
                      )}
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                          item.active
                            ? isDark
                              ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-800/60'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : isDark
                              ? 'bg-rose-950/70 text-rose-300 border border-rose-800/60'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {item.active ? 'Active' : 'Fermée'}
                      </span>
                    </div>
                  </div>
                  <div
                    className={`flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] ${
                      isDark ? 'text-slate-400' : 'text-slate-500'
                    }`}
                  >
                    <span className="font-mono">SIRET : {item.siret || item.siren}</span>
                    {(item.address || item.city) && (
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        {[item.address, item.postalCode, item.city].filter(Boolean).join(' ')}
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
