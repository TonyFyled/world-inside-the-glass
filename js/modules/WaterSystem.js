/**
 * WaterSystem — Animated central harbor lake, upper mountain millpond tarn,
 * mid-pools, 3 multi-layer curved flowing waterfalls, upper feeding streams,
 * and animated splash droplets & mist plumes at impact points.
 */

import * as THREE from 'three';
import { WORLD_CONSTANTS, createRng, range } from '../utils/random.js';
import { evalLakeNormalizedDist, evalTerrainY } from './TerrainGenerator.js';

function createCurvedRibbon(curvePoints, widthTop, widthBot, segU = 18, segV = 28) {
  const curve = new THREE.CatmullRomCurve3(curvePoints);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const t = iv / segV;
    const p = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    // Side vector perpendicular to gravity + flow
    let side = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 0, 1));
    if (side.lengthSq() < 0.04) side.set(1, 0, 0);
    else side.normalize();
    // Keep ribbon gracefully facing forward/outward along cliff face
    const out = new THREE.Vector3().crossVectors(side, tangent).normalize();
    if (out.z < 0 && Math.abs(out.y) < 0.7) {
      side.negate();
    }

    const w = THREE.MathUtils.lerp(widthTop, widthBot, t);
    for (let iu = 0; iu <= segU; iu++) {
      const s = iu / segU;
      const offset = (s - 0.5) * w;
      // Gentle arched volumetric belly across waterfall face
      const bulge = Math.sin(s * Math.PI) * 0.045 * (0.4 + 0.6 * t);
      const vx = p.x + side.x * offset;
      const vy = p.y + side.y * offset;
      const vz = p.z + side.z * offset + bulge;
      positions.push(vx, vy, vz);
      uvs.push(s, 1.0 - t); // v=1 at top lip, v=0 at plunge pool
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * (segU + 1) + iu;
      const b = a + 1;
      const c = (iv + 1) * (segU + 1) + iu;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

export class WaterSystem {
  constructor(materials, shaderLib) {
    this.materials = materials;
    this.shaderLib = shaderLib;
    this.group = new THREE.Group();
    this.group.name = 'WaterSystem';
    this.lakeMat = null;
    this.waterfallMats = [];
    this.splashData = null;
    this.mistSprites = [];
  }

  build() {
    this.lakeMat = this.shaderLib.createLakeWaterMaterial();
    this._buildLakeMesh();
    this._buildHighPonds();
    this._buildWaterfalls();
    this._buildSplashParticlesAndMist();
    return this.group;
  }

  _buildLakeMesh() {
    // High-res organic lake grid storing real depth vs TerrainGenerator.evalTerrainY
    const nx = 96;
    const nz = 80;
    const minX = -1.32;
    const maxX = 1.38;
    const minZ = 0.28;
    const maxZ = 2.18;

    const positions = [];
    const depths = [];
    const uvs = [];
    const indices = [];

    for (let iz = 0; iz <= nz; iz++) {
      const v = iz / nz;
      const z = THREE.MathUtils.lerp(minZ, maxZ, v);
      for (let ix = 0; ix <= nx; ix++) {
        const u = ix / nx;
        const x = THREE.MathUtils.lerp(minX, maxX, u);
        const bedY = evalTerrainY(x, z);
        const depth = Math.max(0, WORLD_CONSTANTS.LAKE_Y - bedY);
        const rXZ = Math.hypot(x, z);
        const maxR = Math.sqrt(Math.max(0.1, (WORLD_CONSTANTS.INNER_RADIUS - 0.1) ** 2 - WORLD_CONSTANTS.LAKE_Y ** 2));
        positions.push(x, WORLD_CONSTANTS.LAKE_Y, z);
        depths.push(rXZ < maxR ? depth : 0);
        uvs.push(u, v);
      }
    }

    for (let iz = 0; iz < nz; iz++) {
      for (let ix = 0; ix < nx; ix++) {
        const a = iz * (nx + 1) + ix;
        const b = a + 1;
        const c = (iz + 1) * (nx + 1) + ix;
        const d = c + 1;
        // Include quad only if near or inside basin & inside glass sphere
        const dMax = Math.max(depths[a], depths[b], depths[c], depths[d]);
        const xAvg = (positions[a * 3] + positions[d * 3]) * 0.5;
        const zAvg = (positions[a * 3 + 2] + positions[d * 3 + 2]) * 0.5;
        if (dMax > 0.002 && evalLakeNormalizedDist(xAvg, zAvg) < 1.24) {
          indices.push(a, c, b, b, c, d);
        }
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('aDepth', new THREE.Float32BufferAttribute(depths, 1));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    const mesh = new THREE.Mesh(geom, this.lakeMat);
    mesh.name = 'CentralLake';
    mesh.renderOrder = 2;
    this.group.add(mesh);
  }

  _buildHighPonds() {
    // Tucked rock-lined pools seated snugly INSIDE carved cliff basins — rim rocks merged into 1 InstancedMesh!
    const rimRockGeo = new THREE.DodecahedronGeometry(0.085, 1);
    const rimMatrices = [];
    const dummy = new THREE.Object3D();

    const makePond = (cx, cz, y, rx, rz, name) => {
      const geo = new THREE.CircleGeometry(1, 32);
      geo.rotateX(-Math.PI / 2);
      geo.scale(rx, 1, rz);
      const count = geo.attributes.position.count;
      const depths = new Float32Array(count);
      const p = geo.attributes.position;
      for (let i = 0; i < count; i++) {
        const rNorm = Math.hypot(p.getX(i) / rx, p.getZ(i) / rz);
        depths[i] = Math.max(0.015, (1 - rNorm) * 0.28);
      }
      geo.setAttribute('aDepth', new THREE.BufferAttribute(depths, 1));
      const mesh = new THREE.Mesh(geo, this.lakeMat);
      mesh.position.set(cx, y, cz);
      mesh.name = name;
      mesh.renderOrder = 2;
      this.group.add(mesh);

      const rimCount = 12;
      for (let k = 0; k < rimCount; k++) {
        const a = (k / rimCount) * Math.PI * 2;
        if (Math.sin(a) > 0.58) continue;
        dummy.position.set(cx + Math.cos(a) * rx * 0.96, y - 0.01, cz + Math.sin(a) * rz * 0.96);
        dummy.scale.set(1.25, 0.72, 1.05);
        dummy.rotation.set(k * 0.4, a, k * 0.2);
        dummy.updateMatrix();
        rimMatrices.push(dummy.matrix.clone());
      }
    };

    makePond(0.94, -0.34, WORLD_CONSTANTS.UPPER_POND_Y - 0.02, 0.19, 0.15, 'UpperMillpond');
    makePond(0.89, 0.36, WORLD_CONSTANTS.MID_POOL_Y, 0.17, 0.12, 'EastPlungePool');
    makePond(-0.04, 0.21, WORLD_CONSTANTS.MID_POOL_Y, 0.18, 0.13, 'CentralPlungePool');

    if (rimMatrices.length > 0) {
      const rimInst = new THREE.InstancedMesh(rimRockGeo, this.materials.darkStoneMat, rimMatrices.length);
      rimMatrices.forEach((m, i) => rimInst.setMatrixAt(i, m));
      rimInst.instanceMatrix.needsUpdate = true;
      this.group.add(rimInst);
    }
  }

  _buildWaterfalls() {
    const addFall = (pts, wTop, wBot, speed = 1.0, opacity = 0.9, name = 'Waterfall') => {
      const coreMat = this.shaderLib.createWaterfallMaterial(opacity, speed);
      const veilMat = this.shaderLib.createWaterfallMaterial(opacity * 0.52, speed * 1.32);
      this.waterfallMats.push(coreMat, veilMat);

      const coreGeo = createCurvedRibbon(pts, wTop, wBot);
      const core = new THREE.Mesh(coreGeo, coreMat);
      core.name = name;
      core.renderOrder = 3;
      this.group.add(core);

      // Slightly offset aerated outer veil for volumetric thickness
      const veilPts = pts.map((p) => new THREE.Vector3(p.x, p.y + 0.01, p.z + 0.028));
      const veilGeo = createCurvedRibbon(veilPts, wTop * 1.18, wBot * 1.24, 16, 22);
      const veil = new THREE.Mesh(veilGeo, veilMat);
      veil.renderOrder = 4;
      this.group.add(veil);
    };

    // 1. Hero East-Center Upper Waterfall (from upper millpond over dramatic rock lip to plunge shelf)
    addFall(
      [
        new THREE.Vector3(0.94, 0.56, -0.09),
        new THREE.Vector3(0.93, 0.48, 0.04),
        new THREE.Vector3(0.91, 0.16, 0.20),
        new THREE.Vector3(0.90, -0.18, 0.30),
        new THREE.Vector3(0.89, -0.37, 0.36),
      ],
      0.26,
      0.34,
      1.05,
      0.92,
      'HeroWaterfallUpper'
    );

    // 2. Hero East-Center Lower Cascade (plunge shelf dropping straight into harbor lake)
    addFall(
      [
        new THREE.Vector3(0.89, -0.36, 0.47),
        new THREE.Vector3(0.88, -0.46, 0.56),
        new THREE.Vector3(0.86, -0.82, 0.65),
        new THREE.Vector3(0.84, -1.17, 0.71),
      ],
      0.28,
      0.38,
      1.18,
      0.92,
      'HeroWaterfallLower'
    );

    // 3. Smaller Central Aqueduct Waterfall (emerging under citadel cliff)
    addFall(
      [
        new THREE.Vector3(-0.08, 0.36, -0.10),
        new THREE.Vector3(-0.06, 0.28, 0.02),
        new THREE.Vector3(-0.05, -0.04, 0.14),
        new THREE.Vector3(-0.04, -0.37, 0.21),
      ],
      0.16,
      0.22,
      0.95,
      0.88,
      'CentralWaterfall'
    );

    // 4. Lower Central Waterfall feeding central harbor lake
    addFall(
      [
        new THREE.Vector3(-0.01, -0.36, 0.34),
        new THREE.Vector3(0.01, -0.48, 0.46),
        new THREE.Vector3(0.04, -0.82, 0.60),
        new THREE.Vector3(0.06, -1.17, 0.72),
      ],
      0.18,
      0.28,
      1.12,
      0.88,
      'LowerCascadeWaterfall'
    );

    // 5. High Mountain Feeding Stream nestled organically into upper rock channel
    addFall(
      [
        new THREE.Vector3(0.48, 0.84, -0.76),
        new THREE.Vector3(0.68, 0.70, -0.58),
        new THREE.Vector3(0.86, 0.59, -0.44),
        new THREE.Vector3(0.92, 0.54, -0.33),
      ],
      0.06,
      0.13,
      0.65,
      0.72,
      'UpperEastStream'
    );

    // Carved stone aqueduct culvert headframe where central waterfall exits cliff
    const culvert = new THREE.Mesh(
      new THREE.TorusGeometry(0.105, 0.028, 8, 16, Math.PI),
      this.materials.darkStoneMat
    );
    culvert.position.set(-0.08, 0.34, -0.09);
    culvert.castShadow = true;
    this.group.add(culvert);
    const culvertBacking = new THREE.Mesh(
      new THREE.BoxGeometry(0.26, 0.18, 0.10),
      this.materials.darkStoneMat
    );
    culvertBacking.position.set(-0.08, 0.38, -0.14);
    this.group.add(culvertBacking);
  }

  _buildSplashParticlesAndMist() {
    const rng = createRng(2107);
    const emitters = [
      { pos: new THREE.Vector3(0.89, -0.35, 0.38), spread: 0.24, count: 50, h: 0.26 },
      { pos: new THREE.Vector3(0.84, -1.15, 0.72), spread: 0.30, count: 65, h: 0.30 },
      { pos: new THREE.Vector3(-0.04, -0.35, 0.23), spread: 0.18, count: 35, h: 0.20 },
      { pos: new THREE.Vector3(0.06, -1.15, 0.73), spread: 0.22, count: 45, h: 0.24 },
    ];

    const total = emitters.reduce((acc, e) => acc + e.count, 0);
    const posArr = new Float32Array(total * 3);
    const meta = [];

    let cursor = 0;
    for (const em of emitters) {
      for (let i = 0; i < em.count; i++) {
        meta.push({
          ox: em.pos.x,
          oy: em.pos.y,
          oz: em.pos.z,
          phase: rng(),
          speed: range(rng, 0.55, 1.25),
          ang: rng() * Math.PI * 2,
          rad: range(rng, 0.04, em.spread),
          height: em.h * range(rng, 0.5, 1.2),
        });
        posArr[cursor * 3] = em.pos.x;
        posArr[cursor * 3 + 1] = em.pos.y;
        posArr[cursor * 3 + 2] = em.pos.z;
        cursor++;
      }

      // Soft billowing mist sprite puffs hovering near each plunge basin
      for (let m = 0; m < 4; m++) {
        const sMat = new THREE.SpriteMaterial({
          map: this.materials.mistSpriteTex,
          color: 0xdde6ea,
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        });
        const spr = new THREE.Sprite(sMat);
        spr.position.set(
          em.pos.x + range(rng, -0.14, 0.14),
          em.pos.y + range(rng, 0.04, 0.16),
          em.pos.z + range(rng, -0.06, 0.12)
        );
        const sc = range(rng, 0.26, 0.48);
        spr.scale.set(sc, sc * 0.72, 1);
        spr.renderOrder = 5;
        this.group.add(spr);
        this.mistSprites.push({
          spr,
          baseY: spr.position.y,
          baseX: spr.position.x,
          baseScale: sc,
          phase: rng() * Math.PI * 2,
        });
      }
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0xeaf4f8,
      map: this.materials.mistSpriteTex,
      size: 0.055,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const points = new THREE.Points(pGeo, pMat);
    points.name = 'WaterfallSplashDroplets';
    points.renderOrder = 5;
    this.group.add(points);
    this.splashData = { geo: pGeo, meta, mat: pMat };
  }

  update(elapsed) {
    if (this.lakeMat) this.lakeMat.uniforms.uTime.value = elapsed;
    for (const m of this.waterfallMats) m.uniforms.uTime.value = elapsed;

    // Animate parabolic splash droplets rising & fading back into plunge pools
    if (this.splashData) {
      const pos = this.splashData.geo.attributes.position.array;
      const meta = this.splashData.meta;
      for (let i = 0; i < meta.length; i++) {
        const d = meta[i];
        const t = (elapsed * d.speed + d.phase) % 1.0;
        const arcY = 4.0 * t * (1.0 - t) * d.height;
        const dist = t * d.rad;
        pos[i * 3] = d.ox + Math.cos(d.ang) * dist;
        pos[i * 3 + 1] = d.oy + arcY;
        pos[i * 3 + 2] = d.oz + Math.sin(d.ang) * dist;
      }
      this.splashData.geo.attributes.position.needsUpdate = true;
    }

    // Gently billowing mist clouds at plunge pools
    for (const m of this.mistSprites) {
      const drift = Math.sin(elapsed * 0.6 + m.phase);
      const breath = 0.92 + 0.14 * Math.sin(elapsed * 0.9 + m.phase * 1.4);
      m.spr.position.y = m.baseY + drift * 0.03;
      m.spr.position.x = m.baseX + Math.cos(elapsed * 0.45 + m.phase) * 0.035;
      m.spr.scale.set(m.baseScale * breath, m.baseScale * 0.72 * breath, 1);
      m.spr.material.opacity = 0.16 + 0.09 * Math.sin(elapsed * 0.75 + m.phase);
    }
  }

  updateLighting({ sunDir, sunColor, sunIntensity, ambientIntensity, lampPos, lampColor, lampEnabled }) {
    if (this.lakeMat) {
      this.lakeMat.uniforms.uSunDir.value.copy(sunDir);
      this.lakeMat.uniforms.uSunColor.value.copy(sunColor);
      this.lakeMat.uniforms.uSunIntensity.value = sunIntensity;
      this.lakeMat.uniforms.uAmbientIntensity = this.lakeMat.uniforms.uAmbientIntensity || { value: ambientIntensity };
      this.lakeMat.uniforms.uLampPos.value.copy(lampPos);
      this.lakeMat.uniforms.uLampColor.value.copy(lampColor);
      this.lakeMat.uniforms.uLampEnabled.value = lampEnabled ? 1.0 : 0.0;
    }
    for (const wm of this.waterfallMats) {
      wm.uniforms.uSunDir.value.copy(sunDir);
      wm.uniforms.uSunColor.value.copy(sunColor);
      wm.uniforms.uSunIntensity.value = sunIntensity;
      wm.uniforms.uAmbientIntensity.value = ambientIntensity;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    if (this.lakeMat) this.lakeMat.dispose();
    this.waterfallMats.forEach((m) => m.dispose());
    if (this.splashData && this.splashData.mat) this.splashData.mat.dispose();
    this.mistSprites.forEach((m) => m.spr.material.dispose());
  }
}
