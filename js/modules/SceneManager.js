/**
 * SceneManager — Orchestrates all 14 modules:
 *  WebGLRenderer (ACESFilmicToneMapping, sRGBColorSpace, PCFSoftShadowMap, DPR capped at 2),
 *  PMREMGenerator study environment reflections, live optical transmission pre-pass
 *  before GlassSphere rendering, EffectComposer post-processing, delta-time animation loop,
 *  URL inspection params (?preset=, ?az=, ?el=, ?lamp=, ?ui=0), resize, and disposal.
 */

import * as THREE from 'three';
import { ShaderLibrary } from './ShaderLibrary.js';
import { MaterialLibrary } from './MaterialLibrary.js';
import { LightingController } from './LightingController.js';
import { MiniatureWorld } from './MiniatureWorld.js';
import { GlassSphere } from './GlassSphere.js';
import { StudyEnvironment } from './StudyEnvironment.js';
import { CameraController } from './CameraController.js';
import { InteractionManager } from './InteractionManager.js';
import { PostProcessing, QUALITY_PROFILES } from './PostProcessing.js';
import { UIController } from './UIController.js';
import { FeatureTour } from './FeatureTour.js';

export class SceneManager {
  constructor(canvas, uiRoot) {
    this.canvas = canvas;
    this.uiRoot = uiRoot;
    this.rafId = null;
    this.clock = new THREE.Clock();
    this.elapsed = 0;
    this.qualityKey = 'balanced';
    this._lockedSize = null;
    this._fpsFrames = 0;
    this._fpsTime = 0;
    this._lastFps = 0;

    this._initRenderer();
    this._initScene();
    this._applyQueryParams();
    this._bindResize();
    this._startLoop();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: false, // SMAA handles edges in PostProcessing for higher throughput
      powerPreference: 'high-performance',
    });
    const prof = QUALITY_PROFILES[this.qualityKey];
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, prof.dprCap);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Update shadows on demand (init + lighting changes) instead of 2x EVERY frame!
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0f0b08);
    // Subtle warm study depth fog so background bookshelves recede cinematically
    this.scene.fog = new THREE.FogExp2(0x16100b, 0.018);

    this.camera = new THREE.PerspectiveCamera(
      38,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.12,
      80
    );

    // Core libraries & controllers
    this.materials = new MaterialLibrary();
    this.lighting = new LightingController(this.scene);

    // Study room, pedestal, desk, lamp & props
    this.study = new StudyEnvironment(this.materials, ShaderLibrary);
    this.scene.add(this.study.build());
    this.lighting.setLampAnchor(this.study.lampHeadWorldPos);

    // Bake realistic warm antique study reflections using PMREMGenerator
    this.envTexture = this.study.buildEnvironmentMap(this.renderer);
    this.scene.environment = this.envTexture;
    this.scene.environmentIntensity = 0.72;

    // Detailed miniature medieval mountain world inside the sphere
    this.world = new MiniatureWorld(this.materials, ShaderLibrary);
    this.scene.add(this.world.build());

    // Optical glass sphere shell with live half-res transmission pre-pass
    this.glass = new GlassSphere(ShaderLibrary, this.envTexture);
    this.glass.setResolutionScale(QUALITY_PROFILES[this.qualityKey].transScale);
    this.scene.add(this.glass.mesh);

    // Synchronize all custom GLSL shaders + trigger single shadow bake whenever LightingController changes
    this.lighting.onChange((_state, shaderState) => {
      this.world.updateLighting(shaderState);
      this.glass.updateLighting(shaderState);
      this.study.updateLighting(shaderState);
      this.renderer.shadowMap.needsUpdate = true;
    });
    // Push initial lighting snapshot into shaders
    const initShaderState = this.lighting.getShaderState();
    this.world.updateLighting(initShaderState);
    this.glass.updateLighting(initShaderState);
    this.study.updateLighting(initShaderState);

    // Camera exploration & Raycaster interaction
    this.cameraController = new CameraController(this.camera, this.canvas);
    this.interaction = new InteractionManager(
      this.camera,
      this.canvas,
      this.cameraController,
      this.world.getLandmarks()
    );

    // Cinematic EffectComposer hiding transparent glass, mist, steam, smoke & dust during SSAO/Bokeh depth reads
    const atmoHalo = this.world.group.getObjectByName('InnerAtmosphereHalo');
    const splashPts = this.world.water.group.getObjectByName('WaterfallSplashDroplets');
    const depthHidden = [
      this.glass.mesh,
      this.study.dustPoints,
      atmoHalo,
      splashPts,
      ...this.study.steamWisps.map((s) => s.spr),
      ...this.world.water.mistSprites.map((m) => m.spr),
      ...this.world.architecture.smokeWisps.map((s) => s.spr),
    ].filter(Boolean);
    this.post = new PostProcessing(this.renderer, this.scene, this.camera, ShaderLibrary, depthHidden, this.qualityKey);

    // Interactive floating control panel
    this.tour = new FeatureTour(this);
    this.ui = new UIController(this.uiRoot, {
      cameraController: this.cameraController,
      lightingController: this.lighting,
      interactionManager: this.interaction,
      qualityKey: this.qualityKey,
      onQualityChange: (qKey) => this.setQuality(qKey),
      onRecordTour: () => this.startFeatureTour({ record: true, autoSave: false }),
      onResetAll: () => {
        this.lighting.resetLighting();
        this.cameraController.resetCamera();
      },
    });
  }

  lockRenderSize(width, height, pixelRatio = 1.0) {
    this._lockedSize = { width, height, pixelRatio };
    this.pixelRatio = pixelRatio;
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.post.setSize(width, height, pixelRatio);
  }

  unlockRenderSize() {
    this._lockedSize = null;
    this._onResize();
  }

  setQualityLocked(qualityKey, width, height, pixelRatio = 1.0) {
    if (!QUALITY_PROFILES[qualityKey]) return;
    this.qualityKey = qualityKey;
    const prof = QUALITY_PROFILES[qualityKey];
    this.pixelRatio = pixelRatio;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height, false);
    this.glass.setResolutionScale(prof.transScale);
    this.post.setQuality(qualityKey, width, height, pixelRatio);
    this.renderer.shadowMap.needsUpdate = true;
    if (this.ui) this.ui.syncQualityUI(qualityKey);
  }

  startFeatureTour(opts = {}) {
    if (this.tour) {
      this.tour.start(opts);
    }
  }

  setQuality(qualityKey) {
    if (!QUALITY_PROFILES[qualityKey]) return;
    this.qualityKey = qualityKey;
    const prof = QUALITY_PROFILES[qualityKey];
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, prof.dprCap);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.glass.setResolutionScale(prof.transScale);
    this.post.setQuality(qualityKey, w, h, this.pixelRatio);
    this.renderer.shadowMap.needsUpdate = true;
    if (this.ui) this.ui.syncQualityUI(qualityKey);
  }

  _applyQueryParams() {
    const params = new URLSearchParams(window.location.search);
    const quality = params.get('quality');
    if (quality && QUALITY_PROFILES[quality]) this.setQuality(quality);

    const preset = params.get('preset');
    if (preset) this.cameraController.goToPreset(preset, true);

    const lightPatch = {};
    if (params.has('az')) lightPatch.azimuthDeg = parseFloat(params.get('az'));
    if (params.has('el')) lightPatch.elevationDeg = parseFloat(params.get('el'));
    if (params.has('int')) lightPatch.intensity = parseFloat(params.get('int'));
    if (params.has('k')) lightPatch.kelvin = parseFloat(params.get('k'));
    if (params.has('lamp')) lightPatch.lampEnabled = params.get('lamp') !== '0';
    if (params.has('sun')) lightPatch.sunEnabled = params.get('sun') !== '0';
    if (Object.keys(lightPatch).length > 0) this.lighting.setParams(lightPatch);

    if (params.get('ui') === '0') {
      const panel = document.getElementById('scene-panel');
      const toggleBtn = document.getElementById('ui-toggle-btn');
      if (panel) panel.classList.add('collapsed');
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    } else if (window.innerWidth < 980) {
      // Auto-collapse drawer on narrow panes so the sphere stays completely unobstructed
      const panel = document.getElementById('scene-panel');
      const toggleBtn = document.getElementById('ui-toggle-btn');
      if (panel) panel.classList.add('collapsed');
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    }

    if (params.get('tour') === '1') {
      const autoSave = params.get('autosave') === '1';
      const fps = parseInt(params.get('fps') || '60', 10) || 60;
      const w = parseInt(params.get('w') || '1920', 10) || 1920;
      const h = parseInt(params.get('h') || '1080', 10) || 1080;
      const bitrate = parseInt(params.get('bitrate') || '0', 10) || 0;
      const offline = params.get('mode') === 'offline';
      const quality = params.get('quality') || 'ultra';
      // Short warmup so first frame compiles shaders & bakes shadows before recording begins
      setTimeout(() => {
        if (offline && this.tour.startOfflineWebCodecs) {
          this.tour.startOfflineWebCodecs({ width: w, height: h, fps, quality, bitrate });
        } else {
          this.startFeatureTour({ record: true, autoSave, targetFps: fps, quality });
        }
      }, 1000);
    }
  }

  _bindResize() {
    this._onResize = () => {
      if (this._lockedSize) return;
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      const prof = QUALITY_PROFILES[this.qualityKey];
      this.pixelRatio = Math.min(window.devicePixelRatio || 1, prof.dprCap);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setPixelRatio(this.pixelRatio);
      this.renderer.setSize(w, h, false);
      this.post.setSize(w, h, this.pixelRatio);
    };
    window.addEventListener('resize', this._onResize);
  }

  _renderFrame() {
    if (this.tour && this.tour.offlineRunning) return;
    const rawDt = this.clock.getDelta();
    const dt = Math.min(rawDt, 0.05);
    this.elapsed += dt;

    // Lightweight FPS sampling every 500ms
    this._fpsFrames++;
    this._fpsTime += rawDt > 0 ? Math.min(rawDt, 0.25) : 0;
    if (this._fpsTime >= 0.5) {
      this._lastFps = Math.round(this._fpsFrames / this._fpsTime);
      this._fpsFrames = 0;
      this._fpsTime = 0;
      if (this.ui) this.ui.updateFPS(this._lastFps);
    }

    if (this.tour && this.tour.active) {
      this.tour.update(Math.min(rawDt, 0.1));
    } else {
      this.cameraController.update(dt);
    }
    this.world.update(this.elapsed);
    this.study.update(this.elapsed, this.pixelRatio);
    this.glass.update(this.elapsed);

    // 1. Live half-res refraction pre-pass (also consumes single shadowMap.needsUpdate if dirty!)
    this.glass.captureTransmission(this.renderer, this.scene, this.camera);

    // 2. Dynamic Vogel DoF focus distance locked onto current orbit target
    this.post.setFocusDistance(this.cameraController.getFocusDistance());

    // 3. Optimized EffectComposer render (half-res SSAO -> half-res Bloom -> SMAA -> DoF+Grade -> ACES Output)
    this.post.render(this.elapsed);

    // 4. Composite crisp HUD mirror & feed recording stream when FeatureTour is active
    if (this.tour && this.tour.active) {
      this.tour.compositeFrame();
    }
  }

  _startLoop() {
    const tick = () => {
      this.rafId = requestAnimationFrame(tick);
      this._renderFrame();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  dispose() {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this._onResize);
    this.ui.dispose();
    this.interaction.dispose();
    this.cameraController.dispose();
    this.post.dispose();
    this.glass.dispose();
    this.world.dispose();
    this.study.dispose();
    this.lighting.dispose();
    this.materials.dispose();
    if (this.envTexture) this.envTexture.dispose();
    this.renderer.dispose();
  }
}
