import * as THREE from 'three';

export interface MaterialLibrary {
  concrete: THREE.MeshStandardMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  concreteFresh: THREE.MeshStandardMaterial;
  chapisco: THREE.MeshStandardMaterial;
  reboco: THREE.MeshStandardMaterial;
  rebocoDamaged: THREE.MeshStandardMaterial;
  screed: THREE.MeshStandardMaterial;
  screedFresh: THREE.MeshStandardMaterial;
  brick: THREE.MeshStandardMaterial;
  mortar: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  formworkWood: THREE.MeshStandardMaterial;
  mixerPaint: THREE.MeshStandardMaterial;
  steel: THREE.MeshPhysicalMaterial;
  nailSteel: THREE.MeshStandardMaterial;
  roofTile: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  glassBroken: THREE.MeshPhysicalMaterial;
  terrainSoil: THREE.MeshStandardMaterial;
  outerMeadow: THREE.MeshStandardMaterial;
  dispose: () => void;
}

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size = 512): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return [canvas, canvas.getContext('2d')!];
}

function configureTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.needsUpdate = true;
  return tex;
}

function createConcreteMaps(anisotropy: number) {
  const size = 512;
  const rand = mulberry32(101);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#979b9f';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dadada';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 480; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 10 + rand() * 34;
    const v = 128 + Math.floor(rand() * 48);
    aCtx.fillStyle = `rgba(${v},${v + 1},${v + 2},0.13)`;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();

    const rv = 190 + Math.floor(rand() * 55);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.18)`;
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  for (let i = 0; i < 7500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const w = 1 + rand() * 2.5;
    const dark = rand() > 0.5;
    aCtx.fillStyle = dark ? 'rgba(58,60,64,0.24)' : 'rgba(218,220,222,0.2)';
    aCtx.fillRect(x, y, w, w);
    bCtx.fillStyle = dark ? 'rgba(62,62,62,0.38)' : 'rgba(182,182,182,0.28)';
    bCtx.fillRect(x, y, w, w);
  }

  // Formwork board lines & tie dimples
  aCtx.strokeStyle = 'rgba(65,68,72,0.28)';
  aCtx.lineWidth = 2;
  bCtx.strokeStyle = 'rgba(50,50,50,0.45)';
  bCtx.lineWidth = 2;
  for (const y of [128, 256, 384]) {
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();
  }

  return {
    map: configureTexture(albedoC, true, 1, 1, anisotropy),
    roughnessMap: configureTexture(roughC, false, 1, 1, anisotropy),
    bumpMap: configureTexture(bumpC, false, 1, 1, anisotropy),
  };
}

function createClayBrickMaps(anisotropy: number) {
  const size = 256;
  const rand = mulberry32(209);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#a84d31';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  // Extruded ceramic brick striations & clay pores
  for (let y = 0; y < size; y += 3) {
    const v = Math.floor((rand() - 0.5) * 18);
    aCtx.fillStyle = `rgba(${165 + v},${75 + Math.floor(v * 0.5)},${46 + Math.floor(v * 0.3)},0.35)`;
    aCtx.fillRect(0, y, size, 2);
    const bv = 128 + Math.floor((rand() - 0.5) * 40);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 2);
  }
  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 2;
    aCtx.fillStyle = rand() > 0.45 ? 'rgba(55,20,12,0.22)' : 'rgba(218,132,96,0.16)';
    aCtx.fillRect(x, y, s, s);
    rCtx.fillStyle = `rgba(${180 + Math.floor(rand() * 65)},${180 + Math.floor(rand() * 65)},${180 + Math.floor(rand() * 65)},0.3)`;
    rCtx.fillRect(x, y, s, s);
  }

  return {
    map: configureTexture(albedoC, true, 1, 1, anisotropy),
    roughnessMap: configureTexture(roughC, false, 1, 1, anisotropy),
    bumpMap: configureTexture(bumpC, false, 1, 1, anisotropy),
  };
}

function createMortarMaps(anisotropy: number) {
  const size = 256;
  const rand = mulberry32(315);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#9b968c';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 3800; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 115 + Math.floor(rand() * 65);
    aCtx.fillStyle = `rgba(${v},${v - 4},${v - 10},0.35)`;
    aCtx.fillRect(x, y, 2, 2);
    const bv = 70 + Math.floor(rand() * 115);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: configureTexture(albedoC, true, 1, 1, anisotropy),
    bumpMap: configureTexture(bumpC, false, 1, 1, anisotropy),
  };
}

function createChapiscoMaps(anisotropy: number) {
  const size = 512;
  const rand = mulberry32(812);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  // Underlying mortar/brick base visible through rough spattered peaks
  aCtx.fillStyle = '#736f68';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#f2f2f2';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  // Coarse gritty cement-sand spatter droplets & peaks
  for (let i = 0; i < 14000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 1.2 + rand() * 3.8;
    const tone = 92 + Math.floor(rand() * 72);
    aCtx.fillStyle = `rgba(${tone + 4},${tone + 2},${tone - 4},0.72)`;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();

    const bv = 135 + Math.floor(rand() * 115);
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.8)`;
    bCtx.beginPath();
    bCtx.arc(x, y, rad * 0.9, 0, Math.PI * 2);
    bCtx.fill();
  }

  return {
    map: configureTexture(albedoC, true, 2, 1, anisotropy),
    roughnessMap: configureTexture(roughC, false, 2, 1, anisotropy),
    bumpMap: configureTexture(bumpC, false, 2, 1, anisotropy),
  };
}

function createRebocoMaps(anisotropy: number) {
  const size = 512;
  const rand = mulberry32(919);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);
  const [dmgC, dCtx] = makeCanvas(size);

  // Smooth troweled mineral plaster (warm cement-lime off-white/gray)
  aCtx.fillStyle = '#d4cec4';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 320; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 16 + rand() * 44;
    const v = 202 + Math.floor(rand() * 24);
    aCtx.fillStyle = `rgba(${v},${v - 5},${v - 13},0.14)`;
    aCtx.beginPath();
    aCtx.arc(x, y, rad, 0, Math.PI * 2);
    aCtx.fill();
  }

  for (let i = 0; i < 4500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 185 + Math.floor(rand() * 45);
    aCtx.fillStyle = `rgba(${v},${v - 4},${v - 9},0.16)`;
    aCtx.fillRect(x, y, 2, 2);
    const bv = 114 + Math.floor(rand() * 28);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Cracked / delaminated version for reboco applied without chapisco
  dCtx.drawImage(albedoC, 0, 0);
  dCtx.strokeStyle = 'rgba(72,38,24,0.75)';
  dCtx.lineWidth = 2.4;
  for (let c = 0; c < 9; c++) {
    let cx = rand() * size;
    let cy = rand() * size;
    dCtx.beginPath();
    dCtx.moveTo(cx, cy);
    for (let s = 0; s < 6; s++) {
      cx += (rand() - 0.5) * 95;
      cy += (rand() - 0.3) * 85;
      dCtx.lineTo(cx, cy);
    }
    dCtx.stroke();
  }

  return {
    map: configureTexture(albedoC, true, 1, 1, anisotropy),
    damagedMap: configureTexture(dmgC, true, 1, 1, anisotropy),
    bumpMap: configureTexture(bumpC, false, 1, 1, anisotropy),
  };
}

function createScreedMaps(anisotropy: number) {
  const size = 512;
  const rand = mulberry32(1024);
  const [albedoC, aCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#8b8e90';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Screed trowel arcs & fine sand aggregate
  for (let i = 0; i < 160; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 122 + Math.floor(rand() * 38);
    aCtx.strokeStyle = `rgba(${v},${v + 2},${v + 3},0.18)`;
    aCtx.lineWidth = 5;
    aCtx.beginPath();
    aCtx.arc(x, y, 22 + rand() * 32, 0.2, 2.3);
    aCtx.stroke();
  }

  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const dark = rand() > 0.5;
    aCtx.fillStyle = dark ? 'rgba(65,67,70,0.22)' : 'rgba(195,198,200,0.18)';
    aCtx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = dark ? 'rgba(92,92,92,0.35)' : 'rgba(164,164,164,0.3)';
    bCtx.fillRect(x, y, 2, 2);
  }

  return {
    map: configureTexture(albedoC, true, 3, 3, anisotropy),
    bumpMap: configureTexture(bumpC, false, 3, 3, anisotropy),
  };
}

function createWoodMaps(anisotropy: number) {
  const size = 512;
  const rand = mulberry32(404);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#a46d3b';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#bcbcbc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.065) * 14 + Math.cos(y * 0.21) * 5;
    const tone = Math.sin(y * 0.13 + wave * 0.05);
    const r = 158 + Math.floor(tone * 24 + (rand() - 0.5) * 12);
    const g = 104 + Math.floor(tone * 18 + (rand() - 0.5) * 10);
    const b = 54 + Math.floor(tone * 10 + (rand() - 0.5) * 8);
    aCtx.fillStyle = `rgb(${r},${g},${b})`;
    aCtx.fillRect(0, y, size, 2);

    const bv = 128 + Math.floor(tone * 26);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(0, y, size, 2);

    const rv = 170 + Math.floor((1 - tone) * 28);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 2);
  }

  for (let i = 0; i < 6; i++) {
    const kx = 50 + rand() * (size - 100);
    const ky = 40 + rand() * (size - 80);
    aCtx.fillStyle = 'rgba(72,40,18,0.44)';
    aCtx.beginPath();
    aCtx.ellipse(kx, ky, 15, 5.5, 0, 0, Math.PI * 2);
    aCtx.fill();
  }

  return {
    map: configureTexture(albedoC, true, 1, 1, anisotropy),
    roughnessMap: configureTexture(roughC, false, 1, 1, anisotropy),
    bumpMap: configureTexture(bumpC, false, 1, 1, anisotropy),
  };
}

function createSteelMaps(anisotropy: number) {
  const size = 256;
  const rand = mulberry32(505);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);

  aCtx.fillStyle = '#bcc4cc';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 380; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 4 + rand() * 14;
    const v = 170 + Math.floor(rand() * 50);
    aCtx.fillStyle = `rgba(${v},${v + 4},${v + 8},0.35)`;
    aCtx.fillRect(x, y, s, s * 0.7);
    const rv = 70 + Math.floor(rand() * 65);
    rCtx.fillStyle = `rgba(${rv},${rv},${rv},0.4)`;
    rCtx.fillRect(x, y, s * 0.7, s * 0.7);
  }

  return {
    map: configureTexture(albedoC, true, 1, 1, anisotropy),
    roughnessMap: configureTexture(roughC, false, 1, 1, anisotropy),
  };
}

function createRoofTileMaps(anisotropy: number) {
  const size = 512;
  const rand = mulberry32(606);
  const [albedoC, aCtx] = makeCanvas(size);
  const [roughC, rCtx] = makeCanvas(size);
  const [bumpC, bCtx] = makeCanvas(size);

  aCtx.fillStyle = '#a44426';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#bcbcbc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const cols = 10;
  const rows = 6;
  const cw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const tx = c * cw;
      const ty = r * rh;
      const cr = 165 + Math.floor((rand() - 0.5) * 34);
      const cg = 70 + Math.floor((rand() - 0.5) * 18);
      const cb = 38 + Math.floor((rand() - 0.5) * 12);

      const grad = aCtx.createLinearGradient(tx, ty, tx + cw, ty);
      grad.addColorStop(0, `rgb(${cr - 28},${cg - 14},${cb - 8})`);
      grad.addColorStop(0.38, `rgb(${cr + 16},${cg + 10},${cb + 6})`);
      grad.addColorStop(0.72, `rgb(${cr},${cg},${cb})`);
      grad.addColorStop(1, `rgb(${cr - 32},${cg - 16},${cb - 10})`);
      aCtx.fillStyle = grad;
      aCtx.fillRect(tx, ty, cw, rh);

      // Overlap shadow
      aCtx.fillStyle = 'rgba(28,10,5,0.46)';
      aCtx.fillRect(tx, ty + rh - 5, cw, 5);

      const bGrad = bCtx.createLinearGradient(tx, ty, tx + cw, ty);
      bGrad.addColorStop(0, '#3e3e3e');
      bGrad.addColorStop(0.4, '#e8e8e8');
      bGrad.addColorStop(0.75, '#b2b2b2');
      bGrad.addColorStop(1, '#383838');
      bCtx.fillStyle = bGrad;
      bCtx.fillRect(tx, ty, cw, rh);
      bCtx.fillStyle = '#202020';
      bCtx.fillRect(tx, ty + rh - 6, cw, 6);
    }
  }

  return {
    map: configureTexture(albedoC, true, 1, 1, anisotropy),
    roughnessMap: configureTexture(roughC, false, 1, 1, anisotropy),
    bumpMap: configureTexture(bumpC, false, 1, 1, anisotropy),
  };
}

function createSoilMaps(anisotropy: number) {
  const size = 512;
  const rand = mulberry32(777);

  // Neutral-light gray-tan granular soil texture so vertexColors accurately blend
  // topsoil (#a88a68) vs wet excavated clay subsoil (#543c26)!
  const [sAlbedo, sCtx] = makeCanvas(size);
  const [sRough, rCtx] = makeCanvas(size);
  const [sBump, bCtx] = makeCanvas(size);

  sCtx.fillStyle = '#d8d4ce';
  sCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e5e5e5';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 8 + rand() * 28;
    const v = 185 + Math.floor(rand() * 48);
    sCtx.fillStyle = `rgba(${v},${v - 2},${v - 5},0.16)`;
    sCtx.beginPath();
    sCtx.arc(x, y, rad, 0, Math.PI * 2);
    sCtx.fill();
  }

  for (let i = 0; i < 9500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const s = 1 + rand() * 3;
    const dark = rand() > 0.45;
    sCtx.fillStyle = dark ? 'rgba(95,88,78,0.28)' : 'rgba(242,238,230,0.25)';
    sCtx.fillRect(x, y, s, s);
    const bv = dark ? 65 : 195;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.45)`;
    bCtx.fillRect(x, y, s, s);
  }

  // Outer dry meadow / pasture texture
  const [mAlbedo, mCtx] = makeCanvas(size);
  const [mBump, mbCtx] = makeCanvas(size);
  mCtx.fillStyle = '#627345';
  mCtx.fillRect(0, 0, size, size);
  mbCtx.fillStyle = '#808080';
  mbCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 750; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 10 + rand() * 36;
    mCtx.fillStyle = rand() > 0.5 ? 'rgba(116,105,64,0.18)' : 'rgba(72,96,46,0.18)';
    mCtx.beginPath();
    mCtx.arc(x, y, rad, 0, Math.PI * 2);
    mCtx.fill();
  }
  for (let i = 0; i < 8500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    mCtx.fillStyle = rand() > 0.5 ? 'rgba(148,142,88,0.22)' : 'rgba(56,74,34,0.24)';
    mCtx.fillRect(x, y, 2, 4);
    const bv = rand() > 0.5 ? 165 : 90;
    mbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    mbCtx.fillRect(x, y, 2, 3);
  }

  return {
    soilMap: configureTexture(sAlbedo, true, 6, 6, anisotropy),
    soilRough: configureTexture(sRough, false, 6, 6, anisotropy),
    soilBump: configureTexture(sBump, false, 6, 6, anisotropy),
    meadowMap: configureTexture(mAlbedo, true, 16, 16, anisotropy),
    meadowBump: configureTexture(mBump, false, 16, 16, anisotropy),
  };
}

export function createMaterialLibrary(
  renderer: THREE.WebGLRenderer,
  isSoftwareGl: boolean,
): MaterialLibrary {
  const anisotropy = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const concreteMaps = createConcreteMaps(anisotropy);
  const chapiscoMaps = createChapiscoMaps(anisotropy);
  const rebocoMaps = createRebocoMaps(anisotropy);
  const screedMaps = createScreedMaps(anisotropy);
  const brickMaps = createClayBrickMaps(anisotropy);
  const mortarMaps = createMortarMaps(anisotropy);
  const woodMaps = createWoodMaps(anisotropy);
  const steelMaps = createSteelMaps(anisotropy);
  const roofMaps = createRoofTileMaps(anisotropy);
  const soilMaps = createSoilMaps(anisotropy);

  const concrete = new THREE.MeshStandardMaterial({
    map: concreteMaps.map,
    roughnessMap: concreteMaps.roughnessMap,
    bumpMap: concreteMaps.bumpMap,
    bumpScale: 0.016,
    roughness: 0.9,
    metalness: 0.02,
  });

  const concreteDark = new THREE.MeshStandardMaterial({
    map: concreteMaps.map,
    roughnessMap: concreteMaps.roughnessMap,
    bumpMap: concreteMaps.bumpMap,
    bumpScale: 0.02,
    color: new THREE.Color('#7c8186'),
    roughness: 0.93,
    metalness: 0.03,
  });

  const concreteFresh = new THREE.MeshStandardMaterial({
    map: concreteMaps.map,
    bumpMap: concreteMaps.bumpMap,
    bumpScale: 0.008,
    color: new THREE.Color('#5a5f63'),
    roughness: 0.24,
    metalness: 0.08,
  });

  const chapisco = new THREE.MeshStandardMaterial({
    map: chapiscoMaps.map,
    roughnessMap: chapiscoMaps.roughnessMap,
    bumpMap: chapiscoMaps.bumpMap,
    bumpScale: 0.058,
    roughness: 0.98,
    metalness: 0.0,
  });

  const reboco = new THREE.MeshStandardMaterial({
    map: rebocoMaps.map,
    bumpMap: rebocoMaps.bumpMap,
    bumpScale: 0.008,
    roughness: 0.78,
    metalness: 0.0,
  });

  const rebocoDamaged = new THREE.MeshStandardMaterial({
    map: rebocoMaps.damagedMap,
    bumpMap: rebocoMaps.bumpMap,
    bumpScale: 0.018,
    color: new THREE.Color('#e2c8be'),
    roughness: 0.84,
    metalness: 0.0,
  });

  const screed = new THREE.MeshStandardMaterial({
    map: screedMaps.map,
    bumpMap: screedMaps.bumpMap,
    bumpScale: 0.018,
    roughness: 0.86,
    metalness: 0.01,
  });

  const screedFresh = new THREE.MeshStandardMaterial({
    map: screedMaps.map,
    bumpMap: screedMaps.bumpMap,
    bumpScale: 0.024,
    color: new THREE.Color('#64686c'),
    roughness: 0.34,
    metalness: 0.05,
  });

  const brick = new THREE.MeshStandardMaterial({
    map: brickMaps.map,
    roughnessMap: brickMaps.roughnessMap,
    bumpMap: brickMaps.bumpMap,
    bumpScale: 0.028,
    roughness: 0.86,
    metalness: 0.01,
  });

  const mortar = new THREE.MeshStandardMaterial({
    map: mortarMaps.map,
    bumpMap: mortarMaps.bumpMap,
    bumpScale: 0.022,
    roughness: 0.96,
    metalness: 0.0,
  });

  const wood = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    roughnessMap: woodMaps.roughnessMap,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.018,
    roughness: 0.72,
    metalness: 0.02,
  });

  const woodDark = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    roughnessMap: woodMaps.roughnessMap,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.02,
    color: new THREE.Color('#754d2b'),
    roughness: 0.7,
    metalness: 0.02,
  });

  const formworkWood = new THREE.MeshStandardMaterial({
    map: woodMaps.map,
    roughnessMap: woodMaps.roughnessMap,
    bumpMap: woodMaps.bumpMap,
    bumpScale: 0.024,
    color: new THREE.Color('#c99d66'),
    roughness: 0.84,
    metalness: 0.01,
  });

  const mixerPaint = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d97706'),
    roughness: 0.42,
    metalness: 0.35,
  });

  const steel = new THREE.MeshPhysicalMaterial({
    map: steelMaps.map,
    roughnessMap: steelMaps.roughnessMap,
    metalness: 0.86,
    roughness: 0.34,
    clearcoat: 0.2,
    envMapIntensity: 1.2,
  });

  const nailSteel = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d2dae2'),
    metalness: 0.92,
    roughness: 0.25,
    envMapIntensity: 1.4,
  });

  const roofTile = new THREE.MeshStandardMaterial({
    map: roofMaps.map,
    roughnessMap: roofMaps.roughnessMap,
    bumpMap: roofMaps.bumpMap,
    bumpScale: 0.042,
    roughness: 0.74,
    metalness: 0.03,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#d7eef7'),
    metalness: 0.02,
    roughness: 0.06,
    transmission: isSoftwareGl ? 0 : 0.82,
    transparent: true,
    opacity: isSoftwareGl ? 0.38 : 1.0,
    ior: 1.52,
    thickness: 0.04,
    clearcoat: 1.0,
    envMapIntensity: 1.4,
    depthWrite: false,
  });

  const glassBroken = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#e6f4f8'),
    metalness: 0.1,
    roughness: 0.45,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const terrainSoil = new THREE.MeshStandardMaterial({
    map: soilMaps.soilMap,
    roughnessMap: soilMaps.soilRough,
    bumpMap: soilMaps.soilBump,
    bumpScale: 0.045,
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.0,
  });

  const outerMeadow = new THREE.MeshStandardMaterial({
    map: soilMaps.meadowMap,
    bumpMap: soilMaps.meadowBump,
    bumpScale: 0.035,
    roughness: 0.95,
    metalness: 0.0,
  });

  const textures = [
    concreteMaps.map,
    concreteMaps.roughnessMap,
    concreteMaps.bumpMap,
    chapiscoMaps.map,
    chapiscoMaps.roughnessMap,
    chapiscoMaps.bumpMap,
    rebocoMaps.map,
    rebocoMaps.damagedMap,
    rebocoMaps.bumpMap,
    screedMaps.map,
    screedMaps.bumpMap,
    brickMaps.map,
    brickMaps.roughnessMap,
    brickMaps.bumpMap,
    mortarMaps.map,
    mortarMaps.bumpMap,
    woodMaps.map,
    woodMaps.roughnessMap,
    woodMaps.bumpMap,
    steelMaps.map,
    steelMaps.roughnessMap,
    roofMaps.map,
    roofMaps.roughnessMap,
    roofMaps.bumpMap,
    soilMaps.soilMap,
    soilMaps.soilRough,
    soilMaps.soilBump,
    soilMaps.meadowMap,
    soilMaps.meadowBump,
  ];

  const materials = [
    concrete,
    concreteDark,
    concreteFresh,
    chapisco,
    reboco,
    rebocoDamaged,
    screed,
    screedFresh,
    brick,
    mortar,
    wood,
    woodDark,
    formworkWood,
    mixerPaint,
    steel,
    nailSteel,
    roofTile,
    glass,
    glassBroken,
    terrainSoil,
    outerMeadow,
  ];

  return {
    concrete,
    concreteDark,
    concreteFresh,
    chapisco,
    reboco,
    rebocoDamaged,
    screed,
    screedFresh,
    brick,
    mortar,
    wood,
    woodDark,
    formworkWood,
    mixerPaint,
    steel,
    nailSteel,
    roofTile,
    glass,
    glassBroken,
    terrainSoil,
    outerMeadow,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
