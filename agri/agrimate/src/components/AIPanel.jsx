import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { BookOpen, ChevronDown, ChevronUp, Lightbulb } from 'lucide-react';
import VoiceBar from './VoiceBar';
import { useLang } from '../i18n/LangContext';

export default function AIPanel({ explainText = '', nextSteps = [] }) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState('explain');
  const { t } = useLang();

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => {
            setTab('explain');
            setOpen((v) => (tab === 'explain' ? !v : true));
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(46, 111, 64, 0.08)',
            border: '1px solid rgba(46, 111, 64, 0.22)',
            borderRadius: 999,
            padding: '7px 14px',
            fontSize: 12,
            fontWeight: 700,
            color: '#173E27',
            cursor: 'pointer',
          }}
        >
          <BookOpen size={13} color="#2E6F40" /> {t('explain_more')}
        </motion.button>

        <VoiceBar getText={() => explainText} compact />

        <motion.button
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.96 }}
          onClick={() => {
            setTab('next');
            setOpen((v) => (tab === 'next' ? !v : true));
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            background: 'rgba(201, 154, 59, 0.12)',
            border: '1px solid rgba(201, 154, 59, 0.28)',
            borderRadius: 999,
            padding: '7px 14px',
            fontSize: 12,
            fontWeight: 700,
            color: '#805A10',
            cursor: 'pointer',
          }}
        >
          <Lightbulb size={13} color="#B8861B" /> {t('what_next')}
        </motion.button>

        <button
          onClick={() => setOpen((v) => !v)}
          aria-label="Toggle AI explanation panel"
          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#6C8471', padding: 4 }}
        >
          {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
      </div>

      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24 }}
            style={{ overflow: 'hidden' }}
          >
            <div
              style={{
                marginTop: 12,
                background: 'rgba(255, 255, 255, 0.92)',
                border: '1px solid rgba(23, 62, 39, 0.12)',
                borderRadius: 16,
                padding: '15px 18px',
                boxShadow: '0 10px 24px -10px rgba(21, 59, 36, 0.12)',
              }}
            >
              {tab === 'explain' && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                    <BookOpen size={14} color="#2E6F40" />
                    <span style={{ color: '#173E27', fontSize: 13, fontWeight: 700 }}>
                      AI Explanation — {t('farmer_mode')}
                    </span>
                  </div>
                  <p style={{ color: '#3E5946', fontSize: 13, lineHeight: 1.7, margin: 0 }}>{explainText}</p>
                </div>
              )}

              {tab === 'next' && (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <Lightbulb size={14} color="#B8861B" />
                    <span style={{ color: '#173E27', fontSize: 13, fontWeight: 700 }}>{t('what_next')}</span>
                  </div>
                  {nextSteps.map((s, i) => (
                    <div key={i} style={{ display: 'flex', gap: 10, marginBottom: 8, alignItems: 'flex-start' }}>
                      <div
                        style={{
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          flexShrink: 0,
                          background: 'rgba(46, 111, 64, 0.12)',
                          border: '1px solid rgba(46, 111, 64, 0.25)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 11,
                          fontWeight: 800,
                          color: '#1F5132',
                        }}
                      >
                        {i + 1}
                      </div>
                      <span style={{ color: '#3E5946', fontSize: 13, lineHeight: 1.6 }}>{s}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
