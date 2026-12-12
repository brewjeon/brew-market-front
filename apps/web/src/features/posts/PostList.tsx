import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { formatPrice, statusLabel } from '../../posts';
import type { PostSummary } from '../../posts';
import { fetchNeighborhoods, fetchPostPage } from './postListApi';
import type { NeighborhoodFilterOption, PostPage, PostSort } from './postListApi';
import PostImage from '../../PostImage';
import SavedPostSearches from './SavedPostSearches';

const sortLabels: Record<PostSort, string> = {
  NEWEST: '최신순',
  PRICE_ASC: '낮은 가격순',
  PRICE_DESC: '높은 가격순',
};

function readPrice(value: string) {
  return /^\d{1,19}$/.test(value) && BigInt(value) <= BigInt('9223372036854775807')
    ? BigInt(value).toString()
    : '';
}

export interface PostListPosition {
  postId: number;
  pageCount: number;
}

type PostListProps =
  | { mine: true; search?: never; onSearchChange?: never; returnPosition?: never; onOpenPost?: never }
  | {
      mine?: false;
      search: string;
      onSearchChange: (search: string) => void;
      returnPosition: PostListPosition | null;
      onOpenPost: (detailRoute: string, position: PostListPosition) => void;
    };

export default function PostList({ mine = false, search = '', onSearchChange, returnPosition, onOpenPost }: PostListProps) {
  const params = new URLSearchParams(search);
  const keyword = (params.get('keyword') ?? '').trim().slice(0, 100);
  const requestedNeighborhoodId = params.get('neighborhoodId') ?? '';
  const neighborhoodId = /^[1-9]\d*$/.test(requestedNeighborhoodId) && Number.isSafeInteger(Number(requestedNeighborhoodId))
    ? requestedNeighborhoodId
    : '';
  const forSaleOnly = params.get('forSaleOnly') === 'true';
  const selectedSort = params.get('sort');
  const sort = selectedSort === 'PRICE_ASC' || selectedSort === 'PRICE_DESC' ? selectedSort : 'NEWEST';
  const requestedMin = readPrice(params.get('minPrice') ?? '');
  const requestedMax = readPrice(params.get('maxPrice') ?? '');
  const validRange = !requestedMin || !requestedMax || BigInt(requestedMin) <= BigInt(requestedMax);
  const minPrice = validRange ? requestedMin : '';
  const maxPrice = validRange ? requestedMax : '';

  const activeSearch = new URLSearchParams();
  if (keyword) activeSearch.set('keyword', keyword);
  if (neighborhoodId) activeSearch.set('neighborhoodId', neighborhoodId);
  if (forSaleOnly) activeSearch.set('forSaleOnly', 'true');
  if (minPrice) activeSearch.set('minPrice', minPrice);
  if (maxPrice) activeSearch.set('maxPrice', maxPrice);
  if (sort !== 'NEWEST') activeSearch.set('sort', sort);

  const [input, setInput] = useState(keyword);
  const [minInput, setMinInput] = useState(minPrice);
  const [maxInput, setMaxInput] = useState(maxPrice);
  const [priceError, setPriceError] = useState('');
  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodFilterOption[]>([]);
  const [neighborhoodError, setNeighborhoodError] = useState(false);

  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [page, setPage] = useState<PostPage | null>(null);
  const [pageCount, setPageCount] = useState(0);

  const [loading, setLoading] = useState(true);
  const [failedLoad, setFailedLoad] = useState<{ cursor: PostPage | null; targetPageCount: number } | null>(null);
  const [refreshRequested, setRefreshRequested] = useState(false);

  const pending = useRef(false);
  const request = useRef<AbortController | null>(null);
  const loadMoreRegion = useRef<HTMLDivElement>(null);
  const restoredPosition = useRef<PostListPosition | null>(null);

  function updateFilter(name: string, value: string) {
    const nextParams = new URLSearchParams(search);

    if (value) {
      nextParams.set(name, value);
    } else {
      nextParams.delete(name);
    }

    onSearchChange?.(nextParams.toString());
  }

  function describeSavedSearch(value: string) {
    const savedParams = new URLSearchParams(value);
    const savedKeyword = savedParams.get('keyword');
    const savedNeighborhood = savedParams.get('neighborhoodId');
    const savedMin = readPrice(savedParams.get('minPrice') ?? '');
    const savedMax = readPrice(savedParams.get('maxPrice') ?? '');
    const savedSort = savedParams.get('sort');
    const labels: string[] = [];

    if (savedKeyword) labels.push(savedKeyword);
    if (savedNeighborhood) {
      labels.push(neighborhoods.find(({ id }) => String(id) === savedNeighborhood)?.name ?? '선택한 동네');
    }
    if (savedParams.get('forSaleOnly') === 'true') labels.push('판매 중만');
    if (savedMin) labels.push(BigInt(savedMin).toLocaleString('ko-KR') + '원 이상');
    if (savedMax) labels.push(BigInt(savedMax).toLocaleString('ko-KR') + '원 이하');
    if (savedSort === 'PRICE_ASC' || savedSort === 'PRICE_DESC') labels.push(sortLabels[savedSort]);

    return labels.join(' · ') || '저장한 검색';
  }

  function applyPriceRange() {
    const min = readPrice(minInput.trim());
    const max = readPrice(maxInput.trim());

    if ((minInput.trim() && !min) || (maxInput.trim() && !max)
      || (min && max && BigInt(min) > BigInt(max))) {
      setPriceError('최소·최대 가격을 확인해 주세요.');
      return;
    }

    const nextParams = new URLSearchParams(search);
    nextParams.delete('minPrice');
    nextParams.delete('maxPrice');
    if (min) nextParams.set('minPrice', min);
    if (max) nextParams.set('maxPrice', max);

    setPriceError('');
    setMinInput(min);
    setMaxInput(max);
    onSearchChange?.(nextParams.toString());
  }

  const load = useCallback(async (cursor: PostPage | null, targetPageCount = 1) => {
    if (pending.current) {
      return;
    }

    pending.current = true;
    const controller = new AbortController();
    request.current = controller;

    setLoading(true);
    setFailedLoad(null);

    try {
      const items: PostSummary[] = [];
      let next = cursor;
      let fetchedPages = 0;

      do {
        next = await fetchPostPage(next, controller.signal, keyword, mine, neighborhoodId, forSaleOnly,
          { minPrice, maxPrice, sort });

        if (controller.signal.aborted) return;

        items.push(...next.items);
        fetchedPages++;
      } while (next.hasNext && fetchedPages < targetPageCount);

      setPosts((previous) => {
        const result = new Map((cursor ? previous : []).map((post) => [post.id, post]));

        for (const post of items) {
          if (!result.has(post.id)) result.set(post.id, post);
        }

        return [...result.values()];
      });
      setPage(next);
      setPageCount((previous) => cursor ? previous + fetchedPages : fetchedPages);
    } catch {
      if (!controller.signal.aborted) {
        setFailedLoad({ cursor, targetPageCount });
      }
    } finally {
      if (request.current === controller) {
        pending.current = false;

        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }
  }, [keyword, mine, neighborhoodId, forSaleOnly, minPrice, maxPrice, sort]);

  useEffect(() => {
    if (mine) return;
    const controller = new AbortController();
    setNeighborhoodError(false);
    void fetchNeighborhoods(controller.signal).then((options) => {
      if (!controller.signal.aborted) setNeighborhoods(options);
    }).catch(() => {
      if (!controller.signal.aborted) setNeighborhoodError(true);
    });
    return () => controller.abort();
  }, [mine]);

  useEffect(() => {
    setInput(keyword);
  }, [keyword]);

  useEffect(() => {
    setMinInput(minPrice);
    setMaxInput(maxPrice);
    setPriceError('');
  }, [minPrice, maxPrice]);

  useEffect(() => {
    setPosts([]);
    setPage(null);
    setPageCount(0);

    void load(null, returnPosition?.pageCount);

    return () => {
      request.current?.abort();
      pending.current = false;
    };
  }, [load, returnPosition]);

  useEffect(() => {
    if (mine) return;

    function onVisibilityChange() {
      setRefreshRequested(document.visibilityState === 'visible');
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [mine]);

  useEffect(() => {
    if (!refreshRequested || loading || pending.current) return;

    setRefreshRequested(false);
    void load(null, pageCount || returnPosition?.pageCount);
  }, [refreshRequested, loading, load, pageCount, returnPosition]);

  useEffect(() => {
    const region = loadMoreRegion.current;

    if (mine || !region || !page?.hasNext || loading || failedLoad || refreshRequested
      || typeof IntersectionObserver === 'undefined') {
      return;
    }

    let observing = true;
    const observer = new IntersectionObserver(([entry]) => {
      if (observing && entry?.isIntersecting && document.visibilityState === 'visible') {
        void load(page);
      }
    }, { rootMargin: '0px 0px 160px 0px' });

    observer.observe(region);

    return () => {
      observing = false;
      observer.disconnect();
    };
  }, [mine, page, loading, failedLoad, refreshRequested, load]);

  useLayoutEffect(() => {
    if (!returnPosition || loading || failedLoad || pageCount === 0 || restoredPosition.current === returnPosition) return;

    restoredPosition.current = returnPosition;
    document.getElementById(`post-list-item-${returnPosition.postId}`)?.scrollIntoView({ block: 'start' });
  }, [returnPosition, loading, failedLoad, pageCount]);

  const hasFilters = Boolean(keyword || (!mine && (neighborhoodId || forSaleOnly || minPrice || maxPrice)));

  return (
    <>
      {!mine && <section className="intro">
        <p className="eyebrow">BREW MARKET</p>
        <h1>
          필요한 물건,<br />
          새로운 쓰임을 만나다.
        </h1>
        <p>마음에 드는 물건의 이야기를 살펴보세요.</p>
      </section>}

      <div className="section-heading search-heading">
        <h2>{mine ? '내 글' : keyword ? '검색 결과' : '새로 올라온 게시글'}</h2>
        {!mine && <form
          role="search"
          className="search-form"
          onSubmit={(event) => {
            event.preventDefault();
            const nextKeyword = input.trim();

            setInput(nextKeyword);
            updateFilter('keyword', nextKeyword);
          }}
        >
          <label className="search-label" htmlFor="post-search">
            게시글 제목 검색
          </label>
          <input
            id="post-search"
            type="search"
            maxLength={100}
            placeholder="어떤 물건을 찾으세요?"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <button type="submit">검색</button>
        </form>}
      </div>

      {!mine && (
        <div className="post-list-filters">
          <label className="neighborhood-filter">
            거래 동네
            <select value={neighborhoodId} onChange={(event) => updateFilter('neighborhoodId', event.target.value)}>
              <option value="">전체 동네</option>
              {neighborhoods.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="for-sale-filter">
            <input type="checkbox" checked={forSaleOnly}
              onChange={(event) => updateFilter('forSaleOnly', event.target.checked ? 'true' : '')} />
            판매 중만 보기
          </label>
          <label className="neighborhood-filter">
            정렬
            <select value={sort} onChange={(event) => updateFilter('sort',
              event.target.value === 'NEWEST' ? '' : event.target.value)}>
              <option value="NEWEST">최신순</option>
              <option value="PRICE_ASC">낮은 가격순</option>
              <option value="PRICE_DESC">높은 가격순</option>
            </select>
          </label>
        </div>
      )}
      {!mine && (
        <form className="post-list-filters" aria-label="가격 필터" onSubmit={(event) => {
          event.preventDefault();
          applyPriceRange();
        }}>
          <label>최소 가격 (원) <input className="post-price-input" inputMode="numeric" maxLength={19}
            value={minInput} onChange={(event) => setMinInput(event.target.value)} /></label>
          <label>최대 가격 (원) <input className="post-price-input" inputMode="numeric" maxLength={19}
            value={maxInput} onChange={(event) => setMaxInput(event.target.value)} /></label>
          <button type="submit">가격 적용</button>
          {priceError && <p role="alert">{priceError}</p>}
        </form>
      )}
      {!mine && onSearchChange && (
        <SavedPostSearches currentSearch={activeSearch.toString()}
          describe={describeSavedSearch} onSelect={onSearchChange} />
      )}
      {!mine && neighborhoodError && <p role="alert">동네 목록을 불러오지 못했습니다.</p>}

      <p className="hint">
        {keyword ? `‘${keyword}’ · ` : ''}{sortLabels[sort]} · {posts.length}개 표시
      </p>

      {posts.length === 0 && !loading && !failedLoad ? (
        <section className="notice">
          <h3>{hasFilters ? '조건에 맞는 게시글이 없어요' : '아직 게시글이 없어요'}</h3>
          <p>
            {mine ? '내가 게시한 글이 여기에 표시됩니다.'
              : forSaleOnly ? '판매 중 필터를 끄거나 검색 조건을 바꿔보세요.'
              : minPrice || maxPrice ? '가격 범위를 바꿔보세요.'
              : neighborhoodId ? '다른 동네나 전체 동네로 찾아보세요.'
              : keyword ? '다른 검색어로 찾아보세요.'
              : '새로운 물건이 등록되면 여기에 표시됩니다.'}
          </p>
        </section>
      ) : (
        <ul className="post-grid">
          {posts.map((post) => (
            <li key={post.id} id={`post-list-item-${post.id}`}>
              <a className="post-card" href={`#/posts/${post.id}${search ? `?${search}` : ''}`}
                onClick={(event) => {
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

                  onOpenPost?.(event.currentTarget.hash, { postId: post.id, pageCount });
                }}>
                <PostImage url={post.imageUrl} title={post.title} />
                <span className={`badge ${post.status}`}>
                  {statusLabel[post.status] ?? '상태 확인 중'}
                </span>
                <h3>{post.title}</h3>
                <p className="price">{formatPrice(post.price)}</p>
                <span className="card-link">자세히 보기 <span aria-hidden="true">↗</span></span>
              </a>
            </li>
          ))}
        </ul>
      )}

      {loading && <p role="status">게시글을 불러오고 있습니다.</p>}
      {failedLoad && <p role="alert" className="error-message">목록을 불러오지 못했습니다. 다시 시도해 주세요.</p>}
      {!loading && (failedLoad || page?.hasNext) && (
        <div className="load-more" ref={loadMoreRegion}>
          <button onClick={() => {
            if (failedLoad) {
              void load(failedLoad.cursor, failedLoad.targetPageCount);
              return;
            }

            void load(page);
          }}>
            {failedLoad ? '다시 시도' : '더 보기'}
          </button>
        </div>
      )}

      {!loading && !failedLoad && page && !page.hasNext && posts.length > 0 && (
        <p className="hint">모든 게시글을 확인했습니다.</p>
      )}
    </>
  );
}

