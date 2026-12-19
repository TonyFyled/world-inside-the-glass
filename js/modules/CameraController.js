/**
 * CameraController — Dual-mode interactive camera rig:
 *  - Orbital mode (OrbitControls: damping 0.06, 360° orbit, touch pinch/pan/rotate,
 *    desk-floor clamp, close-up zoom right inside the miniature world, wide study view)
 *  - Free Exploration mode (PointerLockControls: WASD + Shift sprint + Esc exit +
 *    collision boundaries against walls, desk slab, and wooden pedestal)
 *  - 7 smooth-interpolated camera presets + smooth transitions when toggling modes
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { WORLD_CONSTANTS, clamp } from '../utils/random.js';

export const CAMERA_PRESETS = {
  default: {
    label: 'Default View',
    pos: [0.55, 4.35, 14.35],
    target: [0.0, 3.10, 0.0],
  },
  front: {
    label: 'Front View',
    pos: [0.0, 3.55, 12.6],
    target: [0.0, 3.22, 0.0],
  },
  left: {
    label: 'Left View',
    pos: [-11.2, 4.4, 6.2],
    target: [0.0, 3.15, 0.0],
  },
  right: {
    label: 'Right View',
    pos: [11.2, 4.4, 6.2],
    target: [0.0, 3.15, 0.0],
  },
  elevated: {
    label: 'Elevated View',
    pos: [3.2, 10.6, 10.4],
    target: [0.0, 2.75, 0.0],
  },
  closeup: {
    label: 'Miniature Close-Up',
    pos: [0.42, 3.75, 4.95],
    target: [0.05, 3.15, -0.05],
  },
  wide: {
    label: 'Wide Study View',
    pos: [-2.8, 5.8, 17.2],
    target: [0.0, 2.95, -1.0],
  },
};

export class CameraController {
  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;
    this.mode = 'orbit'; // 'orbit' | 'free'
    this.activePreset = 'default';

    // Orbital controls configured per specification
    this.orbit = new OrbitControls(camera, domElement);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.06;
    this.orbit.rotateSpeed = 0.72;
    this.orbit.zoomSpeed = 0.88;
    this.orbit.panSpeed = 0.68;
    this.orbit.minDistance = 1.65; // zoom right inside sphere to inspect buildings!
    this.orbit.maxDistance = 22.0;
    this.orbit.minPolarAngle = 0.14;
    this.orbit.maxPolarAngle = Math.PI * 0.56; // prevent diving below desk
    this.orbit.screenSpacePanning = false;
    this.orbit.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };

    // Free exploration first-person controls
    this.fpControls = new PointerLockControls(camera, domElement);
    this.moveState = { forward: false, backward: false, left: false, right: false, shift: false };
    this.velocity = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);

    // Smooth camera interpolation state
    this.transition = null;
    this.listeners = new Set();

    // Set initial hero reference composition (sphere ~60% of frame height!)
    this.camera.position.set(...CAMERA_PRESETS.default.pos);
    this.orbit.target.set(...CAMERA_PRESETS.default.target);
    this.orbit.update();

    this._bindEvents();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit() {
    for (const fn of this.listeners) fn({ mode: this.mode, preset: this.activePreset, locked: this.fpControls.isLocked });
  }

  _bindEvents() {
    // Cancel preset animation if user manually interacts
    this.domElement.addEventListener('pointerdown', () => {
      if (this.mode === 'orbit') this.transition = null;
    });
    this.domElement.addEventListener('wheel', () => {
      if (this.mode === 'orbit') this.transition = null;
    }, { passive: true });

    this._onKeyDown = (e) => {
      if (e.target && ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName)) return;
      switch (e.code) {
        case 'KeyW': this.moveState.forward = true; break;
        case 'KeyS': this.moveState.backward = true; break;
        case 'KeyA': this.moveState.left = true; break;
        case 'KeyD': this.moveState.right = true; break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.moveState.shift = true; break;
        case 'KeyR':
          this.resetCamera(); break;
      }
    };

    this._onKeyUp = (e) => {
      switch (e.code) {
        case 'KeyW': this.moveState.forward = false; break;
        case 'KeyS': this.moveState.backward = false; break;
        case 'KeyA': this.moveState.left = false; break;
        case 'KeyD': this.moveState.right = false; break;
        case 'ShiftLeft':
        case 'ShiftRight':
          this.moveState.shift = false; break;
      }
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);

    this.fpControls.addEventListener('lock', () => this._emit());
    this.fpControls.addEventListener('unlock', () => {
      this.velocity.set(0, 0, 0);
      this._emit();
    });
  }

  setMode(newMode) {
    if (newMode === this.mode) return;
    this.mode = newMode;
    this.transition = null;

    if (newMode === 'free') {
      this.orbit.enabled = false;
      // Gently glide slightly back if very close, otherwise keep exact camera pose!
      this.fpControls.lock();
    } else {
      if (this.fpControls.isLocked) this.fpControls.unlock();
      this.orbit.enabled = true;
      // Project a clean orbit focal point ahead along current look vector (or sphere center)
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const sphereCenter = new THREE.Vector3(0, WORLD_CONSTANTS.SPHERE_CENTER_Y, 0);
      const targetPos = this.camera.position.distanceTo(sphereCenter) < 16
        ? sphereCenter
        : this.camera.position.clone().addScaledVector(dir, 8.0);
      this.transition = {
        elapsed: 0,
        duration: 0.75,
        startPos: this.camera.position.clone(),
        endPos: this.camera.position.clone(),
        startTarget: this.orbit.target.clone(),
        endTarget: targetPos,
      };
    }
    this._emit();
  }

  requestPointerLock() {
    if (this.mode === 'free' && !this.fpControls.isLocked) {
      this.fpControls.lock();
    }
  }

  goToPreset(presetKey, instant = false) {
    const preset = CAMERA_PRESETS[presetKey] || CAMERA_PRESETS.default;
    this.activePreset = presetKey;
    if (this.mode !== 'orbit') {
      this.mode = 'orbit';
      if (this.fpControls.isLocked) this.fpControls.unlock();
      this.orbit.enabled = true;
    }

    const endPos = new THREE.Vector3(...preset.pos);
    const endTarget = new THREE.Vector3(...preset.target);

    if (instant) {
      this.transition = null;
      this.camera.position.copy(endPos);
      this.orbit.target.copy(endTarget);
      this.orbit.update();
    } else {
      this.transition = {
        elapsed: 0,
        duration: 1.05,
        startPos: this.camera.position.clone(),
        endPos,
        startTarget: this.orbit.target.clone(),
        endTarget,
      };
    }
    this._emit();
  }

  focusPoint(worldPoint, offset = new THREE.Vector3(0.4, 0.4, 2.2)) {
    if (this.mode !== 'orbit') this.setMode('orbit');
    this.transition = {
      elapsed: 0,
      duration: 0.9,
      startPos: this.camera.position.clone(),
      endPos: worldPoint.clone().add(offset),
      startTarget: this.orbit.target.clone(),
      endTarget: worldPoint.clone(),
    };
  }

  zoomBy(factor) {
    if (this.mode !== 'orbit') return;
    this.transition = null;
    const offset = this.camera.position.clone().sub(this.orbit.target);
    const newLen = clamp(offset.length() * factor, this.orbit.minDistance, this.orbit.maxDistance);
    offset.setLength(newLen);
    this.camera.position.copy(this.orbit.target).add(offset);
    this.orbit.update();
  }

  resetCamera(instant = false) {
    this.goToPreset('default', instant);
  }

  getFocusDistance() {
    return this.camera.position.distanceTo(this.orbit.target);
  }

  update(dt) {
    const safeDt = Math.min(dt, 0.05);

    if (this.transition) {
      this.transition.elapsed += safeDt;
      const t = clamp(this.transition.elapsed / this.transition.duration, 0, 1);
      // Smooth cubic ease-in-out
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.camera.position.lerpVectors(this.transition.startPos, this.transition.endPos, ease);
      this.orbit.target.lerpVectors(this.transition.startTarget, this.transition.endTarget, ease);
      if (t >= 1) this.transition = null;
    }

    if (this.mode === 'orbit') {
      this.orbit.update();
      // Keep camera safely above desk surface & inside room walls
      if (this.camera.position.y < WORLD_CONSTANTS.DESK_TOP_Y + 0.55) {
        this.camera.position.y = WORLD_CONSTANTS.DESK_TOP_Y + 0.55;
      }
      this.camera.position.x = clamp(this.camera.position.x, -12.8, 12.8);
      this.camera.position.z = clamp(this.camera.position.z, -9.2, 17.4);
      this.camera.position.y = clamp(this.camera.position.y, 0.55, 13.5);
    } else if (this.mode === 'free') {
      // Smooth WASD movement with inertia & collision boundaries
      const speed = this.moveState.shift ? 8.5 : 4.2;
      this.camera.getWorldDirection(this._forward);
      this._right.crossVectors(this._forward, this._up).normalize();

      const desired = new THREE.Vector3();
      if (this.moveState.forward) desired.add(this._forward);
      if (this.moveState.backward) desired.sub(this._forward);
      if (this.moveState.right) desired.add(this._right);
      if (this.moveState.left) desired.sub(this._right);
      if (desired.lengthSq() > 0) desired.normalize().multiplyScalar(speed);

      this.velocity.lerp(desired, clamp(safeDt * 8.0, 0, 1));
      const nextPos = this.camera.position.clone().addScaledVector(this.velocity, safeDt);

      // Room boundaries
      nextPos.x = clamp(nextPos.x, -12.6, 12.6);
      nextPos.z = clamp(nextPos.z, -9.2, 16.8);
      nextPos.y = clamp(nextPos.y, WORLD_CONSTANTS.DESK_TOP_Y + 0.65, 13.2);

      // Collision push-out around wooden pedestal base (prevents clipping solid plinth)
      const pedDist = Math.hypot(nextPos.x, nextPos.z);
      if (nextPos.y < 1.15 && pedDist < 3.05) {
        const push = 3.05 / Math.max(pedDist, 0.001);
        nextPos.x *= push;
        nextPos.z *= push;
      }

      // Soft bump boundary around left lamp base & right book stack
      if (nextPos.y < 1.8 && Math.hypot(nextPos.x + 5.25, nextPos.z + 0.65) < 1.45) {
        const ang = Math.atan2(nextPos.z + 0.65, nextPos.x + 5.25);
        nextPos.x = -5.25 + Math.cos(ang) * 1.45;
        nextPos.z = -0.65 + Math.sin(ang) * 1.45;
      }

      this.camera.position.copy(nextPos);
    }
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.orbit.dispose();
    this.fpControls.dispose();
    this.listeners.clear();
  }
}
