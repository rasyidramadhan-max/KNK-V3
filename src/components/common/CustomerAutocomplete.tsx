import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Phone, UserCheck } from 'lucide-react';
import type { CustomerSummary } from '../../utils/crmLogic';
import { filterCustomerAutocomplete } from '../../utils/crmLogic';
import { formatRupiah } from '../../utils/format';

interface CustomerAutocompleteProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onSelectCustomer: (customer: { name: string; phone: string }) => void;
  summaries: CustomerSummary[];
  placeholder?: string;
  required?: boolean;
  ariaLabel?: string;
  className?: string;
}

export const CustomerAutocomplete: React.FC<CustomerAutocompleteProps> = ({
  id,
  value,
  onChange,
  onSelectCustomer,
  summaries,
  placeholder = 'Nama pelanggan...',
  required = false,
  ariaLabel,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const suggestions = useMemo(
    () => filterCustomerAutocomplete(summaries, value, 6),
    [summaries, value]
  );

  useEffect(() => {
    setHighlightedIndex(0);
  }, [value, suggestions.length]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, []);

  const handlePick = (item: CustomerSummary) => {
    onSelectCustomer({ name: item.name, phone: item.phone });
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      if (suggestions.length > 0) {
        setIsOpen(true);
      }
      return;
    }
    if (!isOpen || suggestions.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === 'Enter' && suggestions[highlightedIndex]) {
      // Only auto-pick if exact input doesn't match or list is open via keyboard navigation
      const active = suggestions[highlightedIndex];
      if (active) {
        e.preventDefault();
        handlePick(active);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const showDropdown = isOpen && suggestions.length > 0;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-label={ariaLabel}
          required={required}
          autoComplete="off"
          value={value}
          onFocus={() => {
            if (summaries.length > 0) setIsOpen(true);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            if (summaries.length > 0) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className={`w-full pr-7 px-3 py-2 rounded-xl border border-stone-200 text-xs focus:outline-none focus:ring-2 focus:ring-bakery-500 ${className}`}
        />
        {summaries.length > 0 && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Tampilkan daftar pelanggan"
            onClick={() => setIsOpen((prev) => !prev)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-0.5"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {showDropdown && (
        <ul
          role="listbox"
          className="absolute z-40 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white rounded-xl border border-stone-200 shadow-lg divide-y divide-stone-100"
        >
          {suggestions.map((c, idx) => {
            const active = idx === highlightedIndex;
            return (
              <li key={c.id} role="option" aria-selected={active}>
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handlePick(c);
                  }}
                  className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition ${
                    active ? 'bg-bakery-50' : 'hover:bg-stone-50'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-stone-900 text-xs truncate inline-flex items-center gap-1 max-w-full">
                      <UserCheck className="w-3 h-3 text-bakery-600 shrink-0" />
                      <span className="truncate">{c.name}</span>
                    </p>
                    <p className="text-[10px] text-stone-500 truncate inline-flex items-center gap-1 tabular-nums">
                      <Phone className="w-2.5 h-2.5 text-stone-400 shrink-0" />
                      <span>{c.phone || 'Belum ada No. WA'}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0 tabular-nums">
                    <p className="text-[10px] font-bold text-stone-700">
                      {c.totalTransactions}x · {formatRupiah(c.totalSpent)}
                    </p>
                    {c.unpaidBalance > 0 && (
                      <p className="text-[10px] font-semibold text-rose-600">
                        Piutang {formatRupiah(c.unpaidBalance)}
                      </p>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
