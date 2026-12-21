import { useEffect, useRef, useState } from 'react';
import MeetingList, { type MeetingView } from './MeetingList';
import type { FormEvent } from 'react';
import { mutate } from './account';
import { readInquiry as read, readInquiryRoomForPost } from './inquiryApi';
import type { Room, RoomPage } from './inquiryApi';
import type { PostDetail, PostStatus } from './posts';
import InquiryReservation from './InquiryReservation';
import ReportForm from './ReportForm';

type Message = { id: number; senderId: number; content: string; kind?: 'TEXT' | 'SYSTEM' };
type ContactState = { blockedByMe: boolean; canSend: boolean };
const closedPostMessage = '거래가 완료된 게시글에는 새 문의를 보낼 수 없습니다.';

type InquiryDraft = {
  content: string;
  onChange: (content: string, submittedContent?: string) => void;
};

export function InquiryForm({ send, label, draft }: {
  send: (content: string) => Promise<void>;
  label: string;
  draft?: InquiryDraft;
}) {
  const [localContent, setLocalContent] = useState('');
  const content = draft?.content ?? localContent;
  const setContent = draft?.onChange ?? setLocalContent;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!content.trim() || submitting.current) return;

    submitting.current = true;
    setBusy(true);
    setError('');

    try {
      await send(content);
      if (draft) {
        draft.onChange('', content);
      } else {
        setLocalContent('');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '메시지를 보내지 못했습니다.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <form className="inquiry-composer" onSubmit={submit}>
      <div className="inquiry-composer-row">
        <textarea aria-label="메시지" placeholder="메시지를 입력하세요"
          value={content} onChange={(event) => setContent(event.target.value)}
          maxLength={2000} rows={2} disabled={busy} />
        <button disabled={busy || !content.trim()}>{busy ? '전송 중…' : label}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function PostInquiryLink({ postId, postStatus, inquiryHref }: {
  postId: number;
  postStatus: PostStatus;
  inquiryHref: string;
}) {
  const [roomId, setRoomId] = useState<number | null | undefined>(undefined);

  useEffect(() => {
    const request = new AbortController();

    void readInquiryRoomForPost(postId, request.signal)
      .then((result) => {
        if (!request.signal.aborted) setRoomId(result.roomId);
      })
      .catch(() => {
        // 대화하기 링크로 들어가면 작성 화면에서 다시 확인할 수 있다.
      });

    return () => request.abort();
  }, [postId]);

  if (roomId != null) {
    return <a className="button" href={`#/inquiries/${roomId}`}>대화 이어가기</a>;
  }

  if (roomId === null && postStatus === 'COMPLETED') {
    return <p className="hint">{closedPostMessage}</p>;
  }

  return <a className="button" href={inquiryHref}>{roomId === null ? '대화 신청' : '대화하기'}</a>;
}

export function NewInquiry({ post, postHref, draft }: {
  post: Pick<PostDetail, 'id' | 'title' | 'status'>;
  postHref: string;
  draft: InquiryDraft;
}) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const postId = post.id;

  useEffect(() => {
    const request = new AbortController();
    void readInquiryRoomForPost(postId, request.signal)
      .then(({ roomId }) => {
        if (request.signal.aborted) return;

        if (roomId !== null) {
          window.location.replace('#/inquiries/' + roomId);
        } else {
          setReady(true);
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setError('기존 대화를 확인하지 못했습니다.');
      });

    return () => request.abort();
  }, [postId, attempt]);

  return (
    <section className="detail inquiry-panel">
      <a href={postHref}>← 게시글</a>
      <h1>{post.title}</h1>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button type="button" onClick={() => {
            setError('');
            setAttempt((value) => value + 1);
          }}>다시 시도</button>
        </>
      ) : ready && post.status === 'COMPLETED' ? (
        <p className="hint">{closedPostMessage}</p>
      ) : ready ? (
        <>
          <p className="inquiry-empty">판매자에게 첫 메시지를 보내보세요.</p>
          <InquiryForm label="보내기" draft={draft} send={async (content) => {
            const result = await mutate<{ roomId: number }>('/inquiries', 'POST', { postId, content });
            window.location.replace('#/inquiries/' + result.roomId);
          }} />
        </>
      ) : <p role="status">대화를 확인하는 중…</p>}
    </section>
  );
}

export default function Inquiries({ roomId, userId, draft }: {
  roomId?: string;
  userId: number;
  draft?: InquiryDraft;
}) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [unreadRoomCount, setUnreadRoomCount] = useState(0);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [meetingView, setMeetingView] = useState<MeetingView | null>(null);
  const [listUpdatePending, setListUpdatePending] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [peerLastReadId, setPeerLastReadId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [meetingListUpdate, setMeetingListUpdate] = useState(0);
  const [reservationUpdate, setReservationUpdate] = useState(0);
  const [contact, setContact] = useState<ContactState | null>(null);
  const [contactBusy, setContactBusy] = useState(false);
  const [contactError, setContactError] = useState('');

  const messageList = useRef<HTMLUListElement>(null);
  const readThrough = useRef(0);
  const pendingReads = useRef(new Set<number>());
  const moreRequest = useRef<AbortController | null>(null);
  const lastLoadedMessageId = useRef<number | null>(null);
  const refreshAfterMore = useRef<(() => void) | null>(null);
  const jumpToLatest = useRef(false);

  const lastSentId = messages.reduce<number | undefined>(
    (latest, message) => message.senderId === userId && message.kind !== 'SYSTEM' ? message.id : latest, undefined,
  );

  useEffect(() => {
    if (!roomId) return;

    const request = new AbortController();
    let fetching = false;
    let changed = false;

    async function syncRoom() {
      if (fetching) {
        changed = true;
        return;
      }

      fetching = true;

      try {
        const [history, state, contactState] = await Promise.all([
          read<Message[]>('/' + roomId + '/messages', request.signal),
          read<{ peerLastReadId: number }>('/' + roomId + '/read', request.signal),
          read<ContactState>('/' + roomId + '/contact-block', request.signal),
        ]);

        if (request.signal.aborted) return;

        setMessages(history);
        setContact(contactState);
        setPeerLastReadId((current) => Math.max(current ?? 0, state.peerLastReadId));
        setError('');
      } catch (cause) {
        if (!request.signal.aborted) {
          setError(cause instanceof Error ? cause.message : '대화를 불러오지 못했습니다.');
        }
      } finally {
        fetching = false;

        if (!request.signal.aborted) {
          setLoading(false);

          if (changed) {
            changed = false;
            void syncRoom();
          }
        }
      }
    }

    const updates = new EventSource('/api/inquiries/' + roomId + '/events');
    // 재연결 때도 서버에서 현재 상태를 다시 읽어 연결이 끊긴 동안의 변경을 반영한다.
    function syncAfterEvent() {
      void syncRoom();
      setReservationUpdate((value) => value + 1);
    }
    updates.onopen = syncAfterEvent;
    updates.onmessage = syncAfterEvent;
    function syncOnReturn() {
      if (document.visibilityState === 'visible') void syncRoom();
    }
    document.addEventListener('visibilitychange', syncOnReturn);
    void syncRoom();

    return () => {
      request.abort();
      updates.close();
      document.removeEventListener('visibilitychange', syncOnReturn);
    };
  }, [roomId, refresh]);

  async function changeContactBlock() {
    if (!roomId || !contact || contactBusy) return;
    if (!contact.blockedByMe && !window.confirm('상대방과 새 메시지를 주고받을 수 없게 됩니다. 차단할까요?')) return;

    setContactBusy(true);
    setContactError('');
    try {
      await mutate('/inquiries/' + roomId + '/contact-block', contact.blockedByMe ? 'DELETE' : 'PUT');
      setContact(null);
      setRefresh((value) => value + 1);
    } catch (cause) {
      setContactError(cause instanceof Error ? cause.message : '차단 설정을 변경하지 못했습니다.');
    } finally {
      setContactBusy(false);
    }
  }

  useEffect(() => {
    const list = messageList.current;

    if (!roomId || !list || loading || error) return;

    const observer = new IntersectionObserver((entries) => {
      if (document.visibilityState !== 'visible') return;

      const visibleIds = entries.filter((entry) => entry.isIntersecting)
        .map((entry) => Number(entry.target.getAttribute('data-message-id')));
      const messageId = Math.max(readThrough.current, ...visibleIds);

      if (messageId === readThrough.current || pendingReads.current.has(messageId)) return;

      pendingReads.current.add(messageId);
      void mutate('/inquiries/' + roomId + '/read', 'PUT', { messageId })
        .then(() => { readThrough.current = Math.max(readThrough.current, messageId); })
        .catch(() => { /* 다음 조회에서 다시 읽음 요청을 보낼 수 있다. */ })
        .finally(() => { pendingReads.current.delete(messageId); });
    });

    function observeVisibleTab() {
      observer.disconnect();

      if (document.visibilityState === 'visible') {
        list?.querySelectorAll('[data-message-id]').forEach((item) => observer.observe(item));
      }
    }

    observeVisibleTab();
    document.addEventListener('visibilitychange', observeVisibleTab);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', observeVisibleTab);
    };
  }, [roomId, messages, loading, error]);

  useEffect(() => {
    if (roomId) return;

    const request = new AbortController();
    const query = unreadOnly ? '?unreadOnly=true' : '';
    lastLoadedMessageId.current = null;
    let firstPage: RoomPage | undefined;
    let fetching = false;
    let changed = false;

    async function syncList() {
      if (fetching) {
        changed = true;
        return;
      }

      fetching = true;

      if (moreRequest.current) refreshAfterMore.current = () => void syncList();

      try {
        const page = await read<RoomPage>(query, request.signal);

        if (request.signal.aborted) return;

        setUnreadRoomCount(page.unreadRoomCount);

        const previousRooms = firstPage?.rooms;
        const samePage = previousRooms?.length === page.rooms.length && page.rooms.every((room, index) => {
          const previous = previousRooms[index];
          return room.id === previous.id && room.lastMessageId === previous.lastMessageId
            && room.unreadCount === previous.unreadCount && room.title === previous.title
            && room.postId === previous.postId;
        });
        const preserveList = firstPage && (window.scrollY > 0 || lastLoadedMessageId.current !== null);

        if (preserveList) {
          setListUpdatePending(!samePage);
        }

        if (firstPage && (samePage || preserveList)) {
          const reservations = new Map(page.rooms.map((room) => [room.id, room.reservationConfirmed]));
          let before = page.nextBefore;

          while (before !== null && lastLoadedMessageId.current !== null && before > lastLoadedMessageId.current) {
            const moreQuery = '?before=' + before + (unreadOnly ? '&unreadOnly=true' : '');
            const nextPage = await read<RoomPage>(moreQuery, request.signal);

            if (request.signal.aborted) return;

            nextPage.rooms.forEach((room) => reservations.set(room.id, room.reservationConfirmed));
            before = nextPage.nextBefore;
          }

          setRooms((current) => current.map((room) => {
            const reservationConfirmed = reservations.get(room.id);
            return reservationConfirmed === undefined || reservationConfirmed === room.reservationConfirmed
              ? room : { ...room, reservationConfirmed };
          }));
        } else if (!samePage) {
          moreRequest.current?.abort();
          moreRequest.current = null;

          firstPage = page;
          setRooms(page.rooms);
          setNext(page.nextBefore);
          setListUpdatePending(false);

          if (jumpToLatest.current) {
            jumpToLatest.current = false;
            window.scrollTo(0, 0);
          }
        }

        setError('');
      } catch (cause) {
        if (!request.signal.aborted && !firstPage) {
          setError(cause instanceof Error ? cause.message : '대화를 불러오지 못했습니다.');
        }
      } finally {
        fetching = false;

        if (!request.signal.aborted) {
          if (!moreRequest.current) setLoading(false);

          if (changed) {
            changed = false;
            void syncList();
          }
        }
      }
    }

    const updates = new EventSource('/api/inquiries/events');

    function onListUpdate() {
      setMeetingListUpdate((value) => value + 1);
      void syncList();
    }

    updates.onopen = onListUpdate;
    updates.onmessage = onListUpdate;
    void syncList();

    return () => {
      request.abort();
      moreRequest.current?.abort();
      moreRequest.current = null;
      refreshAfterMore.current = null;
      updates.close();
    };
  }, [roomId, refresh, unreadOnly]);

  function reload() {
    setError('');
    setLoading(true);
    setRefresh((value) => value + 1);
  }

  async function loadMore() {
    if (next === null || loading || moreRequest.current || listUpdatePending) return;

    const request = new AbortController();
    moreRequest.current = request;
    setLoading(true);
    setError('');

    try {
      const query = '?before=' + next + (unreadOnly ? '&unreadOnly=true' : '');
      const page = await read<RoomPage>(query, request.signal);

      if (request.signal.aborted) return;

      lastLoadedMessageId.current = page.rooms[page.rooms.length - 1]?.lastMessageId ?? lastLoadedMessageId.current;
      setRooms((current) => [...current, ...page.rooms.filter((room) => !current.some(({ id }) => id === room.id))]);
      setNext(page.nextBefore);
    } catch {
      if (!request.signal.aborted) setError('다음 대화를 불러오지 못했습니다.');
    } finally {
      if (moreRequest.current === request) {
        moreRequest.current = null;
        setLoading(false);
        const refreshList = refreshAfterMore.current;
        refreshAfterMore.current = null;
        refreshList?.();
      }
    }
  }

  function toggleUnread() {
    jumpToLatest.current = false;
    setLoading(true);
    setError('');
    setRooms([]);
    setNext(null);
    setListUpdatePending(false);
    setUnreadOnly((current) => !current);
  }

  return (
    <section className="detail inquiry-panel">
      {roomId && <a href="#/inquiries">← 내 대화</a>}
      <div className="inquiry-heading">
        <h1>{roomId ? '거래 문의 내역' : '내 대화'}</h1>
        <div className="inquiry-heading-actions">
          {!roomId && (
            <>
              <button
                type="button"
                className="secondary"
                aria-pressed={meetingView === 'upcoming'}
                onClick={() => setMeetingView((current) => current === 'upcoming' ? null : 'upcoming')}
              >
                다가오는 약속
              </button>
              <button
                type="button"
                className="secondary"
                aria-pressed={meetingView === 'unresolved'}
                onClick={() => setMeetingView((current) => current === 'unresolved' ? null : 'unresolved')}
              >
                정리할 약속
              </button>
              {meetingView === null && (
                <button type="button" aria-pressed={unreadOnly} onClick={toggleUnread}>
                  안 읽은 대화 <span className="inquiry-unread">{unreadRoomCount}</span>
                </button>
              )}
            </>
          )}
          <button type="button" className="inquiry-refresh" onClick={reload} disabled={loading && meetingView === null}>새로고침</button>
        </div>
      </div>
      {meetingView === null && loading && <p role="status">불러오는 중…</p>}
      {meetingView === null && error && <p role="alert">{error}</p>}
      {roomId ? (
        <>
          <InquiryReservation key={roomId} roomId={roomId} update={reservationUpdate + refresh} />
          {!error && !loading && <ReportForm targetType="ROOM" targetId={roomId} />}
          {!error && !loading && contact && (
            <button type="button" className="button" disabled={contactBusy} onClick={changeContactBlock}>
              {contact.blockedByMe ? '차단 해제' : '상대방 차단'}
            </button>
          )}
          {contactError && <p role="alert">{contactError}</p>}
          <ul ref={messageList} className="inquiry-messages">{messages.map((message) => {
            const own = message.senderId === userId;
            const receivedMessageId = own ? undefined : message.id;

            if (message.kind === 'SYSTEM') {
              return (
                <li key={message.id} data-message-id={receivedMessageId} className="inquiry-system">
                  <span>{message.content}</span>
                </li>
              );
            }

            return (
              <li key={message.id} data-message-id={receivedMessageId} className={own ? 'inquiry-own' : undefined}>
                {!own && <span className="inquiry-sender">상대방</span>}
                <span className="inquiry-bubble">{message.content}</span>
                {!own && (
                  <details>
                    <summary>메시지 옵션</summary>
                    <ReportForm targetType="MESSAGE" targetId={message.id} />
                  </details>
                )}
                {message.id === lastSentId && peerLastReadId !== null && (
                  <span className="inquiry-receipt">{peerLastReadId >= message.id ? '읽음' : '안 읽음'}</span>
                )}
              </li>
            );
          })}</ul>
          {!error && !loading && contact?.canSend === false && (
            <p className="hint">이 상대와 새 메시지를 주고받을 수 없습니다.</p>
          )}
          {!error && !loading && contact?.canSend && <InquiryForm label="보내기" draft={draft} send={async (content) => {
            await mutate('/inquiries/' + roomId + '/messages', 'POST', { content });
          }} />}
        </>
      ) : meetingView !== null ? (
        <MeetingList key={`${meetingView}:${refresh}`} view={meetingView} update={meetingListUpdate} />
      ) : (
        <>
          {listUpdatePending && (
            <button type="button" className="inquiry-list-update" disabled={loading} onClick={() => {
              jumpToLatest.current = true;
              reload();
            }}>새 메시지 보기</button>
          )}
          {!loading && !error && rooms.length === 0 && (
            <p className="inquiry-empty">{unreadOnly ? '안 읽은 대화가 없습니다.' : '아직 대화가 없습니다.'}</p>
          )}
          <ul className="inquiry-rooms">{rooms.map((room) => (
            <li key={room.id}>
              <a href={'#/inquiries/' + room.id}>
                <span>
                  <strong>{room.title}</strong>
                  <span className="inquiry-preview">{room.lastMessage}</span>
                  {room.reservationConfirmed && <span className="inquiry-reservation-label">예약 확정</span>}
                </span>
                <span className="inquiry-room-actions">
                  {room.unreadCount > 0 && (
                    <span className="inquiry-unread" aria-label={`안 읽은 메시지 ${room.unreadCount}건`}>
                      {room.unreadCount}
                    </span>
                  )}
                  <span aria-hidden="true">›</span>
                </span>
              </a>
            </li>
          ))}</ul>
          {next !== null && (
            <button type="button" onClick={() => void loadMore()} disabled={loading || listUpdatePending}>더보기</button>
          )}
        </>
      )}
    </section>
  );
}
