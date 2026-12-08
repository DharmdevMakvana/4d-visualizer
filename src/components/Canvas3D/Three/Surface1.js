import * as THREE from "three";
import MeshReflectorMaterial from "@/libs/MeshReflectorMaterial";
import {
  getAverageRoughness,
  getAverageBrightness,
} from "@/utils/material";
import { inverseLerp, lerp } from "three/src/math/MathUtils.js";
import { createPattern } from "@/utils/layout";
import { getMeshSize2D } from "@/utils/surface";

const PARAMS = {
  defaultReflection: 0.9,
  defaultBlur: 2,
  lightMapIntensity: 3.5,
};

export default class Surface {
  constructor(three, node, options = {}) {
    this.three = three;
    this.node = node;

    this.name = node.name;
    this.materialId = options.materialId || 0;
    this.lightMap = options.lightMap || null;
    this.lightMapIntensity =
      options.lightMapIntensity || PARAMS.lightMapIntensity;
    this.materialSet = options.materialSet || "";

    this.setSizes();

    this.defaultState = {
      name: this.name,
      material: { name: "default" },
      layout: "default",
      rotation: 0,
      groutSize: 0,
      groutColor: "ffffff",
      materialSet: this.materialSet,
    };

    this.state = structuredClone(this.defaultState);

    this.setMesh();
    this.setLightMap();
  }

  setSizes() {
    this.sizes = getMeshSize2D(this.node);
  }

  setMesh() {
    let { renderer, camera, scene } = this.three;

    this.mesh = this.node.clone();

    let material = new MeshReflectorMaterial(
      renderer,
      camera,
      scene,
      this.mesh,
      this.sizes.clone().multiplyScalar(100), // m to cm
      {
        resolution: 512,
        blur: [320, 160],
        mixBlur: 0.2,
        // mixContrast: 0,
        mixStrength: 1,
        mixBlur: PARAMS.defaultBlur,
        mixContrast: PARAMS.defaultReflection,
        reflectorOffset: 0.001,
        depthScale: 0.2,
        minDepthThreshold: 0.9,
        maxDepthThreshold: 1,
        depthToBlurRatioBias: 0.15,
        mirror: 0,
        baseMaterial: this.three.assets["_default"].clone(),
      },
    );

    this.mesh.material = material;
    this.material = material;
    this.material.side = THREE.DoubleSide;
  }

  setLightMap() {
    if (this.lightMap) {
      this.material.lightMap = this.lightMap;
      this.material.lightMap.colorSpace = THREE.SRGBColorSpace;
      this.material.lightMapIntensity = this.lightMapIntensity * 1.2;
      this.material.lightMap.channel = 1;
      this.material.lightMap.flipY = false;
    }
    if (this.material.envMapIntensity !== undefined) {
      this.material.envMapIntensity = 0.35;
    }
  }

  updateMaterial(values, textures, pairTextures) {
    this.material.updateRotation(values.rotation);
    // if (values.rotation != this.state.rotation) {
    //   this.state = values;
    //   return;
    // }

    if (values.material.name != "default") {
      let maxAnisotropy = this.three.renderer.capabilities.getMaxAnisotropy();

      let materialSize = new THREE.Vector2().fromArray(values.material.size);

      if (this.pattern) {
        this.pattern.textures.color.dispose();

        if (this.pattern.textures.roughness) {
          this.pattern.textures.roughness.dispose();
        }

        if (this.pattern.textures.normal) {
          this.pattern.textures.normal.dispose();
        }

        this.pattern = null;
      }

      let pattern = createPattern(
        textures,
        values.layout,
        materialSize,
        values.groutSize * 0.1,
        `#${values.groutColor}`,
        maxAnisotropy,
        pairTextures,
      );

      this.pattern = pattern;

      let props = { textures: pattern.textures, size: pattern.size };
      if (!isNaN(textures.roughnessValue)) {
        props.roughnessValue = textures.roughnessValue;
      }

      this.material.updateMaterialProperties(props);

      if (textures.roughnessMaps.length > 0) {
        getAverageRoughness(
          textures.roughnessMaps[0],
          this.three.renderer,
        ).then((avgRoughness) => {
          this.material.reflectorProps.mixStrength = Math.max(
            0.6,
            2.0 - avgRoughness,
          );
        });
      } else {
        this.material.reflectorProps.mixStrength = Math.max(
          0.6,
          2.0 - textures.roughnessValue,
        );
      }

      this.material.needsUpdate = true;
    } else {
      this.material.updateMaterialProperties({
        size: new THREE.Vector2(50, 50),
      });
      // this.material.reflectorProps.mixContrast = PARAMS.defaultReflection;
      this.material.reflectorProps.mixStrength = 1;
      this.material.needsUpdate = true;
    }

    this.state = structuredClone(values);
  }

  reset() {
    this.updateMaterial(structuredClone(this.defaultState));
  }

  setLoadingVisuals(isLoading) {
    if (!this.mesh || !this.material) return;

    if (isLoading) {
      if (this._isVisualLoading) return;
      this._isVisualLoading = true;

      // Cache original material
      this._originalMaterial = this.mesh.material;

      // Create a noticeable placeholder material
      this._placeholderMaterial = new THREE.MeshStandardMaterial({
        color: 0x5b96c9,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide
      });

      this.mesh.material = this._placeholderMaterial;

      // Pulse the placeholder slightly
      this._pulseUpdater = (time) => {
        if (this._placeholderMaterial) {
          this._placeholderMaterial.opacity = 0.4 + (Math.sin(time * 10) + 1) * 0.2;
        }
      };
      this.three.renderList.push(this._pulseUpdater);

    } else {
      if (!this._isVisualLoading) return;
      this._isVisualLoading = false;

      const idx = this.three.renderList.indexOf(this._pulseUpdater);
      if (idx > -1) this.three.renderList.splice(idx, 1);
      this._pulseUpdater = null;

      // Restore original material
      if (this._originalMaterial) {
        this.mesh.material = this._originalMaterial;
      }

      if (this._placeholderMaterial) {
        this._placeholderMaterial.dispose();
        this._placeholderMaterial = null;
      }
    }
  }
}
