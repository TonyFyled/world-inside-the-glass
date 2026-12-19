/**
 * TerrainGenerator — Single-source-of-truth procedural heightfield for the
 * miniature medieval mountain world, sculpted inside the glass sphere radius.
 * Generates:
 *  - High-res polar terrain mesh with vertex attributes (slope, moisture, AO, road)
 *  - Solid geological cutaway bowl sealing the underside cleanly inside the orb
 *  - Instanced rocky boulders, crag spires, and shoreline pebbles
 */

import * as THREE from 'three';
import {
  WORLD_CONSTANTS,
  clamp,
  createRng,
  fbm2D,
  lerp,
  range,
  ridged2D,
  smoothstep,
} from '../utils/random.js';

function gaussian(x, z, cx, cz, rx, rz) {
  const dx = (x - cx) / rx;
  const dz = (z - cz) / rz;
  return Math.exp(-(dx * dx + dz * dz));
}

function plateau(y, target, weight, softness = 0.08) {
  return lerp(y, target, clamp(weight * (1 + softness * 0), 0, 1));
}

/**
 * Computes maximum horizontal radius allowed inside the sphere for height y,
 * keeping at least 0.14 units margin inside R = 3.0 glass shell.
 */
export function maxXZAtY(y) {
  const r = WORLD_CONSTANTS.INNER_RADIUS - 0.05;
  const rem = r * r - y * y;
  return rem > 0 ? Math.sqrt(rem) : 0;
}

/**
 * Evaluates terrain elevation at local (x, z) inside the sphere.
 * Used uniformly by TerrainGenerator, ArchitectureGenerator, WaterSystem,
 * and foliage scattering so every building, bridge, and tree grounds cleanly.
 */
export function evalTerrainY(x, z) {
  const r2 = x * x + z * z;
  const r = Math.sqrt(r2);

  // Base dramatic mountain amphitheater sloping down toward front harbor (+Z)
  let y = -0.82 - z * 0.44 + fbm2D(x * 0.95, z * 0.95, 4, 31) * 0.34;

  // Rugged alpine peaks framing the cathedral
  y += 1.72 * gaussian(x, z, -0.08, -1.04, 0.95, 0.72); // Central citadel mass
  y += 1.48 * gaussian(x, z, -1.42, -1.16, 0.72, 0.68) * (0.78 + 0.38 * ridged2D(x * 1.9, z * 1.9, 3, 57));
  y += 1.42 * gaussian(x, z, 1.38, -1.06, 0.70, 0.65) * (0.78 + 0.38 * ridged2D(x * 1.8, z * 1.8, 3, 73));
  y += 0.92 * gaussian(x, z, 0.14, -1.86, 0.88, 0.56) * (0.75 + 0.32 * ridged2D(x * 2.1, z * 2.1, 3, 89));

  // Fine rock ridges and ledges
  y += (ridged2D(x * 1.45, z * 1.45, 3, 131) - 0.35) * 0.38 * smoothstep(-0.2, -1.5, z);
  y += fbm2D(x * 2.8, z * 2.8, 3, 173) * 0.12;

  // Middle elevation spurs
  y += 0.58 * gaussian(x, z, -1.28, -0.02, 0.66, 0.58);
  y += 0.66 * gaussian(x, z, -0.56, 0.08, 0.54, 0.48);
  y += 0.96 * gaussian(x, z, 1.18, -0.28, 0.72, 0.62);

  // Subtle drop ravine between clock tower plaza and east waterfall ridge
  y -= 0.72 * gaussian(x, z, 0.24, 0.05, 0.36, 0.52);

  // Lower village terraces flanking harbor
  y = plateau(y, 0.86, smoothstep(0.68, 0.34, Math.hypot((x + 0.08) * 0.86, z + 0.95))); // Cathedral citadel plateau
  y = plateau(y, 0.24, smoothstep(0.46, 0.22, Math.hypot(x + 0.56, z - 0.08)));          // Clock tower plaza
  y = plateau(y, 0.08, smoothstep(0.50, 0.24, Math.hypot(x + 1.28, z - 0.02)));          // West village terrace
  y = plateau(y, 0.58, smoothstep(0.44, 0.20, Math.hypot(x - 1.44, z + 0.26)));          // East watchtower keep
  y = plateau(y, -0.82, smoothstep(0.58, 0.26, Math.hypot(x + 1.28, z - 0.88)));         // Lower west waterfront
  y = plateau(y, -0.78, smoothstep(0.54, 0.24, Math.hypot(x - 1.26, z - 0.88)));         // Lower east mill quarter
  y = plateau(y, 0.22, smoothstep(0.46, 0.22, Math.hypot(x + 0.58, z + 1.60)));          // Rear west hamlet
  y = plateau(y, 0.28, smoothstep(0.46, 0.22, Math.hypot(x - 0.56, z + 1.62)));          // Rear east hamlet

  // Sculpt upper east millpond tarn at (0.94, -0.32)
  const upperPondMask = smoothstep(0.42, 0.16, Math.hypot((x - 0.94) * 1.05, (z + 0.32) * 1.15));
  y = lerp(y, 0.30, upperPondMask);

  // Carve east waterfall chute channel curving toward (0.90, 0.38) -> (0.84, 0.68)
  const eastChute = gaussian(x, z, 0.91, 0.08, 0.20, 0.36);
  y -= eastChute * 0.42;
  const eastMidPool = smoothstep(0.32, 0.12, Math.hypot((x - 0.89) * 1.1, (z - 0.38) * 1.25));
  y = lerp(y, -0.58, eastMidPool);

  // Carve central waterfall mid-pool & lower gorge
  const midPoolMask = smoothstep(0.34, 0.13, Math.hypot((x + 0.04) * 1.05, (z - 0.24) * 1.2));
  y = lerp(y, -0.60, midPoolMask);
  const centralChute = gaussian(x, z, 0.02, 0.54, 0.22, 0.32);
  y -= centralChute * 0.52;

  // Carve central harbor lake basin
  const lakeDist = evalLakeNormalizedDist(x, z);
  if (lakeDist < 1.35) {
    const basinMask = 1 - smoothstep(0.72, 1.18, lakeDist);
    const bedDepth = WORLD_CONSTANTS.LAKE_Y - 0.44 - 0.12 * (1 - clamp(lakeDist, 0, 1))
                   + fbm2D(x * 3.5, z * 3.5, 2, 223) * 0.06;
    y = lerp(y, bedDepth, basinMask);
  }

  // Harbor islet shrine outcrop at (0.34, 1.10)
  const islet = smoothstep(0.29, 0.12, Math.hypot(x - 0.34, z - 1.10));
  y = lerp(y, WORLD_CONSTANTS.LAKE_Y + 0.14, islet);

  // Wide gentle grassy-mossy embankment sealing front & flanking rims cleanly around the harbor lake
  const frontLip = smoothstep(1.66, 2.18, z) * smoothstep(2.35, 0.4, Math.abs(x));
  y = lerp(y, WORLD_CONSTANTS.LAKE_Y + 0.06, frontLip * 0.88);
  // Subtle grassy collar along outer lake sides so pilings & water underside never peek out
  const sideBank = smoothstep(1.18, 1.56, Math.abs(x)) * smoothstep(0.65, 1.45, z) * smoothstep(2.25, 1.5, z);
  y = Math.max(y, lerp(y, WORLD_CONSTANTS.LAKE_Y + 0.04, sideBank * 0.82));

  // Taper outer edge gently down to meet the geological sphere bowl
  if (r > 2.28) {
    const t = smoothstep(2.28, 2.74, r);
    y = lerp(y, Math.min(y, -1.04), t * 0.52);
  }

  // Hard clamp inside sphere safe wall
  const maxY = Math.sqrt(Math.max(0.01, (WORLD_CONSTANTS.INNER_RADIUS - 0.08) ** 2 - r2));
  return clamp(y, -1.78, Math.min(maxY, 1.62));
}

export function evalLakeNormalizedDist(x, z) {
  // Organic irregular lagoon shape stretched slightly E-W in the front hemisphere
  const wobble = fbm2D(x * 1.9, z * 1.9, 2, 409) * 0.18;
  const dx = (x - 0.05) / 1.06;
  const dz = (z - 1.24) / 0.78;
  // Add an alcove stretching toward the east waterfall plunge
  const eastBay = Math.hypot((x - 0.74) / 0.52, (z - 0.80) / 0.44);
  const base = Math.min(Math.hypot(dx, dz), eastBay + 0.12);
  return base + wobble;
}

export function evalRoadMask(x, z) {
  // Subtle dirt/cobble pathways connecting village quarters & bridge approaches
  let road = 0;
  // Clock tower plaza courtyard
  road = Math.max(road, smoothstep(0.36, 0.16, Math.hypot(x + 0.56, z - 0.08)));
  // West waterfront promenade
  road = Math.max(road, smoothstep(0.20, 0.06, Math.abs(x + 1.18 + Math.sin(z * 2.5) * 0.12)) * smoothstep(0.2, 0.5, z) * smoothstep(1.5, 1.1, z));
  // Cathedral forecourt steps
  road = Math.max(road, smoothstep(0.34, 0.14, Math.hypot((x + 0.08) * 1.0, (z + 0.62) * 1.4)));
  // East mill courtyard
  road = Math.max(road, smoothstep(0.30, 0.12, Math.hypot(x - 1.22, z - 0.84)));
  return clamp(road, 0, 1);
}

export class TerrainGenerator {
  constructor(materials) {
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = 'MiniatureTerrain';
    this.terrainMat = null;
    this.geoShellMat = null;
    this.rockInstanced = null;
  }

  build(shaderLib) {
    this.terrainMat = shaderLib.createTerrainMaterial();
    this.geoShellMat = shaderLib.createGeoShellMaterial();

    this._buildTerrainSurface();
    this._buildGeologicalBowl();
    this._buildBouldersAndCrags();
    return this.group;
  }

  _buildTerrainSurface() {
    // High-resolution polar disc warped cleanly within the sphere equator
    const rings = 72;
    const segs = 128;
    const maxR = 2.66;

    const positions = [];
    const indices = [];

    for (let ir = 0; ir <= rings; ir++) {
      // Slightly denser near outer silhouette and center details
      const u = ir / rings;
      const rad = u * maxR;
      for (let is = 0; is <= segs; is++) {
        const theta = (is / segs) * Math.PI * 2;
        let x = Math.cos(theta) * rad;
        let z = Math.sin(theta) * rad;
        let y = evalTerrainY(x, z);

        // Enforce smooth spherical shell containment
        const d3 = Math.hypot(x, y, z);
        const cap = WORLD_CONSTANTS.INNER_RADIUS - 0.07;
        if (d3 > cap) {
          const s = cap / d3;
          x *= s;
          y *= s;
          z *= s;
        }
        positions.push(x, y, z);
      }
    }

    for (let ir = 0; ir < rings; ir++) {
      for (let is = 0; is < segs; is++) {
        const a = ir * (segs + 1) + is;
        const b = a + 1;
        const c = (ir + 1) * (segs + 1) + is;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    // Flip normals upward if polar winding points down
    const nArr = geom.attributes.normal.array;
    let avgNy = 0;
    for (let i = 1; i < nArr.length; i += 3) avgNy += nArr[i];
    if (avgNy < 0) {
      const idx = geom.index.array;
      for (let i = 0; i < idx.length; i += 3) {
        const tmp = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = tmp;
      }
      geom.index.needsUpdate = true;
      geom.computeVertexNormals();
    }

    // Per-vertex biome attributes & subtle AO
    const count = geom.attributes.position.count;
    const pArr = geom.attributes.position.array;
    const colors = new Float32Array(count * 3);
    const slopes = new Float32Array(count);
    const moisture = new Float32Array(count);
    const ao = new Float32Array(count);
    const road = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      const x = pArr[i * 3];
      const y = pArr[i * 3 + 1];
      const z = pArr[i * 3 + 2];
      const ny = clamp(nArr[i * 3 + 1], -1, 1);
      const slope = clamp(1 - Math.abs(ny), 0, 1);
      slopes[i] = slope;

      // Moisture higher around lake shoreline and waterfall chutes
      const lakeEdge = 1 - smoothstep(WORLD_CONSTANTS.LAKE_Y - 0.1, WORLD_CONSTANTS.LAKE_Y + 0.34, y);
      const eastFall = gaussian(x, z, 0.90, 0.25, 0.32, 0.62);
      const midFall = gaussian(x, z, -0.02, 0.32, 0.30, 0.56);
      const moist = clamp(Math.max(lakeEdge, eastFall * 0.95, midFall * 0.9), 0, 1);
      moisture[i] = moist;

      // Simple horizon AO by sampling neighbor heights around point
      let higher = 0;
      const sampleR = 0.24;
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const nh = evalTerrainY(x + Math.cos(a) * sampleR, z + Math.sin(a) * sampleR);
        higher += Math.max(0, nh - y);
      }
      ao[i] = clamp(1 - higher * 0.72, 0.35, 1.0);
      road[i] = evalRoadMask(x, z);

      // Subtle artistic vertex tint (keeps terrain shader vibrant without washing out)
      const rockMix = smoothstep(0.32, 0.72, slope + smoothstep(0.75, 1.5, y) * 0.35);
      const warmTint = fbm2D(x * 2.1, z * 2.1, 2, 521) * 0.12;
      colors[i * 3] = lerp(0.76 + warmTint, 0.88 + warmTint, rockMix);
      colors[i * 3 + 1] = lerp(0.84, 0.83, rockMix);
      colors[i * 3 + 2] = lerp(0.74, 0.80, rockMix);
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aSlope', new THREE.BufferAttribute(slopes, 1));
    geom.setAttribute('aMoisture', new THREE.BufferAttribute(moisture, 1));
    geom.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
    geom.setAttribute('aRoad', new THREE.BufferAttribute(road, 1));

    const mesh = new THREE.Mesh(geom, this.terrainMat);
    mesh.name = 'MountainTerrainMesh';
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.group.add(mesh);
  }

  _buildGeologicalBowl() {
    // Solid stratified earth underside curving seamlessly from terrain outer ring to bottom pole
    const rings = 24;
    const segs = 128;
    const capR = WORLD_CONSTANTS.INNER_RADIUS - 0.075;
    const positions = [];
    const indices = [];

    for (let ir = 0; ir <= rings; ir++) {
      const t = ir / rings; // 0 = rim matching terrain edge, 1 = bottom pole
      for (let is = 0; is <= segs; is++) {
        const theta = (is / segs) * Math.PI * 2;
        const rimX = Math.cos(theta) * 2.66;
        const rimZ = Math.sin(theta) * 2.66;
        let rimY = evalTerrainY(rimX, rimZ);
        const d3 = Math.hypot(rimX, rimY, rimZ);
        let sx = rimX;
        let sy = rimY;
        let sz = rimZ;
        if (d3 > capR) {
          const s = capR / d3;
          sx *= s;
          sy *= s;
          sz *= s;
        }
        const startPhi = Math.acos(clamp(sy / capR, -1, 1));
        const phi = lerp(startPhi, Math.PI, t);
        const radH = Math.sin(phi) * capR;
        const wobble = t > 0.05 && t < 0.96 ? (fbm2D(Math.cos(theta) * 3.0 + t * 2.0, Math.sin(theta) * 3.0, 2, 607) * 0.04) : 0;
        const x = Math.cos(theta) * (radH + wobble);
        const z = Math.sin(theta) * (radH + wobble);
        const y = Math.cos(phi) * capR;
        positions.push(x, y, z);
      }
    }

    for (let ir = 0; ir < rings; ir++) {
      for (let is = 0; is < segs; is++) {
        const a = ir * (segs + 1) + is;
        const b = a + 1;
        const c = (ir + 1) * (segs + 1) + is;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    const bowl = new THREE.Mesh(geom, this.geoShellMat);
    bowl.name = 'GeologicalBowl';
    this.group.add(bowl);
  }

  _buildBouldersAndCrags() {
    // Displaced angular boulder prototypes instanced around shorelines, waterfalls & peaks
    const rng = createRng(1201);
    const rockGeo = new THREE.DodecahedronGeometry(0.16, 1);
    const pos = rockGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const n = 0.72 + 0.45 * fbm2D(vx * 8.0 + vy * 5.0, vz * 8.0, 2, 353);
      pos.setXYZ(i, vx * n, vy * n * 0.78, vz * n);
    }
    rockGeo.computeVertexNormals();

    const rockMat = this.materials.darkStoneMat.clone();
    rockMat.color.setHex(0x6f6860);
    rockMat.roughness = 0.9;

    const placements = [];

    // Hero framing rocks flanking waterfall chutes & plunge pools
    const heroSpots = [
      [0.64, 0.48, 1.4], [1.14, 0.44, 1.2], [0.68, -0.02, 1.35], [1.18, -0.04, 1.5],
      [0.66, 0.76, 0.95], [1.06, 0.80, 0.9],
      [-0.28, 0.24, 1.1], [0.22, 0.20, 1.0], [-0.22, 0.68, 0.85], [0.30, 0.66, 0.85],
      // Harbor islet outcrop framing
      [0.24, 1.16, 0.9], [0.46, 1.04, 0.85], [0.38, 1.26, 0.7],
      // Dramatic mountain ridge tooth crags
      [-1.46, -1.18, 2.1], [-1.22, -1.32, 1.7], [1.40, -1.12, 2.0], [1.16, -1.26, 1.6],
      [0.14, -1.84, 1.9], [-0.36, -1.78, 1.4],
    ];
    for (const [x, z, s] of heroSpots) {
      placements.push({ x, z, s, yOff: -0.04 });
    }

    // Scattered shoreline pebbles & cliff talus
    for (let i = 0; i < 85; i++) {
      const a = rng() * Math.PI * 2;
      const rad = range(rng, 0.4, 2.38);
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const lakeD = evalLakeNormalizedDist(x, z);
      const y = evalTerrainY(x, z);
      // Favor shoreline ring or steep upper mountains
      const isShore = lakeD > 0.78 && lakeD < 1.22;
      const isHigh = y > 0.55 && Math.hypot(x + 0.08, z + 0.95) > 0.58;
      if (isShore || isHigh || rng() < 0.22) {
        placements.push({ x, z, s: range(rng, 0.35, isHigh ? 1.25 : 0.85), yOff: -0.03 });
      }
    }

    const inst = new THREE.InstancedMesh(rockGeo, rockMat, placements.length);
    inst.castShadow = true;
    inst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    placements.forEach((p, idx) => {
      const y = evalTerrainY(p.x, p.z) + p.yOff;
      if (Math.hypot(p.x, y, p.z) > WORLD_CONSTANTS.INNER_RADIUS - 0.14) {
        dummy.scale.setScalar(0.0001);
      } else {
        dummy.position.set(p.x, y, p.z);
        dummy.rotation.set(range(rng, -0.4, 0.4), rng() * Math.PI * 2, range(rng, -0.4, 0.4));
        dummy.scale.set(
          p.s * range(rng, 0.8, 1.35),
          p.s * range(rng, 0.65, 1.25),
          p.s * range(rng, 0.8, 1.3)
        );
      }
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      const shade = range(rng, 0.72, 1.15);
      tint.setRGB(shade, shade * range(rng, 0.95, 1.02), shade * range(rng, 0.90, 0.98));
      inst.setColorAt(idx, tint);
    });
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    this.rockInstanced = inst;
    this.group.add(inst);
  }

  updateLighting({ sunDir, sunColor, sunIntensity, ambientSky, ambientGround, ambientIntensity, lampPos, lampColor, lampEnabled }) {
    if (this.terrainMat) {
      this.terrainMat.uniforms.uSunDir.value.copy(sunDir);
      this.terrainMat.uniforms.uSunColor.value.copy(sunColor);
      this.terrainMat.uniforms.uSunIntensity.value = sunIntensity;
      this.terrainMat.uniforms.uAmbientSky.value.copy(ambientSky);
      this.terrainMat.uniforms.uAmbientGround.value.copy(ambientGround);
      this.terrainMat.uniforms.uAmbientIntensity.value = ambientIntensity;
      this.terrainMat.uniforms.uLampPos.value.copy(lampPos);
      this.terrainMat.uniforms.uLampColor.value.copy(lampColor);
      this.terrainMat.uniforms.uLampEnabled.value = lampEnabled ? 1.0 : 0.0;
    }
    if (this.geoShellMat) {
      this.geoShellMat.uniforms.uSunDir.value.copy(sunDir);
      this.geoShellMat.uniforms.uSunColor.value.copy(sunColor);
      this.geoShellMat.uniforms.uSunIntensity.value = sunIntensity;
      this.geoShellMat.uniforms.uAmbientIntensity.value = ambientIntensity;
      this.geoShellMat.uniforms.uLampPos.value.copy(lampPos);
      this.geoShellMat.uniforms.uLampColor.value.copy(lampColor);
      this.geoShellMat.uniforms.uLampEnabled.value = lampEnabled ? 1.0 : 0.0;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    if (this.terrainMat) this.terrainMat.dispose();
    if (this.geoShellMat) this.geoShellMat.dispose();
    if (this.rockInstanced && this.rockInstanced.material) this.rockInstanced.material.dispose();
  }
}
