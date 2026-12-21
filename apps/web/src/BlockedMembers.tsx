import { useEffect, useState } from 'react';
import { mutate } from './account';
import { readInquiry } from './inquiryApi';

type BlockedMember = { userId: string; nickname: string };

export default function BlockedMembers() {
  const [members, setMembers] = useState<BlockedMember[] | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [unblockingId, setUnblockingId] = useState<string | null>(null);
  const [unblockError, setUnblockError] = useState('');

  useEffect(() => {
    const request = new AbortController();
    void readInquiry<BlockedMember[]>('/contact-blocks', request.signal)
      .then((result) => {
        if (!request.signal.aborted) setMembers(result);
      })
      .catch(() => {
        if (!request.signal.aborted) setLoadError(true);
      });
    return () => request.abort();
  }, [attempt]);

  async function unblock(member: BlockedMember) {
    if (unblockingId !== null) return;
    setUnblockingId(member.userId);
    setUnblockError('');
    try {
      await mutate('/inquiries/contact-blocks/' + member.userId, 'DELETE');
      setMembers((previous) => previous?.filter((item) => item.userId !== member.userId) ?? null);
    } catch {
      setUnblockError('차단을 해제하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setUnblockingId(null);
    }
  }

  return (
    <section aria-labelledby="blocked-members-title">
      <h1 id="blocked-members-title">차단한 회원</h1>
      {loadError ? (
        <>
          <p role="alert">차단한 회원을 불러오지 못했습니다.</p>
          <button type="button" onClick={() => {
            setLoadError(false);
            setAttempt((value) => value + 1);
          }}>다시 시도</button>
        </>
      ) : members === null ? (
        <p role="status">불러오는 중…</p>
      ) : members.length === 0 ? (
        <p>차단한 회원이 없습니다.</p>
      ) : (
        <ul className="report-history">
          {members.map((member) => (
            <li key={member.userId} className="notice">
              <strong>{member.nickname}</strong>
              <div className="actions">
                <button type="button" className="secondary" disabled={unblockingId !== null}
                  aria-label={`${member.nickname} 차단 해제`} onClick={() => void unblock(member)}>
                  {unblockingId === member.userId ? '해제 중…' : '차단 해제'}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {unblockError && <p role="alert">{unblockError}</p>}
    </section>
  );
}
