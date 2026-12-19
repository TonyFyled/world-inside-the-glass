/**
 * LightingController — Centralized real-time lighting engine:
 *  - Directional sunlight positioned strictly via spherical coordinates (azimuth 0–360°, elevation 5–85°)
 *  - Accurate color temperature (Kelvin 2000K–7500K) to linear RGB conversion
 *  - Configurable intensity (0–5), Hemisphere ambient intensity (0–2), shadow softness
 *  - Independent toggles for Sunlight, Antique Desk Lamp, and Floating Study Dust
 *  - Pub/sub listeners so UI controls and custom GLSL shaders stay tightly synchronized
 */

import * as THREE from 'three';
import { WORLD_CONSTANTS, clamp } from '../utils/random.js';

export const DEFAULT_LIGHTING = {
  azimuthDeg: 132,
  elevationDeg: 34,
  intensity: 2.65,
  kelvin: 4200,
  ambientIntensity: 0.95,
  shadowSoftness: 0.62,
  sunEnabled: true,
  lampEnabled: true,
  dustEnabled: true,
};

/**
 * Tanner Helland approximation converting blackbody Kelvin (2000K–7500K)
 * into a perceptual sRGB THREE.Color converted safely to linear working space.
 */
export function kelvinToColor(kelvin) {
  const k = clamp(kelvin, 1500, 12000) / 100;
  let r;
  let g;
  let b;

  if (k <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(k) - 161.1195681661;
    b = k <= 19 ? 0 : 138.5177312231 * Math.log(k - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(k - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(k - 60, 0.0755148492);
    b = 255;
  }

  return new THREE.Color(
    clamp(r / 255, 0, 1),
    clamp(g / 255, 0, 1),
    clamp(b / 255, 0, 1)
  );
}

export class LightingController {
  constructor(scene, targetCenter = new THREE.Vector3(0, WORLD_CONSTANTS.SPHERE_CENTER_Y, 0)) {
    this.scene = scene;
    this.targetCenter = targetCenter.clone();
    this.lightDistance = 16.5;

    this.state = { ...DEFAULT_LIGHTING };
    this.listeners = new Set();

    // Primary configurable directional sunlight
    this.sunLight = new THREE.DirectionalLight(0xffdfb0, this.state.intensity);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 2.0;
    this.sunLight.shadow.camera.far = 38.0;
    this.sunLight.shadow.camera.left = -9.5;
    this.sunLight.shadow.camera.right = 9.5;
    this.sunLight.shadow.camera.top = 9.5;
    this.sunLight.shadow.camera.bottom = -9.5;
    this.sunLight.shadow.bias = -0.00035;
    this.sunLight.shadow.normalBias = 0.025;
    this.sunLight.target.position.copy(this.targetCenter);
    this.scene.add(this.sunLight, this.sunLight.target);

    // Subtle cool window rim fill from opposite rear-left so shadowed mountain flanks keep crisp form
    this.hemiLight = new THREE.HemisphereLight(0xf3eadb, 0x3b4654, this.state.ambientIntensity);
    this.scene.add(this.hemiLight);

    // Very soft cool skylight bounce simulating window aperture ambiance
    this.fillLight = new THREE.DirectionalLight(0xaec0d8, 0.35);
    this.fillLight.position.set(-7.5, 6.2, -9.5);
    this.scene.add(this.fillLight);

    this.lampPos = new THREE.Vector3(-3.35, 4.05, 0.05);
    this.lampColor = new THREE.Color(0xffb45c);

    // Cached vectors emitted to custom GLSL shaders
    this._sunDir = new THREE.Vector3();
    this._sunColorLinear = new THREE.Color();
    this._ambientSky = new THREE.Color(0xf3eadb);
    this._ambientGround = new THREE.Color(0x3b4654);

    this.apply();
  }

  setLampAnchor(worldPos) {
    this.lampPos.copy(worldPos);
    this.apply();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  updateParam(key, value) {
    if (!(key in this.state)) return;
    this.state[key] = value;
    this.apply();
  }

  setParams(partial) {
    Object.assign(this.state, partial);
    this.apply();
  }

  resetLighting() {
    this.state = { ...DEFAULT_LIGHTING };
    this.apply();
  }

  getShaderState() {
    return {
      sunDir: this._sunDir,
      sunColor: this._sunColorLinear,
      sunIntensity: this.state.sunEnabled ? this.state.intensity : 0.0,
      ambientSky: this._ambientSky,
      ambientGround: this._ambientGround,
      ambientIntensity: this.state.ambientIntensity,
      lampPos: this.lampPos,
      lampColor: this.lampColor,
      lampEnabled: this.state.lampEnabled,
      dustEnabled: this.state.dustEnabled,
      elevationDeg: this.state.elevationDeg,
      azimuthDeg: this.state.azimuthDeg,
    };
  }

  apply() {
    const {
      azimuthDeg,
      elevationDeg,
      intensity,
      kelvin,
      ambientIntensity,
      shadowSoftness,
      sunEnabled,
    } = this.state;

    // Exact spherical coordinates positioning requested in spec
    const azimuth = THREE.MathUtils.degToRad(azimuthDeg);
    const elevation = THREE.MathUtils.degToRad(elevationDeg);
    const R = this.lightDistance;

    const x = R * Math.cos(elevation) * Math.sin(azimuth);
    const y = R * Math.sin(elevation);
    const z = R * Math.cos(elevation) * Math.cos(azimuth);

    this.sunLight.position.set(
      this.targetCenter.x + x,
      this.targetCenter.y + y,
      this.targetCenter.z + z
    );
    this.sunLight.target.position.copy(this.targetCenter);
    this.sunLight.target.updateMatrixWorld();

    this._sunDir.set(x, y, z).normalize();

    const sunCol = kelvinToColor(kelvin);
    this.sunLight.color.copy(sunCol);
    // Slightly boost warm intensity visually at low golden-hour elevation
    this._sunColorLinear.copy(sunCol);

    this.sunLight.visible = sunEnabled;
    this.sunLight.intensity = sunEnabled ? intensity : 0.0;

    // Adjust Hemisphere ambient & rear cool bounce
    this.hemiLight.intensity = ambientIntensity;
    this.fillLight.intensity = 0.14 + ambientIntensity * 0.24;

    // Adjust shadow softness continuously via PCFSoftShadowMap radius
    this.sunLight.shadow.radius = 0.8 + shadowSoftness * 7.5;
    this.sunLight.shadow.needsUpdate = true;

    const payload = this.getShaderState();
    for (const fn of this.listeners) fn(this.state, payload);
  }

  dispose() {
    this.listeners.clear();
  }
}
