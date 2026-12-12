import { ApiError } from '../../posts';
import type { PostSummary } from '../../posts';

export interface PostPage {
  items: PostSummary[];
  hasNext: boolean;
  nextCreatedAt: string | null;
  nextId: number | null;
  nextPrice?: string | null;
}

export type PostSort = 'NEWEST' | 'PRICE_ASC' | 'PRICE_DESC';

export interface PostPriceSearch {
  minPrice: string;
  maxPrice: string;
  sort: PostSort;
}

export interface NeighborhoodFilterOption {
  id: number;
  name: string;
}

export async function fetchNeighborhoods(signal: AbortSignal): Promise<NeighborhoodFilterOption[]> {
  const response = await fetch('/api/neighborhoods', { signal });
  if (!response.ok) throw new ApiError(response.status);
  return response.json();
}

export async function fetchPostPage(
  cursor: PostPage | null, signal: AbortSignal, keyword = '', mine = false, neighborhoodId = '',
  forSaleOnly = false,
  priceSearch?: PostPriceSearch,
): Promise<PostPage> {
  const query = new URLSearchParams();
  if (!mine) query.set('paged', 'true');

  if (keyword) query.set('keyword', keyword);
  if (!mine && neighborhoodId) query.set('neighborhoodId', neighborhoodId);
  if (!mine && forSaleOnly) query.set('forSaleOnly', 'true');
  if (!mine && priceSearch) {
    if (priceSearch.minPrice) query.set('minPrice', priceSearch.minPrice);
    if (priceSearch.maxPrice) query.set('maxPrice', priceSearch.maxPrice);
    if (priceSearch.sort !== 'NEWEST') query.set('sort', priceSearch.sort);
  }

  if (cursor?.nextCreatedAt && cursor.nextId !== null) {
    query.set('beforeTime', cursor.nextCreatedAt);
    query.set('beforeId', String(cursor.nextId));

    if (!mine && priceSearch && priceSearch.sort !== 'NEWEST' && cursor.nextPrice != null) {
      query.set('beforePrice', cursor.nextPrice);
    }
  }

  const path = mine ? '/api/posts/mine' : '/api/posts';
  const url = query.size > 0 ? `${path}?${query}` : path;
  const response = await fetch(url, mine ? { signal, cache: 'no-store' } : { signal });

  if (!response.ok) throw new ApiError(response.status);

  return response.json();
}
