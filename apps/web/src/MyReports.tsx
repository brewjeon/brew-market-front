import { useCallback, useEffect, useRef, useState } from 'react';
import { reportReasons } from './reportReasons';
import type { ReportReason } from './reportReasons';

type ReportEntry = {
  id: string;
  targetType: 'POST' | 'ROOM';
  targetId: string;
  title: string | null;
  reason: ReportReason;
  receivedAt: string;
};

type ReportPage = {
  items: ReportEntry[];
  nextBeforeTime: string | null;
  nextBeforeId: string | null;
};

type ReportCursor = { beforeTime: string; beforeId: string };

export default function MyReports() {
  const [items, setItems] = useState<ReportEntry[]>([]);
  const [next, setNext] = useState<ReportCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor: ReportCursor | null) => {
    if (request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(false);

    try {
      const query = cursor ? '?' + new URLSearchParams(cursor).toString() : '';
      const response = await fetch('/api/reports/mine' + query, { signal: controller.signal, cache: 'no-store' });
      if (!response.ok) throw new Error('신고 내역 조회 실패');

      const page = await response.json() as ReportPage;
      if (controller.signal.aborted) return;

      setItems((previous) => cursor ? [...previous, ...page.items] : page.items);
      setNext(page.nextBeforeTime && page.nextBeforeId
        ? { beforeTime: page.nextBeforeTime, beforeId: page.nextBeforeId }
        : null);
    } catch {
      if (!controller.signal.aborted) setError(true);
    } finally {
      if (request.current === controller) {
        request.current = null;
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void load(null);

    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [load]);

  return (
    <section aria-labelledby="my-reports-title">
      <h1 id="my-reports-title">내 신고</h1>
      {items.length === 0 && !loading && !error && <p>접수한 신고가 없습니다.</p>}
      {items.length > 0 && (
        <ul className="report-history">
          {items.map((report) => (
            <li key={report.id} className="notice">
              <strong>{report.targetType === 'POST' ? '게시글' : '대화방'} · {report.title ?? '#' + report.targetId}</strong>
              <p>{reportReasons[report.reason]} · 접수 완료</p>
              <time dateTime={report.receivedAt}>{new Date(report.receivedAt).toLocaleString('ko-KR')}</time>
            </li>
          ))}
        </ul>
      )}
      {loading && <p role="status">신고 내역을 불러오고 있습니다.</p>}
      {error && <p role="alert">신고 내역을 불러오지 못했습니다.</p>}
      {!loading && (error || next) && (
        <button type="button" onClick={() => void load(next)}>{error ? '다시 시도' : '더 보기'}</button>
      )}
    </section>
  );
}
