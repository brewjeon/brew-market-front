import { useState } from 'react';
import { mutate } from './account';

const reasons = [
  ['FRAUD', '사기 또는 허위 정보'],
  ['ABUSE', '욕설 또는 괴롭힘'],
  ['PROHIBITED_ITEM', '거래 금지 물품'],
  ['SPAM', '광고 또는 도배'],
  ['OTHER', '기타'],
];

export default function ReportForm({ targetType, targetId }: {
  targetType: 'POST' | 'ROOM';
  targetId: number | string;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [sending, setSending] = useState(false);
  const [received, setReceived] = useState(false);
  const [error, setError] = useState(false);
  const targetLabel = targetType === 'POST' ? '게시글 신고' : '대화방 신고';

  if (received) return <p role="status">신고가 접수되었습니다.</p>;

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
          {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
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
