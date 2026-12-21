import { useState } from 'react';
import { mutate } from './account';
import { reportReasons } from './reportReasons';

export const reportTargetLabels = {
  POST: '게시글',
  ROOM: '대화방',
  MESSAGE: '메시지',
};

export default function ReportForm({ targetType, targetId }: {
  targetType: keyof typeof reportTargetLabels;
  targetId: number | string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState(false);
  const [error, setError] = useState(false);
  const targetLabel = `${reportTargetLabels[targetType]} 신고`;

  if (received) return <p role="status">신고가 접수되었습니다. <a href="#/my-reports">내 신고 보기</a></p>;

  if (!open) {
    return <button type="button" className="secondary" onClick={() => setOpen(true)}>{targetLabel}</button>;
  }

  return (
    <form className="report-form" aria-label={targetLabel} onSubmit={async (event) => {
      event.preventDefault();
      if (!reason || sending) return;

      setSending(true);
      setError(false);

      try {
        await mutate(`/reports/${targetType}/${encodeURIComponent(targetId)}`, 'POST', { reason });
        setReceived(true);
      } catch {
        setError(true);
      } finally {
        setSending(false);
      }
    }}>
      <label>신고 사유
        <select value={reason} onChange={(event) => setReason(event.target.value)} required disabled={sending}>
          <option value="">사유를 선택하세요</option>
          {Object.entries(reportReasons).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <button type="submit" disabled={!reason || sending}>{sending ? '접수 중…' : '신고 제출'}</button>
      <button type="button" className="secondary" disabled={sending} onClick={() => {
        setReason('');
        setError(false);
        setOpen(false);
      }}>취소</button>
      {error && <p role="alert">신고를 접수하지 못했습니다. 다시 시도해 주세요.</p>}
    </form>
  );
}
