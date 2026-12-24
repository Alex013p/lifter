// =========================================================================
// 2. PROCEDURAL CACHED TEXTURES (Offscreen Canvas - Zero External Assets)
// =========================================================================
const TEXTURES = { concrete: null, metal: null, wood: null };

function initTextures() {
  try {
    // 1. Concrete grain texture for slabs & shaft depth
    const c1 = document.createElement('canvas');
    c1.width = 48; c1.height = 48;
    const g1 = c1.getContext('2d');
    g1.fillStyle = '#1e293b';
    g1.fillRect(0, 0, 48, 48);
    for (let i = 0; i < 160; i++) {
      const x = (i * 19) % 48, y = (i * 31) % 48;
      g1.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.12)';
      g1.fillRect(x, y, 2, 2);
    }
    TEXTURES.concrete = ctx.createPattern(c1, 'repeat');

    // 2. Brushed stainless metal texture for Otis/Schindler
    const c2 = document.createElement('canvas');
    c2.width = 32; c2.height = 32;
    const g2 = c2.getContext('2d');
    g2.fillStyle = '#475569';
    g2.fillRect(0, 0, 32, 32);
    for (let y = 0; y < 32; y += 2) {
      g2.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)';
      g2.fillRect(0, y, 32, 1);
    }
    TEXTURES.metal = ctx.createPattern(c2, 'repeat');

    // 3. Worn Soviet DVP wood-fiber texture for СовЛіфт-79
    const c3 = document.createElement('canvas');
    c3.width = 32; c3.height = 32;
    const g3 = c3.getContext('2d');
    g3.fillStyle = '#6f5236';
    g3.fillRect(0, 0, 32, 32);
    for (let x = 0; x < 32; x += 3) {
      g3.fillStyle = x % 6 === 0 ? 'rgba(40,25,10,0.22)' : 'rgba(255,220,170,0.08)';
      g3.fillRect(x, 0, 1.5, 32);
    }
    TEXTURES.wood = ctx.createPattern(c3, 'repeat');
  } catch {}
}
