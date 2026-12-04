import { motion } from 'framer-motion';
import PublicNavbar from '../components/Public/PublicNavbar';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import { useLang } from '../i18n/LangContext';
import { BookOpen } from 'lucide-react';

const posts = [
  {
    img: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=600&q=80',
    tag: 'Agronomy',
    title: 'Managing Nitrogen Levels in Wheat',
    date: 'Oct 12, 2026',
    excerpt: 'Learn how precision nitrogen management can boost wheat yields by up to 30% while reducing environmental impact.',
  },
  {
    img: 'https://images.unsplash.com/photo-1605000797499-95a51c5269ae?auto=format&fit=crop&w=600&q=80',
    tag: 'Market',
    title: 'Cotton Price Forecast for Winter',
    date: 'Oct 08, 2026',
    excerpt: 'Our AI models predict a 12% price surge in raw cotton by December. Here is what farmers should know.',
  },
  {
    img: 'https://images.unsplash.com/photo-1586771107445-d3ca888129ff?auto=format&fit=crop&w=600&q=80',
    tag: 'Technology',
    title: 'How AI is Changing Pest Control',
    date: 'Oct 02, 2026',
    excerpt: 'From drone surveillance to predictive analytics, discover how machine learning is revolutionizing pest management.',
  },
  {
    img: 'https://images.unsplash.com/photo-1500651230702-0e2d8a49d4ad?auto=format&fit=crop&w=600&q=80',
    tag: 'Sustainability',
    title: 'Water-Efficient Rice Cultivation',
    date: 'Sep 25, 2026',
    excerpt: 'New techniques in alternate wetting and drying (AWD) can save 30% water without compromising rice yield.',
  },
  {
    img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=600&q=80',
    tag: 'Science',
    title: 'Understanding Your Soil Microbiome',
    date: 'Sep 18, 2026',
    excerpt: 'Healthy soil teems with billions of microorganisms. Here is how to nurture them for better crops.',
  },
  {
    img: 'https://images.unsplash.com/photo-1625246333195-78d9c38ad449?auto=format&fit=crop&w=600&q=80',
    tag: 'Innovation',
    title: 'IoT Sensors Every Farm Needs in 2026',
    date: 'Sep 10, 2026',
    excerpt: 'Affordable IoT sensors are transforming small farms. We review the top 5 devices under ₹5,000.',
  },
];

const FALLBACK_ICONS = {
  Agronomy: '🌾',
  Market: '📈',
  Technology: '🤖',
  Sustainability: '💧',
  Science: '🔬',
  Innovation: '📡',
};

const handleImgError = (e, tag) => {
  e.target.onerror = null;
  e.target.style.display = 'none';
  const parent = e.target.parentElement;
  parent.style.background = 'linear-gradient(135deg, rgba(46,111,64,0.12), rgba(91,182,98,0.18))';
  parent.style.display = 'flex';
  parent.style.alignItems = 'center';
  parent.style.justifyContent = 'center';
  const icon = document.createElement('div');
  icon.innerText = FALLBACK_ICONS[tag] || '🌿';
  icon.style.cssText = 'font-size:44px;opacity:0.75;';
  parent.appendChild(icon);
};

export default function Blog() {
  const { t } = useLang();

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'linear-gradient(165deg, #E5EFE2 0%, #F6F9F4 52%, #E3EDE0 100%)',
        fontFamily: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      <PublicNavbar />

      <div style={{ padding: 'clamp(36px, 5vw, 64px) 24px', maxWidth: 1140, margin: '0 auto', flex: 1, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 46 }}>
          <span className="badge-green" style={{ marginBottom: 12 }}>
            <BookOpen size={12} /> Field Research &amp; Insights
          </span>
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="section-title"
            style={{ fontSize: 'clamp(30px, 5vw, 46px)', marginBottom: 12 }}
          >
            {t('blog_title')}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            style={{ fontSize: 16, color: '#49684B' }}
          >
            {t('blog_subtitle')}
          </motion.p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {posts.map((p, i) => (
            <motion.div
              key={i}
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
            >
              <BotanicalCard3D style={{ padding: 0, overflow: 'hidden', height: '100%' }}>
                <div style={{ width: '100%', height: 196, position: 'relative', background: 'rgba(46,111,64,0.08)' }}>
                  <img
                    src={p.img}
                    alt={p.title}
                    onError={(e) => handleImgError(e, p.tag)}
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                </div>
                <div style={{ padding: 22 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <span className="badge-green">{p.tag}</span>
                    <span style={{ color: '#6C8471', fontSize: 12, fontWeight: 600 }}>{p.date}</span>
                  </div>
                  <h3 style={{ fontSize: 18, fontWeight: 800, color: '#153B24', lineHeight: 1.35, marginBottom: 8 }}>
                    {p.title}
                  </h3>
                  <p style={{ fontSize: 13, color: '#49684B', lineHeight: 1.6 }}>{p.excerpt}</p>
                </div>
              </BotanicalCard3D>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
