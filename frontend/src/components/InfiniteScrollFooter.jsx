import { Loader2, Search, X } from 'lucide-react';

/**
 * Invisible scroll trigger + subtle live count below every paginated list table.
 * Auto-loads the next 25 records on scroll — zero pagination buttons.
 */
export function InfiniteScrollFooter({
  loadedCount = 0,
  total = 0,
  hasMore = false,
  isFetchingNextPage = false,
  sentinelRef,
}) {
  if (loadedCount === 0 && !isFetchingNextPage) return null;

  return (
    <div
      ref={sentinelRef}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '8px',
        padding: '14px 12px 6px',
        fontSize: '12.5px',
        color: '#64748b',
        minHeight: '38px',
      }}
    >
      {isFetchingNextPage ? (
        <>
          <Loader2 size={14} className="erp-spin" />
          <span>Loading next 25 records... ({loadedCount} of {total})</span>
        </>
      ) : hasMore ? (
        <span>
          Showing <strong>{loadedCount}</strong> of <strong>{total}</strong> — scroll down to load more
        </span>
      ) : (
        <span>
          Showing all <strong>{total}</strong> record{total === 1 ? '' : 's'}
        </span>
      )}
    </div>
  );
}

/**
 * Compact server-side search & optional status filter bar.
 * Changing any filter resets pagination to offset 0 and queries the FULL MySQL table.
 */
export function ListFilterBar({
  searchValue = '',
  onSearchChange,
  searchPlaceholder = 'Search records...',
  statusOptions = null,
  statusValue = 'All',
  onStatusChange,
  total = null,
  isFetching = false,
  children,
}) {
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '10px',
        marginTop: '14px',
        marginBottom: '4px',
      }}
    >
      {onSearchChange && (
        <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: '340px' }}>
          <Search
            size={14}
            style={{
              position: 'absolute',
              left: '10px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#94a3b8',
              pointerEvents: 'none',
            }}
          />
          <input
            type="text"
            value={searchValue}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            aria-label={searchPlaceholder}
            style={{
              width: '100%',
              height: '34px',
              padding: '0 28px 0 32px',
              borderRadius: '7px',
              border: '1px solid #cbd5e1',
              fontSize: '13px',
              background: '#fff',
              color: '#0f172a',
              outline: 'none',
            }}
          />
          {searchValue && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear search"
              style={{
                position: 'absolute',
                right: '7px',
                top: '50%',
                transform: 'translateY(-50%)',
                border: 'none',
                background: 'transparent',
                color: '#94a3b8',
                cursor: 'pointer',
                padding: '2px',
                display: 'inline-flex',
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}

      {Array.isArray(statusOptions) && onStatusChange && (
        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
          {statusOptions.map((opt) => {
            const val = typeof opt === 'string' ? opt : opt.value;
            const label = typeof opt === 'string' ? opt : opt.label;
            const active = statusValue === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => onStatusChange(val)}
                style={{
                  padding: '5px 11px',
                  borderRadius: '999px',
                  border: `1px solid ${active ? '#4f46e5' : '#e2e8f0'}`,
                  background: active ? '#eef2ff' : '#ffffff',
                  color: active ? '#4338ca' : '#475569',
                  fontSize: '12px',
                  fontWeight: active ? 600 : 500,
                  cursor: 'pointer',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {children}

      {typeof total === 'number' && (
        <span
          style={{
            marginLeft: 'auto',
            fontSize: '12px',
            color: '#64748b',
            whiteSpace: 'nowrap',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
          }}
        >
          {isFetching && <Loader2 size={12} className="erp-spin" />}
          <span>{total} total</span>
        </span>
      )}
    </div>
  );
}

export default InfiniteScrollFooter;
