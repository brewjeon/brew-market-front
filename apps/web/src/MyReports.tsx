import { useCallback, useEffect, useRef, useState } from 'react';
import { reportReasons } from './reportReasons';
import type { ReportReason } from './reportReasons';
import { mutate } from './account';
import { reportTargetLabels } from './ReportForm';

const reviewLabels = {
  PENDING: '접수 완료',
  NEEDS_ACTION: '조치 필요',
  CLOSED: '종료',
  RESOLVED: '조치 완료',
};
type ReviewStatus = keyof typeof reviewLabels;

type ReportEntry = {
  id: string;
  targetType: keyof typeof reportTargetLabels;
  targetId: string;
  title: string | null;
  reason: ReportReason;
  receivedAt: string;
  reviewStatus?: ReviewStatus;
  reportedMessage?: string | null;
};

type ReportPage = {
  items: ReportEntry[];
  nextBeforeTime: string | null;
  nextBeforeId: string | null;
};

type ReportCursor = { beforeTime: string; beforeId: string };

export default function MyReports({ operator = false }: { operator?: boolean }) {
  const [items, setItems] = useState<ReportEntry[]>([]);
  const [next, setNext] = useState<ReportCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [status, setStatus] = useState<ReviewStatus>('PENDING');
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState('');
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async (cursor: ReportCursor | null) => {
    if (request.current) return;

    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError(false);

    try {
      const params = new URLSearchParams(cursor ?? undefined);
      if (operator) params.set('status', status);
      const path = operator ? '/api/reports/operator' : '/api/reports/mine';
      const response = await fetch(params.size ? path + '?' + params : path,
        { signal: controller.signal, cache: 'no-store' });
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
  }, [operator, status]);

  useEffect(() => {
    setItems([]);
    setNext(null);
    void load(null);

    return () => {
      request.current?.abort();
      request.current = null;
    };
  }, [load]);

  async function review(reportId: string, result: Exclude<ReviewStatus, 'PENDING'>) {
    if (reviewingId) return;

    setReviewingId(reportId);
    setReviewError('');

    try {
      await mutate('/reports/operator/' + encodeURIComponent(reportId), 'PATCH', { status: result });
      setItems((previous) => previous.filter((report) => report.id !== reportId));
    } catch (cause) {
      setReviewError(cause instanceof Error ? cause.message : '검토 결과를 기록하지 못했습니다.');
    } finally {
      setReviewingId(null);
    }
  }

  return (
    <section aria-labelledby="my-reports-title">
      <h1 id="my-reports-title">{operator ? '운영자 신고함' : '내 신고'}</h1>
      {operator && (
        <label>검토 상태
          <select value={status} disabled={reviewingId !== null} onChange={(event) => {
            setReviewError('');
            setStatus(event.target.value as ReviewStatus);
          }}>
            <option value="PENDING">검토 대기</option>
            <option value="NEEDS_ACTION">조치 필요</option>
            <option value="RESOLVED">조치 완료</option>
            <option value="CLOSED">종료</option>
          </select>
        </label>
      )}
      {items.length === 0 && !loading && !error && <p>{operator ? '이 상태의 신고가 없습니다.' : '접수한 신고가 없습니다.'}</p>}
      {reviewError && <p role="alert">{reviewError} <button type="button" onClick={() => {
        setReviewError('');
        void load(null);
      }}>새로 조회</button></p>}
      {items.length > 0 && (
        <ul className="report-history">
          {items.map((report) => (
            <li key={report.id} className="notice">
              <strong>{reportTargetLabels[report.targetType]} · {report.title ?? '#' + report.targetId}</strong>
              <p>{reportReasons[report.reason]} · {operator
                ? reviewLabels[report.reviewStatus ?? 'PENDING']
                : report.reviewStatus === 'RESOLVED' ? '조치 완료'
                : report.reviewStatus && report.reviewStatus !== 'PENDING' ? '검토 완료' : '접수 완료'}</p>
              <time dateTime={report.receivedAt}>{new Date(report.receivedAt).toLocaleString('ko-KR')}</time>
              {operator && report.targetType === 'MESSAGE' && (
                <blockquote className="inquiry-bubble">{report.reportedMessage ?? '메시지를 확인할 수 없습니다.'}</blockquote>
              )}
              {operator && status === 'PENDING' && report.reviewStatus === 'PENDING' && (
                <div className="actions">
                  <button type="button" disabled={reviewingId !== null || loading}
                    onClick={() => void review(report.id, 'NEEDS_ACTION')}>조치 필요로 분류</button>
                  <button type="button" className="secondary" disabled={reviewingId !== null || loading}
                    onClick={() => void review(report.id, 'CLOSED')}>신고 종료</button>
                </div>
              )}
              {operator && status === 'NEEDS_ACTION' && report.reviewStatus === 'NEEDS_ACTION' && (
                <div className="actions">
                  <button type="button" disabled={reviewingId !== null || loading}
                    onClick={() => void review(report.id, 'RESOLVED')}>조치 완료 기록</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {loading && <p role="status">신고 내역을 불러오고 있습니다.</p>}
      {error && <p role="alert">신고 내역을 불러오지 못했습니다.</p>}
      {!loading && (error || next) && (
        <button type="button" disabled={reviewingId !== null} onClick={() => void load(next)}>
          {error ? '다시 시도' : '더 보기'}
        </button>
      )}
    </section>
  );
}
