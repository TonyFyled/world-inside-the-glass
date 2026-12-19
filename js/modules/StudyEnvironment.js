/**
 * StudyEnvironment — Realistic antique scholar's study surrounding the orb:
 *  - Handcrafted turned circular walnut pedestal with shallow cradling groove & velvet ring
 *  - Wide beveled antique walnut desk with apron & brass drawer pulls
 *  - Articulated dark-brass desk lamp on the left with glowing bulb & independent SpotLight
 *  - Right-side props: stacked leather books, open sketch notebook, coffee cup & saucer
 *    with gentle steam, faceted glass ink bottle & feather quill, scattered parchment maps,
 *    antique brass magnifying glass, left-side brass compass & candle holder
 *  - 360° wood-paneled room, tall arched mullioned sunlit windows with dynamic sky dome
 *    and velvet curtains, floor-to-ceiling bookshelves with 400+ instanced antique books
 *  - Drifting animated study dust particles
 *  - Procedural PMREM study environment map builder
 */

import * as THREE from 'three';
import { WORLD_CONSTANTS, createRng, pick, range } from '../utils/random.js';

export class StudyEnvironment {
  constructor(materials, shaderLib) {
    this.materials = materials;
    this.shaderLib = shaderLib;
    this.group = new THREE.Group();
    this.group.name = 'AntiqueStudyEnvironment';

    this.lampSpot = null;
    this.lampFill = null;
    this.lampBulbMat = null;
    this.lampShadeInnerMat = null;
    this.lampHeadWorldPos = new THREE.Vector3(-3.35, 4.05, 0.05);

    this.dustPoints = null;
    this.dustMat = null;
    this.skyMat = null;
    this.steamWisps = [];
    this.deskObjects = [];
  }

  build() {
    this._buildPedestal();
    this._buildDesk();
    this._buildDeskLamp();
    this._buildDeskAccessories();
    this._buildRoomArchitecture();
    this._buildBookshelves();
    this._buildDustParticles();
    return this.group;
  }

  _buildPedestal() {
    const ped = new THREE.Group();
    ped.name = 'WoodenPedestal';

    // Exact LatheGeometry profile wound BOTTOM -> OUTER -> TOP -> INNER CAVITY for outward normals!
    const pts = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(2.64, 0.0),
      new THREE.Vector2(2.68, 0.06),
      new THREE.Vector2(2.58, 0.14),
      new THREE.Vector2(2.38, 0.22),
      new THREE.Vector2(2.06, 0.26),
      new THREE.Vector2(1.94, 0.34), // concentric stepped bead
      new THREE.Vector2(1.76, 0.40),
      new THREE.Vector2(1.56, 0.48), // turned concave waist
      new THREE.Vector2(1.64, 0.61),
      new THREE.Vector2(1.74, 0.71),
      new THREE.Vector2(1.68, 0.79),
      new THREE.Vector2(1.60, 0.80),
      new THREE.Vector2(1.48, 0.72), // exact glass groove contact rim
      new THREE.Vector2(1.42, 0.65),
      new THREE.Vector2(1.22, 0.42),
      new THREE.Vector2(0.95, 0.24),
      new THREE.Vector2(0.0, 0.22),
    ];
    const geo = new THREE.LatheGeometry(pts, 96);
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.materials.pedestalWoodMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    ped.add(mesh);

    // Decorative fine brass inlay rings accentuating concentric wood craftsmanship
    const inlayA = new THREE.Mesh(new THREE.TorusGeometry(1.745, 0.015, 12, 96), this.materials.brassMat);
    inlayA.rotation.x = Math.PI * 0.5;
    inlayA.position.y = 0.71;
    const inlayB = new THREE.Mesh(new THREE.TorusGeometry(2.39, 0.018, 12, 96), this.materials.brassMat);
    inlayB.rotation.x = Math.PI * 0.5;
    inlayB.position.y = 0.22;
    ped.add(inlayA, inlayB);

    // Soft dark velvet cushion ring cradling the glass sphere
    const cushion = new THREE.Mesh(
      new THREE.TorusGeometry(WORLD_CONSTANTS.PEDESTAL_GROOVE_R, 0.042, 14, 96),
      this.materials.velvetPadMat
    );
    cushion.rotation.x = Math.PI * 0.5;
    cushion.position.y = WORLD_CONSTANTS.PEDESTAL_GROOVE_Y;
    ped.add(cushion);

    // Subtle engraved brass plaque mounted flush on front stepped pedestal skirt
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.025), this.materials.brassMat);
    plaque.position.set(0, 0.145, 2.55);
    plaque.rotation.x = -0.58;
    ped.add(plaque);

    this.group.add(ped);
    this.deskObjects.push(ped);
  }

  _buildDesk() {
    const desk = new THREE.Group();
    desk.name = 'AntiqueWalnutDesk';

    // Thick walnut desktop slab whose top surface sits strictly at y = 0.0
    const slab = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.44, 12.6), this.materials.deskWoodMat);
    slab.position.set(0, -0.22, -0.4);
    slab.receiveShadow = true;
    slab.castShadow = true;
    desk.add(slab);

    // Bullnose / beveled perimeter molding trim along front & sides
    const frontTrim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 22.0, 16), this.materials.deskWoodMat);
    frontTrim.rotation.z = Math.PI * 0.5;
    frontTrim.position.set(0, -0.22, 5.9);
    frontTrim.receiveShadow = true;
    desk.add(frontTrim);

    // Recessed under-apron with antique drawer faces & brass bail pulls
    const apron = new THREE.Mesh(new THREE.BoxGeometry(20.6, 1.35, 11.4), this.materials.wallWoodMat);
    apron.position.set(0, -1.10, -0.5);
    desk.add(apron);

    for (const dx of [-5.8, 0, 5.8]) {
      const pull = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.035, 8, 20), this.materials.brassMat);
      pull.position.set(dx, -1.05, 5.25);
      desk.add(pull);
    }

    // Heavy carved legs down to floorboards at y = -6.8
    const legGeo = new THREE.BoxGeometry(0.85, 5.1, 0.85);
    for (const lx of [-9.4, 9.4]) {
      for (const lz of [-5.4, 4.4]) {
        const leg = new THREE.Mesh(legGeo, this.materials.wallWoodMat);
        leg.position.set(lx, -4.25, lz);
        desk.add(leg);
      }
    }

    this.group.add(desk);
  }

  _buildDeskLamp() {
    const lamp = new THREE.Group();
    lamp.name = 'AntiqueDeskLamp';
    lamp.position.set(-5.75, 0.0, -0.35);
    lamp.rotation.y = 0.18;

    // Stepped turned dark-brass base
    const basePts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(1.05, 0),
      new THREE.Vector2(1.05, 0.14),
      new THREE.Vector2(0.88, 0.24),
      new THREE.Vector2(0.62, 0.36),
      new THREE.Vector2(0.22, 0.56),
      new THREE.Vector2(0.18, 0.82),
      new THREE.Vector2(0, 0.82),
    ];
    const baseMesh = new THREE.Mesh(new THREE.LatheGeometry(basePts, 48), this.materials.darkBrassMat);
    baseMesh.castShadow = true;
    baseMesh.receiveShadow = true;
    lamp.add(baseMesh);

    const brassCollar = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.03, 10, 48), this.materials.brassMat);
    brassCollar.rotation.x = Math.PI * 0.5;
    brassCollar.position.y = 0.18;
    lamp.add(brassCollar);

    // Lower pivot knuckle + twin articulated arms angled gracefully upward & right
    const lowerJoint = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 16), this.materials.brassMat);
    lowerJoint.rotation.x = Math.PI * 0.5;
    lowerJoint.position.set(0, 0.86, 0);
    lamp.add(lowerJoint);

    const arm1Group = new THREE.Group();
    arm1Group.position.set(0, 0.86, 0);
    arm1Group.rotation.z = -0.26;
    for (const side of [-0.09, 0.09]) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 2.75, 12), this.materials.darkBrassMat);
      rod.position.set(0, 1.38, side);
      rod.castShadow = true;
      arm1Group.add(rod);
    }
    lamp.add(arm1Group);

    // Elbow joint at top of arm 1
    const elbowPos = new THREE.Vector3(Math.sin(0.26) * 2.75, 0.86 + Math.cos(0.26) * 2.75, 0);
    const elbow = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.30, 16), this.materials.brassMat);
    elbow.rotation.x = Math.PI * 0.5;
    elbow.position.copy(elbowPos);
    lamp.add(elbow);

    // Upper articulated arm sweeping right toward the sphere
    const arm2Group = new THREE.Group();
    arm2Group.position.copy(elbowPos);
    arm2Group.rotation.z = -1.14;
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.95, 12), this.materials.darkBrassMat);
    arm2.position.set(0, 0.97, 0);
    arm2.castShadow = true;
    arm2Group.add(arm2);
    lamp.add(arm2Group);

    // Vintage dome shade angled straight toward the glass sphere (BOTTOM -> TOP winding!)
    const shadeAnchor = new THREE.Vector3(
      elbowPos.x + Math.sin(1.14) * 1.95,
      elbowPos.y + Math.cos(1.14) * 1.95,
      0
    );
    const head = new THREE.Group();
    head.position.copy(shadeAnchor);
    head.rotation.z = 0.72; // tilt open mouth cleanly toward sphere & desk

    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.42, 24), this.materials.brassMat);
    cap.position.y = 0.25;
    cap.castShadow = true;
    head.add(cap);

    const shadePts = [
      new THREE.Vector2(1.06, -0.68),
      new THREE.Vector2(1.02, -0.60),
      new THREE.Vector2(0.86, -0.28),
      new THREE.Vector2(0.56, -0.04),
      new THREE.Vector2(0.26, 0.08),
    ];
    const outerShade = new THREE.Mesh(new THREE.LatheGeometry(shadePts, 48), this.materials.darkBrassMat);
    outerShade.castShadow = true;
    outerShade.receiveShadow = true;
    head.add(outerShade);

    const rimBead = new THREE.Mesh(new THREE.TorusGeometry(1.055, 0.032, 10, 48), this.materials.brassMat);
    rimBead.rotation.x = Math.PI * 0.5;
    rimBead.position.y = -0.675;
    head.add(rimBead);

    this.lampShadeInnerMat = new THREE.MeshStandardMaterial({
      color: 0xf4dca8,
      emissive: new THREE.Color(0xffa94b),
      emissiveIntensity: 1.65,
      roughness: 0.45,
      side: THREE.BackSide,
    });
    const innerShade = new THREE.Mesh(new THREE.LatheGeometry(shadePts, 36), this.lampShadeInnerMat);
    innerShade.scale.setScalar(0.98);
    head.add(innerShade);

    // Glowing vintage incandescent bulb tucked softly inside dome
    this.lampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff5d8,
      emissive: new THREE.Color(0xffba63),
      emissiveIntensity: 3.4,
      roughness: 0.15,
    });
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 16), this.lampBulbMat);
    bulb.position.y = -0.34;
    head.add(bulb);

    lamp.add(head);
    this.group.add(lamp);

    // Compute exact world position of bulb for shader specular glints
    lamp.updateMatrixWorld(true);
    bulb.getWorldPosition(this.lampHeadWorldPos);

    // Independent warm SpotLight illuminating the desk & left arc of glass sphere
    this.lampSpot = new THREE.SpotLight(0xffb562, 58, 20, Math.PI * 0.34, 0.58, 1.45);
    this.lampSpot.position.copy(this.lampHeadWorldPos);
    this.lampSpot.target.position.set(-0.35, 1.9, 0.25);
    this.lampSpot.castShadow = true;
    this.lampSpot.shadow.mapSize.set(1024, 1024);
    this.lampSpot.shadow.bias = -0.0004;
    this.lampSpot.shadow.radius = 4;
    this.group.add(this.lampSpot, this.lampSpot.target);

    // Cozy close fill PointLight under the brass lampshade
    this.lampFill = new THREE.PointLight(0xffad54, 8.5, 9, 2);
    this.lampFill.position.copy(this.lampHeadWorldPos).add(new THREE.Vector3(0.35, -0.35, 0.15));
    this.group.add(this.lampFill);
  }

  _buildAntiqueBook(w, h, d, coverHex, spineAccentHex = 0xc59a4a) {
    const book = new THREE.Group();
    const coverMat = new THREE.MeshStandardMaterial({ color: coverHex, roughness: 0.72, metalness: 0.05 });
    const pageMat = new THREE.MeshStandardMaterial({ color: 0xe3d5b8, roughness: 0.92 });
    const accentMat = new THREE.MeshStandardMaterial({ color: spineAccentHex, roughness: 0.32, metalness: 0.85 });

    // Top & bottom beveled boards overhanging page block slightly
    const botCover = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), coverMat);
    botCover.position.y = 0.0225;
    botCover.castShadow = true;
    botCover.receiveShadow = true;
    const topCover = new THREE.Mesh(new THREE.BoxGeometry(w, 0.045, d), coverMat);
    topCover.position.y = h - 0.0225;
    topCover.castShadow = true;
    topCover.receiveShadow = true;
    const pages = new THREE.Mesh(new THREE.BoxGeometry(w - 0.10, h - 0.09, d - 0.08), pageMat);
    pages.position.set(0.03, h * 0.5, 0);
    pages.castShadow = true;
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.07, h, d), coverMat);
    spine.position.set(-w * 0.5 + 0.035, h * 0.5, 0);
    spine.castShadow = true;
    book.add(botCover, topCover, pages, spine);

    // Raised gilded spine ribs facing viewer (+Z/+X variations)
    for (const rz of [-d * 0.34, -d * 0.11, d * 0.11, d * 0.34]) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.085, h + 0.008, 0.035), accentMat);
      rib.position.set(-w * 0.5 + 0.035, h * 0.5, rz);
      book.add(rib);
    }
    return book;
  }

  _buildDeskAccessories() {
    // 1. Stack of 4 Antique Leather-Bound Books on the Right
    const bookSpecs = [
      { w: 2.35, h: 0.38, d: 1.72, col: 0x4b1d1c, rot: 0.18 },
      { w: 2.12, h: 0.32, d: 1.56, col: 0x1e3529, rot: -0.09 },
      { w: 1.96, h: 0.35, d: 1.48, col: 0x2f2018, rot: 0.24 },
      { w: 1.75, h: 0.26, d: 1.32, col: 0x1e283b, rot: 0.06 },
    ];
    let stackY = 0;
    const stackGroup = new THREE.Group();
    stackGroup.position.set(4.55, 0, -1.22);
    for (const bs of bookSpecs) {
      const b = this._buildAntiqueBook(bs.w, bs.h, bs.d, bs.col);
      b.position.y = stackY;
      b.rotation.y = bs.rot;
      stackGroup.add(b);
      stackY += bs.h;
    }
    this.group.add(stackGroup);

    // 2. Open Leather Notebook with Hand-Drawn Miniature-World Sketches!
    const notebook = new THREE.Group();
    notebook.name = 'OpenSketchNotebook';
    notebook.position.set(3.85, 0.015, 2.35);
    notebook.rotation.y = -0.34;

    const nbCover = new THREE.Mesh(
      new THREE.BoxGeometry(2.68, 0.06, 1.88),
      new THREE.MeshStandardMaterial({ color: 0x3b2214, roughness: 0.78 })
    );
    nbCover.castShadow = true;
    nbCover.receiveShadow = true;
    notebook.add(nbCover);

    // Curving open double-page spread rising organically from center gutter
    const spreadGeo = new THREE.PlaneGeometry(2.52, 1.74, 48, 8);
    spreadGeo.rotateX(-Math.PI * 0.5);
    const sPos = spreadGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const px = sPos.getX(i);
      const t = Math.abs(px) / 1.26; // 0 at spine gutter, 1 at page edges
      const arch = Math.sin(t * Math.PI * 0.85) * 0.11;
      sPos.setY(i, 0.055 + arch);
    }
    spreadGeo.computeVertexNormals();
    const spreadMesh = new THREE.Mesh(spreadGeo, this.materials.notebookPageMat);
    spreadMesh.castShadow = true;
    spreadMesh.receiveShadow = true;
    notebook.add(spreadMesh);
    this.group.add(notebook);

    // 3. Off-white Ceramic Coffee Cup & Saucer + gentle steam wisps
    const cupGroup = new THREE.Group();
    cupGroup.name = 'CeramicCoffeeCup';
    cupGroup.position.set(2.98, 0, 1.05);

    const saucerPts = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.38, 0),
      new THREE.Vector2(0.62, 0.08),
      new THREE.Vector2(0.64, 0.10),
      new THREE.Vector2(0.40, 0.04),
      new THREE.Vector2(0, 0.04),
    ];
    const saucerGeo = new THREE.LatheGeometry(saucerPts, 40);
    saucerGeo.computeVertexNormals();
    const saucer = new THREE.Mesh(saucerGeo, this.materials.ceramicCupMat);
    saucer.castShadow = true;
    saucer.receiveShadow = true;
    cupGroup.add(saucer);

    const cupPts = [
      new THREE.Vector2(0, 0.04),
      new THREE.Vector2(0.28, 0.04),
      new THREE.Vector2(0.35, 0.24),
      new THREE.Vector2(0.37, 0.56),
      new THREE.Vector2(0.33, 0.56),
      new THREE.Vector2(0.30, 0.16),
      new THREE.Vector2(0, 0.10),
    ];
    const cupGeo = new THREE.LatheGeometry(cupPts, 40);
    cupGeo.computeVertexNormals();
    const cup = new THREE.Mesh(cupGeo, this.materials.ceramicCupMat);
    cup.castShadow = true;
    cup.receiveShadow = true;
    cupGroup.add(cup);

    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.036, 12, 24, Math.PI * 1.15), this.materials.ceramicCupMat);
    handle.position.set(0.36, 0.34, 0);
    handle.rotation.z = -Math.PI * 0.55;
    cupGroup.add(handle);

    const coffee = new THREE.Mesh(
      new THREE.CircleGeometry(0.325, 32),
      new THREE.MeshStandardMaterial({ color: 0x1a0d06, roughness: 0.08, metalness: 0.12 })
    );
    coffee.rotation.x = -Math.PI * 0.5;
    coffee.position.y = 0.47;
    cupGroup.add(coffee);

    // Subtle animated steam puffs above hot coffee
    for (let s = 0; s < 3; s++) {
      const mat = new THREE.SpriteMaterial({
        map: this.materials.mistSpriteTex,
        color: 0xf4eee4,
        transparent: true,
        opacity: 0.11,
        depthWrite: false,
      });
      const spr = new THREE.Sprite(mat);
      spr.position.set(0, 0.65 + s * 0.28, 0);
      spr.scale.set(0.45, 0.45, 1);
      cupGroup.add(spr);
      this.steamWisps.push({ spr, phase: s / 3 });
    }
    this.group.add(cupGroup);

    // 4. Faceted Glass Ink Bottle & Brass-Nib Feather Quill Pen
    const inkGroup = new THREE.Group();
    inkGroup.name = 'InkBottleAndPen';
    inkGroup.position.set(5.32, 0, 1.05);

    const bottleGlass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.32, 0.48, 8),
      new THREE.MeshPhysicalMaterial({
        color: 0x1d2638,
        roughness: 0.1,
        metalness: 0.05,
        transparent: true,
        opacity: 0.86,
        clearcoat: 1.0,
      })
    );
    bottleGlass.position.y = 0.24;
    bottleGlass.castShadow = true;
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.18, 16), this.materials.darkBrassMat);
    neck.position.y = 0.55;
    inkGroup.add(bottleGlass, neck);

    // Resting brass-nib wooden dip pen beside inkwell
    const pen = new THREE.Group();
    pen.position.set(-0.28, 0.05, 0.55);
    pen.rotation.set(0, 0.68, Math.PI * 0.5);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.036, 1.68, 12), this.materials.darkTimberMat);
    shaft.castShadow = true;
    const nib = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.18, 8), this.materials.brassMat);
    nib.position.y = -0.92;
    nib.rotation.z = Math.PI;
    const vane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.22, 0.68),
      new THREE.MeshStandardMaterial({ color: 0xded4c0, roughness: 0.85, side: THREE.DoubleSide })
    );
    vane.position.set(0, 0.58, 0.0);
    pen.add(shaft, nib, vane);
    inkGroup.add(pen);
    this.group.add(inkGroup);

    // 5. Antique Brass Magnifying Glass positioned cleanly clear of coffee saucer & books!
    const mag = new THREE.Group();
    mag.name = 'BrassMagnifyingGlass';
    mag.position.set(4.55, 0.08, 0.52);
    mag.rotation.set(0.02, 0.92, 0.02);
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.042, 16, 48), this.materials.brassMat);
    bezel.rotation.x = Math.PI * 0.5;
    bezel.castShadow = true;
    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.40, 0.40, 0.028, 36),
      new THREE.MeshPhysicalMaterial({
        color: 0xdff0f4,
        roughness: 0.06,
        metalness: 0.02,
        transparent: true,
        opacity: 0.28,
        clearcoat: 1.0,
      })
    );
    const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.068, 0.20, 16), this.materials.brassMat);
    ferrule.rotation.x = Math.PI * 0.5;
    ferrule.position.set(0, 0, 0.52);
    const grip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.066, 0.088, 0.84, 16),
      new THREE.MeshStandardMaterial({ color: 0x1a120d, roughness: 0.42 })
    );
    grip.rotation.x = Math.PI * 0.5;
    grip.position.set(0, 0, 1.02);
    grip.castShadow = true;
    mag.add(bezel, lens, ferrule, grip);
    this.group.add(mag);

    // 6. Scattered Aged Parchment Map Sheets (left & front-right)
    const addPaper = (x, z, rotY, s = 1.0) => {
      const geo = new THREE.PlaneGeometry(1.45 * s, 1.85 * s, 16, 16);
      geo.rotateX(-Math.PI * 0.5);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const px = p.getX(i);
        const pz = p.getZ(i);
        p.setY(i, 0.012 + Math.pow(Math.max(0, px + pz * 0.4) * 0.42, 2.0) * 0.06);
      }
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.materials.paperMat);
      mesh.position.set(x, 0.008, z);
      mesh.rotation.y = rotY;
      mesh.receiveShadow = true;
      mesh.castShadow = true;
      this.group.add(mesh);
    };
    addPaper(1.92, 2.75, 0.42, 0.92);
    addPaper(-3.25, 2.15, -0.52, 0.98);
    addPaper(-2.68, 2.52, -0.18, 0.78);

    // 7. Small Antique Brass Compass on Left Foreground (with painted compass rose dial!)
    const compass = new THREE.Group();
    compass.position.set(-3.75, 0.0, 0.98);
    const cCase = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.38, 0.14, 32), this.materials.brassMat);
    cCase.position.y = 0.07;
    cCase.castShadow = true;
    const cDial = new THREE.Mesh(
      new THREE.CircleGeometry(0.30, 32),
      new THREE.MeshStandardMaterial({ map: this.materials.clockFaceMat.map, roughness: 0.65 })
    );
    cDial.rotation.x = -Math.PI * 0.5;
    cDial.position.y = 0.145;
    const needle = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.01, 0.44),
      new THREE.MeshStandardMaterial({ color: 0x8b211a, roughness: 0.4, metalness: 0.6 })
    );
    needle.position.y = 0.155;
    needle.rotation.y = 0.55;
    compass.add(cCase, cDial, needle);
    this.group.add(compass);
  }

  _buildRoomArchitecture() {
    const room = new THREE.Group();
    room.name = 'StudyRoomWalls';

    // Dynamic golden-hour exterior sky dome visible through arched study windows
    this.skyMat = this.shaderLib.createWindowSkyMaterial();
    const skyDome = new THREE.Mesh(new THREE.SphereGeometry(28, 36, 24), this.skyMat);
    skyDome.name = 'StudyWindowSkyDome';
    room.add(skyDome);

    // Floorboards + Persian/antique rug beneath desk
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), this.materials.deskWoodMat);
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.y = -6.8;
    floor.receiveShadow = true;
    room.add(floor);

    const rug = new THREE.Mesh(new THREE.PlaneGeometry(18, 13), this.materials.rugMat);
    rug.rotation.x = -Math.PI * 0.5;
    rug.position.set(0, -6.78, 0.5);
    room.add(rug);

    // Ceiling closing the upper study cleanly
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(34, 34), this.materials.wallWoodMat);
    ceiling.rotation.x = Math.PI * 0.5;
    ceiling.position.y = 14.5;
    room.add(ceiling);

    // Side & Rear dark-wood paneled walls (front camera side kept at z=+18 so wide zoom never clips!)
    const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.6, 22, 30), this.materials.wallWoodMat);
    wallLeft.position.set(-14.2, 4.0, 3.0);
    const wallRight = wallLeft.clone();
    wallRight.position.x = 14.2;
    const wallBehindCam = new THREE.Mesh(new THREE.BoxGeometry(29, 22, 0.6), this.materials.wallWoodMat);
    wallBehindCam.position.set(0, 4.0, 18.2);
    room.add(wallLeft, wallRight, wallBehindCam);

    // Back wall (z = -10.5) constructed around TWO tall arched sunlit windows at x = -4.6 and x = +4.6!
    const wallZ = -10.5;
    const wainscot = new THREE.Mesh(new THREE.BoxGeometry(29, 7.6, 0.7), this.materials.wallWoodMat);
    wainscot.position.set(0, -3.0, wallZ);
    const centerPier = new THREE.Mesh(new THREE.BoxGeometry(3.8, 16, 0.85), this.materials.wallWoodMat);
    centerPier.position.set(0, 7.0, wallZ);
    const leftPier = new THREE.Mesh(new THREE.BoxGeometry(7.2, 16, 0.85), this.materials.wallWoodMat);
    leftPier.position.set(-10.8, 7.0, wallZ);
    const rightPier = leftPier.clone();
    rightPier.position.x = 10.8;
    const header = new THREE.Mesh(new THREE.BoxGeometry(29, 4.6, 0.85), this.materials.wallWoodMat);
    header.position.set(0, 12.6, wallZ);
    room.add(wainscot, centerPier, leftPier, rightPier, header);

    // Build detailed wooden muntin grids, arched frames & velvet curtains on both windows
    for (const wx of [-4.6, 4.6]) {
      const wGroup = new THREE.Group();
      wGroup.position.set(wx, 5.2, wallZ);

      // Horizontal & vertical timber muntins letting golden sky blaze cleanly through
      for (const mx of [-1.25, 0, 1.25]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.16, 9.8, 0.24), this.materials.wallWoodMat);
        bar.position.set(mx, 0.2, 0.1);
        wGroup.add(bar);
      }
      for (const my of [-2.4, -0.2, 2.0, 4.0]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(5.6, 0.16, 0.24), this.materials.wallWoodMat);
        bar.position.set(0, my, 0.1);
        wGroup.add(bar);
      }
      const sill = new THREE.Mesh(new THREE.BoxGeometry(6.0, 0.35, 1.25), this.materials.deskWoodMat);
      sill.position.set(0, -4.4, 0.25);
      wGroup.add(sill);

      // Heavy draped burgundy velvet curtains flanking each window
      for (const side of [-1, 1]) {
        const cGeo = new THREE.PlaneGeometry(1.55, 10.4, 10, 8);
        const cp = cGeo.attributes.position;
        for (let i = 0; i < cp.count; i++) {
          cp.setZ(i, Math.sin(cp.getX(i) * 8.0) * 0.22);
        }
        cGeo.computeVertexNormals();
        const curtain = new THREE.Mesh(cGeo, this.materials.velvetCurtainMat);
        curtain.position.set(side * 2.55, 0.5, 0.65);
        wGroup.add(curtain);
      }
      room.add(wGroup);
    }

    this.group.add(room);
  }

  _buildBookshelves() {
    const rng = createRng(5501);
    const shelfGroup = new THREE.Group();
    shelfGroup.name = 'AntiqueBookshelves';

    const bookMats = [
      new THREE.MeshStandardMaterial({ color: 0x4b1e1c, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: 0x203527, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: 0x2c2017, roughness: 0.8 }),
      new THREE.MeshStandardMaterial({ color: 0x1d293a, roughness: 0.78 }),
      new THREE.MeshStandardMaterial({ color: 0x5c4223, roughness: 0.8 }),
    ];

    const bookRecords = [];

    const addCase = (cx, cz, rotY, width, rows = 6) => {
      const frame = new THREE.Group();
      frame.position.set(cx, 3.0, cz);
      frame.rotation.y = rotY;

      const back = new THREE.Mesh(new THREE.BoxGeometry(width, 13.5, 0.2), this.materials.wallWoodMat);
      back.position.z = -0.65;
      frame.add(back);

      for (const side of [-width * 0.5, width * 0.5]) {
        const stile = new THREE.Mesh(new THREE.BoxGeometry(0.28, 13.5, 1.3), this.materials.wallWoodMat);
        stile.position.set(side, 0, 0);
        frame.add(stile);
      }

      const shelfSpacing = 12.2 / rows;
      for (let r = 0; r <= rows; r++) {
        const sy = -6.0 + r * shelfSpacing;
        const plank = new THREE.Mesh(new THREE.BoxGeometry(width, 0.18, 1.25), this.materials.deskWoodMat);
        plank.position.set(0, sy, 0);
        frame.add(plank);

        if (r < rows) {
          let bx = -width * 0.5 + 0.34;
          while (bx < width * 0.5 - 0.38) {
            if (rng() < 0.08) {
              bx += range(rng, 0.25, 0.55); // occasional organic gap
              continue;
            }
            const bw = range(rng, 0.16, 0.30);
            const bh = range(rng, 1.05, shelfSpacing - 0.34);
            const bd = range(rng, 0.72, 0.96);
            const matIdx = Math.floor(rng() * bookMats.length);
            const localPos = new THREE.Vector3(bx + bw * 0.5, sy + 0.09 + bh * 0.5, 0.12);
            const worldPos = localPos.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY).add(frame.position);
            bookRecords.push({
              pos: worldPos,
              rotY: rotY + range(rng, -0.05, 0.05),
              tiltZ: rng() < 0.1 ? range(rng, -0.18, 0.18) : 0,
              scale: new THREE.Vector3(bw, bh, bd),
              matIdx,
            });
            bx += bw + range(rng, 0.02, 0.05);
          }
        }
      }
      shelfGroup.add(frame);
    };

    // Flanking side shelves + central pier shelf behind glass sphere
    addCase(-10.4, -9.5, 0, 5.4, 6);
    addCase(10.4, -9.5, 0, 5.4, 6);
    addCase(0, -9.6, 0, 3.2, 6);
    addCase(-13.4, -2.5, Math.PI * 0.5, 7.6, 6);
    addCase(13.4, -2.5, -Math.PI * 0.5, 7.6, 6);

    // Instanced books grouped by material color for ultra-fast rendering
    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const dummy = new THREE.Object3D();
    bookMats.forEach((mat, mIdx) => {
      const subset = bookRecords.filter((b) => b.matIdx === mIdx);
      if (subset.length === 0) return;
      const inst = new THREE.InstancedMesh(unitBox, mat, subset.length);
      subset.forEach((b, idx) => {
        dummy.position.copy(b.pos);
        dummy.rotation.set(0, b.rotY, b.tiltZ);
        dummy.scale.copy(b.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });
      inst.instanceMatrix.needsUpdate = true;
      shelfGroup.add(inst);
    });

    this.group.add(shelfGroup);
  }

  _buildDustParticles() {
    const rng = createRng(6607);
    const count = 420;
    const pos = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    const size = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      pos[i * 3] = range(rng, -9.5, 9.5);
      pos[i * 3 + 1] = range(rng, 0.35, 9.5);
      pos[i * 3 + 2] = range(rng, -7.8, 7.2);
      phase[i] = rng();
      size[i] = range(rng, 0.85, 2.5);
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

    this.dustMat = this.shaderLib.createDustMaterial();
    this.dustPoints = new THREE.Points(geo, this.dustMat);
    this.dustPoints.name = 'FloatingDustParticles';
    this.group.add(this.dustPoints);
  }

  /**
   * Generates a warm antique study PMREM environment texture for realistic
   * PBR metallic reflections on brass lamp/compass and glass sphere sheen.
   */
  buildEnvironmentMap(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x160f0a);

    // Warm sunlit arched window softboxes in -Z
    const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.95, 1.4) });
    for (const wx of [-4.2, 4.2]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 8.2), winMat);
      panel.position.set(wx, 4.2, -10.5);
      envScene.add(panel);
    }
    // Warm left desk lamp emissive globe
    const lampOrb = new THREE.Mesh(
      new THREE.SphereGeometry(1.4, 16, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.9, 0.85) })
    );
    lampOrb.position.set(-8.5, 2.8, 1.2);
    envScene.add(lampOrb);

    // Subtle cool skylight ceiling strip
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 0.58, 0.65), side: THREE.DoubleSide })
    );
    ceil.rotation.x = Math.PI * 0.5;
    ceil.position.y = 12;
    envScene.add(ceil);

    // Warm walnut floor bounce
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(24, 24),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.16, 0.09), side: THREE.DoubleSide })
    );
    floor.rotation.x = -Math.PI * 0.5;
    floor.position.y = -5;
    envScene.add(floor);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    return rt.texture;
  }

  update(elapsed, pixelRatio = 1) {
    if (this.dustMat) {
      this.dustMat.uniforms.uTime.value = elapsed;
      this.dustMat.uniforms.uPixelRatio.value = pixelRatio;
    }

    // Gentle rising warm coffee steam
    for (const s of this.steamWisps) {
      const t = (elapsed * 0.22 + s.phase) % 1.0;
      s.spr.position.set(
        Math.sin(t * 5.0 + s.phase * 6.0) * 0.09,
        0.52 + t * 0.85,
        Math.cos(t * 4.0) * 0.05
      );
      const sc = 0.24 + t * 0.42;
      s.spr.scale.set(sc, sc * 1.25, 1);
      s.spr.material.opacity = Math.sin(t * Math.PI) * 0.055;
    }
  }

  updateLighting(lightState) {
    if (this.lampSpot) this.lampSpot.visible = lightState.lampEnabled;
    if (this.lampFill) this.lampFill.visible = lightState.lampEnabled;
    if (this.lampBulbMat) this.lampBulbMat.emissiveIntensity = lightState.lampEnabled ? 3.4 : 0.0;
    if (this.lampShadeInnerMat) this.lampShadeInnerMat.emissiveIntensity = lightState.lampEnabled ? 1.65 : 0.0;
    if (this.dustPoints) this.dustPoints.visible = lightState.dustEnabled;

    if (this.dustMat) {
      this.dustMat.uniforms.uSunDir.value.copy(lightState.sunDir);
      this.dustMat.uniforms.uSunColor.value.copy(lightState.sunColor);
      this.dustMat.uniforms.uSunIntensity.value = lightState.sunIntensity;
    }
    if (this.skyMat) {
      this.skyMat.uniforms.uSunDir.value.copy(lightState.sunDir);
      this.skyMat.uniforms.uSunColor.value.copy(lightState.sunColor);
      this.skyMat.uniforms.uSunIntensity.value = lightState.sunIntensity;
      this.skyMat.uniforms.uElevationDeg.value = lightState.elevationDeg;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    if (this.dustMat) this.dustMat.dispose();
    if (this.skyMat) this.skyMat.dispose();
    if (this.lampBulbMat) this.lampBulbMat.dispose();
    if (this.lampShadeInnerMat) this.lampShadeInnerMat.dispose();
    this.steamWisps.forEach((s) => s.spr.material.dispose());
  }
}
