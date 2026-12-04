import { useState } from 'react';
import { motion } from 'framer-motion';
import PublicNavbar from '../components/Public/PublicNavbar';
import BotanicalCard3D from '../components/ui3d/BotanicalCard3D';
import { ShoppingCart, Star, Check, Package } from 'lucide-react';
import { useLang } from '../i18n/LangContext';

const handleImgError = (e) => {
  e.target.onerror = null;
  e.target.style.display = 'none';
  e.target.parentElement.style.background = 'linear-gradient(135deg, rgba(46,111,64,0.12), rgba(91,182,98,0.16))';
};

export default function Shop() {
  const { t } = useLang();
  const [addedItems, setAddedItems] = useState({});

  const products = [
    {
      nameKey: 'prod_npk_name',
      name: 'Organic NPK Fertilizer (50kg)',
      price: '₹1,250',
      rating: 4.8,
      reviews: 234,
      img: 'https://images.unsplash.com/photo-1416879595882-3373a0480b5b?auto=format&fit=crop&w=600&q=80',
    },
    {
      nameKey: 'prod_wheat_name',
      name: 'Drought-Resistant Wheat Seeds',
      price: '₹850',
      rating: 4.6,
      reviews: 189,
      img: 'https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b?auto=format&fit=crop&w=400&q=80',
    },
    {
      nameKey: 'prod_sensor_name',
      name: 'Smart Soil Moisture & pH Sensor',
      price: '₹3,400',
      rating: 4.9,
      reviews: 142,
      img: 'https://images.unsplash.com/photo-1625246333195-78d9c38ad449?auto=format&fit=crop&w=400&q=80',
    },
  ];

  const handleAdd = (key) => {
    setAddedItems((prev) => ({ ...prev, [key]: true }));
    setTimeout(() => {
      setAddedItems((prev) => ({ ...prev, [key]: false }));
    }, 1800);
  };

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

      <div style={{ padding: 'clamp(36px, 5vw, 64px) 24px', maxWidth: 1120, margin: '0 auto', flex: 1, width: '100%' }}>
        <div style={{ textAlign: 'center', marginBottom: 46 }}>
          <span className="badge-green" style={{ marginBottom: 12 }}>
            <Package size={12} /> Verified Agri-Inputs
          </span>
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            className="section-title"
            style={{ fontSize: 'clamp(30px, 5vw, 46px)', marginBottom: 12 }}
          >
            {t('marketplace')}
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            style={{ fontSize: 16, color: '#49684B' }}
          >
            {t('shop_subtitle')}
          </motion.p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {products.map((p, i) => {
            const added = Boolean(addedItems[p.nameKey]);
            return (
              <motion.div
                key={p.nameKey}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.08 }}
              >
                <BotanicalCard3D style={{ padding: 0, overflow: 'hidden', height: '100%' }}>
                  <div style={{ width: '100%', height: 210, position: 'relative', background: 'rgba(46,111,64,0.08)' }}>
                    <img
                      src={p.img}
                      alt={p.name}
                      onError={handleImgError}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  </div>
                  <div style={{ padding: 20 }}>
                    <h3 style={{ fontSize: 17, fontWeight: 800, color: '#153B24', marginBottom: 8 }}>{p.name}</h3>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                      <Star size={14} color="#C99A3B" fill="#C99A3B" />
                      <span style={{ color: '#916913', fontSize: 13, fontWeight: 700 }}>{p.rating}</span>
                      <span style={{ color: '#6C8471', fontSize: 12 }}>
                        ({p.reviews} {t('reviews')})
                      </span>
                    </div>
                    <div style={{ color: '#1F5132', fontSize: 22, fontWeight: 800, marginBottom: 16 }}>{p.price}</div>
                    <button
                      onClick={() => handleAdd(p.nameKey)}
                      className={added ? 'btn-secondary' : 'btn-primary'}
                      style={{ width: '100%' }}
                    >
                      {added ? (
                        <>
                          <Check size={16} color="#2E8B4E" /> Added to Cart
                        </>
                      ) : (
                        <>
                          <ShoppingCart size={16} /> {t('add_to_cart')}
                        </>
                      )}
                    </button>
                  </div>
                </BotanicalCard3D>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
