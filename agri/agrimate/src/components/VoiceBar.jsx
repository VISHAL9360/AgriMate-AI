import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Volume2, Pause, Play, Square } from 'lucide-react';
import { useLang } from '../i18n/LangContext';

export default function VoiceBar({ getText, compact = false }) {
  const { langObj } = useLang();
  const voiceLang = langObj?.voice || 'en-IN';

  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);

  const speak = useCallback(() => {
    if (!window.speechSynthesis) return;
    if (paused) {
      window.speechSynthesis.resume();
      setPaused(false);
      return;
    }
    window.speechSynthesis.cancel();
    const text = typeof getText === 'function' ? getText() : getText;
    if (!text) return;
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = voiceLang;
    utt.rate = 0.92;
    utt.pitch = 1.03;
    utt.onstart = () => {
      setSpeaking(true);
      setPaused(false);
    };
    utt.onend = () => {
      setSpeaking(false);
      setPaused(false);
    };
    utt.onerror = () => {
      setSpeaking(false);
      setPaused(false);
    };
    window.speechSynthesis.speak(utt);
  }, [getText, voiceLang, paused]);

  const pause = () => {
    window.speechSynthesis.pause();
    setPaused(true);
  };
  const stop = () => {
    window.speechSynthesis.cancel();
    setSpeaking(false);
    setPaused(false);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 7,
        background: 'rgba(255, 255, 255, 0.92)',
        border: `1px solid ${speaking ? 'rgba(46, 111, 64, 0.4)' : 'rgba(23, 62, 39, 0.14)'}`,
        borderRadius: 999,
        padding: compact ? '5px 12px' : '7px 15px',
        boxShadow: speaking
          ? '0 8px 20px -6px rgba(46, 111, 64, 0.25)'
          : '0 4px 12px -4px rgba(21, 59, 36, 0.08)',
        transition: 'all 0.25s ease',
      }}
    >
      <AnimatePresence>
        {speaking && !paused && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            {[0.5, 1, 1.4, 0.9, 0.6, 1.2, 0.8].map((h, i) => (
              <motion.div
                key={i}
                animate={{ scaleY: [0.3, h + 0.4, 0.3] }}
                transition={{ duration: 0.35 + i * 0.04, repeat: Infinity, delay: i * 0.05 }}
                style={{
                  width: 3,
                  height: 14,
                  background: '#2E6F40',
                  borderRadius: 2,
                  transformOrigin: 'center',
                }}
              />
            ))}
          </div>
        )}
      </AnimatePresence>

      <Volume2 size={14} color={speaking ? '#1F5132' : '#5D7A62'} />

      <motion.button
        whileHover={{ scale: 1.12 }}
        whileTap={{ scale: 0.9 }}
        onClick={speaking && !paused ? pause : speak}
        aria-label={speaking && !paused ? 'Pause voice' : 'Play voice'}
        style={{
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: 0,
          color: '#1F5132',
          display: 'flex',
        }}
      >
        {speaking && !paused ? <Pause size={14} /> : <Play size={14} />}
      </motion.button>

      {speaking && (
        <motion.button
          whileHover={{ scale: 1.12 }}
          whileTap={{ scale: 0.9 }}
          onClick={stop}
          aria-label="Stop voice"
          style={{
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            padding: 0,
            color: '#D64545',
            display: 'flex',
          }}
        >
          <Square size={12} />
        </motion.button>
      )}

      <span style={{ fontSize: 11 }}>{langObj?.flag}</span>
    </motion.div>
  );
}
