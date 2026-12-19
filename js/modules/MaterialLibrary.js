/**
 * MaterialLibrary — Synchronized procedural Canvas2D PBR texture triplets
 * (albedo sRGB + linear bump + linear roughness), high-res artistic graphics
 * (notebook miniature-world sketches, clock face, rose window, parchment),
 * and alpha-cutout botanical foliage cards (never low-poly blob trees!).
 */

import * as THREE from 'three';
import { createRng, range } from '../utils/random.js';
import { ShaderLibrary } from './ShaderLibrary.js';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(canvas, { srgb = false, repeatX = 1, repeatY = 1, wrap = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export class MaterialLibrary {
  constructor() {
    this.textures = [];
    this.materials = [];
    this._init();
  }

  _trackTex(t) {
    this.textures.push(t);
    return t;
  }

  _trackMat(m) {
    this.materials.push(m);
    return m;
  }

  _init() {
    const stoneMaps = this._buildAshlarStone(512, 512, 701);
    const plasterMaps = this._buildPlaster(512, 512, 709);
    const roofMaps = this._buildRoofTiles(512, 512, 719, '#6d2d20', '#481b14');
    const roofSlateMaps = this._buildRoofTiles(512, 512, 727, '#343b42', '#1f252b');
    const timberMaps = this._buildTimber(512, 512, 733);
    const cobbleMaps = this._buildCobbles(512, 512, 739);

    this.stoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xd0c9be,
      map: stoneMaps.map,
      bumpMap: stoneMaps.bump,
      bumpScale: 0.045,
      roughnessMap: stoneMaps.rough,
      roughness: 0.92,
      metalness: 0.04,
    }));

    this.darkStoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x8f8880,
      map: stoneMaps.map,
      bumpMap: stoneMaps.bump,
      bumpScale: 0.055,
      roughnessMap: stoneMaps.rough,
      roughness: 0.94,
      metalness: 0.05,
    }));

    this.plasterWarmMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xe6d6bc,
      map: plasterMaps.map,
      bumpMap: plasterMaps.bump,
      bumpScale: 0.025,
      roughnessMap: plasterMaps.rough,
      roughness: 0.88,
      metalness: 0.02,
    }));

    this.plasterCreamMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xd9cbb6,
      map: plasterMaps.map,
      bumpMap: plasterMaps.bump,
      bumpScale: 0.028,
      roughnessMap: plasterMaps.rough,
      roughness: 0.9,
      metalness: 0.02,
    }));

    this.plasterOchreMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xcfb08a,
      map: plasterMaps.map,
      bumpMap: plasterMaps.bump,
      bumpScale: 0.028,
      roughnessMap: plasterMaps.rough,
      roughness: 0.9,
      metalness: 0.02,
    }));

    this.roofTerracottaMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xd8a898,
      map: roofMaps.map,
      bumpMap: roofMaps.bump,
      bumpScale: 0.055,
      roughnessMap: roofMaps.rough,
      roughness: 0.84,
      metalness: 0.04,
    }));

    this.roofDarkRedMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xa26658,
      map: roofMaps.map,
      bumpMap: roofMaps.bump,
      bumpScale: 0.055,
      roughnessMap: roofMaps.rough,
      roughness: 0.86,
      metalness: 0.04,
    }));

    this.roofSlateMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xadb8c2,
      map: roofSlateMaps.map,
      bumpMap: roofSlateMaps.bump,
      bumpScale: 0.048,
      roughnessMap: roofSlateMaps.rough,
      roughness: 0.72,
      metalness: 0.14,
    }));

    this.timberMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xb68b66,
      map: timberMaps.map,
      bumpMap: timberMaps.bump,
      bumpScale: 0.035,
      roughnessMap: timberMaps.rough,
      roughness: 0.88,
      metalness: 0.03,
    }));

    this.darkTimberMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x62432c,
      map: timberMaps.map,
      bumpMap: timberMaps.bump,
      bumpScale: 0.035,
      roughnessMap: timberMaps.rough,
      roughness: 0.85,
      metalness: 0.03,
    }));

    this.cobbleMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xc2b6a6,
      map: cobbleMaps.map,
      bumpMap: cobbleMaps.bump,
      bumpScale: 0.04,
      roughnessMap: cobbleMaps.rough,
      roughness: 0.86,
      metalness: 0.04,
    }));

    this.ironMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x262423,
      roughness: 0.56,
      metalness: 0.82,
    }));

    this.goldFinialMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xd6a64c,
      roughness: 0.28,
      metalness: 0.92,
    }));

    // Warm emissive windows with varied color temperatures & intensities
    this.windowMats = [
      this._makeWindowMat(0xffa94b, 2.2),
      this._makeWindowMat(0xffc36e, 1.8),
      this._makeWindowMat(0xff8e36, 2.6),
      this._makeWindowMat(0xffe19c, 1.45),
      this._makeWindowMat(0x2d241c, 0.08), // unlit shuttered contrast window
    ];

    this.lanternGlowMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffe0a6,
      emissive: new THREE.Color(0xff9c38),
      emissiveIntensity: 3.6,
      roughness: 0.2,
    }));

    this.bannerCrimsonMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x7c1f20,
      roughness: 0.92,
      side: THREE.DoubleSide,
    }));

    this.clockFaceMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._buildClockFace(256),
      emissive: new THREE.Color(0xffcf82),
      emissiveMap: this._buildClockFace(256),
      emissiveIntensity: 0.62,
      roughness: 0.4,
    }));

    this.roseWindowMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._buildRoseWindow(256),
      emissive: new THREE.Color(0xffbd6b),
      emissiveMap: this._buildRoseWindow(256),
      emissiveIntensity: 2.1,
      roughness: 0.25,
    }));

    // Foliage alpha-cutout botanical sprig cards
    const pineTex = this._buildPineSprigCard(256);
    this.pineFoliageMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: pineTex,
      alphaTest: 0.42,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.0,
      emissive: new THREE.Color(0x162412),
      emissiveIntensity: 0.14,
    }));

    const leafTex = this._buildDeciduousLeafCard(256);
    this.deciduousFoliageMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.4,
      side: THREE.DoubleSide,
      roughness: 0.82,
      metalness: 0.0,
      emissive: new THREE.Color(0x283614),
      emissiveIntensity: 0.16,
    }));

    const bushTex = this._buildBushCard(192);
    this.bushMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: bushTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.88,
      emissive: new THREE.Color(0x1b2910),
      emissiveIntensity: 0.1,
    }));

    const vineTex = this._buildVineCard(192);
    this.vineMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: vineTex,
      alphaTest: 0.38,
      side: THREE.DoubleSide,
      roughness: 0.84,
      emissive: new THREE.Color(0x172610),
      emissiveIntensity: 0.08,
    }));

    this.mistSpriteTex = this._buildSoftPuffTexture(128);

    // Study materials
    this.pedestalWoodMat = this._trackMat(
      ShaderLibrary.applyProceduralWood(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.34,
          metalness: 0.06,
        }),
        { darkColor: 0x201007, lightColor: 0x5d3317, ringScale: 15.0, radial: true, wear: 0.25 }
      )
    );

    this.deskWoodMat = this._trackMat(
      ShaderLibrary.applyProceduralWood(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.42,
          metalness: 0.04,
        }),
        { darkColor: 0x221208, lightColor: 0x542f16, ringScale: 10.5, radial: false, wear: 0.28 }
      )
    );

    this.wallWoodMat = this._trackMat(
      ShaderLibrary.applyProceduralWood(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.62,
          metalness: 0.02,
        }),
        { darkColor: 0x170d07, lightColor: 0x382012, ringScale: 6.5, radial: false, wear: 0.1 }
      )
    );

    this.brassMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xb68a44,
      roughness: 0.29,
      metalness: 0.91,
    }));

    this.darkBrassMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x5d4425,
      roughness: 0.38,
      metalness: 0.86,
    }));

    this.ceramicCupMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xe6ddd0,
      roughness: 0.18,
      metalness: 0.04,
    }));

    this.paperMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._buildParchmentSheet(512),
      roughness: 0.9,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }));

    this.notebookPageMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._buildNotebookSpread(1024, 512),
      roughness: 0.92,
      metalness: 0.0,
    }));

    this.rugMat = this._trackMat(new THREE.MeshStandardMaterial({
      map: this._buildStudyRug(512),
      roughness: 0.96,
      metalness: 0.0,
    }));

    this.velvetCurtainMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x3f2422,
      roughness: 0.94,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }));

    this.velvetPadMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x1c1512,
      roughness: 0.95,
      metalness: 0.0,
    }));
  }

  _makeWindowMat(hex, intensity) {
    return this._trackMat(new THREE.MeshStandardMaterial({
      color: hex,
      emissive: new THREE.Color(hex),
      emissiveIntensity: intensity,
      roughness: 0.22,
      metalness: 0.1,
    }));
  }

  _buildAshlarStone(w, h, seed) {
    const rng = createRng(seed);
    const cMap = makeCanvas(w, h);
    const cBump = makeCanvas(w, h);
    const cRough = makeCanvas(w, h);
    const gm = cMap.getContext('2d');
    const gb = cBump.getContext('2d');
    const gr = cRough.getContext('2d');

    gm.fillStyle = '#3d3934';
    gm.fillRect(0, 0, w, h);
    gb.fillStyle = '#202020';
    gb.fillRect(0, 0, w, h);
    gr.fillStyle = '#efefef';
    gr.fillRect(0, 0, w, h);

    const rows = 12;
    const rh = h / rows;
    for (let r = 0; r < rows; r++) {
      let x = (r % 2) * -32;
      while (x < w) {
        const bw = range(rng, 48, 86);
        const shade = Math.round(range(rng, 108, 168));
        const warm = Math.round(range(rng, -8, 12));
        const red = Math.min(255, Math.max(0, shade + warm));
        const grn = Math.min(255, Math.max(0, shade + Math.round(warm * 0.4)));
        const blu = Math.min(255, Math.max(0, shade - Math.round(warm * 0.5)));

        const pad = 2.5;
        gm.fillStyle = `rgb(${red},${grn},${blu})`;
        gm.fillRect(x + pad, r * rh + pad, bw - pad * 2, rh - pad * 2);

        // Speckled weathering & micro-moss along lower edges
        for (let k = 0; k < 22; k++) {
          const sx = x + pad + rng() * (bw - pad * 2);
          const sy = r * rh + pad + rng() * (rh - pad * 2);
          gm.fillStyle = rng() > 0.35 ? 'rgba(30,25,20,0.16)' : 'rgba(220,210,192,0.14)';
          gm.fillRect(sx, sy, range(rng, 2, 6), range(rng, 2, 5));
        }

        const bv = Math.round(range(rng, 155, 235));
        gb.fillStyle = `rgb(${bv},${bv},${bv})`;
        gb.fillRect(x + pad, r * rh + pad, bw - pad * 2, rh - pad * 2);

        const rv = Math.round(range(rng, 175, 235));
        gr.fillStyle = `rgb(${rv},${rv},${rv})`;
        gr.fillRect(x + pad, r * rh + pad, bw - pad * 2, rh - pad * 2);
        x += bw;
      }
    }
    return {
      map: this._trackTex(finalizeTexture(cMap, { srgb: true, repeatX: 2, repeatY: 2 })),
      bump: this._trackTex(finalizeTexture(cBump, { repeatX: 2, repeatY: 2 })),
      rough: this._trackTex(finalizeTexture(cRough, { repeatX: 2, repeatY: 2 })),
    };
  }

  _buildPlaster(w, h, seed) {
    const rng = createRng(seed);
    const cMap = makeCanvas(w, h);
    const cBump = makeCanvas(w, h);
    const cRough = makeCanvas(w, h);
    const gm = cMap.getContext('2d');
    const gb = cBump.getContext('2d');
    const gr = cRough.getContext('2d');

    gm.fillStyle = '#ddd0ba';
    gm.fillRect(0, 0, w, h);
    gb.fillStyle = '#888888';
    gb.fillRect(0, 0, w, h);
    gr.fillStyle = '#e0e0e0';
    gr.fillRect(0, 0, w, h);

    for (let i = 0; i < 650; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const rad = range(rng, 8, 36);
      const dark = rng() > 0.5;
      gm.fillStyle = dark ? `rgba(115,96,74,${range(rng, 0.03, 0.08)})` : `rgba(250,242,226,${range(rng, 0.04, 0.09)})`;
      gm.beginPath();
      gm.arc(x, y, rad, 0, Math.PI * 2);
      gm.fill();

      const bv = dark ? 112 : 156;
      gb.fillStyle = `rgba(${bv},${bv},${bv},0.16)`;
      gb.beginPath();
      gb.arc(x, y, rad * 0.65, 0, Math.PI * 2);
      gb.fill();
    }

    // Subtle damp gradient near base
    const grad = gm.createLinearGradient(0, h * 0.65, 0, h);
    grad.addColorStop(0, 'rgba(65,54,42,0)');
    grad.addColorStop(1, 'rgba(58,48,36,0.28)');
    gm.fillStyle = grad;
    gm.fillRect(0, h * 0.65, w, h * 0.35);

    // Hairline plaster cracks
    gm.strokeStyle = 'rgba(72,58,44,0.22)';
    gm.lineWidth = 1.2;
    for (let k = 0; k < 8; k++) {
      let cx = rng() * w;
      let cy = rng() * h;
      gm.beginPath();
      gm.moveTo(cx, cy);
      for (let s = 0; s < 5; s++) {
        cx += range(rng, -22, 22);
        cy += range(rng, 8, 28);
        gm.lineTo(cx, cy);
      }
      gm.stroke();
    }

    return {
      map: this._trackTex(finalizeTexture(cMap, { srgb: true, repeatX: 1, repeatY: 1 })),
      bump: this._trackTex(finalizeTexture(cBump, { repeatX: 1, repeatY: 1 })),
      rough: this._trackTex(finalizeTexture(cRough, { repeatX: 1, repeatY: 1 })),
    };
  }

  _buildRoofTiles(w, h, seed, colA, colB) {
    const rng = createRng(seed);
    const cMap = makeCanvas(w, h);
    const cBump = makeCanvas(w, h);
    const cRough = makeCanvas(w, h);
    const gm = cMap.getContext('2d');
    const gb = cBump.getContext('2d');
    const gr = cRough.getContext('2d');

    const baseA = new THREE.Color(colA);
    const baseB = new THREE.Color(colB);

    gm.fillStyle = colB;
    gm.fillRect(0, 0, w, h);
    gb.fillStyle = '#303030';
    gb.fillRect(0, 0, w, h);
    gr.fillStyle = '#d4d4d4';
    gr.fillRect(0, 0, w, h);

    const rows = 16;
    const cols = 14;
    const tw = w / cols;
    const th = h / rows;

    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (tw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const x = c * tw + off;
        const y = r * th;
        const mix = baseA.clone().lerp(baseB, rng() * 0.72);
        mix.offsetHSL(range(rng, -0.02, 0.02), range(rng, -0.05, 0.05), range(rng, -0.06, 0.07));
        gm.fillStyle = `#${mix.getHexString()}`;
        gm.beginPath();
        gm.roundRect(x + 1, y + 1, tw - 2, th + 2, [0, 0, tw * 0.35, tw * 0.35]);
        gm.fill();

        // Dark overlap shadow under each row
        gm.fillStyle = 'rgba(18,10,8,0.42)';
        gm.fillRect(x + 1, y + th - 4, tw - 2, 5);

        const gTile = gb.createLinearGradient(0, y, 0, y + th);
        gTile.addColorStop(0, '#555');
        gTile.addColorStop(0.85, '#eee');
        gTile.addColorStop(1, '#111');
        gb.fillStyle = gTile;
        gb.fillRect(x + 1, y + 1, tw - 2, th - 1);

        const rv = Math.round(range(rng, 165, 225));
        gr.fillStyle = `rgb(${rv},${rv},${rv})`;
        gr.fillRect(x + 1, y + 1, tw - 2, th - 1);
      }
    }

    return {
      map: this._trackTex(finalizeTexture(cMap, { srgb: true, repeatX: 2, repeatY: 2 })),
      bump: this._trackTex(finalizeTexture(cBump, { repeatX: 2, repeatY: 2 })),
      rough: this._trackTex(finalizeTexture(cRough, { repeatX: 2, repeatY: 2 })),
    };
  }

  _buildTimber(w, h, seed) {
    const rng = createRng(seed);
    const cMap = makeCanvas(w, h);
    const cBump = makeCanvas(w, h);
    const cRough = makeCanvas(w, h);
    const gm = cMap.getContext('2d');
    const gb = cBump.getContext('2d');
    const gr = cRough.getContext('2d');

    const planks = 8;
    const ph = h / planks;
    for (let p = 0; p < planks; p++) {
      const y = p * ph;
      const base = Math.round(range(rng, 88, 128));
      gm.fillStyle = `rgb(${base + 22},${base - 2},${base - 28})`;
      gm.fillRect(0, y, w, ph);
      gb.fillStyle = '#999';
      gb.fillRect(0, y, w, ph);
      gr.fillStyle = '#d8d8d8';
      gr.fillRect(0, y, w, ph);

      for (let s = 0; s < 26; s++) {
        const sy = y + rng() * ph;
        gm.strokeStyle = rng() > 0.45 ? 'rgba(38,22,10,0.28)' : 'rgba(195,152,108,0.16)';
        gm.lineWidth = range(rng, 1, 3);
        gm.beginPath();
        gm.moveTo(0, sy);
        gm.bezierCurveTo(w * 0.33, sy + range(rng, -5, 5), w * 0.66, sy + range(rng, -5, 5), w, sy);
        gm.stroke();

        gb.strokeStyle = 'rgba(40,40,40,0.35)';
        gb.beginPath();
        gb.moveTo(0, sy);
        gb.lineTo(w, sy + range(rng, -2, 2));
        gb.stroke();
      }
      gm.fillStyle = 'rgba(20,12,6,0.65)';
      gm.fillRect(0, y, w, 2);
      gb.fillStyle = '#202020';
      gb.fillRect(0, y, w, 3);
    }

    return {
      map: this._trackTex(finalizeTexture(cMap, { srgb: true, repeatX: 1, repeatY: 1 })),
      bump: this._trackTex(finalizeTexture(cBump, { repeatX: 1, repeatY: 1 })),
      rough: this._trackTex(finalizeTexture(cRough, { repeatX: 1, repeatY: 1 })),
    };
  }

  _buildCobbles(w, h, seed) {
    const rng = createRng(seed);
    const cMap = makeCanvas(w, h);
    const cBump = makeCanvas(w, h);
    const cRough = makeCanvas(w, h);
    const gm = cMap.getContext('2d');
    const gb = cBump.getContext('2d');
    const gr = cRough.getContext('2d');

    gm.fillStyle = '#473e34';
    gm.fillRect(0, 0, w, h);
    gb.fillStyle = '#222';
    gb.fillRect(0, 0, w, h);
    gr.fillStyle = '#f0f0f0';
    gr.fillRect(0, 0, w, h);

    for (let i = 0; i < 420; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const rw = range(rng, 10, 22);
      const rh = range(rng, 8, 18);
      const v = Math.round(range(rng, 105, 165));
      gm.fillStyle = `rgb(${v + 8},${v + 2},${v - 8})`;
      gm.beginPath();
      gm.ellipse(x, y, rw * 0.5, rh * 0.5, range(rng, -0.3, 0.3), 0, Math.PI * 2);
      gm.fill();

      gb.fillStyle = `rgb(${v + 45},${v + 45},${v + 45})`;
      gb.beginPath();
      gb.ellipse(x, y, rw * 0.48, rh * 0.48, 0, 0, Math.PI * 2);
      gb.fill();

      const rv = Math.round(range(rng, 145, 220));
      gr.fillStyle = `rgb(${rv},${rv},${rv})`;
      gr.beginPath();
      gr.ellipse(x, y, rw * 0.48, rh * 0.48, 0, 0, Math.PI * 2);
      gr.fill();
    }
    return {
      map: this._trackTex(finalizeTexture(cMap, { srgb: true, repeatX: 2, repeatY: 2 })),
      bump: this._trackTex(finalizeTexture(cBump, { repeatX: 2, repeatY: 2 })),
      rough: this._trackTex(finalizeTexture(cRough, { repeatX: 2, repeatY: 2 })),
    };
  }

  _buildClockFace(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = size * 0.5;
    g.clearRect(0, 0, size, size);

    const grad = g.createRadialGradient(r, r, r * 0.08, r, r, r * 0.94);
    grad.addColorStop(0, '#fff2cf');
    grad.addColorStop(0.75, '#e8c484');
    grad.addColorStop(1, '#7a5828');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(r, r, r * 0.94, 0, Math.PI * 2);
    g.fill();

    g.strokeStyle = '#2d1e0d';
    g.lineWidth = size * 0.04;
    g.beginPath();
    g.arc(r, r, r * 0.88, 0, Math.PI * 2);
    g.stroke();

    g.lineWidth = size * 0.015;
    g.beginPath();
    g.arc(r, r, r * 0.62, 0, Math.PI * 2);
    g.stroke();

    const numerals = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    g.fillStyle = '#201307';
    g.font = `bold ${Math.round(size * 0.095)}px Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      g.fillText(numerals[i], r + Math.cos(a) * r * 0.75, r + Math.sin(a) * r * 0.75);
    }

    // Filigree center dot
    g.fillStyle = '#231608';
    g.beginPath();
    g.arc(r, r, r * 0.07, 0, Math.PI * 2);
    g.fill();

    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildRoseWindow(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = size * 0.5;

    g.fillStyle = '#1d1612';
    g.fillRect(0, 0, size, size);

    const petals = 12;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      const hue = i % 3 === 0 ? '#ffb547' : i % 3 === 1 ? '#d84f3a' : '#4a85b8';
      g.fillStyle = hue;
      g.beginPath();
      g.moveTo(r, r);
      g.arc(r, r, r * 0.88, a - 0.19, a + 0.19);
      g.closePath();
      g.fill();

      g.fillStyle = '#ffe59c';
      g.beginPath();
      g.arc(r + Math.cos(a) * r * 0.62, r + Math.sin(a) * r * 0.62, r * 0.11, 0, Math.PI * 2);
      g.fill();
    }

    g.strokeStyle = '#1c1511';
    g.lineWidth = size * 0.045;
    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      g.beginPath();
      g.moveTo(r, r);
      g.lineTo(r + Math.cos(a) * r * 0.92, r + Math.sin(a) * r * 0.92);
      g.stroke();
    }
    g.beginPath();
    g.arc(r, r, r * 0.88, 0, Math.PI * 2);
    g.stroke();
    g.lineWidth = size * 0.03;
    g.beginPath();
    g.arc(r, r, r * 0.42, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#ffd573';
    g.beginPath();
    g.arc(r, r, r * 0.18, 0, Math.PI * 2);
    g.fill();

    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildPineSprigCard(size) {
    const rng = createRng(901);
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    g.clearRect(0, 0, size, size);

    // Radiating pine boughs with layered individual needles
    const cx = size * 0.5;
    const cy = size * 0.55;
    const arms = 11;
    for (let a = 0; a < arms; a++) {
      const ang = (a / arms) * Math.PI * 2 + range(rng, -0.14, 0.14);
      const len = size * range(rng, 0.30, 0.44);
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len;

      g.strokeStyle = '#332419';
      g.lineWidth = 3.2;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(ex, ey);
      g.stroke();

      const steps = 26;
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        const bx = cx + (ex - cx) * t;
        const by = cy + (ey - cy) * t;
        for (const side of [-1, 1]) {
          const nAng = ang + side * range(rng, 0.45, 0.95);
          const nLen = size * range(rng, 0.05, 0.115) * (1.1 - t * 0.45);
          const hue = t > 0.6 ? '#4e6936' : rng() > 0.45 ? '#2f4924' : '#3a572a';
          g.strokeStyle = hue;
          g.lineWidth = 2.6;
          g.beginPath();
          g.moveTo(bx, by);
          g.lineTo(bx + Math.cos(nAng) * nLen, by + Math.sin(nAng) * nLen);
          g.stroke();
        }
      }
    }
    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildDeciduousLeafCard(size) {
    const rng = createRng(917);
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    g.clearRect(0, 0, size, size);

    const cx = size * 0.5;
    const cy = size * 0.5;
    // Fine woody twigs
    g.strokeStyle = '#47301e';
    g.lineWidth = 2.5;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + range(rng, -0.2, 0.2);
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * size * 0.34, cy + Math.sin(a) * size * 0.34);
      g.stroke();
    }

    const palette = ['#3d5c25', '#4c6d2c', '#637f31', '#2f4a1d', '#758233', '#526829'];
    for (let i = 0; i < 48; i++) {
      const rad = Math.sqrt(rng()) * size * 0.38;
      const ang = rng() * Math.PI * 2;
      const lx = cx + Math.cos(ang) * rad;
      const ly = cy + Math.sin(ang) * rad;
      const rot = rng() * Math.PI * 2;
      const lw = range(rng, 18, 30);
      const lh = range(rng, 10, 17);

      g.save();
      g.translate(lx, ly);
      g.rotate(rot);
      g.fillStyle = palette[Math.floor(rng() * palette.length)];
      g.beginPath();
      g.moveTo(-lw * 0.5, 0);
      g.quadraticCurveTo(0, -lh * 0.9, lw * 0.5, 0);
      g.quadraticCurveTo(0, lh * 0.9, -lw * 0.5, 0);
      g.fill();
      g.strokeStyle = 'rgba(180,195,95,0.28)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-lw * 0.4, 0);
      g.lineTo(lw * 0.4, 0);
      g.stroke();
      g.restore();
    }
    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildBushCard(size) {
    const rng = createRng(933);
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    g.clearRect(0, 0, size, size);
    const palette = ['#2d461d', '#3e5c26', '#516c2d', '#243a16', '#667630'];
    for (let i = 0; i < 38; i++) {
      const x = size * range(rng, 0.18, 0.82);
      const y = size * range(rng, 0.28, 0.92);
      const rw = range(rng, 14, 28);
      const rh = range(rng, 10, 22);
      g.save();
      g.translate(x, y);
      g.rotate(range(rng, -1.2, 1.2));
      g.fillStyle = palette[Math.floor(rng() * palette.length)];
      g.beginPath();
      g.ellipse(0, 0, rw * 0.5, rh * 0.5, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // Tiny warm wildflower accents
    for (let k = 0; k < 6; k++) {
      g.fillStyle = rng() > 0.4 ? '#e8b954' : '#d7725e';
      g.beginPath();
      g.arc(size * range(rng, 0.24, 0.76), size * range(rng, 0.34, 0.82), range(rng, 2.5, 4.5), 0, Math.PI * 2);
      g.fill();
    }
    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildVineCard(size) {
    const rng = createRng(947);
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    g.clearRect(0, 0, size, size);
    for (let s = 0; s < 5; s++) {
      let x = size * (0.2 + s * 0.15 + range(rng, -0.04, 0.04));
      let y = 0;
      const len = size * range(rng, 0.55, 0.96);
      g.strokeStyle = '#334222';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(x, y);
      while (y < len) {
        y += 14;
        x += range(rng, -7, 7);
        g.lineTo(x, y);
        g.fillStyle = rng() > 0.5 ? '#355422' : '#4a6b2d';
        g.beginPath();
        g.ellipse(x + range(rng, -8, 8), y, 7, 10, range(rng, -0.6, 0.6), 0, Math.PI * 2);
        g.fill();
      }
      g.stroke();
    }
    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildSoftPuffTexture(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const r = size * 0.5;
    const grad = g.createRadialGradient(r, r, 0, r, r, r * 0.86);
    grad.addColorStop(0, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.32, 'rgba(244,248,250,0.28)');
    grad.addColorStop(0.68, 'rgba(232,238,242,0.06)');
    grad.addColorStop(1, 'rgba(220,232,238,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, size, size);
    return this._trackTex(finalizeTexture(c, { srgb: false, wrap: false }));
  }

  _buildNotebookSpread(w, h) {
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');

    // Warm antique cream paper base
    g.fillStyle = '#e5d4b2';
    g.fillRect(0, 0, w, h);

    // Subtle paper grain & foxing spots
    const rng = createRng(808);
    for (let i = 0; i < 420; i++) {
      g.fillStyle = `rgba(128,96,58,${range(rng, 0.02, 0.06)})`;
      g.beginPath();
      g.arc(rng() * w, rng() * h, range(rng, 3, 24), 0, Math.PI * 2);
      g.fill();
    }

    // Center gutter shadow
    const gutter = g.createLinearGradient(w * 0.44, 0, w * 0.56, 0);
    gutter.addColorStop(0, 'rgba(55,34,16,0)');
    gutter.addColorStop(0.5, 'rgba(40,24,10,0.48)');
    gutter.addColorStop(1, 'rgba(55,34,16,0)');
    g.fillStyle = gutter;
    g.fillRect(w * 0.44, 0, w * 0.12, h);

    // Left page: Glass Sphere architectural cross-section sketch
    g.strokeStyle = '#3b2817';
    g.lineWidth = 2.2;
    const lx = w * 0.25;
    const ly = h * 0.48;
    const lr = h * 0.30;
    g.beginPath();
    g.arc(lx, ly, lr, 0, Math.PI * 2);
    g.stroke();

    // Inner construction rings & elevation lines
    g.setLineDash([6, 6]);
    g.strokeStyle = 'rgba(72,46,24,0.55)';
    g.beginPath();
    g.moveTo(lx - lr * 1.18, ly);
    g.lineTo(lx + lr * 1.18, ly);
    g.moveTo(lx, ly - lr * 1.18);
    g.lineTo(lx, ly + lr * 1.18);
    g.stroke();
    g.setLineDash([]);

    // Miniature mountains + cathedral spire sketch inside circle
    g.strokeStyle = '#2d1c0f';
    g.lineWidth = 2.0;
    g.beginPath();
    g.moveTo(lx - lr * 0.85, ly + lr * 0.32);
    g.lineTo(lx - lr * 0.45, ly - lr * 0.25);
    g.lineTo(lx - lr * 0.22, ly - lr * 0.05);
    g.lineTo(lx - lr * 0.05, ly - lr * 0.65);
    g.lineTo(lx + lr * 0.06, ly - lr * 0.2);
    g.lineTo(lx + lr * 0.35, ly - lr * 0.42);
    g.lineTo(lx + lr * 0.82, ly + lr * 0.3);
    g.stroke();

    // Pedestal sketch underneath
    g.strokeRect(lx - lr * 0.48, ly + lr * 0.94, lr * 0.96, lr * 0.2);

    // Handwritten heading & annotations
    g.fillStyle = '#362111';
    g.font = 'italic 22px Georgia, serif';
    g.fillText('Orbis Vitreus — Plate IV', 48, 56);
    g.font = '14px Georgia, serif';
    g.fillText('n = 1.48   R = 30.0 cm', 54, h - 42);
    g.fillText('Aqueduct & Citadel Elevation', 54, h - 22);

    // Right page: Compass rose + arched bridge & clock tower sketch + ruled notes
    const rx = w * 0.74;
    g.strokeStyle = 'rgba(82,54,28,0.32)';
    g.lineWidth = 1.0;
    for (let y = 78; y < h - 42; y += 26) {
      g.beginPath();
      g.moveTo(w * 0.56, y);
      g.lineTo(w * 0.94, y);
      g.stroke();
    }

    // Bridge arch sketch
    g.strokeStyle = '#332011';
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(w * 0.59, h * 0.44);
    g.lineTo(w * 0.89, h * 0.44);
    g.stroke();
    g.beginPath();
    g.arc(rx, h * 0.62, 58, Math.PI * 1.15, Math.PI * 1.85);
    g.stroke();
    g.beginPath();
    g.arc(rx - 95, h * 0.60, 42, Math.PI * 1.18, Math.PI * 1.82);
    g.stroke();
    g.beginPath();
    g.arc(rx + 95, h * 0.60, 42, Math.PI * 1.18, Math.PI * 1.82);
    g.stroke();

    // Small compass rose
    const cx = w * 0.84;
    const cy = h * 0.24;
    g.strokeStyle = '#6c391f';
    g.lineWidth = 1.6;
    g.beginPath();
    g.arc(cx, cy, 34, 0, Math.PI * 2);
    g.stroke();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a) * (i % 2 === 0 ? 40 : 24), cy + Math.sin(a) * (i % 2 === 0 ? 40 : 24));
      g.stroke();
    }

    // Handwritten notes
    g.fillStyle = '#3a2414';
    g.font = 'italic 20px Georgia, serif';
    g.fillText('Notes on Light & Cascade', w * 0.57, 56);
    g.font = 'italic 15px Georgia, serif';
    const lines = [
      'East tarn feeds upper chute into',
      'central harbor basin below bridge.',
      'Lanterns kindle at golden hour;',
      'check refraction angle on western',
      'clock tower & gothic spire ridge.',
    ];
    lines.forEach((line, i) => g.fillText(line, w * 0.58, h * 0.66 + i * 26));

    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildParchmentSheet(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    g.fillStyle = '#dfd0ad';
    g.fillRect(0, 0, size, size);

    const rng = createRng(829);
    for (let i = 0; i < 180; i++) {
      g.fillStyle = `rgba(110,78,42,${range(rng, 0.03, 0.08)})`;
      g.beginPath();
      g.arc(rng() * size, rng() * size, range(rng, 6, 28), 0, Math.PI * 2);
      g.fill();
    }
    g.strokeStyle = 'rgba(66,42,20,0.65)';
    g.lineWidth = 2;
    g.strokeRect(30, 30, size - 60, size - 60);
    g.beginPath();
    g.arc(size * 0.5, size * 0.45, 118, 0, Math.PI * 2);
    g.stroke();
    // Stylized medieval map contour arcs
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.arc(size * 0.48 + k * 8, size * 0.46 - k * 5, 32 + k * 20, 0.2, 4.9);
      g.stroke();
    }
    // Red wax seal circle
    g.fillStyle = '#7c211d';
    g.beginPath();
    g.arc(size * 0.78, size * 0.78, 28, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#531210';
    g.lineWidth = 3;
    g.beginPath();
    g.arc(size * 0.78, size * 0.78, 20, 0, Math.PI * 2);
    g.stroke();

    return this._trackTex(finalizeTexture(c, { srgb: true, wrap: false }));
  }

  _buildStudyRug(size) {
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    g.fillStyle = '#311a18';
    g.fillRect(0, 0, size, size);
    g.strokeStyle = '#6c4f2d';
    g.lineWidth = 14;
    g.strokeRect(24, 24, size - 48, size - 48);
    g.strokeStyle = '#4e2722';
    g.lineWidth = 22;
    g.strokeRect(58, 58, size - 116, size - 116);
    g.fillStyle = '#24312d';
    g.fillRect(80, 80, size - 160, size - 160);
    g.strokeStyle = '#8b6839';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(size * 0.5, size * 0.5, size * 0.24, 0, Math.PI * 2);
    g.stroke();
    return this._trackTex(finalizeTexture(c, { srgb: true, repeatX: 1, repeatY: 1, wrap: false }));
  }

  dispose() {
    this.textures.forEach((t) => t.dispose());
    this.materials.forEach((m) => m.dispose());
  }
}
