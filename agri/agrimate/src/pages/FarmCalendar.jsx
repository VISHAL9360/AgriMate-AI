import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, ChevronLeft, ChevronRight, Plus, Droplets, Sprout, Wind, Scissors, MapPin, X } from 'lucide-react';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';

const initialTasks = [
  { id: 1, title: 'Irrigate Wheat Field', type: 'irrigation', date: '2026-06-16', time: '06:00 AM', crop: 'Wheat — Field A', priority: 'High' },
  { id: 2, title: 'Apply NPK Fertilizer', type: 'fertilizer', date: '2026-06-18', time: '05:30 PM', crop: 'Cotton — Field B', priority: 'Medium' },
  { id: 3, title: 'Weed Control', type: 'weeding', date: '2026-06-20', time: '07:00 AM', crop: 'Cotton — Field B', priority: 'Medium' },
  { id: 4, title: 'Harvest Preparation', type: 'harvesting', date: '2026-06-25', time: 'All Day', crop: 'Wheat — Field A', priority: 'High' },
  { id: 5, title: 'Pest Monitoring', type: 'monitoring', date: '2026-06-22', time: '10:00 AM', crop: 'Wheat — Field A', priority: 'Low' },
];

const typeConfig = {
  irrigation: { icon: Droplets, color: '#2C7DA0', dot: '#2C7DA0' },
  fertilizer: { icon: Sprout, color: '#2E8B4E', dot: '#2E8B4E' },
  weeding: { icon: Wind, color: '#5A755E', dot: '#5A755E' },
  harvesting: { icon: Scissors, color: '#C98A1A', dot: '#C98A1A' },
  monitoring: { icon: MapPin, color: '#1F5132', dot: '#1F5132' },
};

const priorityColor = { High: '#D64545', Medium: '#C98A1A', Low: '#2E8B4E' };

export default function FarmCalendar() {
  const [tasks, setTasks] = useState(() => {
    const saved = localStorage.getItem('agrimate_tasks');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return initialTasks;
      }
    }
    return initialTasks;
  });

  useEffect(() => {
    localStorage.setItem('agrimate_tasks', JSON.stringify(tasks));
  }, [tasks]);

  const [currentMonth, setCurrentMonth] = useState(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState('monitoring');
  const [newTaskPriority, setNewTaskPriority] = useState('Medium');

  const today = new Date().getDate();
  const currentActualMonth = new Date().getMonth();
  const currentActualYear = new Date().getFullYear();
  const isCurrentMonthView = currentMonth.getMonth() === currentActualMonth && currentMonth.getFullYear() === currentActualYear;

  const daysInMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 0).getDate();
  const firstDay = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1).getDay();
  const days = Array.from({ length: 42 }, (_, i) => {
    const d = i - firstDay + 1;
    return d > 0 && d <= daysInMonth ? d : null;
  });

  const getTasksForDay = (day) => {
    if (!day) return [];
    const ds = `${currentMonth.getFullYear()}-${String(currentMonth.getMonth() + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return tasks.filter((t) => t.date === ds);
  };

  const submitNewTask = () => {
    if (!newTaskTitle.trim()) return;
    const newTask = {
      id: Date.now(),
      title: newTaskTitle.trim(),
      type: newTaskType,
      date: `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(today).padStart(2, '0')}`,
      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      crop: 'General Field',
      priority: newTaskPriority,
    };
    setTasks([...tasks, newTask]);
    setNewTaskTitle('');
    setIsModalOpen(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge-green" style={{ marginBottom: 8 }}>
            <Calendar size={12} /> Crop Schedule &amp; Reminders
          </span>
          <h1 className="section-title">Farm Calendar</h1>
          <p className="section-subtitle">Manage daily farm tasks and AI-scheduled activities</p>
        </div>
        <button onClick={() => setIsModalOpen(true)} className="btn-primary">
          <Plus size={15} /> Add Task
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Calendar Grid */}
        <BotanicalCard3D className="lg:col-span-8">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
            <div style={{ fontSize: 19, fontWeight: 800, color: '#153B24' }}>
              {currentMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' })}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1))}
                style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(23,62,39,0.07)', border: '1px solid rgba(23,62,39,0.12)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#173E27' }}
                aria-label="Previous month"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                onClick={() => setCurrentMonth(new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1))}
                style={{ width: 34, height: 34, borderRadius: 10, background: 'rgba(23,62,39,0.07)', border: '1px solid rgba(23,62,39,0.12)', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#173E27' }}
                aria-label="Next month"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 4, marginBottom: 8, textAlign: 'center' }}>
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} style={{ color: '#6C8471', fontSize: 11, fontWeight: 800, padding: '4px 0' }}>
                {d}
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)', gap: 5 }}>
            {days.map((day, i) => {
              const dayTasks = getTasksForDay(day);
              const isToday = isCurrentMonthView && day === today;
              return (
                <div
                  key={i}
                  style={{
                    minHeight: 62,
                    borderRadius: 12,
                    border: `1px solid ${isToday ? '#2E6F40' : 'rgba(23,62,39,0.08)'}`,
                    background: isToday ? 'rgba(46,111,64,0.12)' : day ? 'rgba(255,255,255,0.72)' : 'transparent',
                    padding: '6px',
                  }}
                >
                  {day && (
                    <>
                      <div
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: isToday ? '#1F5132' : 'transparent',
                          color: isToday ? '#FFFFFF' : '#153B24',
                          fontSize: 12,
                          fontWeight: isToday ? 800 : 600,
                          marginBottom: 4,
                        }}
                      >
                        {day}
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
                        {dayTasks.slice(0, 3).map((t) => (
                          <div
                            key={t.id}
                            title={t.title}
                            style={{ width: 7, height: 7, borderRadius: '50%', background: typeConfig[t.type]?.dot || '#2E6F40' }}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </BotanicalCard3D>

        {/* Upcoming Tasks */}
        <BotanicalCard3D className="lg:col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#153B24' }}>Upcoming Tasks</div>
            <span className="badge-sage">Schedule</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxHeight: 460, overflowY: 'auto' }}>
            {[...tasks]
              .sort((a, b) => a.date.localeCompare(b.date))
              .map((t) => {
                const conf = typeConfig[t.type] || typeConfig.monitoring;
                const Icon = conf.icon;
                return (
                  <div key={t.id} className="sub-tile" style={{ padding: '11px 13px' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                      <div
                        style={{
                          width: 36,
                          height: 36,
                          borderRadius: 10,
                          background: `${conf.dot}18`,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        <Icon size={17} color={conf.color} />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ color: '#153B24', fontSize: 13, fontWeight: 800, marginBottom: 2 }}>{t.title}</div>
                        <div style={{ color: '#5A755E', fontSize: 11, marginBottom: 5 }}>{t.crop}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <span style={{ color: '#6C8471', fontSize: 11 }}>
                            {new Date(t.date).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })} · {t.time}
                          </span>
                          <span
                            style={{
                              fontSize: 10,
                              fontWeight: 800,
                              color: priorityColor[t.priority],
                              background: `${priorityColor[t.priority]}18`,
                              borderRadius: 999,
                              padding: '2px 8px',
                            }}
                          >
                            {t.priority}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </BotanicalCard3D>
      </div>

      {/* Add Task Modal */}
      <AnimatePresence>
        {isModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsModalOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(14,40,25,0.52)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1000,
              padding: 16,
            }}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                background: 'rgba(252,253,249,0.98)',
                border: '1px solid rgba(23,62,39,0.14)',
                borderRadius: 22,
                padding: 24,
                width: '100%',
                maxWidth: 420,
                boxShadow: '0 28px 64px -16px rgba(14,40,25,0.4)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h3 style={{ fontSize: 19, fontWeight: 800, color: '#153B24', margin: 0 }}>Add New Farm Task</h3>
                <button
                  onClick={() => {
                    setIsModalOpen(false);
                    setNewTaskTitle('');
                  }}
                  style={{ background: 'none', border: 'none', color: '#5A755E', cursor: 'pointer' }}
                >
                  <X size={19} />
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 20 }}>
                <div>
                  <label style={{ display: 'block', color: '#49684B', fontSize: 11, fontWeight: 800, marginBottom: 6 }}>TASK TITLE</label>
                  <input
                    autoFocus
                    type="text"
                    placeholder="E.g., Inspect irrigation pipes..."
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && submitNewTask()}
                    className="input-field"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label style={{ display: 'block', color: '#49684B', fontSize: 11, fontWeight: 800, marginBottom: 6 }}>CATEGORY</label>
                    <select className="input-field" value={newTaskType} onChange={(e) => setNewTaskType(e.target.value)}>
                      <option value="irrigation">Irrigation</option>
                      <option value="fertilizer">Fertilizer</option>
                      <option value="weeding">Weeding</option>
                      <option value="harvesting">Harvesting</option>
                      <option value="monitoring">Monitoring</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ display: 'block', color: '#49684B', fontSize: 11, fontWeight: 800, marginBottom: 6 }}>PRIORITY</label>
                    <select className="input-field" value={newTaskPriority} onChange={(e) => setNewTaskPriority(e.target.value)}>
                      <option value="High">High</option>
                      <option value="Medium">Medium</option>
                      <option value="Low">Low</option>
                    </select>
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  onClick={() => {
                    setIsModalOpen(false);
                    setNewTaskTitle('');
                  }}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button onClick={submitNewTask} className="btn-primary">
                  Save Task
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
