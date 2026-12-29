import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { mutate } from './account';
import { fetchVerifiedNeighborhoods } from './verifiedNeighborhoods';
import type { VerifiedNeighborhood } from './verifiedNeighborhoods';

type Activity = {
  id: string;
  title: string;
  meetingPlace: string | null;
  startsAt: string;
  mine: boolean;
  matched: boolean;
  cancelled: boolean;
  applicationState: 'NOT_APPLIED' | 'PENDING' | 'ACCEPTED' | 'CLOSED';
};
type Applicant = { id: string; nickname: string; accepted: boolean };

async function read<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('/api/activities' + path, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('활동 정보를 불러오지 못했습니다.');
  return response.json();
}

export default function NeighborhoodActivities() {
  const [neighborhoods, setNeighborhoods] = useState<VerifiedNeighborhood[] | null>(null);
  const [neighborhoodId, setNeighborhoodId] = useState<number>();
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<string>();
  const [applicants, setApplicants] = useState<Applicant[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [neighborhoodError, setNeighborhoodError] = useState(false);
  const [activityError, setActivityError] = useState(false);
  const [applicantError, setApplicantError] = useState(false);
  const [actionError, setActionError] = useState('');

  useEffect(() => {
    if (neighborhoods !== null) return;
    const request = new AbortController();
    void fetchVerifiedNeighborhoods(request.signal).then((options) => {
      if (request.signal.aborted) return;
      setNeighborhoods(options);
      setNeighborhoodId(options[0]?.id);
    }).catch(() => {
      if (!request.signal.aborted) setNeighborhoodError(true);
    });
    return () => request.abort();
  }, [neighborhoods, revision]);

  useEffect(() => {
    if (neighborhoodId === undefined) return;
    const request = new AbortController();
    setActivityError(false);
    void read<Activity[]>('?neighborhoodId=' + neighborhoodId, request.signal).then((items) => {
      if (!request.signal.aborted) setActivities(items);
    }).catch(() => {
      if (!request.signal.aborted) setActivityError(true);
    });
    return () => request.abort();
  }, [neighborhoodId, revision]);

  useEffect(() => {
    if (!selectedActivity) return;
    const request = new AbortController();
    setApplicantError(false);
    void read<Applicant[]>('/' + selectedActivity + '/applicants', request.signal).then((items) => {
      if (!request.signal.aborted) setApplicants(items);
    }).catch(() => {
      if (!request.signal.aborted) setApplicantError(true);
    });
    return () => request.abort();
  }, [selectedActivity, revision]);

  async function change(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setActionError('');
    try {
      await action();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : '변경사항을 저장하지 못했습니다.');
    } finally {
      setRevision((value) => value + 1);
      setBusy(false);
    }
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (neighborhoodId === undefined) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const startsAt = new Date(String(data.get('startsAt')));
    if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) {
      setActionError('현재보다 늦은 약속 시간을 입력해 주세요.');
      return;
    }
    void change(async () => {
      await mutate('/activities', 'POST', {
        neighborhoodId, startsAt: startsAt.toISOString(),
        title: String(data.get('title')).trim(), meetingPlace: String(data.get('meetingPlace')).trim(),
      });
      form.reset();
    });
  }

  function reload() {
    setNeighborhoodError(false);
    setActivityError(false);
    setApplicantError(false);
    setRevision((value) => value + 1);
  }

  return (
    <section aria-labelledby="activities-title">
      <h1 id="activities-title">동네 활동</h1>
      {neighborhoodError && <p role="alert">인증한 동네를 불러오지 못했습니다. <button onClick={reload}>다시 시도</button></p>}
      {neighborhoods === null && !neighborhoodError && <p role="status">인증한 동네를 불러오는 중…</p>}
      {neighborhoods?.length === 0 && <p>먼저 <a href="#/my-neighborhoods">내 동네를 인증</a>해 주세요.</p>}
      {neighborhoodId !== undefined && (
        <>
          <label>인증 동네 <select value={neighborhoodId} disabled={busy} onChange={(event) => {
            setNeighborhoodId(Number(event.target.value));
            setActivities(null);
            setSelectedActivity(undefined);
            setApplicants(null);
            setActionError('');
          }}>
            {neighborhoods?.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
          </select></label>
          <form className="notice" onSubmit={create}>
            <h2>활동 모집하기</h2>
            <label>활동 이름 <input name="title" maxLength={100} required /></label>
            <label>만날 시간 <input name="startsAt" type="datetime-local" required /></label>
            <label>만날 장소 <input name="meetingPlace" maxLength={200} required /></label>
            <button type="submit" disabled={busy}>모집 올리기</button>
          </form>
          <button type="button" className="secondary" disabled={busy} onClick={reload}>목록 새로고침</button>
          {actionError && <p role="alert">{actionError}</p>}
          {activityError ? <p role="alert">활동 목록을 불러오지 못했습니다.</p>
            : activities === null ? <p role="status">활동을 불러오는 중…</p>
              : activities.length === 0 && <p>예정된 동네 활동이 없습니다.</p>}
          <ul className="report-history">
            {activities?.map((activity) => (
              <li key={activity.id} className="notice">
                <h2>{activity.title}</h2>
                <time dateTime={activity.startsAt}>{new Date(activity.startsAt).toLocaleString('ko-KR')}</time>
                {!activity.cancelled && <p>{activity.meetingPlace ?? '만날 장소는 참가 확정 후 볼 수 있습니다.'}</p>}
                {activity.cancelled ? <p>활동 취소</p> : activity.mine ? (
                  <>
                    <p>{activity.matched ? '매칭 완료' : '모집 중'}</p>
                    <button type="button" className="secondary" disabled={busy} onClick={() => {
                      if (window.confirm('이 활동을 취소할까요? 참가 신청자에게 취소 상태가 표시됩니다.')) {
                        void change(() => mutate<void>('/activities/' + activity.id + '/cancellation', 'PUT'));
                      }
                    }}>활동 취소</button>
                    <button type="button" disabled={busy}
                      aria-expanded={selectedActivity === activity.id}
                      onClick={() => {
                        setApplicants(null);
                        setApplicantError(false);
                        setSelectedActivity(selectedActivity === activity.id ? undefined : activity.id);
                      }}>신청자 보기</button>
                    {selectedActivity === activity.id && (
                      applicantError ? <p role="alert">신청자를 불러오지 못했습니다.</p>
                        : applicants === null ? <p role="status">신청자를 불러오는 중…</p>
                          : applicants.length === 0 ? <p>아직 신청자가 없습니다.</p>
                            : <ul>{applicants.map((applicant) => (
                              <li key={applicant.id}>{applicant.nickname} {applicant.accepted ? '수락 완료'
                                : !activity.matched && <button type="button" disabled={busy}
                                  onClick={() => void change(() => mutate<void>(
                                    '/activities/' + activity.id + '/applicants/' + applicant.id + '/accept', 'PUT',
                                  ))}>수락</button>}
                              </li>
                            ))}</ul>
                    )}
                  </>
                ) : activity.applicationState === 'NOT_APPLIED' ? (
                  <button type="button" disabled={busy} onClick={() => void change(() => mutate<void>(
                    '/activities/' + activity.id + '/application', 'PUT',
                  ))}>참가 신청</button>
                ) : activity.applicationState === 'PENDING' ? (
                  <>
                    <p>신청 완료 · 응답 대기</p>
                    <button type="button" className="secondary" disabled={busy}
                      onClick={() => void change(() => mutate<void>(
                        '/activities/' + activity.id + '/application', 'DELETE',
                      ))}>신청 취소</button>
                  </>
                ) : <p>{activity.applicationState === 'ACCEPTED' ? '참가 확정' : '모집 마감'}</p>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
