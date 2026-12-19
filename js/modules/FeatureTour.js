/**
 * FeatureTour — Automated 68-second 1080p 60fps complete feature-test tour &
 * built-in hardware-accelerated MediaRecorder video exporter.
 *
 * Composites the native 1920×1080 WebGL canvas together with a sharp vector
 * glassmorphic SCENE CONTROLS overlay showing every slider, toggle, preset,
 * quality switch, landmark toast, progress bar, and live FPS in the video file.
 */

import * as THREE from 'three';
import { clamp, lerp } from '../utils/random.js';
import { CAMERA_PRESETS } from './CameraController.js';
import { DEFAULT_LIGHTING } from './LightingController.js';

const OUT_W = 1920;
const OUT_H = 1080;
const TOUR_DURATION = 68.0; // seconds

function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export class FeatureTour {
  constructor(sceneManager) {
    this.sm = sceneManager;
    this.active = false;
    this.offlineRunning = false;
    this.tourTime = 0;
    this.outW = OUT_W;
    this.outH = OUT_H;
    this.recorder = null;
    this.chunks = [];
    this.ext = 'mp4';
    this.mimeType = '';
    this.frameCount = 0;
    this.fpsSum = 0;
    this.fpsSamples = 0;
    this.startWallMs = 0;
    this.measuredFps = 0;

    // Offscreen 1920×1080 compositor canvas fed to MediaRecorder
    this.compCanvas = document.createElement('canvas');
    this.compCanvas.width = OUT_W;
    this.compCanvas.height = OUT_H;
    this.ctx = this.compCanvas.getContext('2d', { alpha: false });

    this._savedState = null;
    this._onCompleteCb = null;

    // Chapter list for live HUD progress bar & feature captions
    this.chapters = [
      { start: 0, end: 4, id: '01/11', title: 'Hero Composition', detail: 'Default View · Ultra (Max) · Optical Glass & Study' },
      { start: 4, end: 11, id: '02/11', title: '360° Orbital Rotation', detail: 'OrbitControls damping 0.06 · Full rear hamlet & refraction check' },
      { start: 11, end: 23, id: '03/11', title: 'All 7 Camera Presets', detail: 'Front · Left · Right · Elevated · Wide Study · Close-Up' },
      { start: 23, end: 29, id: '04/11', title: 'Free Explore Flythrough', detail: 'Zoom past glass fade threshold · Interior viaduct & cascades' },
      { start: 29, end: 36, id: '05/11', title: 'Landmark Raycast Inspection', detail: 'Cathedral · Clock Tower · Watermill · Harbor Shrine' },
      { start: 36, end: 45, id: '06/11', title: 'Sunlight Azimuth 0° → 360°', detail: 'Spherical coordinates · Real-time rotating shadows & glints' },
      { start: 45, end: 51, id: '07/11', title: 'Sunlight Elevation 5° → 85°', detail: 'Golden hour shadows → high overhead daylight' },
      { start: 51, end: 56, id: '08/11', title: 'Intensity & Color Temp (K)', detail: 'Light Intensity 0.4–4.5 · Warmth 2000K → 7500K' },
      { start: 56, end: 62, id: '09/11', title: 'Ambient, Shadows & Toggles', detail: 'Ambient · Shadow Softness · Sunlight / Lamp / Dust OFF→ON' },
      { start: 62, end: 66, id: '10/11', title: 'Optical Glass & Pedestal', detail: 'Ultra (Max) · Full-res refraction, Fresnel rim & walnut grain' },
      { start: 66, end: 68, id: '11/11', title: 'Reset Entire Scene', detail: 'Restoring default camera & lighting state' },
    ];
  }

  _pickMimeType() {
    const candidates = [
      { mime: 'video/mp4;codecs=avc1.64002a', ext: 'mp4' },
      { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
      { mime: 'video/mp4', ext: 'mp4' },
      { mime: 'video/webm;codecs=vp9', ext: 'webm' },
      { mime: 'video/webm;codecs=vp8', ext: 'webm' },
      { mime: 'video/webm', ext: 'webm' },
    ];
    for (const c of candidates) {
      if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mime)) {
        return c;
      }
    }
    return { mime: '', ext: 'webm' };
  }

  start({ record = true, autoSave = false, targetFps = 60, onComplete = null } = {}) {
    if (this.active) return;
    this.active = true;
    this.tourTime = 0;
    this.frameCount = 0;
    this.fpsSum = 0;
    this.fpsSamples = 0;
    this.startWallMs = performance.now();
    this.autoSave = autoSave;
    this._onCompleteCb = onComplete;
    this._activeLandmark = null;
    this._currentModeLabel = 'ORBITAL';
    this._currentPresetLabel = 'Default View';
    this._currentQualityLabel = 'Balanced (Fast)';
    this._lastQualityKey = 'balanced';
    this._prevOrbitEnabled = this.sm.cameraController.orbit.enabled;

    // Save current renderer/viewport dimensions and lock native 1920×1080 @ DPR 1.0
    this._savedState = {
      width: window.innerWidth,
      height: window.innerHeight,
      pixelRatio: this.sm.pixelRatio,
      qualityKey: this.sm.qualityKey,
      aspect: this.sm.camera.aspect,
      fov: this.sm.camera.fov,
    };

    this.sm.cameraController.transition = null;
    this.sm.cameraController.orbit.enabled = false;
    this.sm.lighting.resetLighting();
    this.sm.setQuality('balanced');
    this.sm.lockRenderSize(OUT_W, OUT_H, 1.0);
    // Use balanced transmission & half-res SSAO while keeping full crisp 1920×1080 output
    this.sm.glass.setResolutionScale(0.72);
    this.sm.camera.aspect = OUT_W / OUT_H;
    this.sm.camera.updateProjectionMatrix();

    // Hide live HTML panel during capture because our crisp vector mirror renders in-video!
    const panel = document.getElementById('scene-panel');
    if (panel) panel.classList.add('collapsed');

    window.__TOUR_STATE__ = {
      status: 'running',
      progress: 0,
      duration: TOUR_DURATION,
      avgFps: 0,
      codec: '',
      savedBytes: 0,
      error: null,
    };

    if (record) {
      this.chunks = [];
      const picked = this._pickMimeType();
      this.mimeType = picked.mime;
      this.ext = picked.ext;
      window.__TOUR_STATE__.codec = this.mimeType || 'default';

      const stream = this.compCanvas.captureStream(targetFps);
      const opts = { videoBitsPerSecond: 18_000_000 };
      if (this.mimeType) opts.mimeType = this.mimeType;

      try {
        this.recorder = new MediaRecorder(stream, opts);
      } catch (_err) {
        this.recorder = new MediaRecorder(stream);
        this.ext = 'webm';
      }

      this.recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) this.chunks.push(ev.data);
      };
      this.recorder.onstop = () => this._finalizeRecording();
      this.recorder.start(250);
    }
  }

  _setCam(pos, target) {
    this.sm.camera.position.set(pos[0], pos[1], pos[2]);
    this.sm.cameraController.orbit.target.set(target[0], target[1], target[2]);
    this.sm.camera.lookAt(target[0], target[1], target[2]);
  }

  _lerpCam(a, b, t) {
    const e = easeInOutCubic(t);
    this._setCam(
      [lerp(a.pos[0], b.pos[0], e), lerp(a.pos[1], b.pos[1], e), lerp(a.pos[2], b.pos[2], e)],
      [lerp(a.target[0], b.target[0], e), lerp(a.target[1], b.target[1], e), lerp(a.target[2], b.target[2], e)]
    );
  }

  _setQualityIfChanged(qKey, label) {
    if (this._lastQualityKey !== qKey) {
      this._lastQualityKey = qKey;
      this._currentQualityLabel = label;
      // Keep output strictly 1920×1080 while switching SSAO / SMAA / DoF / transScale!
      this.sm.setQualityLocked(qKey, OUT_W, OUT_H, 1.0);
    }
  }

  update(dt) {
    if (!this.active) return;

    this.tourTime += dt;
    this.frameCount++;
    const elapsedWall = (performance.now() - this.startWallMs) / 1000;
    if (elapsedWall > 0.25) {
      this.measuredFps = Math.round(this.frameCount / elapsedWall);
      this.fpsSum += this.sm._lastFps || this.measuredFps;
      this.fpsSamples++;
    }

    const t = this.tourTime;
    this._activeLandmark = null;

    const def = CAMERA_PRESETS.default;

    // 0:00 - 0:04 | Hero Default View
    if (t < 4) {
      this._currentModeLabel = 'ORBITAL';
      this._currentPresetLabel = 'Default View';
      const gentle = Math.sin((t / 4) * Math.PI) * 0.45;
      this._setCam([def.pos[0] + gentle, def.pos[1], def.pos[2] - gentle * 0.6], def.target);
    }
    // 0:04 - 0:11 | Full 360° Orbital Rotation
    else if (t < 11) {
      this._currentModeLabel = 'ORBITAL (360°)';
      this._currentPresetLabel = 'Orbital Sweep';
      const u = (t - 4) / 7;
      const ang = easeInOutCubic(u) * Math.PI * 2;
      const rad = 13.8;
      this._setCam(
        [Math.sin(ang) * rad, 4.35 + Math.sin(ang * 2) * 0.65, Math.cos(ang) * rad],
        [0, 3.12, 0]
      );
    }
    // 0:11 - 0:23 | All 7 Camera Presets (2s each)
    else if (t < 23) {
      this._currentModeLabel = 'ORBITAL';
      const seq = [
        ['default', 'front', 'Front View'],
        ['front', 'left', 'Left View'],
        ['left', 'right', 'Right View'],
        ['right', 'elevated', 'Elevated View'],
        ['elevated', 'wide', 'Wide Study View'],
        ['wide', 'closeup', 'Miniature Close-Up'],
      ];
      const idx = Math.min(seq.length - 1, Math.floor((t - 11) / 2));
      const localU = ((t - 11) - idx * 2) / 2;
      const [fromK, toK, label] = seq[idx];
      this._currentPresetLabel = label;
      this._lerpCam(CAMERA_PRESETS[fromK], CAMERA_PRESETS[toK], clamp(localU * 1.45, 0, 1));
    }
    // 0:23 - 0:29 | Deep Zoom Inside Sphere / Free Exploration Flythrough
    else if (t < 29) {
      this._currentModeLabel = 'FREE EXPLORE';
      this._currentPresetLabel = 'Interior Flight';
      const u = easeInOutCubic((t - 23) / 6);
      const pts = [
        new THREE.Vector3(0.42, 3.75, 4.95),
        new THREE.Vector3(0.18, 3.25, 2.38),
        new THREE.Vector3(-0.32, 3.68, 1.55),
        new THREE.Vector3(0.32, 3.85, 1.38),
        new THREE.Vector3(0.55, 3.55, 2.85),
      ];
      const lookPts = [
        new THREE.Vector3(0.05, 3.15, -0.05),
        new THREE.Vector3(-0.08, 3.35, -0.45),
        new THREE.Vector3(-0.18, 3.92, -0.78),
        new THREE.Vector3(0.42, 3.12, -0.08),
        new THREE.Vector3(0.05, 3.15, -0.05),
      ];
      const cPos = new THREE.CatmullRomCurve3(pts).getPoint(u);
      const cLook = new THREE.CatmullRomCurve3(lookPts).getPoint(u);
      this._setCam([cPos.x, cPos.y, cPos.z], [cLook.x, cLook.y, cLook.z]);
    }
    // 0:29 - 0:36 | Interactive Raycaster Landmark Inspection
    else if (t < 36) {
      this._currentModeLabel = 'ORBITAL';
      this._currentPresetLabel = 'Landmark Focus';
      const stops = [
        { pos: [0.35, 5.1, 2.45], target: [-0.08, 4.55, -0.95], title: 'Highspire Cathedral & Citadel', desc: 'Twin Gothic spires, flying buttresses & glowing rose window.' },
        { pos: [0.35, 4.45, 2.35], target: [-0.56, 3.95, 0.08], title: 'Plaza Clock Tower', desc: 'Four illuminated Roman-numeral faces with animated brass hands.' },
        { pos: [1.85, 3.45, 2.55], target: [1.14, 2.75, 0.62], title: 'Cascade Watermill', desc: 'Rotating spoked timber wheel powered by the eastern waterfall.' },
        { pos: [0.35, 3.15, 3.45], target: [0.34, 2.32, 1.10], title: 'Harbor Lantern Shrine', desc: 'Octagonal stone beacon guiding sculpted boats across the lake.' },
      ];
      const idx = Math.min(stops.length - 1, Math.floor((t - 29) / 1.75));
      const prev = idx === 0 ? { pos: [0.55, 3.55, 2.85], target: [0.05, 3.15, -0.05] } : stops[idx - 1];
      const cur = stops[idx];
      const localU = clamp(((t - 29) - idx * 1.75) / 0.85, 0, 1);
      this._lerpCam(prev, cur, localU);
      this._activeLandmark = { title: cur.title, desc: cur.desc };
    }
    // 0:36 - 0:45 | Dynamic Sunlight Azimuth 0° → 360°
    else if (t < 45) {
      this._currentModeLabel = 'ORBITAL';
      this._currentPresetLabel = 'Default View';
      this._lerpCam({ pos: [0.35, 3.15, 3.45], target: [0.34, 2.32, 1.10] }, def, clamp((t - 36) / 1.4, 0, 1));
      const u = (t - 36) / 9;
      this.sm.lighting.setParams({
        azimuthDeg: (u * 360) % 360,
        elevationDeg: 32,
        intensity: 2.85,
        kelvin: 4100,
        sunEnabled: true,
        lampEnabled: true,
        dustEnabled: true,
      });
    }
    // 0:45 - 0:51 | Dynamic Sunlight Elevation 5° → 85° → 34°
    else if (t < 51) {
      this._setCam(def.pos, def.target);
      const u = (t - 45) / 6;
      const elev = u < 0.55
        ? lerp(5, 85, easeInOutCubic(u / 0.55))
        : lerp(85, 34, easeInOutCubic((u - 0.55) / 0.45));
      this.sm.lighting.setParams({ azimuthDeg: 132, elevationDeg: elev });
    }
    // 0:51 - 0:56 | Intensity & Color Temperature (2000K → 7500K → 4200K)
    else if (t < 56) {
      this._setCam(def.pos, def.target);
      const u = (t - 51) / 5;
      const intensity = u < 0.45
        ? lerp(0.55, 4.45, easeInOutCubic(u / 0.45))
        : lerp(4.45, DEFAULT_LIGHTING.intensity, easeInOutCubic((u - 0.45) / 0.55));
      const kelvin = u < 0.55
        ? lerp(2000, 7500, easeInOutCubic(u / 0.55))
        : lerp(7500, DEFAULT_LIGHTING.kelvin, easeInOutCubic((u - 0.55) / 0.45));
      this.sm.lighting.setParams({ intensity, kelvin });
    }
    // 0:56 - 1:02 | Ambient, Shadow Softness & Independent Light Toggles
    else if (t < 62) {
      this._setCam(def.pos, def.target);
      const u = (t - 56) / 6;
      const ambient = u < 0.35
        ? lerp(0.25, 1.85, u / 0.35)
        : lerp(1.85, DEFAULT_LIGHTING.ambientIntensity, clamp((u - 0.35) / 0.25, 0, 1));
      const shadowSoft = u < 0.5
        ? lerp(0.0, 1.0, u / 0.5)
        : lerp(1.0, DEFAULT_LIGHTING.shadowSoftness, clamp((u - 0.5) / 0.25, 0, 1));
      const sunOn = !(u >= 0.48 && u < 0.72);
      const lampOn = !(u >= 0.72 && u < 0.88);
      const dustOn = !(u >= 0.82 && u < 0.94);
      this.sm.lighting.setParams({
        ambientIntensity: ambient,
        shadowSoftness: shadowSoft,
        sunEnabled: sunOn,
        lampEnabled: lampOn,
        dustEnabled: dustOn,
      });
    }
    // 1:02 - 1:06 | Optical Glass & Pedestal Close-Up (staying locked at Ultra Max!)
    else if (t < 66) {
      this.sm.lighting.setParams({ sunEnabled: true, lampEnabled: true, dustEnabled: true });
      const u = (t - 62) / 4;
      this._currentPresetLabel = 'Pedestal & Glass';
      this._lerpCam(
        { pos: [-2.8, 2.2, 8.6], target: [0.0, 2.1, 0.0] },
        { pos: [2.4, 2.6, 8.2], target: [0.0, 2.3, 0.0] },
        u
      );
    }
    // 1:06 - 1:08 | Reset Entire Scene
    else {
      this.sm.lighting.resetLighting();
      this._setCam(def.pos, def.target);
      this._currentModeLabel = 'ORBITAL';
      this._currentPresetLabel = 'Default View';
    }

    if (window.__TOUR_STATE__) {
      window.__TOUR_STATE__.progress = clamp(t / TOUR_DURATION, 0, 1);
      window.__TOUR_STATE__.avgFps = this.measuredFps;
    }

    if (t >= TOUR_DURATION && !this.offlineRunning) {
      this.stop();
    }
  }

  /**
   * Draws the freshly rendered 1920×1080 WebGL canvas plus crisp live vector
   * UI overlay directly into compCanvas for recording.
   */
  compositeFrame() {
    if (!this.active) return;
    const ctx = this.ctx;
    const t = this.tourTime;
    const chap = this.chapters.find((c) => t >= c.start && t < c.end) || this.chapters[this.chapters.length - 1];

    // 1. Copy native WebGL frame (1920×1080 or 3840×2160 1:1!)
    ctx.drawImage(this.sm.canvas, 0, 0, this.outW, this.outH);

    // 2. Scale vector HUD cleanly from 1920×1080 logical space (2× crisp in 4K!)
    ctx.save();
    ctx.scale(this.outW / OUT_W, this.outH / OUT_H);
    roundRect(ctx, 32, 28, 520, 108, 16);
    ctx.fillStyle = 'rgba(16, 12, 9, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 142, 0.32)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#dfa556';
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(`ORBIS VITREUS  ·  FEATURE TEST ${chap.id}`, 54, 58);

    ctx.fillStyle = '#f4ead9';
    ctx.font = '400 28px Georgia, serif';
    ctx.fillText(chap.title, 54, 92);

    ctx.fillStyle = 'rgba(236, 222, 198, 0.74)';
    ctx.font = '400 14px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(chap.detail, 54, 118);

    // 3. Top-right live resolution / FPS / Quality pill
    const resTag = this.outW >= 3840 ? '4K' : this.outW >= 2560 ? '2K' : '1080p';
    roundRect(ctx, OUT_W - 282, 28, 250, 38, 19);
    ctx.fillStyle = 'rgba(16, 12, 9, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 142, 0.30)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(OUT_W - 258, 47, 5, 0, Math.PI * 2);
    ctx.fillStyle = '#e85545';
    ctx.fill();
    ctx.fillStyle = '#f4ead9';
    ctx.font = '600 13px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(
      this.offlineRunning ? `${resTag} · ${this.measuredFps} FPS · ULTRA` : `REC  ·  ${this.measuredFps || 60} FPS`,
      OUT_W - 244,
      52
    );

    // 4. Right-side mirrored glassmorphic SCENE CONTROLS panel
    const px = OUT_W - 328;
    const py = 80;
    const pw = 296;
    const ph = 590;
    roundRect(ctx, px, py, pw, ph, 16);
    ctx.fillStyle = 'rgba(18, 14, 11, 0.78)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(232, 198, 142, 0.24)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(236, 222, 198, 0.65)';
    ctx.font = '700 12px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('SCENE CONTROLS', px + 18, py + 28);
    // Mode badge
    ctx.fillStyle = 'rgba(223, 165, 86, 0.22)';
    roundRect(ctx, px + pw - 118, py + 13, 100, 22, 11);
    ctx.fill();
    ctx.fillStyle = '#dfa556';
    ctx.font = '600 10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText(this._currentModeLabel.slice(0, 14), px + pw - 108, py + 28);

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.moveTo(px + 16, py + 44); ctx.lineTo(px + pw - 16, py + 44); ctx.stroke();

    // Camera / Quality readout
    const drawKV = (y, k, v) => {
      ctx.fillStyle = 'rgba(236, 222, 198, 0.62)';
      ctx.font = '500 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(k, px + 18, y);
      ctx.fillStyle = '#f4ead9';
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(v, px + pw - 18, y);
      ctx.textAlign = 'left';
    };
    drawKV(py + 72, 'Quality', this._currentQualityLabel);
    drawKV(py + 98, 'Camera Preset', this._currentPresetLabel);

    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.moveTo(px + 16, py + 116); ctx.lineTo(px + pw - 16, py + 116); ctx.stroke();

    // Live Lighting Sliders
    ctx.fillStyle = '#dfa556';
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('LIGHTING', px + 18, py + 140);

    const ls = this.sm.lighting.state;
    const drawSlider = (y, label, valText, norm) => {
      ctx.fillStyle = '#f4ead9';
      ctx.font = '500 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(label, px + 18, y);
      ctx.fillStyle = '#dfa556';
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(valText, px + pw - 18, y);
      ctx.textAlign = 'left';
      // Track
      const tx = px + 18;
      const tw = pw - 36;
      const ty = y + 12;
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      roundRect(ctx, tx, ty, tw, 4, 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(223, 165, 86, 0.72)';
      roundRect(ctx, tx, ty, Math.max(4, tw * clamp(norm, 0, 1)), 4, 2);
      ctx.fill();
      // Thumb
      ctx.beginPath();
      ctx.arc(tx + tw * clamp(norm, 0, 1), ty + 2, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#dfa556';
      ctx.fill();
    };

    drawSlider(py + 172, 'Horizontal Angle', `${Math.round(ls.azimuthDeg)}°`, ls.azimuthDeg / 360);
    drawSlider(py + 220, 'Vertical Angle', `${Math.round(ls.elevationDeg)}°`, (ls.elevationDeg - 5) / 80);
    drawSlider(py + 268, 'Light Intensity', ls.intensity.toFixed(2), ls.intensity / 5);
    drawSlider(py + 316, 'Light Warmth', `${Math.round(ls.kelvin)}K`, (ls.kelvin - 2000) / 5500);
    drawSlider(py + 364, 'Ambient Intensity', ls.ambientIntensity.toFixed(2), ls.ambientIntensity / 2);
    drawSlider(py + 412, 'Shadow Softness', `${Math.round(ls.shadowSoftness * 100)}%`, ls.shadowSoftness);

    const drawToggle = (y, label, on) => {
      roundRect(ctx, px + 18, y - 12, 16, 16, 4);
      ctx.fillStyle = on ? '#dfa556' : 'rgba(255,255,255,0.12)';
      ctx.fill();
      if (on) {
        ctx.strokeStyle = '#1b130b';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(px + 22, y - 4);
        ctx.lineTo(px + 25, y - 1);
        ctx.lineTo(px + 30, y - 8);
        ctx.stroke();
      }
      ctx.fillStyle = '#f4ead9';
      ctx.font = '500 13px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(label, px + 44, y + 1);
    };
    drawToggle(py + 468, 'Enable Sunlight', ls.sunEnabled);
    drawToggle(py + 502, 'Enable Desk Lamp', ls.lampEnabled);
    drawToggle(py + 536, 'Enable Dust', ls.dustEnabled);

    // 5. Landmark toast card during Raycaster tour
    if (this._activeLandmark) {
      roundRect(ctx, 32, OUT_H - 146, 440, 88, 14);
      ctx.fillStyle = 'rgba(18, 14, 11, 0.80)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(232, 198, 142, 0.34)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#dfa556';
      ctx.font = '400 20px Georgia, serif';
      ctx.fillText(this._activeLandmark.title, 52, OUT_H - 110);
      ctx.fillStyle = '#f4ead9';
      ctx.font = '400 14px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(this._activeLandmark.desc, 52, OUT_H - 84);
    }

    // 6. Clean bottom progress bar
    const prog = clamp(t / TOUR_DURATION, 0, 1);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(32, OUT_H - 28, OUT_W - 64, 4);
    ctx.fillStyle = '#dfa556';
    ctx.fillRect(32, OUT_H - 28, (OUT_W - 64) * prog, 4);

    // Subtle fade-in / fade-out envelope
    let fade = 0;
    if (t < 0.8) fade = 1 - t / 0.8;
    else if (t > TOUR_DURATION - 0.9) fade = (t - (TOUR_DURATION - 0.9)) / 0.9;
    if (fade > 0.01) {
      ctx.fillStyle = `rgba(12, 9, 6, ${clamp(fade, 0, 1)})`;
      ctx.fillRect(0, 0, OUT_W, OUT_H);
    }

    ctx.restore();
  }

  stop() {
    if (!this.active) return;
    this.active = false;
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    } else {
      this._restoreViewport();
    }
  }

  async _finalizeRecording() {
    const blob = new Blob(this.chunks, { type: this.mimeType || 'video/webm' });
    this.chunks = [];
    const filename = `world-inside-the-glass-1080p-60fps.${this.ext}`;

    if (window.__TOUR_STATE__) {
      window.__TOUR_STATE__.status = 'saving';
      window.__TOUR_STATE__.savedBytes = blob.size;
    }

    let savedToServer = false;
    if (this.autoSave) {
      try {
        const q = `ext=${encodeURIComponent(this.ext)}&fps=${this.measuredFps}&codec=${encodeURIComponent(this.mimeType || 'default')}`;
        const res = await fetch(`/save-video?${q}`, {
          method: 'POST',
          headers: { 'Content-Type': blob.type || 'application/octet-stream' },
          body: blob,
        });
        savedToServer = res.ok;
      } catch (err) {
        if (window.__TOUR_STATE__) window.__TOUR_STATE__.error = String(err);
      }
    }

    if (!savedToServer) {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        a.remove();
        URL.revokeObjectURL(url);
      }, 2000);
    }

    this._restoreViewport();

    if (window.__TOUR_STATE__) {
      window.__TOUR_STATE__.status = 'done';
      window.__TOUR_STATE__.filename = filename;
      window.__TOUR_STATE__.savedToServer = savedToServer;
    }
    if (this._onCompleteCb) this._onCompleteCb({ filename, size: blob.size, fps: this.measuredFps });
  }

  /**
   * Deterministic offline 1920×1080 @ exact 60.000 FPS MAX-GRAPHICS capture using
   * WebCodecs VideoEncoder (Apple Silicon VideoToolbox H.264 hardware encoder when
   * available). Streams length-prefixed AVCC chunks directly to record_server.py
   * which muxes a fast-start standard MP4 playable everywhere with zero dropped frames.
   */
  async startOfflineWebCodecs({ width = OUT_W, height = OUT_H, fps = 60, quality = 'ultra', bitrate = 0 } = {}) {
    if (this.active || this.offlineRunning) return;
    this.offlineRunning = true;
    this.active = true;
    this.tourTime = 0;
    this.frameCount = 0;
    this.outW = width;
    this.outH = height;
    this.compCanvas.width = width;
    this.compCanvas.height = height;
    this.startWallMs = performance.now();
    this._activeLandmark = null;
    this._currentModeLabel = 'ORBITAL';
    this._currentPresetLabel = 'Default View';
    this._currentQualityLabel = 'Ultra (Max)';
    this._lastQualityKey = quality;
    this.measuredFps = fps;

    const targetBitrate = bitrate > 0 ? bitrate : (width >= 3840 ? 40_000_000 : width >= 2560 ? 32_000_000 : 24_000_000);

    // Report exact WebGL GPU renderer
    const gl = this.sm.renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown';

    // Hide live HTML drawer while vector overlay mirrors controls crisply
    const panel = document.getElementById('scene-panel');
    if (panel) panel.classList.add('collapsed');

    // Lock native resolution at MAX Ultra quality (1.0x transmission, 1.0x SSAO, SMAA, Bloom, DoF)
    this.sm.cameraController.transition = null;
    this.sm.cameraController.orbit.enabled = false;
    this.sm.lighting.resetLighting();
    this.sm.lockRenderSize(width, height, 1.0);
    this.sm.setQualityLocked(quality, width, height, 1.0);
    this.sm.camera.aspect = width / height;
    this.sm.camera.updateProjectionMatrix();

    // Pick best H.264 hardware encoder config supporting 1080p, 2K60 (Level 5.1/5.2), or 4K60
    const codecs = width >= 3840
      ? ['avc1.640034', 'avc1.640033', 'avc1.42E034']
      : width >= 2560
        ? ['avc1.640033', 'avc1.640034', 'avc1.640032', 'avc1.42E033']
        : ['avc1.64002a', 'avc1.42E01E'];
    let encoderCfg = null;
    let hwMode = 'unknown';
    for (const acc of ['prefer-hardware', 'prefer-software']) {
      for (const codec of codecs) {
        const cfg = {
          codec,
          width,
          height,
          bitrate: targetBitrate,
          framerate: fps,
          latencyMode: 'quality',
          hardwareAcceleration: acc,
          avc: { format: 'avc' },
        };
        try {
          const sup = await VideoEncoder.isConfigSupported(cfg);
          if (sup && sup.supported) {
            encoderCfg = cfg;
            hwMode = acc;
            break;
          }
        } catch (_e) { /* try next */ }
      }
      if (encoderCfg) break;
    }

    if (!encoderCfg) {
      await fetch('/tour-progress', {
        method: 'POST',
        body: JSON.stringify({ error: `VideoEncoder H.264 unsupported for ${width}x${height}@${fps}`, gpu: gpuName }),
      });
      this.offlineRunning = false;
      this.active = false;
      return;
    }

    await fetch('/tour-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gpu: gpuName, hwMode, codec: encoderCfg.codec, width, height, fps, bitrate: targetBitrate, quality }),
    });

    let avcc = null;
    const samples = [];
    let pendingBytes = [];
    let pendingSize = 0;
    let encError = null;

    const flushChunks = async () => {
      if (pendingSize === 0) return;
      const merged = new Uint8Array(pendingSize);
      let off = 0;
      for (const arr of pendingBytes) {
        merged.set(arr, off);
        off += arr.byteLength;
      }
      pendingBytes = [];
      pendingSize = 0;
      await fetch('/tour-chunk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: merged,
      });
    };

    const encoder = new VideoEncoder({
      output: (chunk, meta) => {
        if (!avcc && meta && meta.decoderConfig && meta.decoderConfig.description) {
          avcc = Array.from(new Uint8Array(meta.decoderConfig.description));
        }
        const buf = new Uint8Array(chunk.byteLength);
        chunk.copyTo(buf);
        pendingBytes.push(buf);
        pendingSize += buf.byteLength;
        samples.push([buf.byteLength, chunk.type === 'key' ? 1 : 0]);
      },
      error: (err) => {
        encError = String(err);
      },
    });
    encoder.configure(encoderCfg);

    const totalFrames = Math.round(TOUR_DURATION * fps);
    const dt = 1.0 / fps;
    const durUs = Math.round(1_000_000 / fps);
    const t0Wall = performance.now();

    for (let i = 0; i < totalFrames; i++) {
      if (encError) break;

      // Deterministic fixed-timestep simulation (zero jitter, zero dropped frames!)
      this.sm.elapsed += dt;
      this.update(dt);
      if (!this.active) this.active = true; // keep compositeFrame active through last frame

      this.sm.world.update(this.sm.elapsed);
      this.sm.study.update(this.sm.elapsed, 1.0);
      this.sm.glass.update(this.sm.elapsed);

      this.sm.glass.captureTransmission(this.sm.renderer, this.sm.scene, this.sm.camera);
      this.sm.post.setFocusDistance(this.sm.cameraController.getFocusDistance());
      this.sm.post.render(this.sm.elapsed);
      this.compositeFrame();

      const vf = new VideoFrame(this.compCanvas, {
        timestamp: Math.round(i * (1_000_000 / fps)),
        duration: durUs,
      });
      encoder.encode(vf, { keyFrame: i % fps === 0 });
      vf.close();

      // Backpressure so GPU & VideoToolbox encoder never stall or overrun memory
      while (encoder.encodeQueueSize > 8 && !encError) {
        await new Promise((r) => setTimeout(r, 2));
      }

      if (pendingSize >= 1_500_000) {
        await flushChunks();
      }

      if (i > 0 && (i % 60 === 0 || i === totalFrames - 1)) {
        const wallS = (performance.now() - t0Wall) / 1000;
        const rFps = (i + 1) / Math.max(wallS, 0.001);
        await fetch('/tour-progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frame: i + 1,
            totalFrames,
            pct: Number((((i + 1) / totalFrames) * 100).toFixed(1)),
            renderFps: Number(rFps.toFixed(2)),
            elapsedS: Number(wallS.toFixed(1)),
          }),
        });
      }
    }

    await encoder.flush();
    encoder.close();
    await flushChunks();

    await fetch('/tour-finish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        width,
        height,
        fps,
        avcC: avcc || [],
        samples,
        error: encError,
      }),
    });

    this.active = false;
    this.offlineRunning = false;
  }

  _restoreViewport() {
    if (!this._savedState) return;
    this.sm.unlockRenderSize();
    this.sm.setQuality(this._savedState.qualityKey);
    this.sm.cameraController.orbit.enabled = this._prevOrbitEnabled;
    this.sm.cameraController.resetCamera(true);
    this.sm.lighting.resetLighting();
    this._savedState = null;
  }
}
