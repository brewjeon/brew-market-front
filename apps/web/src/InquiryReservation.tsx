import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { mutate } from './account';
import { readInquiry } from './inquiryApi';
import MeetingCalendarLink from './MeetingCalendarLink';

type ReservationState = 'AVAILABLE' | 'RESERVED_HERE' | 'RESERVED_ELSEWHERE'
  | 'LEGACY_RESERVED' | 'COMPLETED_HERE' | 'COMPLETED' | 'UNAVAILABLE';

type TradeOutcome = 'TRADED' | 'NOT_TRADED';

type Reservation = {
  state: ReservationState;
  version: number | null;
  meetingAt: string | null;
  meetingPlace: string | null;
  meetingVersion?: number | null;
  meetingConfirmedByBuyer?: boolean;
  buyerCancellationVersion?: number | null;
  canReportTradeOutcome?: boolean;
  buyerTradeOutcome?: TradeOutcome | null;
};
type Action = 'CONFIRM' | 'RESCHEDULE' | 'CANCEL' | 'COMPLETE';
type ReservationChange =
  | { action: 'CONFIRM' | 'RESCHEDULE'; meetingAt: string; meetingPlace: string }
  | { action: 'CANCEL' | 'COMPLETE' };
type AppointmentEdit = { version: number; meetingAt: string; meetingPlace: string };

const meetingTimeFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric', month: 'long', day: 'numeric',
  hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
});

const labels: Record<ReservationState, string> = {
  AVAILABLE: '판매 중',
  RESERVED_HERE: '이 대화에서 예약이 확정되었습니다.',
  RESERVED_ELSEWHERE: '다른 대화에서 예약이 확정되었습니다.',
  LEGACY_RESERVED: '게시글이 기존 방식으로 예약 중입니다.',
  COMPLETED_HERE: '이 대화의 거래가 완료되었습니다.',
  COMPLETED: '게시글의 거래가 완료되었습니다.',
  UNAVAILABLE: '게시글이 삭제되어 예약할 수 없습니다.',
};

const actions: Record<Action, { label: string; confirmation: string }> = {
  CONFIRM: { label: '이 상대와 예약 확정', confirmation: '이 대화 상대와 예약을 확정할까요?' },
  RESCHEDULE: { label: '변경 저장', confirmation: '변경한 시간과 장소를 이 대화방에 공유할까요?' },
  CANCEL: { label: '예약 취소', confirmation: '예약을 취소하고 다시 판매 중으로 바꿀까요?' },
  COMPLETE: { label: '거래 완료', confirmation: '거래를 완료하면 게시글 내용과 상태를 수정할 수 없습니다. 완료할까요?' },
};

const tradeOutcomeLabels: Record<TradeOutcome, string> = {
  TRADED: '거래했어요',
  NOT_TRADED: '거래하지 못했어요',
};

function localMeetingInput(instant: string | null) {
  if (!instant) return '';
  const time = new Date(instant);
  return new Date(time.getTime() - time.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

export default function InquiryReservation({ roomId, update }: { roomId: string; update: number }) {
  const [reservation, setReservation] = useState<Reservation | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [actionError, setActionError] = useState('');
  const [meetingAt, setMeetingAt] = useState('');
  const [meetingPlace, setMeetingPlace] = useState('');
  const [editDraft, setEditDraft] = useState<AppointmentEdit | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const submitting = useRef(false);
  const path = '/' + roomId + '/reservation';

  useEffect(() => {
    const request = new AbortController();
    void readInquiry<Reservation>(path, request.signal)
      .then((result) => {
        if (request.signal.aborted) return;
        setReservation(result);
        if (result.state !== 'RESERVED_HERE' || result.version == null) setEditDraft(null);
        setLoadError(false);
      })
      .catch(() => {
        if (!request.signal.aborted) setLoadError(true);
      });
    return () => request.abort();
  }, [path, update, retry]);

  async function change(request: ReservationChange) {
    const version = request.action === 'RESCHEDULE'
      ? editDraft?.version
      : reservation?.version ?? (request.action === 'CANCEL' ? reservation?.buyerCancellationVersion : null);
    if (version == null || loadError || submitting.current
      || !window.confirm(actions[request.action].confirmation)) return;
    submitting.current = true;
    setBusy(true);
    setActionError('');
    try {
      await mutate('/inquiries' + path, 'PATCH', { ...request, version });
      if (request.action === 'CONFIRM') {
        setMeetingAt('');
        setMeetingPlace('');
      }
      if (request.action === 'RESCHEDULE') setEditDraft(null);
      setReservation(null);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : '예약을 변경하지 못했습니다.');
      if (request.action !== 'RESCHEDULE') setReservation(null);
    } finally {
      setRetry((value) => value + 1);
      setBusy(false);
      submitting.current = false;
    }
  }

  async function confirmMeeting(meetingVersion: number) {
    if (submitting.current || loadError) return;

    submitting.current = true;
    setBusy(true);
    setActionError('');
    try {
      await mutate('/inquiries' + path + '/confirmation', 'PUT', { meetingVersion });
      setReservation(null);
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : '약속을 확인하지 못했습니다.');
    } finally {
      setRetry((value) => value + 1);
      setBusy(false);
      submitting.current = false;
    }
  }

  async function saveTradeOutcome(outcome: TradeOutcome) {
    if (submitting.current || loadError || !reservation?.canReportTradeOutcome) {
      return;
    }

    submitting.current = true;
    setBusy(true);
    setActionError('');

    try {
      await mutate('/inquiries' + path + '/trade-outcome', 'PUT', { outcome });
      setReservation((current) => current && { ...current, canReportTradeOutcome: false, buyerTradeOutcome: outcome });
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : '거래 결과를 남기지 못했습니다.');
    } finally {
      setRetry((value) => value + 1);
      setBusy(false);
      submitting.current = false;
    }
  }

  const canManage = reservation?.version != null && !loadError;
  const reservedHere = reservation?.state === 'RESERVED_HERE' && !loadError;
  const canCancel = canManage || reservation?.buyerCancellationVersion != null;
  const editing = canManage && reservedHere ? editDraft : null;
  const editStale = editing != null && editing.version !== reservation?.version;

  function startEditing() {
    if (reservation?.version == null) return;
    setActionError('');
    setEditDraft({
      version: reservation.version,
      meetingAt: localMeetingInput(reservation.meetingAt),
      meetingPlace: reservation.meetingPlace ?? '',
    });
  }

  function cancelEditing() {
    setEditDraft(null);
    setActionError('');
  }

  function saveAppointment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editStale) return;
    const enteredTime = editing?.meetingAt ?? meetingAt;
    const currentTime = editing && reservation?.meetingAt;
    const time = new Date(currentTime && localMeetingInput(currentTime) === enteredTime ? currentTime : enteredTime);
    const place = (editing?.meetingPlace ?? meetingPlace).trim();
    if (!Number.isFinite(time.getTime()) || time.getTime() <= Date.now()) {
      setActionError('현재보다 늦은 약속 날짜와 시간을 입력해 주세요.');
      return;
    }
    if (!place) {
      setActionError('만날 장소를 입력해 주세요.');
      return;
    }
    void change({ action: editing ? 'RESCHEDULE' : 'CONFIRM', meetingAt: time.toISOString(), meetingPlace: place });
  }

  return (
    <section className="inquiry-reservation" aria-label="거래 예약">
      {loadError ? (
        <div className="inquiry-reservation-retry">
          <p role="alert">예약 상태를 불러오지 못했습니다.</p>
          <button type="button" className="inquiry-reservation-secondary"
            onClick={() => setRetry((value) => value + 1)}>다시 시도</button>
        </div>
      ) : (
        <p className={reservedHere ? 'inquiry-reservation-status confirmed' : 'inquiry-reservation-status'}
          role="status">{reservation ? labels[reservation.state] : '예약 상태를 확인하는 중…'}</p>
      )}
      {(editing || (canManage && reservation?.state === 'AVAILABLE')) && (
        <form onSubmit={saveAppointment}>
          <div className="inquiry-reservation-fields">
            <label>
              만날 날짜와 시간
              <input type="datetime-local" value={editing?.meetingAt ?? meetingAt} required disabled={busy}
                onChange={(event) => {
                  const value = event.target.value;
                  if (editing) setEditDraft({ ...editing, meetingAt: value });
                  else setMeetingAt(value);
                }} />
            </label>
            <label>
              만날 장소
              <input type="text" value={editing?.meetingPlace ?? meetingPlace}
                placeholder="예: 역 2번 출구" required maxLength={200} disabled={busy}
                onChange={(event) => {
                  const value = event.target.value;
                  if (editing) setEditDraft({ ...editing, meetingPlace: value });
                  else setMeetingPlace(value);
                }} />
            </label>
          </div>
          <div className="inquiry-reservation-actions">
            {editing && <button type="button" className="inquiry-reservation-secondary"
              disabled={busy} onClick={cancelEditing}>변경 취소</button>}
            <button type="submit" disabled={busy || editStale}>
              {actions[editing ? 'RESCHEDULE' : 'CONFIRM'].label}
            </button>
          </div>
        </form>
      )}
      {reservedHere && !editing && reservation.meetingAt && reservation.meetingPlace && (
        <dl className="inquiry-meeting">
          <div>
            <dt>만날 날짜와 시간</dt>
            <dd><time dateTime={reservation.meetingAt}>{meetingTimeFormat.format(new Date(reservation.meetingAt))}</time></dd>
          </div>
          <div>
            <dt>만날 장소</dt>
            <dd>{reservation.meetingPlace}</dd>
          </div>
        </dl>
      )}
      {reservedHere && !editing && reservation.meetingAt && reservation.meetingPlace && (
        <MeetingCalendarLink roomId={roomId} meetingAt={reservation.meetingAt} meetingPlace={reservation.meetingPlace} />
      )}
      {reservedHere && !editing && reservation.meetingAt && reservation.meetingPlace
        && reservation.meetingConfirmedByBuyer !== undefined && (
        <div className="inquiry-reservation-actions">
          <p className="inquiry-meeting-confirmation" role="status">
            {reservation.meetingConfirmedByBuyer ? '구매자 확인 완료' : '구매자 확인 대기'}
          </p>
          {!reservation.meetingConfirmedByBuyer && reservation.meetingVersion != null && (
            <button type="button" disabled={busy}
              onClick={() => {
                const version = reservation.meetingVersion;
                if (version != null) void confirmMeeting(version);
              }}>약속 확인</button>
          )}
        </div>
      )}
      {canCancel && reservedHere && !editing && <div className="inquiry-reservation-actions">
        {canManage && (
          <button type="button" className="inquiry-reservation-secondary" disabled={busy}
            onClick={startEditing}>약속 변경</button>
        )}
        <button type="button" className="inquiry-reservation-secondary" disabled={busy}
          onClick={() => void change({ action: 'CANCEL' })}>{actions.CANCEL.label}</button>
        {canManage && (
          <button type="button" disabled={busy}
            onClick={() => void change({ action: 'COMPLETE' })}>{actions.COMPLETE.label}</button>
        )}
      </div>}

      {!loadError && reservation?.canReportTradeOutcome && (
        <div>
          <p className="inquiry-meeting-confirmation">실제로 거래하셨나요?</p>
          <div className="inquiry-reservation-actions">
            <button type="button" className="inquiry-reservation-secondary" disabled={busy}
              onClick={() => void saveTradeOutcome('TRADED')}>{tradeOutcomeLabels.TRADED}</button>
            <button type="button" className="inquiry-reservation-secondary" disabled={busy}
              onClick={() => void saveTradeOutcome('NOT_TRADED')}>{tradeOutcomeLabels.NOT_TRADED}</button>
          </div>
        </div>
      )}

      {!loadError && reservation?.buyerTradeOutcome && (
        <p className="inquiry-meeting-confirmation" role="status">
          내가 남긴 결과 · {tradeOutcomeLabels[reservation.buyerTradeOutcome]}
        </p>
      )}

      {editStale ? (
        <p className="inquiry-reservation-error" role="alert">약속 정보가 바뀌었습니다. 변경을 취소한 뒤 최신 약속을 확인해 주세요.</p>
      ) : actionError && <p className="inquiry-reservation-error" role="alert">{actionError}</p>}
    </section>
  );
}
