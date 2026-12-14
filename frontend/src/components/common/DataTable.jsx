import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { FilterDropdown } from '../ui/FilterDropdown';
import { SearchInput } from '../ui/SearchInput';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { LoadingState } from './LoadingState';

/**
 * Rounded data table with sticky headers, row hover, sorting, search, filter, and pagination.
 */
export function DataTable({
  columns = [],
  data = [],
  keyExtractor,
  emptyTitle = 'No records found',
  emptyDescription = 'There are no records matching your criteria.',
  loading = false,
  error = '',
  onRetry,
  onRowClick,
  searchable = false,
  searchPlaceholder = 'Filter records...',
  filterKey,
  filterOptions,
  pageSize = 5,
  showPagination = true,
  className = '',
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterValue, setFilterValue] = useState('All');
  const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });
  const [currentPage, setCurrentPage] = useState(1);

  const filteredData = useMemo(() => {
    let rows = [...data];

    if (filterKey && filterValue && filterValue !== 'All') {
      rows = rows.filter(
        (row) => String(row[filterKey] || '').toLowerCase() === filterValue.toLowerCase()
      );
    }

    if (searchable && searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      rows = rows.filter((row) =>
        columns.some((col) =>
          String(row[col.key] ?? '').toLowerCase().includes(q)
        )
      );
    }

    if (sortConfig.key) {
      rows.sort((a, b) => {
        const valA = String(a[sortConfig.key] ?? '').toLowerCase();
        const valB = String(b[sortConfig.key] ?? '').toLowerCase();
        if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
        if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
        return 0;
      });
    }

    return rows;
  }, [columns, data, filterKey, filterValue, searchQuery, searchable, sortConfig]);

  const totalPages = Math.max(1, Math.ceil(filteredData.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);

  const pagedData = useMemo(() => {
    if (!showPagination) return filteredData;
    const start = (safePage - 1) * pageSize;
    return filteredData.slice(start, start + pageSize);
  }, [filteredData, pageSize, safePage, showPagination]);

  const handleSort = (key) => {
    setCurrentPage(1);
    setSortConfig((prev) => {
      if (prev.key !== key) return { key, direction: 'asc' };
      if (prev.direction === 'asc') return { key, direction: 'desc' };
      return { key: null, direction: 'asc' };
    });
  };

  if (loading) {
    return <LoadingState label="Loading table records..." rows={4} className={className} />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={onRetry} className={className} />;
  }

  const showToolbar = searchable || (filterKey && filterOptions?.length);

  return (
    <div
      className={`overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--bg-surface)] ${className}`}
    >
      {showToolbar && (
        <div className="flex flex-col gap-3 border-b border-[var(--color-border)] bg-[var(--bg-surface)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          {searchable ? (
            <SearchInput
              value={searchQuery}
              onChange={(val) => {
                setSearchQuery(val);
                setCurrentPage(1);
              }}
              placeholder={searchPlaceholder}
              className="w-full sm:max-w-xs"
            />
          ) : (
            <div />
          )}

          {filterKey && filterOptions?.length ? (
            <FilterDropdown
              label="Filter records"
              value={filterValue}
              onChange={(val) => {
                setFilterValue(val);
                setCurrentPage(1);
              }}
              options={['All', ...filterOptions]}
              showIcon
            />
          ) : null}
        </div>
      )}

      {!pagedData.length ? (
        <div className="p-6">
          <EmptyState title={emptyTitle} description={emptyDescription} />
        </div>
      ) : (
        <div className="max-h-[420px] w-full overflow-x-auto overflow-y-auto scrollbar-thin">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead className="sticky top-0 z-10 bg-[var(--bg-subtle)] shadow-[inset_0_-1px_0_var(--color-border)]">
              <tr>
                {columns.map((col) => {
                  const sortable = col.sortable !== false;
                  const isSorted = sortConfig.key === col.key;
                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={
                        isSorted
                          ? sortConfig.direction === 'asc'
                            ? 'ascending'
                            : 'descending'
                          : 'none'
                      }
                      className={`px-4 py-3 text-xs font-semibold tracking-wide text-[var(--color-text-secondary)] uppercase ${
                        col.align === 'right'
                          ? 'text-right'
                          : col.align === 'center'
                          ? 'text-center'
                          : 'text-left'
                      } ${col.headerClassName || ''}`}
                    >
                      {sortable ? (
                        <button
                          type="button"
                          onClick={() => handleSort(col.key)}
                          className="inline-flex items-center gap-1.5 rounded-md text-left font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text)] focus-visible:outline-2 focus-visible:outline-[var(--color-primary)]"
                        >
                          <span>{col.header}</span>
                          {isSorted ? (
                            sortConfig.direction === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-[var(--color-primary)]" aria-hidden="true" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 text-[var(--color-muted)] opacity-70" aria-hidden="true" />
                          )}
                        </button>
                      ) : (
                        col.header
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {pagedData.map((row, idx) => {
                const rowKey = keyExtractor ? keyExtractor(row, idx) : row.id ?? idx;
                return (
                  <tr
                    key={rowKey}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`transition-colors duration-150 ${
                      onRowClick
                        ? 'cursor-pointer hover:bg-[var(--color-accent-soft)]/50'
                        : 'hover:bg-[var(--bg-canvas)]'
                    }`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`px-4 py-3.5 text-[var(--color-text)] ${
                          col.align === 'right'
                            ? 'text-right'
                            : col.align === 'center'
                            ? 'text-center'
                            : 'text-left'
                        } ${col.cellClassName || ''}`}
                      >
                        {col.render ? col.render(row) : row[col.key]}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showPagination && filteredData.length > 0 && (
        <div className="flex flex-col items-center justify-between gap-2 border-t border-[var(--color-border)] bg-[var(--bg-surface)] px-4 py-3 text-xs text-[var(--color-muted)] sm:flex-row">
          <span>
            Showing {(safePage - 1) * pageSize + 1}–
            {Math.min(safePage * pageSize, filteredData.length)} of {filteredData.length} records
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safePage <= 1}
              aria-label="Previous page"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--color-text)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Prev</span>
            </button>
            <span className="px-2 font-medium text-[var(--color-text-secondary)]">
              Page {safePage} of {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage >= totalPages}
              aria-label="Next page"
              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--color-border)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--color-text)] hover:bg-[var(--bg-subtle)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <span>Next</span>
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
