// AnimatedLoadingText.js
// Three.js utility for animated 'Material loading...' text with animated dots
// Uses troika-three-text for crisp text rendering

import { Text } from 'troika-three-text';
import * as THREE from 'three';

export class AnimatedLoadingText {
  constructor({
    text = 'Loading material',
    position = new THREE.Vector3(0, 0, 0),
    color = '#fff',
    fontSize = 0.15,
    surface = null,
    targetPoint = null,
    targetNormal = null,
    camera = null,
    scene = null,
  }) {
    this.baseText = text;
    this.dots = 0;
    this.targetPoint = targetPoint;
    this.targetNormal = targetNormal;
    this.textMesh = new Text();
    this.textMesh.text = this.baseText + '...';
    this.textMesh.fontSize = fontSize;
    this.textMesh.color = color;
    this.textMesh.anchorX = 'center';
    this.textMesh.anchorY = 'middle';
    this.textMesh.position.copy(position);
    this.textMesh.depthOffset = -500; // Aggressive pull towards camera
    this.textMesh.renderOrder = 9999;
    this.textMesh.material.depthTest = false;
    this.textMesh.material.depthWrite = false; // Prevent clipping into thin walls
    this.textMesh.material.transparent = true;
    this.textMesh.outlineWidth = 0.005;
    this.textMesh.outlineColor = '#000';
    this.textMesh.outlineBlur = 0.002;
    this.textMesh.sync();
    this.surface = surface;
    this.camera = camera;
    this.scene = scene;
    this._interval = null;
    this._elapsed = 0;
    this._visible = false;
  }

  show() {
    if (this.scene && !this.scene.children.includes(this.textMesh)) {
      this.scene.add(this.textMesh);
    }
    this._visible = true;
    this._elapsed = 0;
    this.dots = 0;
    this._startAnimation();
  }

  hide() {
    if (this.scene && this.scene.children.includes(this.textMesh)) {
      this.scene.remove(this.textMesh);
    }
    this._visible = false;
    this._stopAnimation();
  }

  _startAnimation() {
    if (this._interval) return;
    this._interval = setInterval(() => {
      this.dots = (this.dots + 1) % 4;
      this.textMesh.text = this.baseText + '.'.repeat(this.dots || 1);
      this.textMesh.sync();
    }, 400);
  }

  _stopAnimation() {
    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
  }

  updatePosition() {
    if (this.targetPoint) {
      this.textMesh.position.copy(this.targetPoint);
      // Offset along normal if available to prevent clipping
      if (this.targetNormal) {
        this.textMesh.position.addScaledVector(this.targetNormal, 0.10); // 10cm offset
      }
    } else {
      if (!this.surface || !this.surface.mesh) return;
      const surfaceWorldPos = new THREE.Vector3();
      this.surface.mesh.getWorldPosition(surfaceWorldPos);
      this.textMesh.position.copy(surfaceWorldPos);
      this.textMesh.position.y += 0.2;
    }

    // Face the camera
    if (this.camera) {
      this.textMesh.lookAt(this.camera.position);
    }
  }

  update() {
    if (!this._visible) return;
    this.updatePosition();
  }

  dispose() {
    this.hide();
    this.textMesh.geometry.dispose();
    if (this.textMesh.material && typeof this.textMesh.material.dispose === 'function') {
      this.textMesh.material.dispose();
    }
  }
}
