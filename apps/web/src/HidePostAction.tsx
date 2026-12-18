import { useEffect, useState } from 'react';
import { mutate } from './account';

export default function HidePostAction({ postId }: { postId: number }) {
  const [hidden, setHidden] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/hidden-posts/${postId}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error();

        const state = await response.json() as { hidden: boolean };
        if (!controller.signal.aborted) setHidden(state.hidden);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError('숨김 상태를 불러오지 못했습니다.');
      });

    return () => controller.abort();
  }, [postId]);

  async function changeVisibility() {
    if (hidden === null || busy) return;

    setBusy(true);
    setError('');

    try {
      await mutate(`/hidden-posts/${postId}`, hidden ? 'DELETE' : 'POST');
      setHidden(!hidden);
    } catch {
      setError('게시글의 숨김 상태를 변경하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  }

  return <div>
    {hidden !== null && <button type="button" className="secondary" disabled={busy}
      onClick={() => void changeVisibility()}>{hidden ? '다시 표시' : '이 글 숨기기'}</button>}
    {hidden && <p role="status">내 검색 결과에서 숨겼습니다. <a href="#/hidden-posts">숨긴 글 보기</a></p>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
