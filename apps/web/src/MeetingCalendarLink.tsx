import { useEffect, useState } from 'react';
import { meetingCalendarFile } from './meetingCalendar';

export default function MeetingCalendarLink({ roomId, meetingAt, meetingPlace }: {
  roomId: number | string;
  meetingAt: string;
  meetingPlace: string;
}) {
  const startsAt = new Date(meetingAt);
  const startsAtMillis = startsAt.getTime();
  const [timeCheckedAt, setTimeCheckedAt] = useState(Date.now);

  useEffect(() => {
    let timer: number | undefined;
    function scheduleExpiry() {
      const remaining = startsAtMillis - Date.now();
      if (!Number.isFinite(remaining) || remaining <= 0) {
        setTimeCheckedAt(Date.now());
      } else {
        timer = window.setTimeout(scheduleExpiry, Math.min(remaining, 2_147_483_647));
      }
    }
    scheduleExpiry();
    return () => window.clearTimeout(timer);
  }, [startsAtMillis]);

  if (!Number.isFinite(startsAtMillis) || startsAtMillis <= Math.max(timeCheckedAt, Date.now())) return null;

  const calendar = meetingCalendarFile({
    uid: 'brew-market-meeting-' + roomId + '@' + window.location.host,
    startsAt,
    location: meetingPlace,
  }, new Date());

  return (
    <a className="meeting-calendar-link" download="brew-market-meeting.ics"
      href={'data:text/calendar;charset=utf-8,' + encodeURIComponent(calendar)}
      onClick={(event) => {
        if (startsAtMillis <= Date.now()) {
          event.preventDefault();
          setTimeCheckedAt(Date.now());
        }
      }}>
      캘린더 파일 받기
    </a>
  );
}
