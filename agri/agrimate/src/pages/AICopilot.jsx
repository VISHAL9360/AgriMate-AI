import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bot, Send, Mic, Trash2, Sparkles, AlertCircle, RefreshCw,
  ChevronRight, ThumbsUp, ThumbsDown, Copy, Volume2, Check,
} from 'lucide-react';
import { aiApi } from '../api';
import { useLang } from '../i18n/LangContext';
import { useAuth } from '../context/AuthContext';
import AgriBot3D from '../components/ui3d/AgriBot3D';

const initialMessages = [
  { id: 1, role: 'user', text: 'What is the best crop for Punjab in October?' },
  {
    id: 2,
    role: 'ai',
    text: 'For Punjab in October (early Rabi season), I recommend:\n\n🌾 **Wheat** — HD-2967 or PBW-550 are ideal varieties. Sow between Oct 15–Nov 5 for best yield (22–28 q/acre).\n\n🌱 **Mustard** — Pusa Bold or RH-30 for intercropping. Yield 12–15 q/acre, profit ₹22,000+/acre.\n\n💡 **Tip:** Apply DAP @ 2 bags/acre as basal dose. Current wheat MSP is ₹2,275/qtl.',
    chips: ['Best wheat variety?', 'When to sow mustard?', 'DAP dosage guide'],
  },
  { id: 3, role: 'user', text: 'How much water does wheat need?' },
  {
    id: 4,
    role: 'ai',
    text: '💧 **Wheat Irrigation Schedule for Punjab:**\n\nWheat needs 4–6 irrigations totalling 40–50 cm water.\n\n• **CRI Stage** (21 days): 1st irrigation — critical\n• **Tillering** (40–45 days): 2nd irrigation\n• **Jointing** (65 days): 3rd irrigation\n• **Flowering** (90 days): 4th — most critical\n• **Milky stage** (105 days): 5th irrigation\n\n📊 Monitor soil moisture closely before scheduling your next irrigation.',
    chips: ['Check soil moisture', 'Set irrigation reminder', 'Drip vs flood irrigation'],
  },
];

const FOLLOW_UP = ['Best wheat variety?', 'Soil health tips', 'Market prices today', 'Pest forecast'];

const fmt = (txt) =>
  String(txt || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong style="color:#153B24;font-weight:800">$1</strong>')
    .replace(/(^|[\s(])_([^_\n]+?)_(?=$|[\s.,!?:;)])/g, '$1<em>$2</em>')
    .replace(/(^|\n)[*-]\s+/g, '$1• ')
    .replace(/\n/g, '<br/>');

function useTypingEffect(text, enabled) {
  const [displayed, setDisplayed] = useState(() => (enabled ? '' : text));
  const [done, setDone] = useState(() => !enabled);

  useEffect(() => {
    if (!enabled) return;
    let i = 0;
    const id = setInterval(() => {
      i += 5;
      setDisplayed(text.slice(0, i));
      if (i >= text.length) {
        clearInterval(id);
        setDone(true);
      }
    }, 14);
    return () => clearInterval(id);
  }, [text, enabled]);

  return { displayed: enabled ? displayed : text, done: enabled ? done : true };
}

function AIMessage({ msg, isLatest, onChip }) {
  const { displayed, done } = useTypingEffect(msg.text, isLatest);
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState(null);

  const handleCopy = () => {
    navigator.clipboard?.writeText(msg.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const handleSpeak = () => {
    if (!window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(msg.text.replace(/\*\*/g, ''));
    utt.lang = 'en-IN';
    utt.rate = 0.94;
    window.speechSynthesis.speak(utt);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: '85%' }}>
      <div
        className="chat-bubble-ai"
        style={{ fontSize: 14, lineHeight: 1.7 }}
        dangerouslySetInnerHTML={{ __html: fmt(displayed) }}
      />

      {!done && (
        <motion.span
          animate={{ opacity: [1, 0] }}
          transition={{ duration: 0.5, repeat: Infinity }}
          style={{ display: 'inline-block', width: 2, height: 14, background: '#2E6F40', borderRadius: 1 }}
        />
      )}

      {done && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', gap: 7, flexWrap: 'wrap' }}>
              {(msg.chips || FOLLOW_UP.slice(0, 3)).map((chip) => (
                <button
                  key={chip}
                  onClick={() => onChip(chip)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    background: 'rgba(255,255,255,0.88)',
                    border: '1px solid rgba(23,62,39,0.14)',
                    borderRadius: 999,
                    padding: '5px 12px',
                    fontSize: 12,
                    fontWeight: 600,
                    color: '#1F5132',
                    cursor: 'pointer',
                  }}
                >
                  <ChevronRight size={11} /> {chip}
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                onClick={() => setVote('up')}
                aria-label="Helpful"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: vote === 'up' ? '#2E8B4E' : '#7D9682' }}
              >
                <ThumbsUp size={14} />
              </button>
              <button
                onClick={() => setVote('down')}
                aria-label="Not helpful"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: vote === 'down' ? '#D64545' : '#7D9682' }}
              >
                <ThumbsDown size={14} />
              </button>
              <button
                onClick={handleCopy}
                aria-label="Copy response"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: copied ? '#2E8B4E' : '#7D9682' }}
              >
                {copied ? <Check size={14} /> : <Copy size={14} />}
              </button>
              <button
                onClick={handleSpeak}
                aria-label="Speak response"
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#7D9682' }}
              >
                <Volume2 size={14} />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </div>
  );
}

function ThinkingBubble() {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, #173E27, #2E6F40)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Bot size={16} color="#FFFFFF" />
      </div>
      <div className="chat-bubble-ai" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="typing-dot"
            style={{ width: 7, height: 7, borderRadius: '50%', background: '#2E6F40', display: 'inline-block' }}
          />
        ))}
        <span style={{ fontSize: 12, color: '#49684B', fontWeight: 600 }}>Analyzing your query...</span>
      </div>
    </motion.div>
  );
}

export default function AICopilot() {
  const [messages, setMessages] = useState(initialMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [latestAIId, setLatestAIId] = useState(null);
  const [error, setError] = useState(null);
  const { lang, t } = useLang();
  const { user } = useAuth();
  const bottomRef = useRef(null);
  const msgIdRef = useRef(100);
  const nextId = () => {
    msgIdRef.current += 1;
    return msgIdRef.current;
  };

  const initials =
    user?.name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'FM';

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const send = async (txt) => {
    const text = (txt || input).trim();
    if (!text) return;
    setInput('');
    setError(null);
    setMessages((m) => [...m, { id: nextId(), role: 'user', text }]);
    setLoading(true);
    try {
      const { text: reply, chips } = await aiApi.chat(text, lang);
      const aiId = nextId();
      setMessages((m) => [
        ...m,
        {
          id: aiId,
          role: 'ai',
          text: reply,
          chips: chips || ['Tell me more', 'Set a reminder', 'Market outlook'],
        },
      ]);
      setLatestAIId(aiId);
    } catch {
      setError('Connection lost. Please try again.');
      setMessages((m) => [...m, { id: nextId(), role: 'error', text: 'Connection lost. Please try again.' }]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = () => {
    if (listening) {
      setListening(false);
      return;
    }
    setListening(true);
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      const rec = new SpeechRecognition();
      rec.lang = 'en-IN';
      rec.onresult = (ev) => {
        const spoken = ev.results?.[0]?.[0]?.transcript;
        setListening(false);
        if (spoken) send(spoken);
      };
      rec.onerror = () => setListening(false);
      rec.onend = () => setListening(false);
      rec.start();
    } else {
      setTimeout(() => {
        setListening(false);
        send('Soil health tips for wheat crop');
      }, 1800);
    }
  };

  return (
    <div
      className="card"
      style={{
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        height: 'calc(100vh - 122px)',
        minHeight: 540,
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 14,
          padding: '14px 20px',
          background: 'linear-gradient(135deg, #173E27 0%, #235E3A 100%)',
          color: '#FFFFFF',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 46, height: 46, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <AgriBot3D size={50} state={loading ? 'thinking' : 'idle'} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
              <span style={{ fontSize: 18, fontWeight: 800, color: '#FFFFFF' }}>{t('copilot')}</span>
              <Sparkles size={14} color="#CBEF78" />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 2, fontSize: 11, color: 'rgba(232,244,230,0.82)' }}>
              <span>{t('powered_by')}</span>
              <span className="live-dot" />
              <span>{t('online')}</span>
            </div>
          </div>
        </div>

        <button
          onClick={() => {
            setMessages(initialMessages);
            setError(null);
            setLatestAIId(null);
          }}
          title="Reset conversation"
          style={{
            width: 36,
            height: 36,
            borderRadius: 10,
            background: 'rgba(255,255,255,0.12)',
            border: '1px solid rgba(255,255,255,0.2)',
            color: '#FFFFFF',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
        >
          <Trash2 size={16} />
        </button>
      </div>

      {/* Messages Feed */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '22px 20px',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          background: 'rgba(244, 248, 242, 0.55)',
        }}
      >
        <AnimatePresence initial={false}>
          {messages.map((msg) => {
            if (msg.role === 'error') {
              return (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  style={{ display: 'flex', gap: 10, alignItems: 'center' }}
                >
                  <AlertCircle size={18} color="#D64545" />
                  <div
                    style={{
                      background: 'rgba(214,69,69,0.1)',
                      border: '1px solid rgba(214,69,69,0.28)',
                      borderRadius: 12,
                      padding: '8px 14px',
                      fontSize: 13,
                      color: '#B42D2D',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                    }}
                  >
                    {msg.text}
                    <button
                      onClick={() => {
                        setError(null);
                        setMessages((m) => m.filter((x) => x.role !== 'error'));
                      }}
                      style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#B42D2D' }}
                    >
                      <RefreshCw size={13} />
                    </button>
                  </div>
                </motion.div>
              );
            }

            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{
                  display: 'flex',
                  gap: 11,
                  flexDirection: msg.role === 'user' ? 'row-reverse' : 'row',
                  alignItems: 'flex-start',
                }}
              >
                {msg.role === 'ai' ? (
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #173E27, #2E6F40)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      boxShadow: '0 6px 14px -4px rgba(21,59,36,0.35)',
                    }}
                  >
                    <Bot size={16} color="#FFFFFF" />
                  </div>
                ) : (
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: 'rgba(46,111,64,0.14)',
                      border: '1.5px solid rgba(46,111,64,0.35)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#173E27',
                      fontSize: 12,
                      fontWeight: 800,
                      flexShrink: 0,
                    }}
                  >
                    {initials}
                  </div>
                )}

                {msg.role === 'ai' ? (
                  <AIMessage msg={msg} isLatest={msg.id === latestAIId} onChip={send} />
                ) : (
                  <div className="chat-bubble-user" style={{ maxWidth: 480, fontSize: 14, lineHeight: 1.6 }}>
                    {msg.text}
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>

        <AnimatePresence>{loading && <ThinkingBubble />}</AnimatePresence>
        <div ref={bottomRef} />
      </div>

      {/* Input Dock */}
      <div
        style={{
          borderTop: '1px solid rgba(23,62,39,0.09)',
          background: 'rgba(255,255,255,0.94)',
          padding: '12px 18px 14px',
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', gap: 7, marginBottom: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          {['Best crop for October?', 'Soil health tips', 'Market prices today', 'Pest forecast'].map((hint) => (
            <button
              key={hint}
              onClick={() => send(hint)}
              style={{
                background: 'rgba(46,111,64,0.07)',
                border: '1px solid rgba(46,111,64,0.18)',
                borderRadius: 999,
                padding: '5px 12px',
                fontSize: 12,
                fontWeight: 600,
                color: '#1F5132',
                cursor: 'pointer',
              }}
            >
              {hint}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={toggleVoice}
            aria-label="Voice input"
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              border: `1px solid ${listening ? '#D64545' : 'rgba(23,62,39,0.14)'}`,
              background: listening ? 'rgba(214,69,69,0.12)' : 'rgba(46,111,64,0.08)',
              color: listening ? '#D64545' : '#1F5132',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            <Mic size={18} />
          </motion.button>

          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && send()}
            placeholder={error ? 'Try again...' : t('ask_anything')}
            className="input-field"
            style={{ borderRadius: 999, padding: '11px 18px' }}
          />

          <motion.button
            whileTap={{ scale: 0.92 }}
            onClick={() => send()}
            disabled={!input.trim()}
            aria-label="Send message"
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              border: 'none',
              background: input.trim()
                ? 'linear-gradient(135deg, #173E27, #2E6F40)'
                : 'rgba(23,62,39,0.1)',
              color: input.trim() ? '#FFFFFF' : '#7D9682',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: input.trim() ? 'pointer' : 'default',
              flexShrink: 0,
            }}
          >
            <Send size={17} />
          </motion.button>
        </div>
      </div>
    </div>
  );
}
