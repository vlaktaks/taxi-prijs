import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import type { GeoAddress } from '../types';
import { geocodingProvider } from '../lib/providers';

interface AddressInputProps {
  id?: string;
  label: string;
  placeholder: string;
  markerText: string;
  markerKind: 'pickup' | 'stop' | 'destination';
  query: string;
  selected: GeoAddress | null;
  onQueryChange: (nextQuery: string) => void;
  onSelect: (address: GeoAddress) => void;
  onClear: () => void;
}

export default function AddressInput({
  id,
  label,
  placeholder,
  markerText,
  markerKind,
  query,
  selected,
  onQueryChange,
  onSelect,
  onClear,
}: AddressInputProps) {
  const autoId = useId();
  const inputId = id ?? `addr-${autoId}`;
  const listboxId = `listbox-${autoId}`;

  const [suggestions, setSuggestions] = useState<GeoAddress[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(-1);

  const containerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
      abortRef.current?.abort();
    };
  }, []);

  const triggerSearch = (text: string) => {
    if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    abortRef.current?.abort();

    const trimmed = text.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setLoading(false);
      setSearchError(null);
      setOpen(false);
      return;
    }

    setLoading(true);
    setSearchError(null);

    debounceRef.current = window.setTimeout(async () => {
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const results = await geocodingProvider.search(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        setSuggestions(results);
        setActiveIndex(results.length > 0 ? 0 : -1);
        setOpen(true);
        setLoading(false);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setSuggestions([]);
        setLoading(false);
        setSearchError(
          !navigator.onLine
            ? 'Geen internetverbinding — adreszoeken vereist netwerktoegang.'
            : (err as Error)?.message || 'Adreszoeken mislukt.',
        );
        setOpen(true);
      }
    }, 240);
  };

  const handleInput = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    onQueryChange(val);
    triggerSearch(val);
  };

  const pickAddress = (addr: GeoAddress) => {
    if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
    abortRef.current?.abort();
    setLoading(false);
    setSearchError(null);
    setOpen(false);
    setSuggestions([]);
    setActiveIndex(-1);
    onSelect(addr);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open || suggestions.length === 0) {
      if (e.key === 'Escape') setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter') {
      if (activeIndex >= 0 && activeIndex < suggestions.length) {
        e.preventDefault();
        pickAddress(suggestions[activeIndex]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  const showDropdown =
    open && (loading || searchError !== null || suggestions.length > 0 || query.trim().length >= 2);

  return (
    <div className="address-field" ref={containerRef}>
      <label className="field-label" htmlFor={inputId}>
        {label}
      </label>
      <div className={`address-box ${selected ? 'is-selected' : ''}`}>
        <span className={`route-dot dot-${markerKind}`} aria-hidden="true">
          {markerText}
        </span>
        <input
          id={inputId}
          type="text"
          className="address-input"
          value={query}
          onChange={handleInput}
          onKeyDown={handleKeyDown}
          onFocus={() => {
            if (suggestions.length > 0) setOpen(true);
          }}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            showDropdown && activeIndex >= 0 && suggestions[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
        />
        {selected && (
          <span className="verified-badge" title="Geverifieerd Nederlands adres">
            ✓
          </span>
        )}
        {query.length > 0 && (
          <button
            type="button"
            className="icon-btn clear-btn"
            onClick={() => {
              if (debounceRef.current !== null) window.clearTimeout(debounceRef.current);
              abortRef.current?.abort();
              setSuggestions([]);
              setOpen(false);
              setSearchError(null);
              onClear();
            }}
            aria-label={`${label} wissen`}
            title="Wissen"
          >
            ×
          </button>
        )}
      </div>

      {showDropdown && (
        <ul id={listboxId} role="listbox" className="suggestions-list" aria-label={label}>
          {loading && (
            <li className="suggestion-status" role="status">
              Adressen zoeken…
            </li>
          )}
          {!loading && searchError && (
            <li className="suggestion-status is-error" role="alert">
              {searchError}
            </li>
          )}
          {!loading && !searchError && suggestions.length === 0 && (
            <li className="suggestion-status">
              Geen Nederlands adres gevonden. Controleer straat, postcode of plaats.
            </li>
          )}
          {!loading &&
            !searchError &&
            suggestions.map((item, index) => {
              const isActive = index === activeIndex;
              return (
                <li
                  key={item.id}
                  id={`${listboxId}-opt-${index}`}
                  role="option"
                  aria-selected={isActive}
                  className={`suggestion-item ${isActive ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(e) => {
                    // Prevent input blur before selection completes
                    e.preventDefault();
                    pickAddress(item);
                  }}
                >
                  <span className="suggestion-main">{item.label}</span>
                  {item.city && (
                    <span className="suggestion-sub">
                      {[item.postalCode, item.city].filter(Boolean).join(' · ')}
                    </span>
                  )}
                </li>
              );
            })}
        </ul>
      )}
    </div>
  );
}
