/**
 * UIController — Floating dark translucent glassmorphic SCENE CONTROLS panel
 * with expandable CAMERA and LIGHTING sections, live numerical readouts,
 * camera mode toggle, preset selector, zoom buttons, all real-time lighting sliders,
 * independent toggles, Reset Camera / Reset Lighting / Reset Entire Scene,
 * pointer-lock banner, and landmark inspection tooltip.
 */

import { CAMERA_PRESETS } from './CameraController.js';

export class UIController {
  constructor(rootEl, { cameraController, lightingController, interactionManager, qualityKey = 'balanced', onQualityChange, onRecordTour, onResetAll }) {
    this.rootEl = rootEl;
    this.cameraController = cameraController;
    this.lightingController = lightingController;
    this.interactionManager = interactionManager;
    this.qualityKey = qualityKey;
    this.onQualityChange = onQualityChange;
    this.onRecordTour = onRecordTour;
    this.onResetAll = onResetAll;

    this._toastTimer = null;
    this._buildUI();
    this._bindSubscriptions();
    this.syncLightingUI(this.lightingController.state);
    this.syncCameraUI({
      mode: this.cameraController.mode,
      preset: this.cameraController.activePreset,
      locked: false,
    });
  }

  _buildUI() {
    const presetOptions = Object.entries(CAMERA_PRESETS)
      .map(([k, v]) => `<option value="${k}">${v.label}</option>`)
      .join('');

    this.rootEl.innerHTML = `
      <div class="title-badge">
        <span class="title-eyebrow">ORBIS VITREUS</span>
        <h1>The World Inside the Glass</h1>
      </div>

      <button class="panel-toggle-btn" id="ui-toggle-btn" aria-expanded="true" title="Toggle Controls">
        <span>Controls</span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg>
      </button>

      <aside class="control-panel" id="scene-panel">
        <div class="panel-header">
          <span>SCENE CONTROLS</span>
          <span class="header-pills">
            <span class="fps-pill" id="fps-indicator">-- FPS</span>
            <span class="mode-pill" id="mode-indicator">ORBITAL</span>
          </span>
        </div>

        <div class="quality-row">
          <label class="field-label" for="quality-select" style="margin:0">Quality</label>
          <select class="select-input compact" id="quality-select">
            <option value="performance">Performance (Max FPS)</option>
            <option value="balanced" selected>Balanced (Fast)</option>
            <option value="ultra">Ultra</option>
          </select>
        </div>

        <details class="panel-section" open>
          <summary>CAMERA</summary>
          <div class="section-body">
            <div class="segmented-row">
              <button class="seg-btn active" id="btn-mode-orbit">Orbital</button>
              <button class="seg-btn" id="btn-mode-free">Free Explore</button>
            </div>

            <label class="field-label" for="preset-select">Camera Preset</label>
            <select class="select-input" id="preset-select">${presetOptions}</select>

            <div class="btn-row">
              <button class="action-btn" id="btn-zoom-in">Zoom +</button>
              <button class="action-btn" id="btn-zoom-out">Zoom −</button>
            </div>

            <button class="action-btn full" id="btn-reset-camera">Reset Camera</button>
          </div>
        </details>

        <details class="panel-section" open>
          <summary>LIGHTING</summary>
          <div class="section-body">
            <div class="slider-row">
              <div class="slider-head"><span>Horizontal Angle</span><span class="val" id="val-azimuth">132°</span></div>
              <input type="range" id="sl-azimuth" min="0" max="360" step="1" value="132" />
            </div>

            <div class="slider-row">
              <div class="slider-head"><span>Vertical Angle</span><span class="val" id="val-elevation">34°</span></div>
              <input type="range" id="sl-elevation" min="5" max="85" step="1" value="34" />
            </div>

            <div class="slider-row">
              <div class="slider-head"><span>Light Intensity</span><span class="val" id="val-intensity">2.65</span></div>
              <input type="range" id="sl-intensity" min="0" max="5" step="0.05" value="2.65" />
            </div>

            <div class="slider-row">
              <div class="slider-head"><span>Light Warmth</span><span class="val" id="val-kelvin">4200K</span></div>
              <input type="range" id="sl-kelvin" min="2000" max="7500" step="50" value="4200" />
            </div>

            <div class="slider-row">
              <div class="slider-head"><span>Ambient Intensity</span><span class="val" id="val-ambient">0.95</span></div>
              <input type="range" id="sl-ambient" min="0" max="2" step="0.05" value="0.95" />
            </div>

            <div class="slider-row">
              <div class="slider-head"><span>Shadow Softness</span><span class="val" id="val-shadow">62%</span></div>
              <input type="range" id="sl-shadow" min="0" max="1" step="0.02" value="0.62" />
            </div>

            <div class="toggles-col">
              <label class="toggle-item"><input type="checkbox" id="chk-sun" checked /><span>Enable Sunlight</span></label>
              <label class="toggle-item"><input type="checkbox" id="chk-lamp" checked /><span>Enable Desk Lamp</span></label>
              <label class="toggle-item"><input type="checkbox" id="chk-dust" checked /><span>Enable Dust</span></label>
            </div>

            <button class="action-btn full" id="btn-reset-lighting">Reset Lighting</button>
          </div>
        </details>

        <div class="panel-footer" style="display:flex;flex-direction:column;gap:6px">
          <button class="action-btn full" id="btn-record-tour">Record 1080p 60fps Tour</button>
          <button class="action-btn full accent" id="btn-reset-all">Reset Entire Scene</button>
        </div>
      </aside>

      <div class="hint-banner" id="free-hint" hidden>
        <strong>Free Exploration Active</strong> — WASD to move · Shift to sprint · Mouse to look · Esc to release cursor
      </div>

      <div class="landmark-toast" id="landmark-toast" hidden>
        <div class="lm-title" id="lm-title"></div>
        <div class="lm-desc" id="lm-desc"></div>
        <div class="lm-sub">Double-click any landmark to fly closer</div>
      </div>

      <div class="gesture-hint">Drag to orbit · Scroll to zoom · Right-drag to pan · Double-click landmarks</div>
    `;

    this.panel = this.rootEl.querySelector('#scene-panel');
    this.toggleBtn = this.rootEl.querySelector('#ui-toggle-btn');
    this.modeIndicator = this.rootEl.querySelector('#mode-indicator');
    this.fpsIndicator = this.rootEl.querySelector('#fps-indicator');
    this.qualitySelect = this.rootEl.querySelector('#quality-select');
    this.qualitySelect.value = this.qualityKey;
    this.btnOrbit = this.rootEl.querySelector('#btn-mode-orbit');
    this.btnFree = this.rootEl.querySelector('#btn-mode-free');
    this.presetSelect = this.rootEl.querySelector('#preset-select');
    this.freeHint = this.rootEl.querySelector('#free-hint');
    this.landmarkToast = this.rootEl.querySelector('#landmark-toast');
    this.lmTitle = this.rootEl.querySelector('#lm-title');
    this.lmDesc = this.rootEl.querySelector('#lm-desc');

    this.sliders = {
      azimuthDeg: this.rootEl.querySelector('#sl-azimuth'),
      elevationDeg: this.rootEl.querySelector('#sl-elevation'),
      intensity: this.rootEl.querySelector('#sl-intensity'),
      kelvin: this.rootEl.querySelector('#sl-kelvin'),
      ambientIntensity: this.rootEl.querySelector('#sl-ambient'),
      shadowSoftness: this.rootEl.querySelector('#sl-shadow'),
    };
    this.vals = {
      azimuthDeg: this.rootEl.querySelector('#val-azimuth'),
      elevationDeg: this.rootEl.querySelector('#val-elevation'),
      intensity: this.rootEl.querySelector('#val-intensity'),
      kelvin: this.rootEl.querySelector('#val-kelvin'),
      ambientIntensity: this.rootEl.querySelector('#val-ambient'),
      shadowSoftness: this.rootEl.querySelector('#val-shadow'),
    };
    this.checks = {
      sunEnabled: this.rootEl.querySelector('#chk-sun'),
      lampEnabled: this.rootEl.querySelector('#chk-lamp'),
      dustEnabled: this.rootEl.querySelector('#chk-dust'),
    };

    this._bindEvents();
  }

  _bindEvents() {
    this.toggleBtn.addEventListener('click', () => {
      const collapsed = this.panel.classList.toggle('collapsed');
      this.toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    });

    this.btnOrbit.addEventListener('click', () => this.cameraController.setMode('orbit'));
    this.btnFree.addEventListener('click', () => {
      if (this.cameraController.mode === 'free') {
        this.cameraController.requestPointerLock();
      } else {
        this.cameraController.setMode('free');
      }
    });

    this.qualitySelect.addEventListener('change', (e) => {
      if (this.onQualityChange) this.onQualityChange(e.target.value);
    });

    this.presetSelect.addEventListener('change', (e) => {
      this.cameraController.goToPreset(e.target.value);
    });

    this.rootEl.querySelector('#btn-zoom-in').addEventListener('click', () => this.cameraController.zoomBy(0.76));
    this.rootEl.querySelector('#btn-zoom-out').addEventListener('click', () => this.cameraController.zoomBy(1.30));
    this.rootEl.querySelector('#btn-reset-camera').addEventListener('click', () => this.cameraController.resetCamera());
    this.rootEl.querySelector('#btn-reset-lighting').addEventListener('click', () => this.lightingController.resetLighting());
    this.rootEl.querySelector('#btn-record-tour').addEventListener('click', () => {
      if (this.onRecordTour) this.onRecordTour();
    });
    this.rootEl.querySelector('#btn-reset-all').addEventListener('click', () => {
      if (this.onResetAll) this.onResetAll();
    });

    // Live lighting slider bindings
    for (const [key, input] of Object.entries(this.sliders)) {
      input.addEventListener('input', () => {
        this.lightingController.updateParam(key, parseFloat(input.value));
      });
    }
    for (const [key, chk] of Object.entries(this.checks)) {
      chk.addEventListener('change', () => {
        this.lightingController.updateParam(key, chk.checked);
      });
    }
  }

  _bindSubscriptions() {
    this._unsubLight = this.lightingController.onChange((state) => this.syncLightingUI(state));
    this._unsubCam = this.cameraController.onChange((camState) => this.syncCameraUI(camState));
    this._unsubSelect = this.interactionManager.onSelect((info) => this.showLandmark(info));
  }

  syncLightingUI(state) {
    this.sliders.azimuthDeg.value = state.azimuthDeg;
    this.vals.azimuthDeg.textContent = `${Math.round(state.azimuthDeg)}°`;

    this.sliders.elevationDeg.value = state.elevationDeg;
    this.vals.elevationDeg.textContent = `${Math.round(state.elevationDeg)}°`;

    this.sliders.intensity.value = state.intensity;
    this.vals.intensity.textContent = state.intensity.toFixed(2);

    this.sliders.kelvin.value = state.kelvin;
    this.vals.kelvin.textContent = `${Math.round(state.kelvin)}K`;

    this.sliders.ambientIntensity.value = state.ambientIntensity;
    this.vals.ambientIntensity.textContent = state.ambientIntensity.toFixed(2);

    this.sliders.shadowSoftness.value = state.shadowSoftness;
    this.vals.shadowSoftness.textContent = `${Math.round(state.shadowSoftness * 100)}%`;

    this.checks.sunEnabled.checked = state.sunEnabled;
    this.checks.lampEnabled.checked = state.lampEnabled;
    this.checks.dustEnabled.checked = state.dustEnabled;
  }

  syncCameraUI({ mode, preset, locked }) {
    const isFree = mode === 'free';
    this.btnOrbit.classList.toggle('active', !isFree);
    this.btnFree.classList.toggle('active', isFree);
    this.modeIndicator.textContent = isFree ? (locked ? 'FREE (LOCKED)' : 'FREE EXPLORE') : 'ORBITAL';
    this.freeHint.hidden = !isFree;
    if (preset && this.presetSelect.value !== preset) {
      this.presetSelect.value = preset;
    }
  }

  showLandmark(info) {
    if (!info) return;
    this.lmTitle.textContent = info.title;
    this.lmDesc.textContent = info.desc;
    this.landmarkToast.hidden = false;
    if (this._toastTimer) clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      this.landmarkToast.hidden = true;
    }, 5200);
  }

  syncQualityUI(qKey) {
    if (this.qualitySelect && this.qualitySelect.value !== qKey) {
      this.qualitySelect.value = qKey;
    }
  }

  updateFPS(fps) {
    if (this.fpsIndicator) this.fpsIndicator.textContent = `${fps} FPS`;
  }

  dispose() {
    if (this._unsubLight) this._unsubLight();
    if (this._unsubCam) this._unsubCam();
    if (this._unsubSelect) this._unsubSelect();
    if (this._toastTimer) clearTimeout(this._toastTimer);
  }
}
