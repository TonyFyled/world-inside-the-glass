/**
 * ArchitectureGenerator — Procedural medieval mountain civilization:
 *  - Grand Mountain Cathedral / Citadel with twin Gothic spires & rose window
 *  - Illuminated Clock Tower with 4 Roman-numeral faces & animated brass hands
 *  - Gothic Watchtower Keep with crenellations & fluttering crimson pennant
 *  - Timber Watermill with continuously rotating spoked wooden wheel
 *  - Harbor Islet Shrine & Lantern Beacon
 *  - 22+ unique varied cottages, half-timber townhouses, manors & rear hamlet
 *  - 6 curved arched stone/timber bridges connecting terrain elevations
 *  - Stone harbor quay walls, wooden docks, stairs, 4 bobbing boats, chimney smoke
 */

import * as THREE from 'three';
import { WORLD_CONSTANTS, createRng, pick, range } from '../utils/random.js';
import { evalLakeNormalizedDist, evalTerrainY } from './TerrainGenerator.js';

function createGabledRoofGeo(w, d, h, overhang = 0.03) {
  const hw = w * 0.5 + overhang;
  const hd = d * 0.5 + overhang;
  const shape = new THREE.Shape();
  shape.moveTo(-hw, 0);
  shape.lineTo(hw, 0);
  shape.lineTo(0, h);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: hd * 2,
    bevelEnabled: true,
    bevelSize: 0.004,
    bevelThickness: 0.004,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -hd);
  geo.computeVertexNormals();
  return geo;
}

export class ArchitectureGenerator {
  constructor(materials) {
    this.materials = materials;
    this.group = new THREE.Group();
    this.group.name = 'MiniatureArchitecture';
    this.footprints = []; // { x, z, r } to exclude trees/bushes
    this.landmarks = [];  // Raycaster inspectable landmarks
    this.clockHands = [];
    this.waterWheel = null;
    this.bannerMesh = null;
    this.boats = [];
    this.smokeWisps = [];
    this.flickerMats = [];
    this.miniLights = [];
  }

  build() {
    const rng = createRng(3301);

    // Clone 3 subtle flickering emissive window mats for gentle candle life
    this.flickerMats = this.materials.windowMats.slice(0, 4).map((m) => {
      const c = m.clone();
      c.userData.baseIntensity = m.emissiveIntensity;
      return c;
    });

    // Major Hero Landmarks (always crisp & legible from default camera!)
    this._buildCathedralCitadel(rng);
    this._buildClockTower(rng);
    this._buildWatchtowerKeep(rng);
    this._buildWatermill(rng);
    this._buildHarborShrine(rng);

    // Surrounding Interconnected Villages (23 distinct medieval buildings!)
    this._buildVillageClusters(rng);

    // 6 Curved Bridges uniting every elevation
    this._buildAllBridges(rng);

    // Harbor Waterfront: quay walls, wooden docks, boats & warm lanterns
    this._buildHarborInfrastructure(rng);

    // Sparse warm interior bounce PointLights (pulled gently outward so walls receive soft wash!)
    const lightDefs = [
      { pos: [-0.08, 1.32, -0.38], color: 0xffa84e, intensity: 0.42, dist: 2.0 },
      { pos: [-0.52, 0.58, 0.30], color: 0xff9d42, intensity: 0.38, dist: 1.7 },
      { pos: [0.34, -0.78, 1.15], color: 0xffb259, intensity: 0.38, dist: 1.8 },
    ];
    for (const ld of lightDefs) {
      const pl = new THREE.PointLight(ld.color, ld.intensity, ld.dist, 2);
      pl.position.set(ld.pos[0], ld.pos[1], ld.pos[2]);
      pl.userData.baseIntensity = ld.intensity;
      this.group.add(pl);
      this.miniLights.push(pl);
    }

    return this.group;
  }

  _registerFootprint(x, z, r) {
    this.footprints.push({ x, z, r });
  }

  _registerLandmark(obj, title, desc, focusOffset = [0, 0.2, 2.2]) {
    obj.userData.landmark = {
      title,
      desc,
      focusOffset: new THREE.Vector3(...focusOffset),
    };
    obj.traverse((c) => {
      if (c.isMesh) c.userData.landmark = obj.userData.landmark;
    });
    this.landmarks.push(obj);
  }

  _groundCornerMinY(x, z, hw, hd, rotY = 0) {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const corners = [
      [-hw, -hd],
      [hw, -hd],
      [hw, hd],
      [-hw, hd],
    ];
    let minY = Infinity;
    let avgY = 0;
    for (const [lx, lz] of corners) {
      const wx = x + lx * c - lz * s;
      const wz = z + lx * s + lz * c;
      const ty = evalTerrainY(wx, wz);
      if (ty < minY) minY = ty;
      avgY += ty;
    }
    return { minY, avgY: avgY * 0.25 };
  }

  _addWindow(parent, x, y, z, rotY, w, h, rng, { arched = false, forceLit = false } = {}) {
    const winGroup = new THREE.Group();
    winGroup.position.set(x, y, z);
    winGroup.rotation.y = rotY;

    // Dark timber/stone frame recess
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.012, h + 0.012, 0.012),
      this.materials.darkTimberMat
    );
    winGroup.add(frame);

    const mat = forceLit
      ? pick(rng, this.flickerMats)
      : rng() < 0.84
        ? pick(rng, this.flickerMats)
        : this.materials.windowMats[4];

    const paneGeo = arched
      ? new THREE.CylinderGeometry(w * 0.5, w * 0.5, 0.01, 10, 1, false, 0, Math.PI)
      : new THREE.PlaneGeometry(w, h);
    const pane = new THREE.Mesh(paneGeo, mat);
    if (arched) {
      pane.rotation.z = Math.PI * 0.5;
      pane.rotation.y = Math.PI * 0.5;
      pane.position.set(0, h * 0.14, 0.006);
      const lower = new THREE.Mesh(new THREE.PlaneGeometry(w, h * 0.72), mat);
      lower.position.set(0, -h * 0.14, 0.0065);
      winGroup.add(lower);
    } else {
      pane.position.z = 0.007;
    }
    winGroup.add(pane);

    // Subtle wooden sill
    const sill = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.018, 0.008, 0.018),
      this.materials.darkTimberMat
    );
    sill.position.set(0, -h * 0.5 - 0.004, 0.006);
    winGroup.add(sill);

    // Center mullion cross on larger rectangular windows
    if (!arched && w >= 0.036) {
      const mV = new THREE.Mesh(new THREE.BoxGeometry(0.005, h, 0.016), this.materials.darkTimberMat);
      const mH = new THREE.Mesh(new THREE.BoxGeometry(w, 0.005, 0.016), this.materials.darkTimberMat);
      winGroup.add(mV, mH);
    }

    parent.add(winGroup);
  }

  _addLantern(parent, x, y, z) {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.006, 0.006, 0.032), this.materials.ironMat);
    arm.position.set(0, 0.015, 0.012);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.012, 4), this.materials.ironMat);
    cap.position.set(0, 0.006, 0.025);
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.018, 0.014), this.materials.lanternGlowMat);
    bulb.position.set(0, -0.006, 0.025);
    g.add(arm, cap, bulb);
    parent.add(g);
  }

  _addSmokeWisp(worldX, worldY, worldZ, rng) {
    const mat = new THREE.SpriteMaterial({
      map: this.materials.mistSpriteTex,
      color: 0xd0c6b8,
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    });
    const spr = new THREE.Sprite(mat);
    spr.position.set(worldX, worldY, worldZ);
    spr.scale.set(0.07, 0.07, 1);
    spr.renderOrder = 6;
    this.group.add(spr);
    this.smokeWisps.push({
      spr,
      ox: worldX,
      oy: worldY,
      oz: worldZ,
      phase: rng(),
      speed: range(rng, 0.16, 0.28),
    });
  }

  _buildCathedralCitadel(rng) {
    const cx = -0.08;
    const cz = -0.95;
    const baseY = 0.86;
    const g = new THREE.Group();
    g.name = 'GrandCathedralCitadel';
    g.position.set(cx, baseY, cz);

    // Massive tiered stone citadel foundation reaching well down into summit rock
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.56, 0.68), this.materials.darkStoneMat);
    plinth.position.y = -0.26;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    // Battlement terrace parapet wall wrapping forecourt
    const wallPositions = [
      [0, 0.05, 0.34, 0.84, 0.08, 0.035],
      [-0.41, 0.05, 0, 0.035, 0.08, 0.68],
      [0.41, 0.05, 0, 0.035, 0.08, 0.68],
    ];
    for (const [wx, wy, wz, ww, wh, wd] of wallPositions) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(ww, wh, wd), this.materials.stoneMat);
      w.position.set(wx, wy, wz);
      w.castShadow = true;
      w.receiveShadow = true;
      g.add(w);
    }
    // Front merlons along terrace rim
    for (let mx = -0.36; mx <= 0.36; mx += 0.09) {
      const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.04, 0.04), this.materials.stoneMat);
      merlon.position.set(mx, 0.11, 0.34);
      g.add(merlon);
    }

    // Main vaulted Gothic cathedral nave
    const nave = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.52), this.materials.stoneMat);
    nave.position.set(0, 0.20, -0.02);
    nave.castShadow = true;
    nave.receiveShadow = true;
    g.add(nave);

    const naveRoof = new THREE.Mesh(createGabledRoofGeo(0.32, 0.52, 0.22, 0.02), this.materials.roofSlateMat);
    naveRoof.position.set(0, 0.38, -0.02);
    naveRoof.castShadow = true;
    g.add(naveRoof);

    // Side aisles & flying buttresses
    for (const side of [-1, 1]) {
      const aisle = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.21, 0.42), this.materials.stoneMat);
      aisle.position.set(side * 0.21, 0.125, -0.04);
      aisle.castShadow = true;
      g.add(aisle);

      const aisleRoof = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, 0.43), this.materials.roofSlateMat);
      aisleRoof.position.set(side * 0.21, 0.24, -0.04);
      aisleRoof.rotation.z = side * -0.45;
      g.add(aisleRoof);

      for (let bz = -0.18; bz <= 0.14; bz += 0.105) {
        const buttress = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.28, 0.035), this.materials.darkStoneMat);
        buttress.position.set(side * 0.26, 0.16, bz);
        const flyer = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.025, 0.025), this.materials.stoneMat);
        flyer.position.set(side * 0.21, 0.28, bz);
        flyer.rotation.z = side * 0.52;
        g.add(buttress, flyer);
      }

      // Tall lancet windows along nave flanks
      for (let wz = -0.15; wz <= 0.11; wz += 0.11) {
        this._addWindow(g, side * 0.162, 0.28, wz, side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0.038, 0.11, rng, {
          arched: true,
          forceLit: true,
        });
      }
    }

    // Glowing Circular Rose Window facing front (+Z)
    const roseFrame = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.012, 8, 24), this.materials.darkStoneMat);
    roseFrame.position.set(0, 0.29, 0.245);
    const roseDisc = new THREE.Mesh(new THREE.CircleGeometry(0.064, 24), this.materials.roseWindowMat);
    roseDisc.position.set(0, 0.29, 0.247);
    g.add(roseFrame, roseDisc);

    // Grand Arched Portal Door
    const portal = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.12, 0.03), this.materials.darkTimberMat);
    portal.position.set(0, 0.09, 0.245);
    g.add(portal);
    this._addLantern(g, -0.065, 0.13, 0.255);
    this._addLantern(g, 0.065, 0.13, 0.255);

    // Twin Front Gothic Towers + tall needle spires
    for (const side of [-1, 1]) {
      const tx = side * 0.175;
      const tower = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.58, 0.13), this.materials.stoneMat);
      tower.position.set(tx, 0.30, 0.21);
      tower.castShadow = true;
      tower.receiveShadow = true;
      g.add(tower);

      const collar = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.03, 0.155), this.materials.darkStoneMat);
      collar.position.set(tx, 0.59, 0.21);
      g.add(collar);

      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.42, 8), this.materials.roofSlateMat);
      spire.position.set(tx, 0.81, 0.21);
      spire.castShadow = true;
      g.add(spire);

      const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.08, 6), this.materials.goldFinialMat);
      finial.position.set(tx, 1.05, 0.21);
      g.add(finial);

      this._addWindow(g, tx, 0.48, 0.278, 0, 0.034, 0.095, rng, { arched: true, forceLit: true });
      this._addWindow(g, tx, 0.32, 0.278, 0, 0.03, 0.07, rng, { arched: true, forceLit: true });
      // Side bell windows
      this._addWindow(g, tx + side * 0.068, 0.48, 0.21, side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, 0.034, 0.095, rng, {
        arched: true,
        forceLit: true,
      });
    }

    // Tall central crossing lantern spire reaching dramatic silhouette crest (~2.02 local y)
    const crossingBase = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.095, 0.22, 8), this.materials.stoneMat);
    crossingBase.position.set(0, 0.58, -0.06);
    crossingBase.castShadow = true;
    const crossingSpire = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.46, 8), this.materials.roofSlateMat);
    crossingSpire.position.set(0, 0.92, -0.06);
    crossingSpire.castShadow = true;
    const crossPost = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.006, 0.11, 6), this.materials.goldFinialMat);
    crossPost.position.set(0, 1.19, -0.06);
    const crossBar = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.008, 0.008), this.materials.goldFinialMat);
    crossBar.position.set(0, 1.21, -0.06);
    g.add(crossingBase, crossingSpire, crossPost, crossBar);

    // Adjacent Citadel Keep / Cloister Wing on West Back
    const keep = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.125, 0.40, 10), this.materials.darkStoneMat);
    keep.position.set(-0.29, 0.22, -0.18);
    keep.castShadow = true;
    const keepRoof = new THREE.Mesh(new THREE.ConeGeometry(0.125, 0.24, 10), this.materials.roofDarkRedMat);
    keepRoof.position.set(-0.29, 0.54, -0.18);
    g.add(keep, keepRoof);
    this._addWindow(g, -0.29, 0.30, -0.06, 0, 0.025, 0.065, rng, { arched: true, forceLit: true });

    this.group.add(g);
    this._registerFootprint(cx, cz, 0.62);
    this._registerLandmark(
      g,
      'Highspire Cathedral & Citadel',
      'The crowned Gothic heart of the mountain realm, lit by a stained-glass rose window and twin soaring spires.',
      [0.25, 0.65, 2.4]
    );
  }

  _buildClockTower(rng) {
    const tx = -0.56;
    const tz = 0.08;
    const baseY = evalTerrainY(tx, tz);
    const g = new THREE.Group();
    g.name = 'MedievalClockTower';
    g.position.set(tx, baseY, tz);

    // Heavy stone base plinth buried safely into cliff terrace
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.38, 0.28), this.materials.darkStoneMat);
    base.position.y = -0.16;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // Main square stone shaft
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.66, 0.22), this.materials.stoneMat);
    shaft.position.y = 0.36;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    // Corner quoins / narrow buttresses
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.68, 0.036), this.materials.darkStoneMat);
        pil.position.set(sx * 0.102, 0.35, sz * 0.102);
        g.add(pil);
      }
    }

    // Corbeled belfry gallery collar
    const corbel = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.055, 0.27), this.materials.darkStoneMat);
    corbel.position.y = 0.70;
    const belfry = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.19, 0.25), this.materials.stoneMat);
    belfry.position.y = 0.82;
    belfry.castShadow = true;
    g.add(corbel, belfry);

    // 4 Illuminated Clock Faces with animated brass hands!
    const faces = [
      { pos: [0, 0.56, 0.114], rotY: 0 },
      { pos: [0, 0.56, -0.114], rotY: Math.PI },
      { pos: [0.114, 0.56, 0], rotY: Math.PI * 0.5 },
      { pos: [-0.114, 0.56, 0], rotY: -Math.PI * 0.5 },
    ];
    for (const f of faces) {
      const fGroup = new THREE.Group();
      fGroup.position.set(...f.pos);
      fGroup.rotation.y = f.rotY;

      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.008, 8, 24), this.materials.brassMat);
      const face = new THREE.Mesh(new THREE.CircleGeometry(0.066, 24), this.materials.clockFaceMat);
      face.position.z = 0.002;
      fGroup.add(rim, face);

      const minHandPivot = new THREE.Group();
      minHandPivot.position.z = 0.008;
      const minHand = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.044, 0.003), this.materials.ironMat);
      minHand.position.y = 0.02;
      minHandPivot.add(minHand);

      const hrHandPivot = new THREE.Group();
      hrHandPivot.position.z = 0.007;
      const hrHand = new THREE.Mesh(new THREE.BoxGeometry(0.007, 0.030, 0.003), this.materials.ironMat);
      hrHand.position.y = 0.013;
      hrHandPivot.add(hrHand);

      fGroup.add(minHandPivot, hrHandPivot);
      g.add(fGroup);
      this.clockHands.push({ minHandPivot, hrHandPivot });
    }

    // Narrow warm belfry arched windows on all 4 sides
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      this._addWindow(g, Math.sin(a) * 0.128, 0.82, Math.cos(a) * 0.128, a, 0.048, 0.095, rng, {
        arched: true,
        forceLit: true,
      });
      this._addWindow(g, Math.sin(a) * 0.114, 0.30, Math.cos(a) * 0.114, a, 0.028, 0.068, rng, {
        arched: true,
        forceLit: true,
      });
    }

    // Steep pointed slate pyramid spire + gilded finial
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.185, 0.38, 4), this.materials.roofSlateMat);
    spire.position.y = 1.10;
    spire.rotation.y = Math.PI * 0.25;
    spire.castShadow = true;
    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.008, 0.11, 6), this.materials.goldFinialMat);
    finial.position.y = 1.34;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 10), this.materials.goldFinialMat);
    orb.position.y = 1.29;
    g.add(spire, finial, orb);

    // Door & warm street lanterns at plaza entrance
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.095, 0.02), this.materials.darkTimberMat);
    door.position.set(0, 0.07, 0.112);
    g.add(door);
    this._addLantern(g, 0.06, 0.11, 0.115);
    this._addLantern(g, -0.06, 0.11, 0.115);

    this.group.add(g);
    this._registerFootprint(tx, tz, 0.26);
    this._registerLandmark(
      g,
      'Plaza Clock Tower',
      'Overlooking the western terrace and central viaduct, its four glowing dials keep mountain time.',
      [0.35, 0.55, 2.0]
    );
  }

  _buildWatchtowerKeep(rng) {
    const kx = 1.44;
    const kz = -0.26;
    const baseY = evalTerrainY(kx, kz);
    const g = new THREE.Group();
    g.name = 'EastWatchtowerKeep';
    g.position.set(kx, baseY, kz);

    // Deep cliff bastion foundation
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.25, 0.44, 12), this.materials.darkStoneMat);
    plinth.position.y = -0.18;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.175, 0.52, 12), this.materials.stoneMat);
    drum.position.y = 0.28;
    drum.castShadow = true;
    drum.receiveShadow = true;
    g.add(drum);

    // Machicolated crenellation ring
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.188, 0.165, 0.08, 12), this.materials.darkStoneMat);
    crown.position.y = 0.56;
    g.add(crown);

    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.045, 0.036), this.materials.stoneMat);
      m.position.set(Math.sin(a) * 0.175, 0.62, Math.cos(a) * 0.175);
      m.rotation.y = a;
      g.add(m);
    }

    // Conical terracotta roof
    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.34, 12), this.materials.roofDarkRedMat);
    roof.position.y = 0.77;
    roof.castShadow = true;
    g.add(roof);

    // Flagpole & fluttering crimson medieval pennant
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.006, 0.22, 6), this.materials.ironMat);
    pole.position.y = 1.01;
    g.add(pole);

    const flagGeo = new THREE.PlaneGeometry(0.18, 0.065, 10, 2);
    flagGeo.translate(0.09, 0, 0);
    const flag = new THREE.Mesh(flagGeo, this.materials.bannerCrimsonMat);
    flag.position.set(0, 1.07, 0);
    g.add(flag);
    this.bannerMesh = flag;

    // Warm arrow-slit windows wrapping cylinder
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.2;
      const wy = i % 2 === 0 ? 0.36 : 0.22;
      this._addWindow(g, Math.sin(a) * 0.165, wy, Math.cos(a) * 0.165, a, 0.025, 0.068, rng, {
        arched: true,
        forceLit: i < 3,
      });
    }

    this.group.add(g);
    this._registerFootprint(kx, kz, 0.28);
    this._registerLandmark(
      g,
      'Eastern Watchtower Keep',
      'Guarding the high millpond weir above the roaring cascade, flying the crimson ridge banner.',
      [-0.4, 0.45, 2.0]
    );
  }

  _buildWatermill(rng) {
    const mx = 1.18;
    const mz = 0.62;
    const baseY = evalTerrainY(mx, mz);
    const g = new THREE.Group();
    g.name = 'CascadeWatermill';
    g.position.set(mx, baseY, mz);
    g.rotation.y = -0.35;

    const stoneBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.26), this.materials.darkStoneMat);
    stoneBase.position.y = -0.02;
    stoneBase.castShadow = true;
    stoneBase.receiveShadow = true;
    g.add(stoneBase);

    const loft = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.18, 0.28), this.materials.plasterWarmMat);
    loft.position.y = 0.24;
    loft.castShadow = true;
    g.add(loft);

    const roof = new THREE.Mesh(createGabledRoofGeo(0.30, 0.28, 0.18, 0.03), this.materials.roofTerracottaMat);
    roof.position.y = 0.33;
    roof.castShadow = true;
    g.add(roof);

    // Timber cross-beams
    for (const sx of [-0.152, 0.152]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.18, 0.016), this.materials.darkTimberMat);
      beam.position.set(sx, 0.24, 0.13);
      g.add(beam);
    }

    this._addWindow(g, 0.05, 0.25, 0.145, 0, 0.044, 0.052, rng, { forceLit: true });
    this._addWindow(g, -0.06, 0.25, 0.145, 0, 0.044, 0.052, rng, { forceLit: true });
    this._addLantern(g, 0, 0.13, 0.14);

    // Animated Spoked Timber Waterwheel facing the hero waterfall plunge!
    const wheel = new THREE.Group();
    wheel.position.set(-0.18, -0.04, 0.0);
    const rimA = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.012, 6, 18), this.materials.darkTimberMat);
    rimA.rotation.y = Math.PI * 0.5;
    rimA.position.x = -0.025;
    const rimB = rimA.clone();
    rimB.position.x = 0.025;
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), this.materials.darkTimberMat);
    axle.rotation.z = Math.PI * 0.5;
    wheel.add(rimA, rimB, axle);

    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.28, 0.012), this.materials.darkTimberMat);
      spoke.rotation.x = a;
      const paddle = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.028, 0.008), this.materials.timberMat);
      paddle.position.set(0, Math.sin(a) * 0.145, Math.cos(a) * 0.145);
      paddle.rotation.x = -a;
      wheel.add(spoke, paddle);
    }
    g.add(wheel);
    this.waterWheel = wheel;

    this.group.add(g);
    this._registerFootprint(mx, mz, 0.28);
    this._registerLandmark(
      g,
      'Cascade Watermill',
      'Powered by the plunge of the eastern waterfall, its timber wheel turns beside the harbor basin.',
      [-0.35, 0.22, 1.8]
    );
  }

  _buildHarborShrine(rng) {
    const sx = 0.34;
    const sz = 1.10;
    const baseY = WORLD_CONSTANTS.LAKE_Y + 0.08;
    const g = new THREE.Group();
    g.name = 'HarborIsletShrine';
    g.position.set(sx, baseY, sz);

    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.18, 8), this.materials.darkStoneMat);
    base.position.y = -0.02;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // Open octagonal lantern pavilion
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.01, 0.15, 6), this.materials.stoneMat);
      col.position.set(Math.sin(a) * 0.072, 0.14, Math.cos(a) * 0.072);
      g.add(col);
    }
    const beacon = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.075, 8), this.materials.lanternGlowMat);
    beacon.position.y = 0.12;
    g.add(beacon);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.14, 8), this.materials.roofSlateMat);
    roof.position.y = 0.28;
    roof.castShadow = true;
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 8), this.materials.goldFinialMat);
    finial.position.y = 0.36;
    g.add(roof, finial);

    this.group.add(g);
    this._registerFootprint(sx, sz, 0.18);
    this._registerLandmark(
      g,
      'Harbor Lantern Shrine',
      'An octagonal stone beacon guiding tiny wooden boats safely across the central lake.',
      [-0.1, 0.2, 1.8]
    );
  }

  _buildHouse(opts, rng) {
    const {
      x,
      z,
      w = 0.24,
      d = 0.20,
      h1 = 0.14,
      h2 = 0.13,
      roofH = 0.14,
      rotY = 0,
      twoStory = true,
      style = 'timber', // 'timber' | 'stone' | 'manor'
      roofMat,
      wallMat,
      hasChimney = true,
      hasSmoke = false,
      hasBalcony = false,
    } = opts;

    const { minY, avgY } = this._groundCornerMinY(x, z, w * 0.5, d * 0.5, rotY);
    const groundY = Math.max(WORLD_CONSTANTS.LAKE_Y + 0.06, avgY * 0.5 + minY * 0.5 + 0.03);
    const plinthH = Math.max(0.24, groundY - minY + 0.24);

    const g = new THREE.Group();
    g.position.set(x, groundY, z);
    g.rotation.y = rotY;

    // Grounded stone retaining foundation extending safely below lowest corner
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.02, plinthH, d + 0.02),
      this.materials.darkStoneMat
    );
    plinth.position.y = -plinthH * 0.5 + 0.015;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const lowerMat = style === 'stone' ? this.materials.stoneMat : style === 'manor' ? this.materials.stoneMat : this.materials.darkStoneMat;
    const body1 = new THREE.Mesh(new THREE.BoxGeometry(w, h1, d), style === 'timber' ? (rng() > 0.5 ? lowerMat : wallMat) : lowerMat);
    body1.position.y = h1 * 0.5;
    body1.castShadow = true;
    body1.receiveShadow = true;
    g.add(body1);

    let roofBaseY = h1;
    let rw = w;
    let rd = d;

    if (twoStory) {
      // Authentic medieval jettied upper story slightly overhanging ground floor
      rw = w + 0.024;
      rd = d + 0.024;
      const body2 = new THREE.Mesh(new THREE.BoxGeometry(rw, h2, rd), wallMat);
      body2.position.y = h1 + h2 * 0.5;
      body2.castShadow = true;
      body2.receiveShadow = true;
      g.add(body2);

      // Decorative dark oak half-timber framing beams on jettied story
      if (style !== 'stone') {
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.012, h2 + 0.008, 0.012), this.materials.darkTimberMat);
            post.position.set(sx * (rw * 0.5), h1 + h2 * 0.5, sz * (rd * 0.5));
            g.add(post);
          }
        }
        const beltF = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.012, 0.012, rd + 0.012), this.materials.darkTimberMat);
        beltF.position.y = h1 + 0.004;
        const beltT = new THREE.Mesh(new THREE.BoxGeometry(rw + 0.012, 0.012, rd + 0.012), this.materials.darkTimberMat);
        beltT.position.y = h1 + h2 - 0.004;
        g.add(beltF, beltT);
      }

      roofBaseY = h1 + h2;
    }

    // Steep gabled roof with eaves overhang
    const rMesh = new THREE.Mesh(createGabledRoofGeo(rw, rd, roofH, 0.028), roofMat);
    rMesh.position.y = roofBaseY;
    rMesh.castShadow = true;
    rMesh.receiveShadow = true;
    g.add(rMesh);

    // Roof ridge beam cap
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.014, rd + 0.06), this.materials.darkStoneMat);
    ridge.position.y = roofBaseY + roofH;
    g.add(ridge);

    // Optional stone chimney + curling smoke
    if (hasChimney) {
      const chH = roofH * 0.72 + 0.05;
      const cxOff = range(rng, -rw * 0.25, rw * 0.25);
      const czOff = range(rng, -rd * 0.22, rd * 0.22);
      const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.036, chH, 0.036), this.materials.darkStoneMat);
      chimney.position.set(cxOff, roofBaseY + chH * 0.5, czOff);
      chimney.castShadow = true;
      g.add(chimney);
      if (hasSmoke) {
        const wy = groundY + roofBaseY + chH + 0.03;
        const wx = x + cxOff * Math.cos(rotY) - czOff * Math.sin(rotY);
        const wz = z + cxOff * Math.sin(rotY) + czOff * Math.cos(rotY);
        this._addSmokeWisp(wx, wy, wz, rng);
        this._addSmokeWisp(wx + 0.02, wy + 0.08, wz, rng);
      }
    }

    // Optional charming wooden dormer window
    if (style === 'manor' || rng() < 0.35) {
      const dm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.055, 0.06), wallMat);
      dm.position.set(0, roofBaseY + roofH * 0.36, rd * 0.28);
      const dr = new THREE.Mesh(createGabledRoofGeo(0.06, 0.06, 0.04, 0.01), roofMat);
      dr.position.set(0, roofBaseY + roofH * 0.36 + 0.027, rd * 0.28);
      g.add(dm, dr);
    }

    // Front wooden door & warm flanking lantern
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.072, 0.014), this.materials.darkTimberMat);
    door.position.set(range(rng, -w * 0.18, w * 0.18), 0.036, d * 0.5 + 0.004);
    g.add(door);
    if (rng() < 0.72) {
      this._addLantern(g, door.position.x + 0.034, 0.062, d * 0.5 + 0.006);
    }

    // Optional tiny wooden balcony + terracotta flower box
    if (hasBalcony && twoStory) {
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.04), this.materials.darkTimberMat);
      bal.position.set(0, h1 + 0.01, rd * 0.5 + 0.018);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.026, 0.006), this.materials.darkTimberMat);
      rail.position.set(0, h1 + 0.028, rd * 0.5 + 0.036);
      g.add(bal, rail);
    }

    // Warm glowing windows on all four facades (for 360° orbit inspection!)
    const wyTop = twoStory ? h1 + h2 * 0.52 : h1 * 0.58;
    const fz = (twoStory ? rd : d) * 0.5 + 0.003;
    const fx = (twoStory ? rw : w) * 0.5 + 0.003;

    this._addWindow(g, -rw * 0.22, wyTop, fz, 0, 0.038, 0.046, rng, { arched: style === 'stone' });
    this._addWindow(g, rw * 0.22, wyTop, fz, 0, 0.038, 0.046, rng, { arched: style === 'stone' });
    this._addWindow(g, 0, wyTop, -fz, Math.PI, 0.042, 0.048, rng, { arched: style === 'stone' });
    this._addWindow(g, fx, wyTop, 0, Math.PI * 0.5, 0.038, 0.046, rng);
    this._addWindow(g, -fx, wyTop, 0, -Math.PI * 0.5, 0.038, 0.046, rng);

    if (twoStory && rng() < 0.78) {
      this._addWindow(g, -w * 0.24, h1 * 0.56, d * 0.5 + 0.003, 0, 0.032, 0.038, rng);
      this._addWindow(g, w * 0.24, h1 * 0.56, d * 0.5 + 0.003, 0, 0.032, 0.038, rng);
    }

    this.group.add(g);
    this._registerFootprint(x, z, Math.max(w, d) * 0.72 + 0.04);
  }

  _buildVillageClusters(rng) {
    const roofs = [this.materials.roofTerracottaMat, this.materials.roofDarkRedMat, this.materials.roofSlateMat];
    const walls = [this.materials.plasterWarmMat, this.materials.plasterCreamMat, this.materials.plasterOchreMat];

    // Carefully orchestrated placements across all 6 distinct districts & 360° back slope
    const layouts = [
      // Mid-West Village Terrace (beside Clock Tower)
      { x: -1.16, z: -0.02, w: 0.26, d: 0.21, h1: 0.14, h2: 0.14, roofH: 0.16, rotY: 0.25, style: 'timber', hasSmoke: true, hasBalcony: true },
      { x: -1.48, z: 0.06, w: 0.22, d: 0.19, h1: 0.12, h2: 0.12, roofH: 0.14, rotY: 0.55, style: 'timber' },
      { x: -1.04, z: 0.28, w: 0.23, d: 0.18, h1: 0.13, h2: 0.12, roofH: 0.14, rotY: -0.12, style: 'stone', hasBalcony: true },
      { x: -0.92, z: -0.28, w: 0.25, d: 0.20, h1: 0.15, h2: 0.13, roofH: 0.15, rotY: 0.42, style: 'manor', hasSmoke: true },
      { x: -1.42, z: -0.34, w: 0.21, d: 0.17, h1: 0.11, h2: 0.11, roofH: 0.13, rotY: 0.85, style: 'timber' },
      { x: -0.44, z: -0.32, w: 0.22, d: 0.18, h1: 0.13, h2: 0.11, roofH: 0.14, rotY: 0.18, style: 'stone' },

      // Lower West Waterfront Lane (framing left side of harbor lake)
      { x: -1.30, z: 0.78, w: 0.28, d: 0.21, h1: 0.14, h2: 0.14, roofH: 0.15, rotY: 0.62, style: 'timber', hasSmoke: true, hasBalcony: true },
      { x: -1.56, z: 0.54, w: 0.21, d: 0.18, h1: 0.12, h2: 0.11, roofH: 0.13, rotY: 0.92, style: 'stone' },
      { x: -1.06, z: 1.04, w: 0.25, d: 0.19, h1: 0.13, h2: 0.12, roofH: 0.14, rotY: 0.45, style: 'timber', hasBalcony: true },
      { x: -1.34, z: 1.24, w: 0.21, d: 0.17, h1: 0.12, h2: 0.10, roofH: 0.13, rotY: 0.72, style: 'timber', twoStory: false },
      { x: -0.84, z: 0.70, w: 0.22, d: 0.19, h1: 0.13, h2: 0.12, roofH: 0.14, rotY: 0.15, style: 'stone' },

      // Lower East Riverside & Mill Quarter (framing right side of harbor lake)
      { x: 1.38, z: 0.88, w: 0.26, d: 0.20, h1: 0.14, h2: 0.13, roofH: 0.15, rotY: -0.58, style: 'timber', hasSmoke: true },
      { x: 1.18, z: 1.18, w: 0.24, d: 0.19, h1: 0.13, h2: 0.12, roofH: 0.14, rotY: -0.78, style: 'stone', hasBalcony: true },
      { x: 1.56, z: 0.44, w: 0.21, d: 0.18, h1: 0.12, h2: 0.11, roofH: 0.13, rotY: -0.35, style: 'timber' },
      { x: 0.56, z: -0.22, w: 0.21, d: 0.17, h1: 0.13, h2: 0.11, roofH: 0.13, rotY: -0.22, style: 'stone' },

      // Mid-Upper Slopes flanking Citadel
      { x: 0.58, z: -0.86, w: 0.24, d: 0.19, h1: 0.13, h2: 0.12, roofH: 0.15, rotY: -0.38, style: 'manor', hasSmoke: true },
      { x: -0.72, z: -0.92, w: 0.23, d: 0.19, h1: 0.13, h2: 0.12, roofH: 0.15, rotY: 0.34, style: 'stone' },
      { x: 1.06, z: -0.82, w: 0.21, d: 0.17, h1: 0.12, h2: 0.11, roofH: 0.13, rotY: -0.62, style: 'timber' },

      // Rear North Hamlet (rewards 180° orbiting!)
      { x: -0.58, z: -1.58, w: 0.25, d: 0.20, h1: 0.14, h2: 0.12, roofH: 0.15, rotY: Math.PI - 0.18, style: 'timber', hasSmoke: true },
      { x: -0.94, z: -1.52, w: 0.21, d: 0.17, h1: 0.12, h2: 0.10, roofH: 0.13, rotY: Math.PI - 0.52, style: 'stone' },
      { x: 0.58, z: -1.58, w: 0.25, d: 0.20, h1: 0.13, h2: 0.13, roofH: 0.15, rotY: Math.PI + 0.24, style: 'manor', hasBalcony: true },
      { x: 0.92, z: -1.46, w: 0.20, d: 0.17, h1: 0.12, h2: 0.11, roofH: 0.13, rotY: Math.PI + 0.55, style: 'timber' },
    ];

    layouts.forEach((cfg, idx) => {
      // Double-check building isn't accidentally underwater or outside sphere
      if (evalLakeNormalizedDist(cfg.x, cfg.z) < 0.94) return;
      const roofMat = cfg.style === 'manor' ? this.materials.roofSlateMat : roofs[idx % roofs.length];
      const wallMat = walls[(idx + 1) % walls.length];
      this._buildHouse({ ...cfg, roofMat, wallMat }, rng);
    });
  }

  _buildArchedStoneBridge(start, end, { archLift = 0.14, width = 0.15, deckH = 0.04, pierDrop = 0.42, name = 'Bridge' } = {}) {
    const g = new THREE.Group();
    g.name = name;

    const span = start.distanceTo(end);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dir = end.clone().sub(start);
    const yaw = Math.atan2(dir.x, dir.z);

    g.position.copy(mid);
    g.rotation.y = yaw;

    const hw = width * 0.5;
    const halfSpan = span * 0.5;
    const slopeY = end.y - start.y;

    // Smooth curved stone arch body extruded along bridge width (ZERO stair-stepped boxes!)
    const shape = new THREE.Shape();
    const archH = Math.max(0.14, archLift * 1.15);
    const startBaseY = -slopeY * 0.5 - pierDrop * 0.65;
    const endBaseY = slopeY * 0.5 - pierDrop * 0.65;
    const steps = 24;

    shape.moveTo(-halfSpan - 0.06, startBaseY);
    shape.lineTo(-halfSpan - 0.06, -slopeY * 0.5 + 0.02);
    // Top gently humped roadway deck curve
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const lx = (t - 0.5) * span;
      const ly = (t - 0.5) * slopeY + Math.sin(t * Math.PI) * (archLift * 0.40) + deckH * 0.5;
      shape.lineTo(lx, ly);
    }
    shape.lineTo(halfSpan + 0.06, slopeY * 0.5 + 0.02);
    shape.lineTo(halfSpan + 0.06, endBaseY);
    shape.lineTo(halfSpan * 0.72, endBaseY);
    // Smooth elliptical curved stone arch soffit cutout underneath
    for (let i = steps; i >= 0; i--) {
      const t = i / steps;
      const lx = (t - 0.5) * (span * 0.74);
      const archCurve = Math.sin(t * Math.PI);
      const ly = (t - 0.5) * slopeY * 0.74 - archH * 0.85 + archCurve * (archH * 0.92);
      shape.lineTo(lx, ly);
    }
    shape.lineTo(-halfSpan * 0.72, startBaseY);
    shape.closePath();

    const archGeo = new THREE.ExtrudeGeometry(shape, {
      depth: width,
      bevelEnabled: true,
      bevelSize: 0.005,
      bevelThickness: 0.005,
      bevelSegments: 2,
    });
    // ExtrudeGeometry extrudes in +Z; rotate so span runs along local Z, width along local X
    archGeo.translate(0, 0, -hw);
    archGeo.rotateY(-Math.PI * 0.5);
    archGeo.computeVertexNormals();

    const archMesh = new THREE.Mesh(archGeo, this.materials.stoneMat);
    archMesh.castShadow = true;
    archMesh.receiveShadow = true;
    g.add(archMesh);

    // Smooth curved stone parapet walls along both sides of the bridge deck
    for (const side of [-1, 1]) {
      const pShape = new THREE.Shape();
      pShape.moveTo(-halfSpan, -slopeY * 0.5);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const lx = (t - 0.5) * span;
        const ly = (t - 0.5) * slopeY + Math.sin(t * Math.PI) * (archLift * 0.40) + deckH * 0.5;
        pShape.lineTo(lx, ly);
      }
      for (let i = steps; i >= 0; i--) {
        const t = i / steps;
        const lx = (t - 0.5) * span;
        const ly = (t - 0.5) * slopeY + Math.sin(t * Math.PI) * (archLift * 0.40) + deckH * 0.5 + 0.042;
        pShape.lineTo(lx, ly);
      }
      pShape.closePath();
      const railGeo = new THREE.ExtrudeGeometry(pShape, { depth: 0.018, bevelEnabled: false });
      railGeo.translate(0, 0, -0.009);
      railGeo.rotateY(-Math.PI * 0.5);
      const rail = new THREE.Mesh(railGeo, this.materials.darkStoneMat);
      rail.position.x = side * (hw - 0.009);
      rail.castShadow = true;
      g.add(rail);
    }

    // Tiny glowing bridge lanterns at the arched center crown
    for (const side of [-1, 1]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.007, 0.068, 6), this.materials.ironMat);
      post.position.set(side * (hw - 0.01), archLift * 0.40 + 0.088, 0);
      const glow = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), this.materials.lanternGlowMat);
      glow.position.set(side * (hw - 0.01), archLift * 0.40 + 0.124, 0);
      g.add(post, glow);
    }

    this.group.add(g);
    return g;
  }

  _buildWoodenBridge(start, end, { width = 0.12, name = 'WoodenBridge' } = {}) {
    const g = new THREE.Group();
    g.name = name;
    const span = start.distanceTo(end);
    const mid = start.clone().add(end).multiplyScalar(0.5);
    const dir = end.clone().sub(start);
    g.position.copy(mid);
    g.rotation.y = Math.atan2(dir.x, dir.z);

    // Continuous heavy timber stringer beams underneath (no gapped floating slats!)
    for (const side of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.022, span + 0.04), this.materials.darkTimberMat);
      beam.position.set(side * (width * 0.40), -0.01, 0);
      beam.rotation.x = -Math.atan2(end.y - start.y, span);
      g.add(beam);
    }

    const planks = Math.max(12, Math.floor(span / 0.032));
    for (let i = 0; i <= planks; i++) {
      const t = i / planks;
      const zL = (t - 0.5) * span;
      const yL = (t - 0.5) * (end.y - start.y) + Math.sin(t * Math.PI) * 0.024;
      const p = new THREE.Mesh(new THREE.BoxGeometry(width, 0.016, 0.034), this.materials.timberMat);
      p.position.set(0, yL, zL);
      p.castShadow = true;
      p.receiveShadow = true;
      g.add(p);

      if (i % 4 === 0) {
        for (const side of [-1, 1]) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.062, 0.012), this.materials.darkTimberMat);
          post.position.set(side * (width * 0.5 - 0.008), yL + 0.031, zL);
          g.add(post);
        }
      }
    }
    // Support pilings seated snugly down into the dark lakebed
    for (const s of [-0.36, 0, 0.36]) {
      for (const side of [-1, 1]) {
        const piling = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.012, 0.46, 6), this.materials.darkTimberMat);
        piling.position.set(side * (width * 0.42), -0.23, s * span);
        g.add(piling);
      }
    }
    this.group.add(g);
    return g;
  }

  _buildAllBridges() {
    // 1. Grand Arched Stone Viaduct sweeping right across the central ravine
    const b1 = this._buildArchedStoneBridge(
      new THREE.Vector3(-0.34, evalTerrainY(-0.34, 0.08) + 0.02, 0.08),
      new THREE.Vector3(0.68, evalTerrainY(0.68, -0.02) + 0.04, -0.02),
      { archLift: 0.22, width: 0.16, pierDrop: 0.55, name: 'GrandViaductBridge' }
    );
    this._registerLandmark(
      b1,
      'Grand Stone Viaduct',
      'Sweeping arched stone span linking the Clock Tower plaza with the high eastern waterfall cliffs.',
      [0.0, 0.2, 2.0]
    );

    // 2. Upper Citadel Flying Arch Bridge
    this._buildArchedStoneBridge(
      new THREE.Vector3(-0.96, evalTerrainY(-0.96, -0.58) + 0.06, -0.58),
      new THREE.Vector3(-0.46, 0.84, -0.82),
      { archLift: 0.14, width: 0.13, pierDrop: 0.48, name: 'CitadelArchBridge' }
    );

    // 3. Lower Central Waterfall Arch Bridge (crossing in front of lower cascade!)
    this._buildArchedStoneBridge(
      new THREE.Vector3(-0.38, -0.86, 0.84),
      new THREE.Vector3(0.46, -0.86, 0.82),
      { archLift: 0.15, width: 0.14, pierDrop: 0.52, name: 'WaterfallArchBridge' }
    );

    // 4. East Waterfall Mill Crossing Bridge
    this._buildArchedStoneBridge(
      new THREE.Vector3(0.54, -0.88, 0.86),
      new THREE.Vector3(1.12, -0.80, 0.78),
      { archLift: 0.12, width: 0.13, pierDrop: 0.46, name: 'MillStreamBridge' }
    );

    // 5. Timber Harbor Pier Footbridge to Islet Shrine
    this._buildWoodenBridge(
      new THREE.Vector3(-0.62, WORLD_CONSTANTS.LAKE_Y + 0.08, 1.24),
      new THREE.Vector3(0.24, WORLD_CONSTANTS.LAKE_Y + 0.10, 1.12),
      { width: 0.11, name: 'HarborWoodenBridge' }
    );

    // 6. Rear North Gorge Viaduct Bridge
    this._buildArchedStoneBridge(
      new THREE.Vector3(-0.46, evalTerrainY(-0.46, -1.58) + 0.02, -1.58),
      new THREE.Vector3(0.46, evalTerrainY(0.46, -1.60) + 0.02, -1.60),
      { archLift: 0.16, width: 0.14, pierDrop: 0.48, name: 'NorthGorgeBridge' }
    );
  }

  _buildHarborInfrastructure(rng) {
    // Timber harbor docks jutting into the lake
    const dockA = this._buildWoodenBridge(
      new THREE.Vector3(-0.96, WORLD_CONSTANTS.LAKE_Y + 0.06, 1.32),
      new THREE.Vector3(-0.56, WORLD_CONSTANTS.LAKE_Y + 0.06, 1.38),
      { width: 0.16, name: 'WestHarborDock' }
    );
    this._addLantern(dockA, 0.06, 0.08, 0.16);

    this._buildWoodenBridge(
      new THREE.Vector3(0.96, WORLD_CONSTANTS.LAKE_Y + 0.06, 1.30),
      new THREE.Vector3(0.58, WORLD_CONSTANTS.LAKE_Y + 0.06, 1.34),
      { width: 0.14, name: 'EastHarborDock' }
    );

    // 4 Sculpted wooden rowboats with tapered hulls, benches & iron bow-lantern posts
    const boatSpots = [
      { x: -0.32, z: 1.56, rot: 0.45, hasLantern: true },
      { x: 0.28, z: 1.62, rot: -0.35, hasLantern: true },
      { x: -0.66, z: 1.54, rot: 0.18, hasLantern: false },
      { x: 0.62, z: 1.46, rot: -0.82, hasLantern: false },
    ];
    for (const bs of boatSpots) {
      const b = new THREE.Group();
      // Tapered pointed boat silhouette extruded horizontally
      const hullShape = new THREE.Shape();
      hullShape.moveTo(-0.095, 0);
      hullShape.quadraticCurveTo(-0.04, 0.042, 0.03, 0.038);
      hullShape.quadraticCurveTo(0.075, 0.032, 0.098, 0);
      hullShape.quadraticCurveTo(0.075, -0.032, 0.03, -0.038);
      hullShape.quadraticCurveTo(-0.04, -0.042, -0.095, 0);
      const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 0.034, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.006, bevelSegments: 1 });
      hullGeo.rotateX(Math.PI * 0.5);
      hullGeo.translate(0, 0.022, 0);
      const hull = new THREE.Mesh(hullGeo, this.materials.darkTimberMat);
      hull.castShadow = true;
      b.add(hull);

      // Dark inner boat floor + two cross benches (thwarts)
      const floor = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.01, 0.042), this.materials.timberMat);
      floor.position.y = 0.024;
      const benchA = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.01, 0.062), this.materials.timberMat);
      benchA.position.set(-0.022, 0.032, 0);
      const benchB = benchA.clone();
      benchB.position.x = 0.028;
      b.add(floor, benchA, benchB);

      if (bs.hasLantern) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.044, 6), this.materials.ironMat);
        post.position.set(0.078, 0.046, 0);
        const l = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.012), this.materials.lanternGlowMat);
        l.position.set(0.078, 0.068, 0);
        b.add(post, l);
      }
      b.position.set(bs.x, WORLD_CONSTANTS.LAKE_Y + 0.004, bs.z);
      b.rotation.y = bs.rot;
      this.group.add(b);
      this.boats.push({ mesh: b, baseY: b.position.y, baseRot: bs.rot, phase: rng() * Math.PI * 2 });
    }
  }

  update(elapsed) {
    // Rotate medieval waterwheel continuously
    if (this.waterWheel) {
      this.waterWheel.rotation.x = elapsed * 1.15;
    }

    // Advance clock tower brass hands slowly (around late-afternoon 4:25)
    for (const h of this.clockHands) {
      h.minHandPivot.rotation.z = -(Math.PI * 0.82 + elapsed * 0.03);
      h.hrHandPivot.rotation.z = -(Math.PI * 0.72 + elapsed * 0.0025);
    }

    // Gentle fluttering vertex wave on crimson watchtower pennant
    if (this.bannerMesh) {
      const pos = this.bannerMesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const wave = Math.sin(x * 28.0 - elapsed * 5.2) * (x * 0.14);
        pos.setZ(i, wave);
      }
      pos.needsUpdate = true;
    }

    // Gently bob wooden rowboats on lake waves
    for (const b of this.boats) {
      b.mesh.position.y = b.baseY + Math.sin(elapsed * 1.35 + b.phase) * 0.008;
      b.mesh.rotation.z = Math.sin(elapsed * 1.1 + b.phase) * 0.045;
      b.mesh.rotation.x = Math.cos(elapsed * 0.9 + b.phase) * 0.035;
    }

    // Subtle warm window candle flickering (organic, calm)
    this.flickerMats.forEach((m, i) => {
      const base = m.userData.baseIntensity;
      m.emissiveIntensity = base * (0.92 + 0.09 * Math.sin(elapsed * (1.8 + i * 0.5) + i * 2.1));
    });

    // Slowly rising curling chimney smoke wisps
    for (const s of this.smokeWisps) {
      const t = (elapsed * s.speed + s.phase) % 1.0;
      s.spr.position.set(
        s.ox + Math.sin(t * 4.5 + s.phase * 6.0) * 0.04 + t * 0.06,
        s.oy + t * 0.28,
        s.oz + Math.cos(t * 3.8 + s.phase) * 0.025
      );
      const sc = 0.045 + t * 0.11;
      s.spr.scale.set(sc, sc, 1);
      s.spr.material.opacity = Math.sin(t * Math.PI) * 0.16;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.flickerMats.forEach((m) => m.dispose());
    this.smokeWisps.forEach((s) => s.spr.material.dispose());
  }
}
