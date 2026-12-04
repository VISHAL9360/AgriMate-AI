import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Bot, Mic, MicOff, Send, Trash2, Sprout, CloudRain, Bug, TrendingUp } from 'lucide-react';
import { aiApi } from '../api';
import { useAuth } from '../context/AuthContext';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import AgriBot3D from '../components/ui3d/AgriBot3D';

const quickCommands = ['Check weather', 'Show market prices', 'My farm tasks', 'Soil health status'];

const recentActions = [
  {
    cmd: 'Check weather for Ludhiana',
    response: 'Clear skies, 28°C. No rain expected for 3 days. Good conditions for field work.',
    time: '10 min ago',
    icon: CloudRain,
  },
  {
    cmd: 'Latest cotton prices',
    response: 'Cotton at Bathinda Mandi: ₹6,800/qtl, up 2.4% today. Good time to sell stored stock.',
    time: '1 hour ago',
    icon: TrendingUp,
  },
  {
    cmd: 'Wheat sowing tips',
    response: 'Best time to sow wheat in Punjab is Oct 15–Nov 5. Use HD-2967 or PBW-550 varieties.',
    time: '3 hours ago',
    icon: Sprout,
  },
  {
    cmd: 'Identify leaf spots on wheat',
    response: 'Based on recent weather, check for Leaf Rust and confirm with our Disease Scanner.',
    time: 'Yesterday',
    icon: Bug,
  },
];

const fmt = (t) =>
  String(t || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\*\*([^*\n]+)\*\*/g, '<strong style="color:#153B24;font-weight:800">$1</strong>')
    .replace(/(^|[\s(])_([^_\n]+?)_(?=$|[\s.,!?:;)])/g, '$1<em>$2</em>')
    .replace(/(^|\n)[*-]\s+/g, '$1• ')
    .replace(/\n/g, '<br/>');

export default function AIAssistant() {
  const { user } = useAuth();
  const farmerName = user?.name?.split(' ')[0] || 'Farmer';
  const initials =
    user?.name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'FM';

  const initialMessages = [
    {
      id: 1,
      role: 'ai',
      text: `Namaskar ${farmerName}! 🌾 I'm your AgriMate Voice & Chat Assistant. Tap the mic or ask anything about your farm.`,
    },
  ];

  const [messages, setMessages] = useState(initialMessages);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [view, setView] = useState('home');
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const send = async (txt) => {
    const text = (txt || input).trim();
    if (!text) return;
    setView('chat');
    setInput('');
    setMessages((m) => [...m, { id: Date.now(), role: 'user', text }]);
    setLoading(true);
    try {
      const { text: reply } = await aiApi.chat(text);
      setMessages((m) => [...m, { id: Date.now() + 1, role: 'ai', text: reply }]);
    } catch {
      setMessages((m) => [
        ...m,
        { id: Date.now() + 1, role: 'ai', text: 'Connection lost. Please check that the backend is running and try again.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const tapMic = () => {
    if (listening) {
      setListening(false);
      return;
    }
    setListening(true);
    setView('chat');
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
        send('Check my farm weather and irrigation status');
      }, 2000);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h1 className="section-title">AI Assistant</h1>
        <p className="section-subtitle">Voice and text powered farming assistant</p>
      </div>

      {view === 'home' && (
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <BotanicalCard3D style={{ padding: '32px 24px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap', justifyContent: 'center' }}>
              <AgriBot3D size={132} state={listening ? 'thinking' : 'idle'} />

              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12 }}>
                <motion.button
                  onClick={tapMic}
                  animate={
                    listening
                      ? { scale: [1, 1.07, 1], boxShadow: ['0 0 0 rgba(214,69,69,0.2)', '0 0 36px rgba(214,69,69,0.55)', '0 0 0 rgba(214,69,69,0.2)'] }
                      : { boxShadow: '0 16px 36px -8px rgba(30, 86, 49, 0.45)' }
                  }
                  transition={{ duration: 1.1, repeat: listening ? Infinity : 0 }}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  style={{
                    width: 108,
                    height: 108,
                    borderRadius: '50%',
                    border: '3px solid rgba(255,255,255,0.45)',
                    cursor: 'pointer',
                    background: listening
                      ? 'linear-gradient(135deg, #D64545, #B42D2D)'
                      : 'linear-gradient(135deg, #173E27, #3D8B4F)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {listening ? <MicOff size={38} color="#FFFFFF" /> : <Mic size={38} color="#FFFFFF" />}
                </motion.button>
                <div style={{ color: '#173E27', fontSize: 15, fontWeight: 700 }}>
                  {listening ? 'Listening... speak now' : 'Tap Microphone to Speak'}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              {quickCommands.map((cmd) => (
                <motion.button
                  key={cmd}
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => send(cmd)}
                  className="btn-secondary"
                  style={{ padding: '8px 16px', borderRadius: 999, fontSize: 13 }}
                >
                  {cmd}
                </motion.button>
              ))}
            </div>
          </BotanicalCard3D>

          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24', marginBottom: 12 }}>Recent Voice Prompts</div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {recentActions.map((a, i) => {
                const Icon = a.icon;
                return (
                  <BotanicalCard3D key={i} onClick={() => send(a.cmd)} style={{ padding: '15px 18px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                      <div
                        style={{
                          width: 38,
                          height: 38,
                          borderRadius: 11,
                          background: 'rgba(46,111,64,0.11)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={18} color="#1F5132" />
                      </div>
                      <div style={{ flex: 1 }}>
                        <div style={{ color: '#153B24', fontSize: 14, fontWeight: 700, marginBottom: 3 }}>{a.cmd}</div>
                        <div style={{ color: '#49684B', fontSize: 12, lineHeight: 1.5 }}>{a.response}</div>
                      </div>
                      <span style={{ color: '#6C8471', fontSize: 11, whiteSpace: 'nowrap' }}>{a.time}</span>
                    </div>
                  </BotanicalCard3D>
                );
              })}
            </div>
          </div>
        </motion.div>
      )}

      {view === 'chat' && (
        <div className="card" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 210px)', minHeight: 460, padding: 0, overflow: 'hidden' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '14px 18px',
              background: 'linear-gradient(135deg, #173E27, #235E3A)',
              color: '#FFFFFF',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="live-dot" />
              <span style={{ fontSize: 14, fontWeight: 700 }}>AI Voice Assistant Online</span>
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setView('home')}
                style={{
                  padding: '6px 12px',
                  borderRadius: 999,
                  background: 'rgba(255,255,255,0.16)',
                  border: '1px solid rgba(255,255,255,0.22)',
                  color: '#fff',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ← Assistant Home
              </button>
              <button
                onClick={() => {
                  setMessages(initialMessages);
                  setView('home');
                }}
                style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#fff', padding: 6 }}
              >
                <Trash2 size={16} />
              </button>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14, padding: 20, background: 'rgba(244,248,242,0.55)' }}>
            <AnimatePresence initial={false}>
              {messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, x: msg.role === 'user' ? 16 : -16 }}
                  animate={{ opacity: 1, x: 0 }}
                  style={{ display: 'flex', gap: 10, flexDirection: msg.role === 'user' ? 'row-reverse' : 'row' }}
                >
                  {msg.role === 'ai' && (
                    <div
                      style={{
                        width: 34,
                        height: 34,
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
                  )}
                  <div
                    className={msg.role === 'user' ? 'chat-bubble-user' : 'chat-bubble-ai'}
                    style={{ maxWidth: '75%', fontSize: 13, lineHeight: 1.65 }}
                    dangerouslySetInnerHTML={{ __html: fmt(msg.text) }}
                  />
                  {msg.role === 'user' && (
                    <div
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        background: 'rgba(46,111,64,0.14)',
                        border: '1.5px solid rgba(46,111,64,0.35)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#173E27',
                        fontWeight: 800,
                        fontSize: 11,
                        flexShrink: 0,
                      }}
                    >
                      {initials}
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>

            {loading && (
              <div style={{ display: 'flex', gap: 10 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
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
                <div className="chat-bubble-ai" style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                  {[0, 1, 2].map((i) => (
                    <span key={i} className="typing-dot" style={{ width: 7, height: 7, borderRadius: '50%', background: '#2E6F40', display: 'inline-block' }} />
                  ))}
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div style={{ padding: '12px 16px', background: 'rgba(255,255,255,0.95)', borderTop: '1px solid rgba(23,62,39,0.08)' }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <button
                onClick={tapMic}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  border: '1px solid rgba(23,62,39,0.14)',
                  background: listening ? 'rgba(214,69,69,0.12)' : 'rgba(46,111,64,0.08)',
                  color: listening ? '#D64545' : '#1F5132',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <Mic size={17} />
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                placeholder="Ask anything about farming..."
                className="input-field"
                style={{ borderRadius: 999 }}
              />
              <button
                onClick={() => send()}
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: '50%',
                  background: input.trim() ? 'linear-gradient(135deg, #173E27, #2E6F40)' : 'rgba(23,62,39,0.1)',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: input.trim() ? '#fff' : '#6C8471',
                }}
              >
                <Send size={16} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
