type CalendarMeeting = {
  uid: string;
  startsAt: Date;
  location: string;
};

const encoder = new TextEncoder();

function calendarText(value: string) {
  return value
    .replaceAll('\\', '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replaceAll(',', '\\,')
    .replaceAll(';', '\\;');
}

function calendarUtc(value: Date) {
  return value.toISOString().replace(/[-:]|\.\d{3}/g, '');
}

function foldCalendarLine(line: string) {
  let result = '';
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result += '\r\n ';
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

export function meetingCalendarFile(meeting: CalendarMeeting, createdAt: Date) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Brew Place//Meeting Export//KO',
    'BEGIN:VEVENT',
    'UID:' + calendarText(meeting.uid),
    'DTSTAMP:' + calendarUtc(createdAt),
    'DTSTART:' + calendarUtc(meeting.startsAt),
    'SUMMARY:브루플레이스 거래 약속',
    'LOCATION:' + calendarText(meeting.location),
    'DESCRIPTION:약속 변경이나 취소는 브루플레이스에서 확인해 주세요.',
    'CLASS:PRIVATE',
    'END:VEVENT',
    'END:VCALENDAR',
  ].map(foldCalendarLine).join('\r\n') + '\r\n';
}
