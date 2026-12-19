/**
 * PostProcessing — Optimized linear HDR EffectComposer cinematic chain:
 *  1. RenderPass (main scene including live-refracted GlassSphere)
 *  2. Half-res, 12-sample glass-safe SSAOPass (~10.7x faster than full-res 32-sample!)
 *  3. Half-res UnrealBloomPass (~4x faster silky bloom on windows, rose window & lamp bulb)
 *  4. SMAAPass (crisp spires, bridge arches, window mullions)
 *  5. CinematicFinishPass (8-tap depth-guarded Vogel DoF reusing SSAO's existing DepthTexture
 *     — zero extra scene render pass! — plus warm grade, vignette & fine film grain)
 *  6. OutputPass (single ACESFilmicToneMapping + sRGBColorSpace conversion!)
 */

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

export const QUALITY_PROFILES = {
  performance: { label: 'Performance', dprCap: 1.0, transScale: 0.68, ssao: false, ssaoScale: 0.4, dof: false, bloom: true, smaa: false },
  balanced: { label: 'Balanced (Fast)', dprCap: 1.5, transScale: 0.72, ssao: true, ssaoScale: 0.5, dof: true, bloom: true, smaa: true },
  ultra: { label: 'Ultra (Max)', dprCap: 2.0, transScale: 1.0, ssao: true, ssaoScale: 1.0, dof: true, bloom: true, smaa: true },
};

export class PostProcessing {
  constructor(renderer, scene, camera, shaderLib, hiddenDuringDepth = [], qualityKey = 'balanced') {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.hiddenDuringDepth = hiddenDuringDepth;
    this.quality = QUALITY_PROFILES[qualityKey] || QUALITY_PROFILES.balanced;

    const size = new THREE.Vector2();
    renderer.getSize(size);
    const pr = renderer.getPixelRatio();
    const w = Math.max(2, Math.floor(size.x * pr));
    const h = Math.max(2, Math.floor(size.y * pr));

    this.rt = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.composer = new EffectComposer(renderer, this.rt);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(size.x, size.y);

    // 1. Base HDR render pass
    this.renderPass = new RenderPass(scene, camera);
    this.composer.addPass(this.renderPass);

    // 2. Half-res 12-sample glass-safe SSAO (hides transparent glass, steam, smoke & dust!)
    const sw = Math.max(2, Math.floor(w * this.quality.ssaoScale));
    const sh = Math.max(2, Math.floor(h * this.quality.ssaoScale));
    this.ssaoPass = new SSAOPass(scene, camera, sw, sh, 12);
    this.ssaoPass.kernelRadius = 0.22;
    this.ssaoPass.minDistance = 0.002;
    this.ssaoPass.maxDistance = 0.075;
    this.ssaoPass.output = SSAOPass.OUTPUT.Default;
    const origSSAORender = this.ssaoPass.render.bind(this.ssaoPass);
    this.ssaoPass.render = (r, wb, rb, dt, ma) => {
      const prevVis = this.hiddenDuringDepth.map((o) => o.visible);
      this.hiddenDuringDepth.forEach((o) => { o.visible = false; });
      origSSAORender(r, wb, rb, dt, ma);
      this.hiddenDuringDepth.forEach((o, i) => { o.visible = prevVis[i]; });
    };
    this.ssaoPass.enabled = this.quality.ssao;
    this.composer.addPass(this.ssaoPass);

    // 3. Half-res UnrealBloomPass (4x faster silky glow on windows & lamp bulb)
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.max(2, Math.floor(size.x * 0.5)), Math.max(2, Math.floor(size.y * 0.5))),
      0.14,
      0.32,
      1.48
    );
    this.bloomPass.enabled = this.quality.bloom;
    this.composer.addPass(this.bloomPass);

    // 4. Crisp SMAA edge antialiasing
    this.smaaPass = new SMAAPass(w, h);
    this.smaaPass.enabled = this.quality.smaa;
    this.composer.addPass(this.smaaPass);

    // 5. Combined fast 8-tap depth-aware Vogel DoF (reuses SSAO's depth!) + grade/vignette/grain
    this.finishPass = new ShaderPass(shaderLib.CinematicFinishShader);
    this.finishPass.uniforms.tDepth.value = this.ssaoPass.normalRenderTarget.depthTexture;
    this.finishPass.uniforms.uHasDepth.value = this.quality.ssao && this.quality.dof ? 1.0 : 0.0;
    this.finishPass.uniforms.uCameraNear.value = camera.near;
    this.finishPass.uniforms.uCameraFar.value = camera.far;
    this.finishPass.uniforms.uResolution.value.set(w, h);
    this.composer.addPass(this.finishPass);

    // 6. Single ACESFilmic + sRGB OutputPass
    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);
  }

  setQuality(qualityKey, width, height, pixelRatio) {
    this.quality = QUALITY_PROFILES[qualityKey] || QUALITY_PROFILES.balanced;
    this.ssaoPass.enabled = this.quality.ssao;
    this.bloomPass.enabled = this.quality.bloom;
    this.smaaPass.enabled = this.quality.smaa;
    this.finishPass.uniforms.uHasDepth.value = this.quality.ssao && this.quality.dof ? 1.0 : 0.0;
    this.setSize(width, height, pixelRatio);
  }

  setFocusDistance(dist) {
    const u = this.finishPass.uniforms;
    u.uFocusDist.value = dist;
    // Soften DoF blur smoothly when zoomed right inside the village
    const closeT = THREE.MathUtils.clamp((dist - 3.6) / 5.5, 0.0, 1.0);
    u.uDofAmount.value = 0.0024 * closeT;
  }

  setSize(width, height, pixelRatio) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    const w = Math.max(2, Math.floor(width * pixelRatio));
    const h = Math.max(2, Math.floor(height * pixelRatio));
    const sw = Math.max(2, Math.floor(w * this.quality.ssaoScale));
    const sh = Math.max(2, Math.floor(h * this.quality.ssaoScale));
    this.ssaoPass.setSize(sw, sh);
    this.bloomPass.resolution.set(Math.max(2, Math.floor(width * 0.5)), Math.max(2, Math.floor(height * 0.5)));
    this.smaaPass.setSize(w, h);
    this.finishPass.uniforms.tDepth.value = this.ssaoPass.normalRenderTarget.depthTexture;
    this.finishPass.uniforms.uResolution.value.set(w, h);
  }

  render(elapsed) {
    this.finishPass.uniforms.uTime.value = elapsed;
    this.composer.render();
  }

  dispose() {
    this.rt.dispose();
    if (this.composer.dispose) this.composer.dispose();
  }
}
