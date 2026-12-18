import { useEffect, useState } from 'react';
import { ApiError, formatPrice, statusLabel } from './posts';
import type { PostSummary } from './posts';
import PostImage from './PostImage';
import { mutate } from './account';

type FavoritePage = { items: PostSummary[]; hasNext: boolean; nextId: number | null };

export default function FavoriteList({ hidden = false }: { hidden?: boolean }) {
  const [items, setItems] = useState<PostSummary[]>([]);
  const [page, setPage] = useState<FavoritePage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [restoringId, setRestoringId] = useState<number | null>(null);
  const title = hidden ? '숨긴 글' : '관심글';
  const endpoint = hidden ? '/hidden-posts' : '/favorites';

  async function load(beforeId?: number, signal?: AbortSignal) {
    setLoading(true);
    setError('');
    try {
      const query = beforeId ? `?beforeId=${beforeId}` : '';
      const response = await fetch(`/api${endpoint}${query}`, { signal, cache: 'no-store' });
      if (!response.ok) throw new ApiError(response.status);
      const result = await response.json() as FavoritePage;
      setItems((previous) => beforeId ? [...previous, ...result.items] : result.items);
      setPage(result);
    } catch {
      if (!signal?.aborted) setError(`${title}을 불러오지 못했습니다. 다시 시도해 주세요.`);
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    void load(undefined, controller.signal);
    return () => controller.abort();
  }, []);

  async function restore(postId: number) {
    if (restoringId !== null || loading) return;

    setRestoringId(postId);
    setRestoreError('');
    try {
      await mutate('/hidden-posts/' + postId, 'DELETE');
      setItems((previous) => previous.filter((item) => item.id !== postId));
    } catch {
      setRestoreError('게시글을 다시 표시하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setRestoringId(null);
    }
  }

  return <section aria-label={title}>
    <div className="section-heading"><h1>{title}</h1></div>
    {items.length === 0 && !loading && !error && !page?.hasNext
      && <p>{hidden ? '숨긴 글이 없습니다.' : '저장한 관심글이 없습니다.'}</p>}
    {restoreError && <p role="alert">{restoreError}</p>}
    <ul className={hidden ? 'post-grid hidden-posts-grid' : 'post-grid'}>{items.map((post) => <li key={post.id}>
      <a className="post-card" href={`#/posts/${post.id}`}>
        <PostImage url={post.imageUrl} title={post.title} />
        <span className={`badge ${post.status}`}>{statusLabel[post.status]}</span>
        <h2>{post.title}</h2><p className="price">{formatPrice(post.price)}</p>
      </a>
      {hidden && <button type="button" className="secondary" disabled={loading || restoringId !== null}
        aria-label={post.title + ' 다시 표시'} onClick={() => void restore(post.id)}>다시 표시</button>}
    </li>)}</ul>
    {loading && <p role="status">{title}을 불러오고 있습니다.</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && (error || page?.hasNext) && <button disabled={restoringId !== null} onClick={() => void load(page?.nextId ?? undefined)}>
      {error ? '다시 시도' : '더 보기'}
    </button>}
  </section>;
}
