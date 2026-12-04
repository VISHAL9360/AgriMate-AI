import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, MapPin, Shield, Settings, Edit2, Camera, LogOut, ChevronRight, Check, X, Save } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../i18n/LangContext';
import { authApi } from '../api';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';

const INDIA_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram',
  'Nagaland', 'Odisha', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana',
  'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
  'Andaman and Nicobar Islands', 'Chandigarh', 'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Lakshadweep', 'Puducherry',
];

const activityStatKeys = [
  { labelKey: 'queries_asked', value: '124' },
  { labelKey: 'diseases_detected', value: '8' },
  { labelKey: 'schemes_applied', value: '3' },
  { labelKey: 'alerts_received', value: '47' },
];

const recentActivity = [
  { icon: '🌾', action: 'Ran Soil Analysis for Field A', time: '2 hours ago' },
  { icon: '🐛', action: 'Detected Wheat Leaf Rust in Field B', time: '1 day ago' },
  { icon: '📊', action: 'Checked Market Prices for Cotton', time: '2 days ago' },
  { icon: '🏛️', action: 'Applied for PM-Kisan 17th installment', time: '5 days ago' },
  { icon: '💬', action: 'Asked AI Copilot about irrigation schedule', time: '1 week ago' },
];

const tabDefs = [
  { id: 'personal', icon: User, labelKey: 'personal_info' },
  { id: 'farm', icon: MapPin, labelKey: 'farm_details' },
  { id: 'security', icon: Shield, labelKey: 'security' },
  { id: 'settings', icon: Settings, labelKey: 'preferences' },
];

function DisplayField({ label, value, span }) {
  return (
    <div style={span ? { gridColumn: '1 / -1' } : {}}>
      <div style={{ color: '#6C8471', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
        {label}
      </div>
      <div className="sub-tile" style={{ color: '#153B24', fontSize: 14, fontWeight: 600, padding: '10px 14px' }}>
        {value || '—'}
      </div>
    </div>
  );
}

function EditField({ label, name, value, onChange, span, type = 'text', options }) {
  return (
    <div style={span ? { gridColumn: '1 / -1' } : {}}>
      <div style={{ color: '#1F5132', fontSize: 10, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 6 }}>
        {label}
      </div>
      {options ? (
        <select name={name} value={value} onChange={onChange} className="input-field">
          <option value="">— Select {label} —</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      ) : (
        <input name={name} type={type} value={value} onChange={onChange} className="input-field" />
      )}
    </div>
  );
}

export default function Profile() {
  const [tab, setTab] = useState('personal');
  const { user, logout, updateUser } = useAuth();
  const navigate = useNavigate();
  const { t } = useLang();

  const initials =
    user?.name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'AM';
  const farm = user?.farm || { state: user?.state || 'Punjab', area: 12, crops: ['Wheat', 'Cotton'] };

  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [form, setForm] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    state: user?.location?.state || user?.state || '',
    district: user?.location?.district || user?.district || '',
    village: user?.location?.village || user?.village || '',
  });
  const [draft, setDraft] = useState({ ...form });

  const handleChange = (e) => setDraft((d) => ({ ...d, [e.target.name]: e.target.value }));
  const handleEdit = () => {
    setDraft({ ...form });
    setSaveError('');
    setEditing(true);
  };
  const handleCancel = () => {
    setDraft({ ...form });
    setSaveError('');
    setEditing(false);
  };

  const handleSave = async () => {
    setSaveError('');
    try {
      const res = await authApi.updateProfile({
        name: draft.name,
        phone: draft.phone,
        state: draft.state,
        district: draft.district,
        village: draft.village,
      });
      setForm({ ...draft });
      if (res?.user) {
        updateUser({ ...res.user, state: draft.state, district: draft.district, village: draft.village });
      } else {
        updateUser({ ...draft });
      }
      setEditing(false);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setSaveError(err?.message || 'Unable to save profile right now. Please try again.');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h1 className="section-title">{t('my_profile')}</h1>
        <p className="section-subtitle">{t('profile_manage')}</p>
      </div>

      {saved && (
        <div
          style={{
            position: 'fixed',
            top: 24,
            right: 24,
            zIndex: 9999,
            background: 'linear-gradient(135deg,#173E27,#2E6F40)',
            border: '1px solid rgba(255,255,255,0.24)',
            borderRadius: 14,
            padding: '12px 20px',
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            color: '#FFFFFF',
            fontWeight: 700,
            fontSize: 13,
            boxShadow: '0 16px 36px rgba(21,59,36,0.35)',
          }}
        >
          <Check size={16} color="#CBEF78" /> {t('profile_saved')}
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          style={{
            background: 'rgba(214,69,69,0.08)',
            border: '1px solid rgba(214,69,69,0.28)',
            borderRadius: 14,
            padding: '12px 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            color: '#B42D2D',
            fontWeight: 700,
            fontSize: 13,
          }}
        >
          <span>{saveError}</span>
          <button
            onClick={() => setSaveError('')}
            aria-label="Dismiss error"
            style={{ background: 'none', border: 'none', color: '#B42D2D', cursor: 'pointer', padding: 2 }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Profile Banner */}
      <BotanicalCard3D style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ height: 104, background: 'linear-gradient(135deg, #173E27 0%, #2E6F40 55%, #5BB662 100%)' }} />
        <div style={{ padding: '0 28px 24px', display: 'flex', alignItems: 'flex-end', gap: 20, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', marginTop: -38 }}>
            <div
              style={{
                width: 88,
                height: 88,
                borderRadius: '50%',
                background: 'linear-gradient(135deg, #1F5132, #4AA859)',
                border: '4px solid #FFFFFF',
                boxShadow: '0 12px 24px -6px rgba(21,59,36,0.35)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: 28,
              }}
            >
              {initials}
            </div>
            <button
              aria-label="Update avatar"
              style={{
                position: 'absolute',
                bottom: 2,
                right: 2,
                width: 28,
                height: 28,
                borderRadius: '50%',
                background: '#173E27',
                border: '2px solid #FFFFFF',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Camera size={13} color="#FFFFFF" />
            </button>
          </div>

          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 23, fontWeight: 800, color: '#153B24' }}>{form.name || user?.name || 'Farmer'}</div>
            <div style={{ color: '#5A755E', fontSize: 13, marginTop: 2, display: 'flex', alignItems: 'center', gap: 4, fontWeight: 600 }}>
              <MapPin size={13} color="#2E6F40" />
              {[form.village, form.district, form.state].filter(Boolean).join(', ') || 'India'}
            </div>
            <div style={{ display: 'flex', gap: 7, marginTop: 8, flexWrap: 'wrap' }}>
              {(farm.crops || []).map((crop) => (
                <span key={crop} className="badge-gold">
                  {crop} Farmer
                </span>
              ))}
              <span className="badge-green">{farm.area} Acres</span>
            </div>
          </div>
        </div>
      </BotanicalCard3D>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Tabs + Stats */}
        <div className="lg:col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <BotanicalCard3D style={{ padding: 10 }}>
            {tabDefs.map(({ id, icon: Icon, labelKey }) => (
              <button
                key={id}
                onClick={() => setTab(id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '11px 14px',
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  background: tab === id ? 'rgba(46,111,64,0.12)' : 'transparent',
                  color: tab === id ? '#153B24' : '#49684B',
                  fontSize: 13,
                  fontWeight: 700,
                  marginBottom: 2,
                }}
              >
                <Icon size={15} color={tab === id ? '#1F5132' : '#6C8471'} />
                {t(labelKey)}
                <ChevronRight size={13} style={{ marginLeft: 'auto', opacity: tab === id ? 1 : 0 }} />
              </button>
            ))}

            <div style={{ borderTop: '1px solid rgba(23,62,39,0.08)', marginTop: 6, paddingTop: 6 }}>
              <button
                onClick={handleLogout}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '11px 14px',
                  borderRadius: 12,
                  border: 'none',
                  cursor: 'pointer',
                  background: 'transparent',
                  color: '#D64545',
                  fontSize: 13,
                  fontWeight: 700,
                }}
              >
                <LogOut size={15} /> {t('sign_out')}
              </button>
            </div>
          </BotanicalCard3D>

          <BotanicalCard3D>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#153B24', marginBottom: 14 }}>{t('activity_stats')}</div>
            <div className="grid grid-cols-2 gap-2.5">
              {activityStatKeys.map(({ labelKey, value }) => (
                <div key={labelKey} className="sub-tile" style={{ textAlign: 'center', padding: '12px 8px' }}>
                  <div style={{ fontSize: 22, fontWeight: 800, color: '#1F5132' }}>{value}</div>
                  <div style={{ color: '#6C8471', fontSize: 11, fontWeight: 600, marginTop: 2 }}>{t(labelKey)}</div>
                </div>
              ))}
            </div>
          </BotanicalCard3D>
        </div>

        {/* Right Details */}
        <div className="lg:col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <BotanicalCard3D>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20, flexWrap: 'wrap', gap: 8 }}>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#153B24' }}>
                {t(tabDefs.find((tb) => tb.id === tab)?.labelKey || 'personal_info')}
              </div>

              {tab === 'personal' && (
                <div style={{ display: 'flex', gap: 8 }}>
                  {editing ? (
                    <>
                      <button
                        onClick={handleCancel}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 5,
                          padding: '7px 14px',
                          borderRadius: 10,
                          fontSize: 12,
                          fontWeight: 700,
                          background: 'rgba(214,69,69,0.1)',
                          border: '1px solid rgba(214,69,69,0.28)',
                          color: '#B42D2D',
                          cursor: 'pointer',
                        }}
                      >
                        <X size={13} /> {t('cancel')}
                      </button>
                      <button onClick={handleSave} className="btn-primary" style={{ padding: '7px 14px', fontSize: 12 }}>
                        <Save size={13} /> {t('save_changes')}
                      </button>
                    </>
                  ) : (
                    <button onClick={handleEdit} className="btn-outline" style={{ padding: '6px 13px', fontSize: 12 }}>
                      <Edit2 size={12} /> {t('edit')}
                    </button>
                  )}
                </div>
              )}

              {tab !== 'personal' && (
                <button className="btn-outline" style={{ padding: '6px 13px', fontSize: 12 }}>
                  <Edit2 size={12} /> {t('edit')}
                </button>
              )}
            </div>

            {tab === 'personal' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {editing ? (
                  <>
                    <EditField label={t('full_name')} name="name" value={draft.name} onChange={handleChange} />
                    <EditField label={t('phone_number')} name="phone" value={draft.phone} onChange={handleChange} type="tel" />
                    <EditField label={t('email_address')} name="email" value={draft.email} onChange={handleChange} type="email" span />
                    <EditField label={t('state')} name="state" value={draft.state} onChange={handleChange} options={INDIA_STATES} />
                    <EditField label={t('district')} name="district" value={draft.district} onChange={handleChange} />
                    <EditField label={t('village')} name="village" value={draft.village} onChange={handleChange} span />
                  </>
                ) : (
                  <>
                    <DisplayField label={t('full_name')} value={form.name || user?.name} />
                    <DisplayField label={t('phone_number')} value={form.phone || user?.phone} />
                    <DisplayField label={t('email_address')} value={form.email || user?.email} span />
                    <DisplayField label={t('state')} value={form.state} />
                    <DisplayField label={t('district')} value={form.district} />
                    <DisplayField label={t('village')} value={form.village} span />
                  </>
                )}
              </div>
            )}

            {tab === 'farm' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {[
                  { label: t('farm_size'), value: `${farm.area || 12} Acres` },
                  { label: t('soil_type'), value: farm.soilType || 'Loamy' },
                  { label: t('primary_crops'), value: (farm.crops || ['Wheat', 'Cotton']).join(', '), span: true },
                  { label: t('irrigation_type'), value: 'Canal & Tube Well' },
                  { label: t('farm_established'), value: '2008' },
                ].map(({ label, value, span }) => (
                  <DisplayField key={label} label={label} value={value} span={span} />
                ))}
              </div>
            )}

            {(tab === 'security' || tab === 'settings') && (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '40px 20px', textAlign: 'center' }}>
                <Settings size={44} color="rgba(46,111,64,0.28)" style={{ marginBottom: 14 }} />
                <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24', marginBottom: 6 }}>{t('coming_soon')}</div>
                <div style={{ color: '#5A755E', fontSize: 13 }}>{t('coming_soon_desc')}</div>
              </div>
            )}
          </BotanicalCard3D>

          <BotanicalCard3D>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24', marginBottom: 12 }}>{t('recent_activity')}</div>
            {recentActivity.map((a, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  padding: '11px 0',
                  borderBottom: i < recentActivity.length - 1 ? '1px solid rgba(23,62,39,0.07)' : 'none',
                }}
              >
                <span style={{ fontSize: 19, flexShrink: 0 }}>{a.icon}</span>
                <span style={{ flex: 1, color: '#3E5946', fontSize: 13, fontWeight: 600 }}>{a.action}</span>
                <span style={{ color: '#6C8471', fontSize: 11, whiteSpace: 'nowrap' }}>{a.time}</span>
              </div>
            ))}
          </BotanicalCard3D>
        </div>
      </div>
    </div>
  );
}
