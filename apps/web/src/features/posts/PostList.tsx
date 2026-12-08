import { useEffect, useRef, useState } from 'react';
import { formatPrice, statusLabel } from '../../posts';
import type { PostSummary } from '../../posts';
import { fetchNeighborhoods, fetchPostPage } from './postListApi';
import type { NeighborhoodFilterOption, PostPage } from './postListApi';
import PostImage from '../../PostImage';

type PostListProps =
  | { mine: true; search?: never; onSearchChange?: never }
  | { mine?: false; search: string; onSearchChange: (search: string) => void };

export default function PostList({ mine = false, search = '', onSearchChange }: PostListProps) {
  const params = new URLSearchParams(search);
  const keyword = (params.get('keyword') ?? '').trim().slice(0, 100);
  const requestedNeighborhoodId = params.get('neighborhoodId') ?? '';
  const neighborhoodId = /^[1-9]\d*$/.test(requestedNeighborhoodId) && Number.isSafeInteger(Number(requestedNeighborhoodId))
    ? requestedNeighborhoodId
    : '';
  const forSaleOnly = params.get('forSaleOnly') === 'true';

  const [input, setInput] = useState(keyword);
  const [neighborhoods, setNeighborhoods] = useState<NeighborhoodFilterOption[]>([]);
  const [neighborhoodError, setNeighborhoodError] = useState(false);

  const [posts, setPosts] = useState<PostSummary[]>([]);
  const [page, setPage] = useState<PostPage | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const pending = useRef(false);
  const request = useRef<AbortController | null>(null);

  function updateFilter(name: string, value: string) {
    const nextParams = new URLSearchParams(search);

    if (value) {
      nextParams.set(name, value);
    } else {
      nextParams.delete(name);
    }

    onSearchChange?.(nextParams.toString());
  }

  async function load(cursor: PostPage | null) {
    if (pending.current) {
      return;
    }

    pending.current = true;
    const controller = new AbortController();
    request.current = controller;

    setLoading(true);
    setError('');

    try {
      const next = await fetchPostPage(cursor, controller.signal, keyword, mine, neighborhoodId, forSaleOnly);
      if (controller.signal.aborted) {
        return;
      }

      setPosts((previous) => {
        const seen = new Set(previous.map((post) => post.id));

        return cursor
          ? [...previous, ...next.items.filter((post) => !seen.has(post.id))]
          : next.items;
      });
      setPage(next);
    } catch {
      if (!controller.signal.aborted) {
        setError('목록을 불러오지 못했습니다. 다시 시도해 주세요.');
      }
    } finally {
      if (request.current === controller) {
        pending.current = false;

        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }
  }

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
    setPosts([]);
    setPage(null);

    void load(null);

    return () => {
      request.current?.abort();
      pending.current = false;
    };
  }, [keyword, mine, neighborhoodId, forSaleOnly]);

  const hasFilters = Boolean(keyword || (!mine && (neighborhoodId || forSaleOnly)));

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
        </div>
      )}
      {!mine && neighborhoodError && <p role="alert">동네 목록을 불러오지 못했습니다.</p>}

      <p className="hint">
        {keyword ? `‘${keyword}’ · ` : ''}최신순 · {posts.length}개 표시
      </p>

      {posts.length === 0 && !loading && !error ? (
        <section className="notice">
          <h3>{hasFilters ? '조건에 맞는 게시글이 없어요' : '아직 게시글이 없어요'}</h3>
          <p>
            {mine ? '내가 게시한 글이 여기에 표시됩니다.'
              : forSaleOnly ? '판매 중 필터를 끄거나 검색 조건을 바꿔보세요.'
              : neighborhoodId ? '다른 동네나 전체 동네로 찾아보세요.'
              : keyword ? '다른 검색어로 찾아보세요.'
              : '새로운 물건이 등록되면 여기에 표시됩니다.'}
          </p>
        </section>
      ) : (
        <ul className="post-grid">
          {posts.map((post) => (
            <li key={post.id}>
              <a className="post-card" href={`#/posts/${post.id}${search ? `?${search}` : ''}`}>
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
      {error && <p role="alert" className="error-message">{error}</p>}
      {!loading && (error || page?.hasNext) && (
        <div className="load-more">
          <button onClick={() => void load(page)}>
            {error ? '다시 시도' : '더 보기'}
          </button>
        </div>
      )}

      {!loading && page && !page.hasNext && posts.length > 0 && (
        <p className="hint">모든 게시글을 확인했습니다.</p>
      )}
    </>
  );
}

