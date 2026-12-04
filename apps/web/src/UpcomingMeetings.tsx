import { useCallback, useEffect, useRef, useState } from 'react';
import { readInquiry } from './inquiryApi';

type MeetingCursor = {
  meetingAt: string;
  roomId: number;
};

type Meeting = MeetingCursor & {
  title: string;
  counterpartNickname: string;
  meetingPlace: string;
  viewerIsBuyer?: boolean;
  meetingConfirmedByBuyer?: boolean;
};

type MeetingPage = {
  meetings: Meeting[];
  next: MeetingCursor | null;
};

const meetingDate = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  hour: 'numeric',
  minute: '2-digit',
});

export default function UpcomingMeetings({ update }: { update: number }) {
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [next, setNext] = useState<MeetingCursor | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [handledUpdate, setHandledUpdate] = useState(update);

  const request = useRef<AbortController | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const failedRefresh = useRef(false);

  const refreshPending = handledUpdate !== update;

  const load = useCallback(async (after: MeetingCursor | null, minimumCount = 1) => {
    if (request.current) {
      return;
    }

    const controller = new AbortController();
    request.current = controller;

    setLoading(true);
    setError('');

    try {
      let cursor = after;
      const loaded = new Map<number, Meeting>();

      do {
        const query = cursor
          ? '?' + new URLSearchParams({
              after: cursor.meetingAt,
              afterRoomId: String(cursor.roomId),
            })
          : '';

        const page: MeetingPage = await readInquiry('/upcoming-meetings' + query, controller.signal);

        if (controller.signal.aborted) {
          return;
        }

        page.meetings.forEach((meeting) => loaded.set(meeting.roomId, meeting));
        cursor = page.next;
      } while (cursor && loaded.size < minimumCount);

      const loadedMeetings = [...loaded.values()];

      setMeetings((current) => {
        if (!after) {
          return loadedMeetings;
        }

        const loadedRoomIds = new Set(current.map((meeting) => meeting.roomId));

        return [...current, ...loadedMeetings.filter((meeting) => !loadedRoomIds.has(meeting.roomId))];
      });

      setNext(cursor);
    } catch {
      if (!controller.signal.aborted) {
        failedRefresh.current = after === null;
        setError('약속을 불러오지 못했습니다.');
      }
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
    if (!refreshPending || loading) {
      return;
    }

    const timer = window.setTimeout(() => {
      if (request.current) {
        return;
      }

      setHandledUpdate(update);
      void load(null, meetings.length);
    }, 150);

    return () => window.clearTimeout(timer);
  }, [load, loading, meetings.length, refreshPending, update]);

  useEffect(() => {
    const target = sentinel.current;

    if (
      !target || !next || loading || refreshPending || error
      || typeof IntersectionObserver === 'undefined'
    ) {
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      if (entries.some(({ isIntersecting }) => isIntersecting)) {
        void load(next);
      }
    }, { rootMargin: '160px' });

    observer.observe(target);

    return () => observer.disconnect();
  }, [error, load, loading, next, refreshPending]);

  return (
    <section className="upcoming-meetings" aria-label="다가오는 약속">
      {meetings.length > 0 && (
        <ul className="meeting-list">
          {meetings.map((meeting) => (
            <li key={meeting.roomId}>
              <a href={'#/inquiries/' + meeting.roomId}>
                <time dateTime={meeting.meetingAt}>
                  {meetingDate.format(new Date(meeting.meetingAt))}
                </time>
                <strong>{meeting.title}</strong>
                <span>{meeting.counterpartNickname} · {meeting.meetingPlace}</span>

                {meeting.meetingConfirmedByBuyer !== undefined && meeting.viewerIsBuyer !== undefined && (
                  <small className="inquiry-reservation-label">
                    {meeting.meetingConfirmedByBuyer
                      ? '확인 완료'
                      : meeting.viewerIsBuyer ? '확인 필요' : '구매자 확인 대기'}
                  </small>
                )}
              </a>
            </li>
          ))}
        </ul>
      )}

      {loading && <p role="status">약속을 불러오는 중…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && !error && meetings.length === 0 && (
        <p className="inquiry-empty">다가오는 약속이 없습니다.</p>
      )}

      {!loading && (next || error) && (
        <button
          type="button"
          className="secondary"
          disabled={refreshPending}
          onClick={() => void (error && failedRefresh.current ? load(null, meetings.length) : load(next))}
        >
          {error ? '다시 시도' : '약속 더 보기'}
        </button>
      )}

      {next && <div className="meeting-list-end" ref={sentinel} aria-hidden="true" />}
    </section>
  );
}
