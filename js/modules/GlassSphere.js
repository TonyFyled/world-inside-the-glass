/**
 * GlassSphere — High-resolution (128×128) transparent optical glass orb
 * encapsulating the miniature civilization. Performs a live off-screen
 * transmission capture every frame right before rendering the glass shell so
 * refraction, chromatic aberration, Fresnel reflections, and micro-imperfections
 * bend the real scene behind the glass in real time.
 */

import * as THREE from 'three';
import { WORLD_CONSTANTS, smoothstep } from '../utils/random.js';

export class GlassSphere {
  constructor(shaderLib, envMap = null) {
    this.shaderLib = shaderLib;
    this.radius = WORLD_CONSTANTS.SPHERE_RADIUS;
    this.center = new THREE.Vector3(0, WORLD_CONSTANTS.SPHERE_CENTER_Y, 0);

    this.geometry = new THREE.SphereGeometry(this.radius, 128, 128);
    this.material = shaderLib.createGlassMaterial(envMap);
    this.material.uniforms.uSphereCenter.value.copy(this.center);
    this.material.uniforms.uSphereRadius.value = this.radius;

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'GlassSphereShell';
    this.mesh.position.copy(this.center);
    this.mesh.renderOrder = 20;

    this.transmissionRT = null;
    this.resolutionScale = 0.55; // Half-res transmission target (~3.3x fewer shaded pixels, visually indistinguishable!)
    this._rtWidth = 0;
    this._rtHeight = 0;
    this._bufSize = new THREE.Vector2();
  }

  setResolutionScale(scale) {
    this.resolutionScale = THREE.MathUtils.clamp(scale, 0.35, 1.0);
    this._rtWidth = 0; // force clean resize on next capture
  }

  _ensureRenderTarget(renderer) {
    renderer.getDrawingBufferSize(this._bufSize);
    const fullW = Math.max(2, Math.floor(this._bufSize.x));
    const fullH = Math.max(2, Math.floor(this._bufSize.y));
    const w = Math.max(2, Math.floor(fullW * this.resolutionScale));
    const h = Math.max(2, Math.floor(fullH * this.resolutionScale));

    if (!this.transmissionRT || this._rtWidth !== w || this._rtHeight !== h) {
      if (this.transmissionRT) this.transmissionRT.dispose();
      this.transmissionRT = new THREE.WebGLRenderTarget(w, h, {
        type: THREE.HalfFloatType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      });
      this._rtWidth = w;
      this._rtHeight = h;
    }
    // Fragment gl_FragCoord is always in FULL drawing-buffer coordinates!
    this.material.uniforms.uResolution.value.set(fullW, fullH);
  }

  setEnvironmentMap(envMap) {
    if (envMap) {
      this.material.uniforms.tEnv.value = envMap;
      this.material.uniforms.uHasEnv.value = 1.0;
    }
  }

  /**
   * Renders the full opaque + transparent interior scene into transmissionRT
   * with the glass shell hidden so refraction bends real world geometry.
   */
  captureTransmission(renderer, scene, camera) {
    this._ensureRenderTarget(renderer);

    const distToCenter = camera.position.distanceTo(this.center);
    // Fade outer glass cleanly when zooming right inside the miniature world
    const fadeOpacity = smoothstep(this.radius - 0.12, this.radius + 0.42, distToCenter);
    this.material.uniforms.uOpacity.value = fadeOpacity;

    if (fadeOpacity <= 0.01) {
      this.mesh.visible = false;
      return;
    }

    const prevTarget = renderer.getRenderTarget();
    const prevToneMapping = renderer.toneMapping;

    // Keep linear HDR inside transmissionRT (OutputPass performs ACES + sRGB once!)
    renderer.toneMapping = THREE.NoToneMapping;
    this.mesh.visible = false;
    renderer.setRenderTarget(this.transmissionRT);
    renderer.clear();
    renderer.render(scene, camera);

    renderer.setRenderTarget(prevTarget);
    renderer.toneMapping = prevToneMapping;

    this.material.uniforms.tTransmission.value = this.transmissionRT.texture;
    this.mesh.visible = true;
  }

  update(elapsed) {
    this.material.uniforms.uTime.value = elapsed;
  }

  updateLighting({ sunDir, sunColor, sunIntensity, lampPos, lampColor, lampEnabled }) {
    this.material.uniforms.uSunDir.value.copy(sunDir);
    this.material.uniforms.uSunColor.value.copy(sunColor);
    this.material.uniforms.uSunIntensity.value = sunIntensity;
    this.material.uniforms.uLampPos.value.copy(lampPos);
    this.material.uniforms.uLampColor.value.copy(lampColor);
    this.material.uniforms.uLampEnabled.value = lampEnabled ? 1.0 : 0.0;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
    if (this.transmissionRT) this.transmissionRT.dispose();
  }
}
