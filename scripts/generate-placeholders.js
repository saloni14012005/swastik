'use strict';

/**
 * Generates the placeholder artwork used across the site
 * (`public/images/*.svg`, `public/images/designs/*.svg`).
 *
 * All artwork is original vector geometry created for this project — no
 * third-party images, no licensing questions. Files are only written when
 * they do not already exist, so replacing them with the client's real
 * photography later is a one-file swap.
 *
 *   node scripts/generate-placeholders.js
 */

const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, '..', 'public', 'images');
const DESIGN_OUT = path.join(OUT, 'designs');

const C = {
  ink: '#1c1c1c',
  ink2: '#2c2c2c',
  sand: '#d8cbb8',
  gold: '#a88a55',
  off: '#f7f5f0',
  grey: '#e8e6e1'
};

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (fs.existsSync(file)) {
    console.log(`  = ${path.relative(path.join(__dirname, '..'), file)} (exists, skipped)`);
    return;
  }
  fs.writeFileSync(file, content.trim(), 'utf8');
  console.log(`  + ${path.relative(path.join(__dirname, '..'), file)}`);
}

function svg(inner, w = 1200, h = 800, label = 'Architectural illustration') {
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">
${inner}
</svg>`;
}

const defs = (id) => `
  <defs>
    <linearGradient id="bg-${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f2efe8"/>
      <stop offset="100%" stop-color="#e3ded3"/>
    </linearGradient>
    <pattern id="grid-${id}" width="40" height="40" patternUnits="userSpaceOnUse">
      <path d="M40 0H0V40" fill="none" stroke="${C.ink}" stroke-opacity="0.06"/>
    </pattern>
  </defs>`;

const ground = `<line x1="0" y1="640" x2="1200" y2="640" stroke="${C.ink}" stroke-opacity="0.45" stroke-width="3"/>`;

/* ---------------------------------------------------------------- 1 villa */
const villa = svg(`
  ${defs('v')}
  <rect width="1200" height="800" fill="url(#bg-v)"/>
  <rect width="1200" height="800" fill="url(#grid-v)"/>
  <circle cx="1010" cy="150" r="70" fill="${C.gold}" fill-opacity="0.35"/>
  ${ground}
  <g stroke="${C.ink}" fill="none" stroke-width="4">
    <path d="M300 640 L300 400 L560 260 L820 400 L820 640"/>
    <path d="M300 400 L560 260 L820 400"/>
    <line x1="340" y1="640" x2="340" y2="440"/>
    <line x1="780" y1="640" x2="780" y2="440"/>
    <rect x="470" y="470" width="180" height="170" fill="${C.sand}" fill-opacity="0.55"/>
    <rect x="370" y="470" width="70" height="70" fill="${C.gold}" fill-opacity="0.35"/>
    <rect x="660" y="470" width="70" height="70" fill="${C.gold}" fill-opacity="0.35"/>
    <rect x="470" y="415" width="180" height="34" fill="${C.ink}" fill-opacity="0.12"/>
  </g>
  <g stroke="${C.gold}" stroke-width="3" fill="none">
    <path d="M900 640 L900 520 M900 560 C860 540 850 500 880 480 M900 545 C940 525 950 490 925 470"/>
    <circle cx="900" cy="470" r="34" fill="${C.gold}" fill-opacity="0.25"/>
    <path d="M180 640 L180 540 M180 575 C150 558 145 525 168 512"/>
    <circle cx="180" cy="505" r="26" fill="${C.gold}" fill-opacity="0.25"/>
  </g>
  <g stroke="${C.ink}" stroke-opacity="0.35" stroke-width="1.5" stroke-dasharray="8 8">
    <line x1="300" y1="230" x2="820" y2="230"/>
    <line x1="300" y1="215" x2="300" y2="245"/>
    <line x1="820" y1="215" x2="820" y2="245"/>
  </g>
  <text x="560" y="215" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.ink}" fill-opacity="0.55">RESIDENTIAL · 01</text>
`, 1200, 800, 'Illustration of a modern villa');

/* --------------------------------------------------------- 2 courtyard house */
const courtyard = svg(`
  ${defs('c')}
  <rect width="1200" height="800" fill="url(#bg-c)"/>
  <rect width="1200" height="800" fill="url(#grid-c)"/>
  ${ground}
  <g stroke="${C.ink}" fill="${C.off}" stroke-width="4">
    <rect x="200" y="330" width="330" height="310"/>
    <rect x="670" y="330" width="330" height="310"/>
    <rect x="530" y="430" width="140" height="210" fill="${C.sand}" fill-opacity="0.7"/>
    <line x1="530" y1="430" x2="670" y2="430"/>
  </g>
  <g stroke="${C.gold}" fill="none" stroke-width="3">
    <circle cx="600" cy="545" r="46"/>
    <path d="M600 591 L600 640"/>
    <rect x="548" y="452" width="104" height="26" fill="${C.gold}" fill-opacity="0.25" stroke="none"/>
  </g>
  <g fill="${C.ink}" fill-opacity="0.55">
    <rect x="240" y="380" width="70" height="60" fill="${C.gold}" fill-opacity="0.3"/>
    <rect x="350" y="380" width="70" height="60" fill="${C.gold}" fill-opacity="0.3"/>
    <rect x="710" y="380" width="70" height="60" fill="${C.gold}" fill-opacity="0.3"/>
    <rect x="820" y="380" width="70" height="60" fill="${C.gold}" fill-opacity="0.3"/>
    <rect x="240" y="500" width="70" height="60" fill="${C.gold}" fill-opacity="0.2"/>
    <rect x="820" y="500" width="70" height="60" fill="${C.gold}" fill-opacity="0.2"/>
  </g>
  <g stroke="${C.ink}" stroke-opacity="0.4" stroke-width="1.5" stroke-dasharray="7 7">
    <line x1="200" y1="300" x2="1000" y2="300"/>
    <line x1="200" y1="285" x2="200" y2="315"/>
    <line x1="1000" y1="285" x2="1000" y2="315"/>
  </g>
  <text x="600" y="285" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.ink}" fill-opacity="0.55">RESIDENTIAL · 02</text>
`, 1200, 800, 'Illustration of a courtyard house');

/* --------------------------------------------------------------- 3 tower */
const tower = svg(`
  ${defs('t')}
  <rect width="1200" height="800" fill="#ecebe6"/>
  <rect width="1200" height="800" fill="url(#grid-t)"/>
  <g fill="${C.ink}">
    <rect x="430" y="120" width="340" height="520"/>
    <rect x="380" y="230" width="50" height="410" fill="${C.ink2}"/>
    <rect x="770" y="230" width="50" height="410" fill="${C.ink2}"/>
  </g>
  <g fill="${C.gold}" fill-opacity="0.55">
    ${Array.from({ length: 9 }, (_, r) =>
      Array.from({ length: 5 }, (_, c) => `<rect x="${462 + c * 62}" y="${152 + r * 52}" width="42" height="30"/>`).join('\n    ')
    ).join('\n    ')}
  </g>
  <g fill="${C.sand}">
    <rect x="860" y="380" width="200" height="260"/>
    <rect x="150" y="450" width="180" height="190"/>
  </g>
  <g fill="${C.ink}" fill-opacity="0.75">
    ${Array.from({ length: 6 }, (_, c) => `<rect x="${880 + c * 32}" y="410" width="18" height="230"/>`).join('')}
    ${Array.from({ length: 5 }, (_, c) => `<rect x="${172 + c * 34}" y="480" width="18" height="160"/>`).join('')}
  </g>
  ${ground}
  <g stroke="${C.ink}" stroke-opacity="0.35" stroke-width="1.5" stroke-dasharray="7 7">
    <line x1="410" y1="90" x2="790" y2="90"/>
    <line x1="410" y1="75" x2="410" y2="105"/>
    <line x1="790" y1="75" x2="790" y2="105"/>
  </g>
  <text x="600" y="75" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.ink}" fill-opacity="0.55">COMMERCIAL · 03</text>
`, 1200, 800, 'Illustration of a commercial tower');

/* ------------------------------------------------------------ 4 interior */
const interior = svg(`
  ${defs('i')}
  <rect width="1200" height="800" fill="${C.off}"/>
  <g stroke="${C.ink}" fill="none" stroke-width="3">
    <rect x="150" y="120" width="900" height="560"/>
    <path d="M150 120 L600 300 L1050 120"/>
    <path d="M150 680 L600 520 L1050 680"/>
    <line x1="600" y1="300" x2="600" y2="520"/>
  </g>
  <g stroke="${C.ink}" fill="${C.sand}" stroke-width="3">
    <rect x="230" y="440" width="260" height="120"/>
    <rect x="250" y="420" width="70" height="40" fill="${C.gold}" fill-opacity="0.5"/>
    <rect x="340" y="420" width="70" height="40" fill="${C.gold}" fill-opacity="0.5"/>
    <rect x="740" y="420" width="200" height="150" fill="${C.off}"/>
    <line x1="740" y1="470" x2="940" y2="470"/>
    <rect x="770" y="560" width="140" height="40" fill="${C.ink}" fill-opacity="0.15"/>
  </g>
  <g stroke="${C.ink}" stroke-width="3" fill="${C.gold}" fill-opacity="0.7">
    <line x1="500" y1="120" x2="500" y2="230"/>
    <circle cx="500" cy="245" r="20" fill="${C.gold}"/>
    <line x1="700" y1="120" x2="700" y2="200"/>
    <circle cx="700" cy="215" r="16" fill="${C.gold}"/>
  </g>
  <rect x="600" y="330" width="130" height="140" fill="${C.gold}" fill-opacity="0.25"/>
  <text x="600" y="740" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.ink}" fill-opacity="0.55">INTERIOR · 04</text>
`, 1200, 800, 'Illustration of an interior space');

/* ----------------------------------------------------------- 5 renovation */
const renovation = svg(`
  ${defs('r')}
  <rect width="1200" height="800" fill="#efeee9"/>
  <rect width="1200" height="800" fill="url(#grid-r)"/>
  ${ground}
  <g stroke="${C.ink}" fill="none" stroke-width="4">
    <path d="M280 640 L280 340 L480 230 L680 340 L680 640"/>
    <rect x="340" y="400" width="90" height="90"/>
    <rect x="530" y="400" width="90" height="90"/>
    <rect x="440" y="530" width="100" height="110"/>
    <path d="M280 340 L680 340"/>
  </g>
  <g stroke="${C.gold}" stroke-width="3" fill="none" stroke-dasharray="10 8">
    <path d="M720 640 L720 300 L1000 300 L1000 640"/>
    <path d="M720 300 L860 220 L1000 300"/>
  </g>
  <g stroke="${C.gold}" stroke-width="2.5" stroke-opacity="0.8">
    <line x1="760" y1="640" x2="760" y2="330"/>
    <line x1="820" y1="640" x2="820" y2="315"/>
    <line x1="880" y1="640" x2="880" y2="315"/>
    <line x1="940" y1="640" x2="940" y2="315"/>
    <line x1="725" y1="380" x2="995" y2="380"/>
    <line x1="725" y1="470" x2="995" y2="470"/>
    <line x1="725" y1="560" x2="995" y2="560"/>
  </g>
  <text x="480" y="200" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.ink}" fill-opacity="0.55">EXISTING</text>
  <text x="860" y="190" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.gold}">PROPOSED</text>
  <text x="600" y="730" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.ink}" fill-opacity="0.55">RENOVATION · 05</text>
`, 1200, 800, 'Illustration of a renovation project');

/* ------------------------------------------------------------ 6 plaza */
const plaza = svg(`
  ${defs('p')}
  <rect width="1200" height="800" fill="#e9e7e0"/>
  <rect width="1200" height="800" fill="url(#grid-p)"/>
  ${ground}
  <g fill="${C.ink}">
    <rect x="140" y="420" width="260" height="220"/>
    <rect x="440" y="330" width="300" height="310"/>
    <rect x="780" y="470" width="280" height="170"/>
  </g>
  <g fill="${C.gold}" fill-opacity="0.5">
    ${Array.from({ length: 4 }, (_, r) =>
      Array.from({ length: 4 }, (_, c) => `<rect x="${464 + c * 66}" y="${356 + r * 64}" width="46" height="40"/>`).join('')
    ).join('')}
    ${Array.from({ length: 3 }, (_, r) =>
      Array.from({ length: 4 }, (_, c) => `<rect x="${804 + c * 62}" y="${494 + r * 50}" width="42" height="30"/>`).join('')
    ).join('')}
  </g>
  <g stroke="${C.gold}" fill="none" stroke-width="4">
    <path d="M180 470 L420 470 M200 470 L200 640 M400 470 L400 640"/>
    <path d="M180 470 L300 415 L420 470"/>
  </g>
  <g stroke="${C.ink}" stroke-opacity="0.5" stroke-width="3">
    <line x1="140" y1="670" x2="1060" y2="670"/>
    <line x1="200" y1="700" x2="1000" y2="700"/>
  </g>
  <text x="600" y="130" text-anchor="middle" font-family="Helvetica, Arial" font-size="20" fill="${C.ink}" fill-opacity="0.55">COMMERCIAL · 06</text>
`, 1200, 800, 'Illustration of a commercial plaza');

/* -------------------------------------------------------------- auth side */
const auth = svg(`
  ${defs('a')}
  <rect width="1000" height="1400" fill="${C.ink}"/>
  <rect width="1000" height="1400" fill="url(#grid-a)"/>
  <g fill="#262626">
    <rect x="60" y="620" width="230" height="780"/>
    <rect x="330" y="380" width="300" height="1020"/>
    <rect x="670" y="720" width="260" height="680"/>
  </g>
  <g fill="${C.gold}" fill-opacity="0.35">
    ${Array.from({ length: 12 }, (_, r) =>
      Array.from({ length: 4 }, (_, c) => `<rect x="${360 + c * 66}" y="${410 + r * 74}" width="44" height="44"/>`).join('')
    ).join('')}
    ${Array.from({ length: 8 }, (_, r) =>
      Array.from({ length: 3 }, (_, c) => `<rect x="${88 + c * 66}" y="${650 + r * 88}" width="42" height="52"/>`).join('')
    ).join('')}
    ${Array.from({ length: 7 }, (_, r) =>
      Array.from({ length: 3 }, (_, c) => `<rect x="${700 + c * 70}" y="${750 + r * 88}" width="46" height="52"/>`).join('')
    ).join('')}
  </g>
  <line x1="0" y1="1330" x2="1000" y2="1330" stroke="${C.gold}" stroke-opacity="0.6" stroke-width="3"/>
  <g stroke="${C.sand}" stroke-opacity="0.18" stroke-width="1.5">
    <line x1="0" y1="1400" x2="330" y2="380"/>
    <line x1="1000" y1="1400" x2="630" y2="380"/>
    <line x1="0" y1="1120" x2="1000" y2="1120"/>
    <line x1="0" y1="900" x2="1000" y2="900"/>
  </g>
  <g transform="translate(500,220)" stroke="${C.gold}" stroke-width="4" fill="none" stroke-opacity="0.85">
    <circle r="72"/>
    <path d="M-40 40 L0 -48 L40 40 Z" fill="${C.gold}" fill-opacity="0.25"/>
  </g>
`, 1000, 1400, 'Architectural tower illustration');

/* --------------------------------------------------------------- avatar */
const avatar = svg(`
  <rect width="240" height="240" fill="${C.grey}"/>
  <circle cx="120" cy="96" r="42" fill="${C.ink}" fill-opacity="0.75"/>
  <path d="M40 236 C40 176 200 176 200 236 Z" fill="${C.ink}" fill-opacity="0.75"/>
`, 240, 240, 'Default profile avatar');

/* ------------------------------------------------------- design drawings */
const floorPlan = svg(`
  ${defs('fp')}
  <rect width="1200" height="850" fill="${C.off}"/>
  <rect width="1200" height="850" fill="url(#grid-fp)"/>
  <g stroke="${C.ink}" fill="none" stroke-width="5">
    <rect x="140" y="120" width="700" height="560"/>
    <line x1="140" y1="380" x2="840" y2="380"/>
    <line x1="480" y1="120" x2="480" y2="680"/>
    <path d="M480 220 A50 50 0 0 1 530 270" stroke-width="2.5"/>
    <path d="M300 380 A44 44 0 0 0 344 424" stroke-width="2.5"/>
    <path d="M640 380 A44 44 0 0 1 684 424" stroke-width="2.5"/>
  </g>
  <g stroke="${C.ink}" stroke-opacity="0.5" stroke-width="2.5" fill="${C.sand}">
    <rect x="180" y="160" width="120" height="70"/>
    <rect x="560" y="440" width="160" height="90"/>
    <rect x="560" y="560" width="90" height="80"/>
    <rect x="180" y="450" width="110" height="150"/>
  </g>
  <g stroke="${C.gold}" stroke-width="2">
    <line x1="140" y1="70" x2="840" y2="70"/>
    <line x1="140" y1="55" x2="140" y2="85"/>
    <line x1="840" y1="55" x2="840" y2="85"/>
    <line x1="900" y1="120" x2="900" y2="680"/>
    <line x1="885" y1="120" x2="915" y2="120"/>
    <line x1="885" y1="680" x2="915" y2="680"/>
  </g>
  <text x="490" y="55" text-anchor="middle" font-family="Helvetica, Arial" font-size="22" fill="${C.gold}">14 800</text>
  <text x="925" y="410" font-family="Helvetica, Arial" font-size="22" fill="${C.gold}">11 200</text>
  <rect x="960" y="120" width="200" height="140" fill="none" stroke="${C.ink}" stroke-width="3"/>
  <text x="980" y="165" font-family="Georgia, serif" font-size="26" fill="${C.ink}">SWASTIK</text>
  <text x="980" y="200" font-family="Helvetica, Arial" font-size="17" fill="#666">FLOOR PLAN</text>
  <text x="980" y="232" font-family="Helvetica, Arial" font-size="15" fill="#999">SCALE 1:100</text>
  <g transform="translate(1060,620)">
    <circle r="46" fill="none" stroke="${C.ink}" stroke-width="2.5"/>
    <path d="M0 -34 L12 14 L0 4 L-12 14 Z" fill="${C.gold}"/>
    <text y="70" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="${C.ink}">N</text>
  </g>
`, 1200, 850, 'Floor plan drawing');

const render3d = svg(`
  ${defs('rr')}
  <rect width="1200" height="850" fill="#e6e2d8"/>
  <rect width="1200" height="850" fill="url(#grid-rr)"/>
  <g stroke="${C.ink}" stroke-width="4" fill="none">
    <path d="M240 640 L240 300 L640 160 L1040 300 L1040 640"/>
    <path d="M240 300 L640 160 L1040 300"/>
    <line x1="640" y1="160" x2="640" y2="640"/>
    <rect x="300" y="360" width="260" height="180" fill="${C.gold}" fill-opacity="0.3"/>
    <rect x="720" y="360" width="260" height="180" fill="${C.gold}" fill-opacity="0.3"/>
    <rect x="540" y="560" width="200" height="80" fill="${C.sand}"/>
  </g>
  <g stroke="${C.ink}" stroke-opacity="0.4" stroke-width="2" stroke-dasharray="9 9">
    <line x1="120" y1="700" x2="1160" y2="700"/>
    <line x1="180" y1="750" x2="1100" y2="750"/>
  </g>
  <text x="600" y="90" text-anchor="middle" font-family="Helvetica, Arial" font-size="22" fill="${C.ink}" fill-opacity="0.6">3D VISUALIZATION</text>
`, 1200, 850, '3D render illustration');

const elevation = svg(`
  ${defs('el')}
  <rect width="1200" height="850" fill="${C.off}"/>
  <rect width="1200" height="850" fill="url(#grid-el)"/>
  <g stroke="${C.ink}" stroke-width="4" fill="none">
    <path d="M200 660 L200 320 L600 140 L1000 320 L1000 660"/>
    <line x1="160" y1="660" x2="1040" y2="660"/>
    <rect x="260" y="400" width="120" height="120"/>
    <rect x="460" y="400" width="120" height="120"/>
    <rect x="660" y="400" width="120" height="120"/>
    <rect x="820" y="400" width="120" height="120"/>
    <rect x="520" y="540" width="160" height="120"/>
    <line x1="200" y1="320" x2="1000" y2="320"/>
  </g>
  <g stroke="${C.gold}" stroke-width="2">
    <line x1="140" y1="140" x2="140" y2="660"/>
    <line x1="125" y1="140" x2="155" y2="140"/>
    <line x1="125" y1="660" x2="155" y2="660"/>
    <line x1="200" y1="720" x2="1000" y2="720"/>
    <line x1="200" y1="705" x2="200" y2="735"/>
    <line x1="1000" y1="705" x2="1000" y2="735"/>
  </g>
  <text x="105" y="410" font-family="Helvetica, Arial" font-size="22" fill="${C.gold}">8 400</text>
  <text x="600" y="760" text-anchor="middle" font-family="Helvetica, Arial" font-size="22" fill="${C.gold}">24 000</text>
  <text x="600" y="80" text-anchor="middle" font-family="Helvetica, Arial" font-size="22" fill="${C.ink}" fill-opacity="0.6">SOUTH ELEVATION</text>
`, 1200, 850, 'Elevation drawing');

const commercialPlan = svg(`
  ${defs('cp')}
  <rect width="1200" height="850" fill="${C.off}"/>
  <rect width="1200" height="850" fill="url(#grid-cp)"/>
  <g stroke="${C.ink}" fill="none" stroke-width="5">
    <rect x="120" y="140" width="800" height="540"/>
    <circle cx="520" cy="410" r="150"/>
    <rect x="180" y="200" width="130" height="110"/>
    <rect x="180" y="520" width="130" height="110"/>
    <rect x="740" y="200" width="130" height="110"/>
    <rect x="740" y="520" width="130" height="110"/>
  </g>
  <g stroke="${C.ink}" stroke-opacity="0.45" stroke-width="2.5" stroke-dasharray="10 8">
    <path d="M520 140 L520 260"/>
    <path d="M520 560 L520 680"/>
    <path d="M120 410 L370 410"/>
    <path d="M670 410 L920 410"/>
  </g>
  <text x="520" y="420" text-anchor="middle" font-family="Georgia, serif" font-size="30" fill="${C.ink}" fill-opacity="0.7">ATRIUM</text>
  <g stroke="${C.gold}" stroke-width="2">
    <line x1="120" y1="90" x2="920" y2="90"/>
    <line x1="120" y1="75" x2="120" y2="105"/>
    <line x1="920" y1="75" x2="920" y2="105"/>
  </g>
  <text x="520" y="75" text-anchor="middle" font-family="Helvetica, Arial" font-size="22" fill="${C.gold}">42 000</text>
  <rect x="970" y="140" width="190" height="150" fill="none" stroke="${C.ink}" stroke-width="3"/>
  <text x="988" y="185" font-family="Georgia, serif" font-size="24" fill="${C.ink}">PODIUM</text>
  <text x="988" y="218" font-family="Helvetica, Arial" font-size="16" fill="#666">LEVEL 01</text>
  <text x="988" y="250" font-family="Helvetica, Arial" font-size="14" fill="#999">REV 02</text>
`, 1200, 850, 'Commercial plan drawing');

/* ------------------------------------------------------------------ run */
console.log('[placeholders] writing artwork…');
write(path.join(OUT, 'project-1.svg'), villa);
write(path.join(OUT, 'project-2.svg'), courtyard);
write(path.join(OUT, 'project-3.svg'), tower);
write(path.join(OUT, 'project-4.svg'), interior);
write(path.join(OUT, 'project-5.svg'), renovation);
write(path.join(OUT, 'project-6.svg'), plaza);
write(path.join(OUT, 'auth-side.svg'), auth);
write(path.join(OUT, 'default-avatar.svg'), avatar);
write(path.join(DESIGN_OUT, 'floor-plan.svg'), floorPlan);
write(path.join(DESIGN_OUT, 'render-3d.svg'), render3d);
write(path.join(DESIGN_OUT, 'elevation.svg'), elevation);
write(path.join(DESIGN_OUT, 'commercial-plan.svg'), commercialPlan);
console.log('[placeholders] done.');
