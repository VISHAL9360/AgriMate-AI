import { useState } from 'react';
import { Users, MessageSquare, ThumbsUp, Share2, Search, PenTool } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';

const stats = [
  { label: 'Total Members', value: '52,000' },
  { label: 'Posts Today', value: '340' },
  { label: 'Questions Answered', value: '1,200' },
  { label: 'Experts Online', value: '28' },
];

const initialPosts = [
  { id: 1, author: 'Gurpreet Singh', role: 'Expert Farmer', av: 'GS', avColor: '#C99A3B', location: 'Amritsar, Punjab', time: '2h ago', content: 'Just tried direct seeding method for rice as suggested by AgriMate AI. Saved water and labor costs significantly. Anyone else trying this in Punjab?', tags: ['Rice', 'WaterSaving', 'Punjab'], likes: 24, comments: 8 },
  { id: 2, author: 'Dr. Anita Sharma', role: 'Agronomist', av: 'AS', avColor: '#2C7DA0', location: 'Delhi', time: '5h ago', content: 'Warning for farmers: High risk of Fall Armyworm in maize crops due to recent weather changes. Please inspect your fields and apply recommended biological controls early.', tags: ['Alert', 'Maize', 'PestControl'], likes: 156, comments: 32 },
  { id: 3, author: 'Ramesh Kumar', role: 'Farmer', av: 'RK', avColor: '#2E8B4E', location: 'Ludhiana, Punjab', time: '1d ago', content: 'Can someone suggest a good organic fertilizer for cotton during the flowering stage? Soil analysis shows slightly low potassium levels.', tags: ['Cotton', 'Organic', 'Fertilizer'], likes: 12, comments: 5 },
  { id: 4, author: 'Rajesh Patel', role: 'Farmer', av: 'RP', avColor: '#1F5132', location: 'Surat, Gujarat', time: '2d ago', content: 'Wheat prices at Khanna mandi touched ₹2,380/qtl today. If you have stored stock, this might be a good time to sell. AI copilot also suggests same.', tags: ['Wheat', 'MarketUpdate', 'Sell'], likes: 89, comments: 14 },
];

const experts = [
  { name: 'Dr. Anita Sharma', role: 'Agronomist', av: 'AS', color: '#2C7DA0' },
  { name: 'Vikram Singh', role: 'Market Analyst', av: 'VS', color: '#2E8B4E' },
  { name: 'Priya Patel', role: 'Soil Scientist', av: 'PP', color: '#C98A1A' },
];

export default function Community() {
  const { user } = useAuth();
  const [posts, setPosts] = useState(initialPosts);
  const [draft, setDraft] = useState('');
  const [search, setSearch] = useState('');
  const [liked, setLiked] = useState({});
  const [followed, setFollowed] = useState({});

  const initials =
    user?.name
      ?.split(' ')
      .map((n) => n[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || 'RK';

  const handleCreatePost = () => {
    if (!draft.trim()) return;
    const nextPost = {
      id: Date.now(),
      author: user?.name || 'Farmer Member',
      role: 'Farmer',
      av: initials,
      avColor: '#2E6F40',
      location: [user?.district, user?.state].filter(Boolean).join(', ') || 'India',
      time: 'Just now',
      content: draft.trim(),
      tags: ['Community', 'AgriMate'],
      likes: 1,
      comments: 0,
    };
    setPosts([nextPost, ...posts]);
    setDraft('');
  };

  const visiblePosts = posts.filter(
    (p) =>
      !search.trim() ||
      p.content.toLowerCase().includes(search.toLowerCase()) ||
      p.author.toLowerCase().includes(search.toLowerCase()) ||
      p.tags.some((tg) => tg.toLowerCase().includes(search.toLowerCase()))
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <span className="badge-green" style={{ marginBottom: 8 }}>
            <Users size={12} /> Growers &amp; Agronomists Network
          </span>
          <h1 className="section-title">Farmer Community</h1>
          <p className="section-subtitle">Connect, share, and learn from farmers and experts</p>
        </div>
        <button
          onClick={() => document.getElementById('community-composer')?.focus()}
          className="btn-primary"
        >
          <PenTool size={14} /> New Post
        </button>
      </div>

      {/* Stats Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {stats.map(({ label, value }) => (
          <BotanicalCard3D key={label} style={{ textAlign: 'center', padding: '18px 12px' }}>
            <div style={{ fontSize: 26, fontWeight: 800, color: '#1F5132' }}>{value}</div>
            <div style={{ color: '#5A755E', fontSize: 12, fontWeight: 600, marginTop: 4 }}>{label}</div>
          </BotanicalCard3D>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Feed */}
        <div className="lg:col-span-8" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ position: 'relative' }}>
            <Search size={15} style={{ position: 'absolute', left: 15, top: '50%', transform: 'translateY(-50%)', color: '#6C8471' }} />
            <input
              className="input-field"
              style={{ paddingLeft: 40, borderRadius: 999 }}
              placeholder="Search discussions, topics, or experts..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <BotanicalCard3D style={{ display: 'flex', gap: 12 }}>
            <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'linear-gradient(135deg,#173E27,#2E6F40)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>
              {initials}
            </div>
            <div style={{ flex: 1 }}>
              <textarea
                id="community-composer"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Share an update, ask a question, or discuss crop tips..."
                className="input-field"
                style={{ resize: 'none', minHeight: 74 }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
                <button onClick={handleCreatePost} disabled={!draft.trim()} className="btn-primary" style={{ padding: '8px 20px', fontSize: 13 }}>
                  Post Update
                </button>
              </div>
            </div>
          </BotanicalCard3D>

          {visiblePosts.map((p) => (
            <BotanicalCard3D key={p.id}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 10 }}>
                <div style={{ width: 40, height: 40, borderRadius: '50%', background: p.avColor, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', fontWeight: 800, fontSize: 13, flexShrink: 0 }}>
                  {p.av}
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ color: '#153B24', fontSize: 14, fontWeight: 800 }}>{p.author}</span>
                    {p.role === 'Agronomist' && <span className="badge-green">Expert</span>}
                  </div>
                  <div style={{ color: '#6C8471', fontSize: 11, fontWeight: 600 }}>
                    {p.role} · {p.location} · {p.time}
                  </div>
                </div>
              </div>

              <p style={{ color: '#3E5946', fontSize: 13.5, lineHeight: 1.65, marginBottom: 12 }}>{p.content}</p>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12 }}>
                {p.tags.map((tag) => (
                  <button
                    key={tag}
                    onClick={() => setSearch(tag)}
                    className="badge-sage"
                    style={{ cursor: 'pointer' }}
                  >
                    #{tag}
                  </button>
                ))}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 20, paddingTop: 10, borderTop: '1px solid rgba(23,62,39,0.08)' }}>
                <button
                  onClick={() => setLiked((l) => ({ ...l, [p.id]: !l[p.id] }))}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: liked[p.id] ? '#1F5132' : '#5A755E', fontSize: 13, fontWeight: 700 }}
                >
                  <ThumbsUp size={14} /> {p.likes + (liked[p.id] ? 1 : 0)}
                </button>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#5A755E', fontSize: 13, fontWeight: 600 }}>
                  <MessageSquare size={14} /> {p.comments}
                </span>
                <button
                  onClick={() => navigator.clipboard?.writeText(p.content)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', cursor: 'pointer', color: '#5A755E', fontSize: 13, marginLeft: 'auto', fontWeight: 600 }}
                >
                  <Share2 size={14} /> Share
                </button>
              </div>
            </BotanicalCard3D>
          ))}
        </div>

        {/* Sidebar */}
        <div className="lg:col-span-4" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <BotanicalCard3D>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#153B24', marginBottom: 14 }}>Top Experts</div>
            {experts.map((e) => (
              <div key={e.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div style={{ width: 36, height: 36, borderRadius: '50%', background: e.color, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#FFFFFF', fontSize: 12, fontWeight: 800 }}>
                    {e.av}
                  </div>
                  <div>
                    <div style={{ color: '#153B24', fontSize: 13, fontWeight: 700 }}>{e.name}</div>
                    <div style={{ color: '#6C8471', fontSize: 11 }}>{e.role}</div>
                  </div>
                </div>
                <button
                  onClick={() => setFollowed((f) => ({ ...f, [e.name]: !f[e.name] }))}
                  className={followed[e.name] ? 'badge-sage' : 'badge-green'}
                  style={{ cursor: 'pointer' }}
                >
                  {followed[e.name] ? 'Following' : 'Follow'}
                </button>
              </div>
            ))}
          </BotanicalCard3D>

          <BotanicalCard3D>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#153B24', marginBottom: 12 }}>Popular Topics</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
              {['Monsoon Prep', 'Organic Farming', 'Wheat', 'Rice', 'PestControl', 'Cotton'].map((topic) => (
                <button
                  key={topic}
                  onClick={() => setSearch(topic)}
                  className="badge-sage"
                  style={{ cursor: 'pointer' }}
                >
                  {topic}
                </button>
              ))}
            </div>
          </BotanicalCard3D>
        </div>
      </div>
    </div>
  );
}
