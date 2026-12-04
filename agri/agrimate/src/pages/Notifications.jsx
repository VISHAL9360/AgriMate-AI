import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { Bell, CloudRain, Bug, TrendingUp, Building2, Calendar, CheckCircle2, Trash2 } from 'lucide-react';
import { useLang } from '../i18n/LangContext';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';

const STORAGE_KEY = 'agrimate_notifs_read';
const CLEARED_KEY = 'agrimate_notifs_cleared';

const allNotifs = [
  { id: 1, type: 'alert', icon: CloudRain, title: 'Heavy Rain Alert', desc: '80% chance of heavy rain tomorrow. Delay scheduled irrigation for Wheat Field A.', time: '2 hours ago', iconColor: '#2C7DA0', iconBg: 'rgba(44,125,160,0.12)' },
  { id: 2, type: 'alert', icon: Bug, title: 'Disease Risk: High', desc: 'Conditions are favorable for Leaf Rust in your area. Inspect wheat crops immediately.', time: '5 hours ago', iconColor: '#D64545', iconBg: 'rgba(214,69,69,0.12)' },
  { id: 3, type: 'market', icon: TrendingUp, title: 'Price Spike: Cotton', desc: 'Cotton prices in Bathinda mandi are up by ₹150/qtl today. Current: ₹6,950/qtl.', time: '1 day ago', iconColor: '#916913', iconBg: 'rgba(201,154,59,0.14)' },
  { id: 4, type: 'govt', icon: Building2, title: 'New Scheme Matched', desc: 'You are eligible for 50% subsidy on solar water pumps. Apply by July 31st.', time: '2 days ago', iconColor: '#1F5132', iconBg: 'rgba(46,111,64,0.12)' },
  { id: 5, type: 'reminder', icon: Calendar, title: 'Task Reminder', desc: 'Scheduled: Apply NPK Fertilizer to Cotton Field B tomorrow at 05:30 PM.', time: '2 days ago', iconColor: '#2E8B4E', iconBg: 'rgba(46,139,78,0.12)' },
  { id: 6, type: 'alert', icon: CloudRain, title: 'Optimal Sowing Window', desc: 'Weather forecast shows optimal conditions for Rabi sowing next week (Oct 15–20).', time: '3 days ago', iconColor: '#2C7DA0', iconBg: 'rgba(44,125,160,0.12)' },
  { id: 7, type: 'market', icon: TrendingUp, title: 'Wheat MSP Updated', desc: 'Govt. has increased Wheat MSP to ₹2,275/qtl for Rabi 2026. +3.5% from last year.', time: '4 days ago', iconColor: '#916913', iconBg: 'rgba(201,154,59,0.14)' },
  { id: 8, type: 'govt', icon: Building2, title: 'PM Kisan Installment', desc: 'PM-Kisan 17th installment of ₹2,000 has been credited to your registered account.', time: '5 days ago', iconColor: '#2E8B4E', iconBg: 'rgba(46,139,78,0.12)' },
];

const TAB_KEYS = [
  { id: 'All', key: 'all_tab', type: null },
  { id: 'Alerts', key: 'alerts_tab', type: 'alert' },
  { id: 'Reminders', key: 'reminders_tab', type: 'reminder' },
  { id: 'Market', key: 'market_tab', type: 'market' },
  { id: 'Govt', key: 'govt_tab', type: 'govt' },
];

function loadReadIds() {
  try {
    return new Set(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'));
  } catch {
    return new Set();
  }
}

function saveReadIds(ids) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify([...ids]));
}

function isCleared() {
  return localStorage.getItem(CLEARED_KEY) === 'true';
}

export default function Notifications() {
  const { t } = useLang();
  const [cleared, setCleared] = useState(isCleared);
  const [readIds, setReadIds] = useState(loadReadIds);
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    saveReadIds(readIds);
  }, [readIds]);

  const markRead = (id) => setReadIds((prev) => new Set([...prev, id]));
  const markAllRead = () => setReadIds(new Set(allNotifs.map((n) => n.id)));

  const clearAll = () => {
    setCleared(true);
    localStorage.setItem(CLEARED_KEY, 'true');
  };

  const restore = () => {
    setCleared(false);
    setReadIds(new Set());
    localStorage.removeItem(CLEARED_KEY);
    localStorage.removeItem(STORAGE_KEY);
  };

  const notifs = cleared ? [] : allNotifs.map((n) => ({ ...n, read: readIds.has(n.id) }));
  const unread = notifs.filter((n) => !n.read).length;
  const activeTab = TAB_KEYS.find((tab) => tab.id === filter);
  const filtered = notifs.filter((n) => (filter === 'All' ? true : n.type === activeTab?.type));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 840 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="section-title">{t('notifications')}</h1>
            {unread > 0 && <span className="badge-red">{unread} unread</span>}
          </div>
          <p className="section-subtitle">{t('stay_updated')}</p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {!cleared && (
            <button onClick={markAllRead} className="btn-outline" style={{ padding: '8px 14px', fontSize: 12 }}>
              <CheckCircle2 size={14} /> {t('mark_all_read')}
            </button>
          )}
          <button
            onClick={cleared ? restore : clearAll}
            style={{
              padding: '8px 14px',
              fontSize: 12,
              fontWeight: 700,
              background: cleared ? 'rgba(46,139,78,0.12)' : 'rgba(214,69,69,0.1)',
              border: `1px solid ${cleared ? 'rgba(46,139,78,0.3)' : 'rgba(214,69,69,0.28)'}`,
              color: cleared ? '#1F6B3A' : '#B42D2D',
              borderRadius: 12,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <Trash2 size={13} /> {cleared ? t('restore_notifs') : t('clear_notifs')}
          </button>
        </div>
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {TAB_KEYS.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id)}
            style={{
              padding: '7px 16px',
              borderRadius: 999,
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer',
              border: '1px solid rgba(23,62,39,0.1)',
              background: filter === tab.id ? '#1F5132' : 'rgba(255,255,255,0.86)',
              color: filter === tab.id ? '#FFFFFF' : '#49684B',
            }}
          >
            {t(tab.key)}
          </button>
        ))}
      </div>

      {/* List */}
      <BotanicalCard3D style={{ padding: 0, overflow: 'hidden' }}>
        {filtered.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '56px 20px', textAlign: 'center' }}>
            <Bell size={44} color="rgba(46,111,64,0.25)" style={{ marginBottom: 14 }} />
            <div style={{ fontSize: 18, fontWeight: 800, color: '#153B24', marginBottom: 6 }}>
              {cleared ? t('all_cleared') : t('all_caught_up')}
            </div>
            <div style={{ color: '#5A755E', fontSize: 13 }}>
              {cleared ? (
                <button
                  onClick={restore}
                  style={{ background: 'none', border: 'none', color: '#1F5132', cursor: 'pointer', textDecoration: 'underline', fontWeight: 700, fontSize: 13 }}
                >
                  {t('restore_link')}
                </button>
              ) : (
                `No ${filter.toLowerCase()} notifications`
              )}
            </div>
          </div>
        ) : (
          filtered.map((n, i) => {
            const Icon = n.icon;
            return (
              <motion.div
                key={n.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                onClick={() => markRead(n.id)}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 14,
                  padding: '16px 20px',
                  borderLeft: n.read ? '4px solid transparent' : '4px solid #2E6F40',
                  borderBottom: i < filtered.length - 1 ? '1px solid rgba(23,62,39,0.07)' : 'none',
                  background: n.read ? 'transparent' : 'rgba(46,111,64,0.05)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ width: 42, height: 42, borderRadius: 13, background: n.iconBg, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                  <Icon size={19} color={n.iconColor} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                    <div style={{ color: '#153B24', fontSize: 14, fontWeight: n.read ? 600 : 800 }}>{n.title}</div>
                    <span style={{ color: '#6C8471', fontSize: 11, whiteSpace: 'nowrap' }}>{n.time}</span>
                  </div>
                  <div style={{ color: '#49684B', fontSize: 13, marginTop: 3, lineHeight: 1.5 }}>{n.desc}</div>
                </div>
                {!n.read && <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#2E6F40', flexShrink: 0, marginTop: 6 }} />}
              </motion.div>
            );
          })
        )}
      </BotanicalCard3D>
    </div>
  );
}
