import { useEffect, useState } from 'react';

const storageKey = 'brew-market-saved-post-searches';

function readSavedSearches(): string[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(saved) ? [...new Set(saved.filter((item): item is string =>
      typeof item === 'string' && item.length > 0,
    ))] : [];
  } catch {
    return [];
  }
}

export default function SavedPostSearches({ currentSearch, describe, onSelect }: {
  currentSearch: string;
  describe: (search: string) => string;
  onSelect: (search: string) => void;
}) {
  const [saved, setSaved] = useState(readSavedSearches);
  const [error, setError] = useState('');
  const alreadySaved = saved.includes(currentSearch);

  useEffect(() => {
    function syncSavedSearches(event: StorageEvent) {
      if (event.key === storageKey || event.key === null) setSaved(readSavedSearches());
    }

    window.addEventListener('storage', syncSavedSearches);
    return () => window.removeEventListener('storage', syncSavedSearches);
  }, []);

  function updateSavedSearch(search: string, keep: boolean) {
    const remaining = readSavedSearches().filter((item) => item !== search);
    const next = keep ? [search, ...remaining] : remaining;

    try {
      window.localStorage.setItem(storageKey, JSON.stringify(next));
      setSaved(next);
      setError('');
    } catch {
      setError('이 브라우저에서 저장한 검색을 변경하지 못했습니다.');
    }
  }

  return (
    <section className="saved-post-searches" aria-label="저장한 검색">
      <button type="button" className="secondary" disabled={!currentSearch || alreadySaved}
        onClick={() => updateSavedSearch(currentSearch, true)}>
        {alreadySaved ? '현재 검색 저장됨' : '현재 검색 저장'}
      </button>
      {error && <p role="alert">{error}</p>}
      {saved.length > 0 && (
        <ul>
          {saved.map((search) => {
            const label = describe(search);

            return (
              <li key={search}>
                <button type="button" className="secondary" onClick={() => onSelect(search)}>{label}</button>
                <button type="button" className="secondary" aria-label={label + ' 삭제'}
                  onClick={() => updateSavedSearch(search, false)}>삭제</button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
