const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

// Generates the exact SVG representation of the loading screen logo
function generateIconSvg(size, maskable = false, mode = 'standard') {
  // If maskable, center content in safe zone (central ~80%)
  const padding = maskable ? size * 0.14 : size * 0.05;
  const cardSize = size - padding * 2;
  const radius = cardSize * 0.28; // rounded-3xl proportion
  const borderThickness = Math.max(2, Math.round(cardSize * 0.035));
  const innerSize = cardSize - borderThickness * 2;
  const innerRadius = radius - borderThickness * 0.6;

  const fontSizeC2S = Math.round(innerSize * 0.36);
  const fontSizeSub = Math.round(innerSize * 0.12);
  const c2sY = size / 2 + fontSizeC2S * 0.15;
  const subY = c2sY + fontSizeSub * 1.5;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
  <defs>
    <!-- Outer Card Border Gradient: from blue-600 (#2563eb) via indigo-500 (#6366f1) to emerald-500 (#10b981) -->
    <linearGradient id="borderGrad" x1="0%" y1="100%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#2563eb" />
      <stop offset="45%" stop-color="#6366f1" />
      <stop offset="100%" stop-color="#10b981" />
    </linearGradient>

    <!-- Text Gradient: from blue-600 (#2563eb) via indigo-600 (#4f46e5) to emerald-600 (#059669) -->
    <linearGradient id="textGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="#2563eb" />
      <stop offset="48%" stop-color="#4f46e5" />
      <stop offset="100%" stop-color="#059669" />
    </linearGradient>

    <!-- Ambient Shadow -->
    <filter id="softShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="${Math.max(2, Math.round(size * 0.02))}" stdDeviation="${Math.max(3, Math.round(size * 0.03))}" flood-color="#0f172a" flood-opacity="0.22" />
    </filter>
  </defs>

  ${maskable ? `<rect width="${size}" height="${size}" fill="#ffffff" />` : ''}

  <!-- Glow effect -->
  <rect 
    x="${padding + cardSize * 0.03}" 
    y="${padding + cardSize * 0.03}" 
    width="${cardSize * 0.94}" 
    height="${cardSize * 0.94}" 
    rx="${radius}" 
    fill="url(#borderGrad)" 
    opacity="0.4" 
    filter="url(#softShadow)" 
  />

  <!-- Outer Gradient Border Card -->
  <rect 
    x="${padding}" 
    y="${padding}" 
    width="${cardSize}" 
    height="${cardSize}" 
    rx="${radius}" 
    fill="url(#borderGrad)" 
  />

  <!-- Inner White Container (Card) -->
  <rect 
    x="${padding + borderThickness}" 
    y="${padding + borderThickness}" 
    width="${innerSize}" 
    height="${innerSize}" 
    rx="${innerRadius}" 
    fill="#ffffff" 
  />

  <!-- Main C2S Typography: C in green (#2E8B57), 2 in black (#111111), S in blue (#1565C0) -->
  <text 
    x="${size / 2}" 
    y="${c2sY}" 
    font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" 
    font-size="${fontSizeC2S}px" 
    font-weight="900" 
    letter-spacing="-${fontSizeC2S * 0.04}px" 
    text-anchor="middle"
  ><tspan fill="#2E8B57">C</tspan><tspan fill="#111111">2</tspan><tspan fill="#1565C0">S</tspan></text>

  <!-- Subtitle Cal2Save -->
  <text 
    x="${size / 2}" 
    y="${subY}" 
    font-family="system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif" 
    font-size="${fontSizeSub}px" 
    font-weight="800" 
    letter-spacing="${fontSizeSub * 0.08}px" 
    text-anchor="middle" 
    fill="#94a3b8"
  >Cal2Save</text>
</svg>`;
}

async function buildAllIcons() {
  const root = path.join(__dirname, '..');
  const publicDir = path.join(root, 'public');

  // 1. Web PWA & iOS Icons in public/
  const webTargets = [
    { name: 'icon-192.png', size: 192, maskable: false },
    { name: 'icon-512.png', size: 512, maskable: false },
    { name: 'icon-maskable-192.png', size: 192, maskable: true },
    { name: 'icon-maskable-512.png', size: 512, maskable: true },
    { name: 'apple-touch-icon.png', size: 180, maskable: false },
    { name: 'apple-touch-icon-180x180.png', size: 180, maskable: false },
    { name: 'apple-touch-icon-152x152.png', size: 152, maskable: false },
    { name: 'apple-touch-icon-120x120.png', size: 120, maskable: false },
    { name: 'favicon-32x32.png', size: 32, maskable: false },
    { name: 'favicon-16x16.png', size: 16, maskable: false },
  ];

  for (const t of webTargets) {
    const svg = generateIconSvg(t.size, t.maskable);
    const dest = path.join(publicDir, t.name);
    await sharp(Buffer.from(svg)).png().toFile(dest);
    console.log(`Generated Web Icon: ${t.name}`);
  }

  // Also write SVG version
  fs.writeFileSync(path.join(publicDir, 'icon.svg'), generateIconSvg(512, false), 'utf-8');

  // 2. Android App Native Icons (if android directory exists)
  const androidResDir = path.join(root, 'android', 'app', 'src', 'main', 'res');
  if (fs.existsSync(androidResDir)) {
    const androidSizes = {
      'mipmap-mdpi': { launcher: 48, foreground: 108 },
      'mipmap-hdpi': { launcher: 72, foreground: 162 },
      'mipmap-xhdpi': { launcher: 96, foreground: 216 },
      'mipmap-xxhdpi': { launcher: 144, foreground: 324 },
      'mipmap-xxxhdpi': { launcher: 192, foreground: 432 },
    };

    for (const [folder, sizes] of Object.entries(androidSizes)) {
      const targetFolder = path.join(androidResDir, folder);
      if (fs.existsSync(targetFolder)) {
        // ic_launcher.png (Legacy launcher)
        const launcherSvg = generateIconSvg(sizes.launcher, false);
        await sharp(Buffer.from(launcherSvg)).png().toFile(path.join(targetFolder, 'ic_launcher.png'));
        await sharp(Buffer.from(launcherSvg)).png().toFile(path.join(targetFolder, 'ic_launcher_round.png'));

        // ic_launcher_foreground.png (Adaptive launcher foreground - needs maskable layout inside 108dp)
        const fgSvg = generateIconSvg(sizes.foreground, true);
        await sharp(Buffer.from(fgSvg)).png().toFile(path.join(targetFolder, 'ic_launcher_foreground.png'));

        console.log(`Updated Android ${folder} icons`);
      }
    }
  }
}

buildAllIcons()
  .then(() => console.log('All icons generated successfully!'))
  .catch(err => {
    console.error('Build icons error:', err);
    process.exit(1);
  });
