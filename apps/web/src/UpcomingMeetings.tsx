import { useCallback, useEffect, useRef, useState } from 'react';
import { readInquiry } from './inquiryApi';

type MeetingCursor = { meetingAt: string; roomId: number };
type Meeting = MeetingCursor & { title: string; counterpartNickname: string; meetingPlace: string };
type MeetingPage = { meetings: Meeting[]; next: MeetingCursor | null };

const meetingDate = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
  hour: 'numeric', minute: '2-digit',
});

export default function UpcomingMeetings() {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [next, setNext] = useState<MeetingCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const request = useRef<AbortController | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = useCallback(async (after: MeetingCursor | null) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setError('');

    const query = after ? '?' + new URLSearchParams({
      after: after.meetingAt,
      afterRoomId: String(after.roomId),
    }) : '';
    try {
      const page = await readInquiry<MeetingPage>('/upcoming-meetings' + query, controller.signal);
      if (controller.signal.aborted) return;
      setMeetings((current) => {
        if (!after) return page.meetings;
        const loadedRoomIds = new Set(current.map((meeting) => meeting.roomId));
        return [...current, ...page.meetings.filter((meeting) => !loadedRoomIds.has(meeting.roomId))];
      });
      setNext(page.next);
    } catch {
      if (!controller.signal.aborted) setError('약속을 불러오지 못했습니다.');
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

  useEffect(() => {
    const target = sentinel.current;
    if (!target || !next || loading || error || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) void load(next);
    }, { rootMargin: '160px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [error, load, loading, next]);

  return (
    <section className="upcoming-meetings" aria-label="다가오는 약속">
      {meetings.length > 0 && (
        <ul className="meeting-list">
          {meetings.map((meeting) => (
            <li key={meeting.roomId}>
              <a href={'#/inquiries/' + meeting.roomId}>
                <time dateTime={meeting.meetingAt}>{meetingDate.format(new Date(meeting.meetingAt))}</time>
                <strong>{meeting.title}</strong>
                <span>{meeting.counterpartNickname} · {meeting.meetingPlace}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {loading && <p role="status">약속을 불러오는 중…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && meetings.length === 0 && <p className="inquiry-empty">다가오는 약속이 없습니다.</p>}
      {!loading && (next || error) && (
        <button type="button" className="secondary" onClick={() => void load(next)}>
          {error ? '다시 시도' : '약속 더 보기'}
        </button>
      )}
      {next && <div className="meeting-list-end" ref={sentinel} aria-hidden="true" />}
    </section>
  );
}
