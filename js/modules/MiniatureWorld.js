/**
 * MiniatureWorld — Coordinates the complete civilization inside the glass orb:
 *  - TerrainGenerator (heightfield, geological bowl, boulders)
 *  - ArchitectureGenerator (cathedral, clock tower, keep, watermill, cottages, bridges, harbor)
 *  - WaterSystem (lake, millpond, 3 multi-layer waterfalls, streams, splashes, mist)
 *  - InstancedMesh botanical vegetation (alpha-cutout pine boughs, deciduous leaf cards,
 *    shrubs/wildflowers, and hanging cliff vines — ZERO blob trees!)
 *  - Subtle inner atmospheric scattering sphere
 */

import * as THREE from 'three';
import { WORLD_CONSTANTS, createRng, range } from '../utils/random.js';
import { TerrainGenerator, evalLakeNormalizedDist, evalRoadMask, evalTerrainY } from './TerrainGenerator.js';
import { ArchitectureGenerator } from './ArchitectureGenerator.js';
import { WaterSystem } from './WaterSystem.js';

export class MiniatureWorld {
  constructor(materials, shaderLib) {
    this.materials = materials;
    this.shaderLib = shaderLib;
    this.group = new THREE.Group();
    this.group.name = 'MiniatureWorld';
    this.group.position.set(0, WORLD_CONSTANTS.SPHERE_CENTER_Y, 0);

    this.terrain = new TerrainGenerator(materials);
    this.architecture = new ArchitectureGenerator(materials);
    this.water = new WaterSystem(materials, shaderLib);
    this.atmosphereMat = null;
    this.vegetationGroup = new THREE.Group();
    this.vegetationGroup.name = 'BotanicalVegetation';
  }

  build() {
    this.group.add(this.terrain.build(this.shaderLib));
    this.group.add(this.architecture.build());
    this.group.add(this.water.build());

    this._buildVegetation();
    this.group.add(this.vegetationGroup);

    // Subtle inner atmospheric scattering halo just inside the glass wall
    this.atmosphereMat = this.shaderLib.createAtmosphereMaterial();
    const atmoGeo = new THREE.SphereGeometry(WORLD_CONSTANTS.INNER_RADIUS - 0.01, 48, 32);
    const atmoMesh = new THREE.Mesh(atmoGeo, this.atmosphereMat);
    atmoMesh.name = 'InnerAtmosphereHalo';
    atmoMesh.renderOrder = 6;
    this.group.add(atmoMesh);

    return this.group;
  }

  _isClearForTree(x, z, minClear = 0.05) {
    if (evalLakeNormalizedDist(x, z) < 1.02) return false;
    if (evalRoadMask(x, z) > 0.35) return false;
    // Keep waterfall chutes & sightlines to cathedral/clock tower crisp
    if (Math.hypot(x - 0.90, z - 0.25) < 0.30) return false;
    if (Math.hypot(x + 0.02, z - 0.28) < 0.28) return false;
    // Keep central sightline corridor in front of clock tower slightly airy
    if (x > -0.68 && x < -0.25 && z > 0.25 && z < 0.72) return false;

    for (const fp of this.architecture.footprints) {
      if (Math.hypot(x - fp.x, z - fp.z) < fp.r + minClear) return false;
    }
    return true;
  }

  _buildVegetation() {
    const rng = createRng(4409);

    // 1. Collect valid pine & deciduous placements
    const pineSpots = [];
    const oakSpots = [];
    const bushSpots = [];

    for (let i = 0; i < 650 && pineSpots.length < 135; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 2.28;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const y = evalTerrainY(x, z);
      if (y < WORLD_CONSTANTS.LAKE_Y + 0.14 || y > 1.08) continue;
      if (Math.hypot(x, y, z) > WORLD_CONSTANTS.INNER_RADIUS - 0.32) continue;
      if (!this._isClearForTree(x, z, 0.03)) continue;

      // Higher/cooler slopes get pines; lower gentler terraces mix in oaks
      const oakChance = y < -0.15 ? 0.45 : y < 0.30 ? 0.25 : 0.06;
      const s = range(rng, 0.75, 1.38);
      if (rng() < oakChance && oakSpots.length < 52) {
        oakSpots.push({ x, y, z, s });
      } else {
        pineSpots.push({ x, y, z, s });
      }
    }

    for (let i = 0; i < 380 && bushSpots.length < 95; i++) {
      const a = rng() * Math.PI * 2;
      const rad = Math.sqrt(rng()) * 2.34;
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const y = evalTerrainY(x, z);
      if (y < WORLD_CONSTANTS.LAKE_Y + 0.06 || y > 0.96) continue;
      if (Math.hypot(x, y, z) > WORLD_CONSTANTS.INNER_RADIUS - 0.22) continue;
      if (!this._isClearForTree(x, z, -0.02)) continue;
      bushSpots.push({ x, y, z, s: range(rng, 0.65, 1.35) });
    }

    // Build instanced Alpine Pine Trees (tapered trunks + 5 stacked rotated bough cards!)
    const trunkGeo = new THREE.CylinderGeometry(0.008, 0.02, 0.24, 5);
    trunkGeo.translate(0, 0.12, 0);
    const trunkInst = new THREE.InstancedMesh(trunkGeo, this.materials.darkTimberMat, pineSpots.length);
    trunkInst.castShadow = true;

    const layersPerPine = 5;
    const pineCardGeo = new THREE.PlaneGeometry(0.22, 0.22);
    pineCardGeo.rotateX(-Math.PI * 0.42);
    const pineCardInst = new THREE.InstancedMesh(
      pineCardGeo,
      this.materials.pineFoliageMat,
      pineSpots.length * layersPerPine
    );
    pineCardInst.castShadow = true;
    pineCardInst.receiveShadow = true;

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    let cardIdx = 0;

    pineSpots.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.02, p.z);
      dummy.rotation.set(range(rng, -0.06, 0.06), rng() * Math.PI * 2, range(rng, -0.06, 0.06));
      dummy.scale.set(p.s, p.s * range(rng, 0.9, 1.25), p.s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(idx, dummy.matrix);

      for (let l = 0; l < layersPerPine; l++) {
        const t = l / (layersPerPine - 1);
        const layerScale = p.s * (1.05 - t * 0.62);
        dummy.position.set(p.x, p.y + 0.06 + t * 0.21 * p.s, p.z);
        dummy.rotation.set(range(rng, -0.14, 0.14), rng() * Math.PI * 2, range(rng, -0.14, 0.14));
        dummy.scale.set(layerScale, layerScale, layerScale);
        dummy.updateMatrix();
        pineCardInst.setMatrixAt(cardIdx, dummy.matrix);
        const gShade = range(rng, 0.80, 1.18);
        tint.setRGB(gShade * 0.95, gShade, gShade * 0.88);
        pineCardInst.setColorAt(cardIdx, tint);
        cardIdx++;
      }
    });
    trunkInst.instanceMatrix.needsUpdate = true;
    pineCardInst.instanceMatrix.needsUpdate = true;
    if (pineCardInst.instanceColor) pineCardInst.instanceColor.needsUpdate = true;
    this.vegetationGroup.add(trunkInst, pineCardInst);

    // Build instanced Deciduous Oak Trees (trunk + 7 tilted crossed botanical leaf cards!)
    const oakTrunkGeo = new THREE.CylinderGeometry(0.012, 0.024, 0.17, 6);
    oakTrunkGeo.translate(0, 0.085, 0);
    const oakTrunkInst = new THREE.InstancedMesh(oakTrunkGeo, this.materials.darkTimberMat, oakSpots.length);
    oakTrunkInst.castShadow = true;

    const cardsPerOak = 7;
    const oakCardGeo = new THREE.PlaneGeometry(0.18, 0.18);
    const oakCardInst = new THREE.InstancedMesh(
      oakCardGeo,
      this.materials.deciduousFoliageMat,
      oakSpots.length * cardsPerOak
    );
    oakCardInst.castShadow = true;
    oakCardInst.receiveShadow = true;

    let oIdx = 0;
    oakSpots.forEach((p, idx) => {
      dummy.position.set(p.x, p.y - 0.02, p.z);
      dummy.rotation.set(0, rng() * Math.PI * 2, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      oakTrunkInst.setMatrixAt(idx, dummy.matrix);

      for (let c = 0; c < cardsPerOak; c++) {
        const ang = (c / cardsPerOak) * Math.PI * 2 + range(rng, -0.3, 0.3);
        const rad = c === 0 ? 0 : range(rng, 0.03, 0.068) * p.s;
        dummy.position.set(
          p.x + Math.cos(ang) * rad,
          p.y + (c === 0 ? 0.22 : range(rng, 0.15, 0.22)) * p.s,
          p.z + Math.sin(ang) * rad
        );
        dummy.rotation.set(range(rng, -0.8, 0.8), rng() * Math.PI * 2, range(rng, -0.6, 0.6));
        const cs = p.s * range(rng, 0.8, 1.15);
        dummy.scale.set(cs, cs, cs);
        dummy.updateMatrix();
        oakCardInst.setMatrixAt(oIdx, dummy.matrix);
        const warmth = rng() < 0.25 ? 1.14 : 0.96; // occasional warm olive-gold canopy
        tint.setRGB(range(rng, 0.85, 1.05) * warmth, range(rng, 0.85, 1.1), range(rng, 0.72, 0.92));
        oakCardInst.setColorAt(oIdx, tint);
        oIdx++;
      }
    });
    oakTrunkInst.instanceMatrix.needsUpdate = true;
    oakCardInst.instanceMatrix.needsUpdate = true;
    if (oakCardInst.instanceColor) oakCardInst.instanceColor.needsUpdate = true;
    this.vegetationGroup.add(oakTrunkInst, oakCardInst);

    // Crossed Bush & Wildflower tufts
    const bushGeo = new THREE.PlaneGeometry(0.14, 0.11);
    bushGeo.translate(0, 0.045, 0);
    const bushInst = new THREE.InstancedMesh(bushGeo, this.materials.bushMat, bushSpots.length * 2);
    let bIdx = 0;
    for (const p of bushSpots) {
      for (let k = 0; k < 2; k++) {
        dummy.position.set(p.x, p.y - 0.01, p.z);
        dummy.rotation.set(0, k * Math.PI * 0.5 + rng() * 0.8, 0);
        dummy.scale.setScalar(p.s);
        dummy.updateMatrix();
        bushInst.setMatrixAt(bIdx++, dummy.matrix);
      }
    }
    bushInst.instanceMatrix.needsUpdate = true;
    this.vegetationGroup.add(bushInst);

    // Hanging Ivy Vines draping waterfall cliffs & stone retaining edges
    const vineSpots = [
      [0.64, 0.42, 0.12, 0.2], [1.14, 0.36, 0.14, -0.3], [0.74, -0.22, 0.42, 0.1],
      [-0.24, 0.22, 0.05, 0.1], [0.16, 0.16, 0.04, -0.2], [-0.46, 0.65, -0.68, 0.15],
      [0.32, 0.68, -0.62, -0.15], [-0.88, -0.05, 0.35, 0.2], [1.32, 0.36, -0.04, -0.3],
      [-0.14, -0.32, 0.36, 0.1], [0.18, -0.44, 0.46, -0.15],
    ];
    const vineGeo = new THREE.PlaneGeometry(0.16, 0.24);
    const vineInst = new THREE.InstancedMesh(vineGeo, this.materials.vineMat, vineSpots.length);
    vineSpots.forEach(([x, y, z, ry], idx) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.setScalar(range(rng, 0.85, 1.35));
      dummy.updateMatrix();
      vineInst.setMatrixAt(idx, dummy.matrix);
    });
    vineInst.instanceMatrix.needsUpdate = true;
    this.vegetationGroup.add(vineInst);
  }

  getLandmarks() {
    return this.architecture.landmarks;
  }

  update(elapsed) {
    this.water.update(elapsed);
    this.architecture.update(elapsed);
  }

  updateLighting(lightState) {
    this.terrain.updateLighting(lightState);
    this.water.updateLighting(lightState);
    if (this.atmosphereMat) {
      this.atmosphereMat.uniforms.uSunDir.value.copy(lightState.sunDir);
      this.atmosphereMat.uniforms.uSunColor.value.copy(lightState.sunColor);
      this.atmosphereMat.uniforms.uSunIntensity.value = lightState.sunIntensity;
    }
  }

  dispose() {
    this.terrain.dispose();
    this.architecture.dispose();
    this.water.dispose();
    this.vegetationGroup.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    if (this.atmosphereMat) this.atmosphereMat.dispose();
  }
}
