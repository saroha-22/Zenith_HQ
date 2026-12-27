import { useEffect, useRef, useState } from 'react';
import CharacterAvatar from './CharacterAvatar';

const MAX_MESSAGE_LEN = 200;
const CHAT_TTL_MS = 10 * 60 * 1000; // Auto-delete messages after 10 minutes
const EMOJIS = [
  '😀', '😂', '😊', '😎', '🥳',
  '🤔', '👍', '👎', '❤️', '🔥',
  '🎉', '✨', '👏', '🙌', '👋',
  '📚', '💻', '☕', '🎓', '🚀',
];

function formatTime(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function setChatInputActive(active) {
  window.dispatchEvent(new CustomEvent('zenith:chat-focus', { detail: active }));
}

export default function PublicChat({ socket }) {
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 900,
  );
  const [messages, setMessages] = useState([]);
  const [unread, setUnread] = useState(0);
  const [text, setText] = useState('');
  const [showEmojis, setShowEmojis] = useState(false);
  const [rateHint, setRateHint] = useState('');

  const listEndRef = useRef(null);
  const inputRef = useRef(null);
  const collapsedRef = useRef(false);
  const lastSendRef = useRef(0);

  useEffect(() => {
    collapsedRef.current = collapsed;
  }, [collapsed]);

  useEffect(() => {
    if (!socket) return;

    const filterFresh = (list, cutoff = Date.now() - CHAT_TTL_MS) =>
      list.filter((m) => m && typeof m.ts === 'number' && m.ts > cutoff);

    const handleHistory = (list) => {
      if (Array.isArray(list)) {
        setMessages(filterFresh(list).slice(-50));
      }
    };

    const handleMessage = (msg) => {
      if (!msg || typeof msg.text !== 'string') return;
      setMessages((prev) => filterFresh([...prev.slice(-49), msg]));
      if (collapsedRef.current && msg.senderId !== socket.id) {
        setUnread((n) => n + 1);
      }
    };

    const handlePrune = ({ cutoff } = {}) => {
      const limit = typeof cutoff === 'number' ? cutoff : Date.now() - CHAT_TTL_MS;
      setMessages((prev) => filterFresh(prev, limit));
    };

    socket.on('chat:history', handleHistory);
    socket.on('chat:message', handleMessage);
    socket.on('chat:prune', handlePrune);

    const pruneTimer = setInterval(() => {
      setMessages((prev) => {
        const next = filterFresh(prev);
        return next.length === prev.length ? prev : next;
      });
    }, 15 * 1000);

    return () => {
      clearInterval(pruneTimer);
      socket.off('chat:history', handleHistory);
      socket.off('chat:message', handleMessage);
      socket.off('chat:prune', handlePrune);
      setChatInputActive(false);
    };
  }, [socket]);

  useEffect(() => {
    if (!collapsed && listEndRef.current) {
      listEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, collapsed]);

  const handleToggleCollapse = () => {
    setCollapsed((prev) => {
      const next = !prev;
      if (!next) setUnread(0);
      return next;
    });
  };

  const handleSend = (e) => {
    e.preventDefault();
    if (!socket) return;
    const trimmed = text.trim().slice(0, MAX_MESSAGE_LEN);
    if (!trimmed) return;

    const now = Date.now();
    if (now - lastSendRef.current < 1000) {
      setRateHint('Wait 1 second between messages.');
      return;
    }

    lastSendRef.current = now;
    setRateHint('');
    socket.emit('chat:send', { text: trimmed });
    setText('');
    setShowEmojis(false);
    inputRef.current?.focus();
  };

  const handleEmojiClick = (emoji) => {
    setText((prev) => `${prev}${emoji}`.slice(0, MAX_MESSAGE_LEN));
    inputRef.current?.focus();
  };

  const handleInputKey = (e) => {
    // Keep WASD, Arrow keys, and Space working inside the input and out of Phaser
    e.stopPropagation();
  };

  return (
    <section className={`public-chat${collapsed ? ' collapsed' : ''}`} aria-label="Public Chat">
      <div className="chat-header">
        <div className="chat-title-row">
          <h2 className="chat-title">Public Chat</h2>
          {collapsed && unread > 0 && (
            <span className="chat-unread" aria-label={`${unread} unread messages`}>
              {unread > 99 ? '99+' : unread}
            </span>
          )}
        </div>
        <button
          className="chat-toggle"
          type="button"
          onClick={handleToggleCollapse}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand public chat' : 'Collapse public chat'}
        >
          {collapsed ? '+' : '−'}
        </button>
      </div>

      {!collapsed && (
        <>
          <div className="chat-messages" role="log" aria-live="polite">
            {messages.length === 0 ? (
              <p className="chat-empty">No messages yet. Messages auto-delete after 10 minutes.</p>
            ) : (
              messages.map((m) => (
                <div key={m.id} className="chat-message">
                  <div className="chat-msg-meta">
                    <span className="chat-avatar" aria-hidden="true">
                      <CharacterAvatar
                        characterId={m.characterId || m.face}
                        color={m.color || '#38bdf8'}
                        size={22}
                      />
                    </span>
                    <span
                      className="chat-author"
                      style={{ color: m.color || '#38bdf8' }}
                    >
                      {m.name || 'Student'}
                    </span>
                    <span className="chat-time">{formatTime(m.ts)}</span>
                  </div>
                  <p className="chat-text">{m.text}</p>
                </div>
              ))
            )}
            <div ref={listEndRef} />
          </div>

          {showEmojis && (
            <div className="chat-emoji-picker" role="group" aria-label="Common emojis">
              {EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  className="chat-emoji-btn"
                  onClick={() => handleEmojiClick(emoji)}
                  aria-label={`Insert ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          {rateHint && <p className="chat-rate-hint">{rateHint}</p>}

          <form className="chat-form" onSubmit={handleSend}>
            <button
              type="button"
              className="chat-emoji-toggle"
              onClick={() => setShowEmojis((prev) => !prev)}
              aria-label="Toggle emoji picker"
              aria-expanded={showEmojis}
            >
              😊
            </button>
            <input
              ref={inputRef}
              type="text"
              className="chat-input"
              placeholder="Message everyone..."
              maxLength={MAX_MESSAGE_LEN}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onFocus={() => setChatInputActive(true)}
              onBlur={() => setChatInputActive(false)}
              onKeyDown={handleInputKey}
              onKeyUp={handleInputKey}
              onKeyPress={handleInputKey}
            />
            <button
              type="submit"
              className="chat-send"
              disabled={!text.trim()}
            >
              Send
            </button>
          </form>
        </>
      )}
    </section>
  );
}
