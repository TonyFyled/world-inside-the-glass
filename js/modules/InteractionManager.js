/**
 * InteractionManager — Raycaster-based landmark hover/click inspection
 * inside the miniature world and double-click camera focus.
 */

import * as THREE from 'three';

export class InteractionManager {
  constructor(camera, domElement, cameraController, landmarks = []) {
    this.camera = camera;
    this.domElement = domElement;
    this.cameraController = cameraController;
    this.landmarks = landmarks;

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.hovered = null;
    this.listeners = new Set();

    this._onMove = (e) => this._handleMove(e);
    this._onDblClick = (e) => this._handleDblClick(e);
    this._onClick = (e) => this._handleClick(e);

    this.domElement.addEventListener('pointermove', this._onMove);
    this.domElement.addEventListener('dblclick', this._onDblClick);
    this.domElement.addEventListener('click', this._onClick);
  }

  onSelect(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  _emit(landmark) {
    for (const fn of this.listeners) fn(landmark);
  }

  _pick(e) {
    const rect = this.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.landmarks, true);
    if (hits.length === 0) return null;
    const obj = hits[0].object;
    return obj.userData.landmark ? { info: obj.userData.landmark, point: hits[0].point } : null;
  }

  _handleMove(e) {
    if (this.cameraController.mode !== 'orbit') return;
    const hit = this._pick(e);
    this.domElement.style.cursor = hit ? 'pointer' : 'grab';
    this.hovered = hit;
  }

  _handleClick(e) {
    if (this.cameraController.mode !== 'orbit') return;
    const hit = this._pick(e);
    if (hit) this._emit(hit.info);
  }

  _handleDblClick(e) {
    if (this.cameraController.mode !== 'orbit') return;
    const hit = this._pick(e);
    if (hit) {
      this._emit(hit.info);
      this.cameraController.focusPoint(hit.point, hit.info.focusOffset);
    }
  }

  dispose() {
    this.domElement.removeEventListener('pointermove', this._onMove);
    this.domElement.removeEventListener('dblclick', this._onDblClick);
    this.domElement.removeEventListener('click', this._onClick);
    this.listeners.clear();
  }
}
