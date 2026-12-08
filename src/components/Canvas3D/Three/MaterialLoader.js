import * as THREE from "three";

export default class MaterialLoader {
  constructor(renderer) {
    this.renderer = renderer;
    this.textureLoader = new THREE.TextureLoader();
    this.maxAnisotropy = renderer?.capabilities?.getMaxAnisotropy?.() || 1;
    this.textureCache = new Map();
    this.texturePending = new Map();
    this.materialCache = new Map();
    this.materialPending = new Map();
    this.previewCache = new Map(); // path -> progressiveMaterial
  }

  load(material, onStart = () => { }, onComplete = () => { }, onProgressive = null) {
    onStart();

    const key = this._buildMaterialKey(material);
    if (this.materialCache.has(key)) {
      this._emitComplete(onComplete, this.materialCache.get(key));
      return;
    }

    if (this.materialPending.has(key)) {
      const pGroup = this.materialPending.get(key);
      pGroup.push({ onComplete, onProgressive });

      // If a preview is already ready for this material, notify the new joiner immediately
      if (onProgressive && material.preview && this.previewCache.has(material.preview)) {
        onProgressive(this.previewCache.get(material.preview));
      }
      return;
    }

    this.materialPending.set(key, [{ onComplete, onProgressive }]);

    // --- Progressive Loading Hook ---
    if (onProgressive && material.preview) {
      // If we already have a preview in cache, fire it immediately
      if (this.previewCache.has(material.preview)) {
        onProgressive(this.previewCache.get(material.preview));
      } else {
        this._loadTexture(material.preview, THREE.SRGBColorSpace).then(thumb => {
          const progressiveMaterial = {
            colorMaps: [thumb],
            normalMaps: [],
            roughnessMaps: [],
            roughnessValue: material.roughnessValue || 0.5,
            isPreview: true
          };
          this.previewCache.set(material.preview, progressiveMaterial);

          // Notify ALL pendings currently waiting for this material
          const pendings = this.materialPending.get(key) || [];
          pendings.forEach(p => {
            if (p.onProgressive) p.onProgressive(progressiveMaterial);
          });
        });
      }
    }

    let paths = material?.textures || {};
    let colors = paths.color || [];
    let normals = paths.normal || [];
    let roughnesses = paths.roughness || [];

    let colorMaps = [];
    let normalMaps = [];
    let roughnessMaps = [];

    const tasks = [];

    colors.forEach((path, index) => {
      tasks.push(
        this._loadTexture(path, THREE.SRGBColorSpace).then((texture) => {
          colorMaps[index] = texture;
        }),
      );
    });

    if (normals.length > 0) {
      normals.forEach((path, index) => {
        tasks.push(
          this._loadTexture(path, THREE.NoColorSpace).then((texture) => {
            normalMaps[index] = texture;
          }),
        );
      });
    }

    if (roughnesses.length > 0) {
      roughnesses.forEach((path, index) => {
        tasks.push(
          this._loadTexture(path, THREE.NoColorSpace).then((texture) => {
            roughnessMaps[index] = texture;
          }),
        );
      });
    }

    Promise.all(tasks)
      .then(() => {
        const loadedMaterial = {
          colorMaps,
          normalMaps,
          roughnessMaps,
          roughnessValue: material.roughnessValue,
        };

        this.materialCache.set(key, loadedMaterial);

        const pendings = this.materialPending.get(key) || [];
        this.materialPending.delete(key);
        pendings.forEach(p => this._emitComplete(p.onComplete, loadedMaterial));
      })
      .catch((error) => {
        console.error("MaterialLoader load failed:", material?.name, error);
        const pendings = this.materialPending.get(key) || [];
        this.materialPending.delete(key);
        // Keep UI responsive: return an empty payload so callers can complete loading state.
        const fallback = {
          colorMaps: [],
          normalMaps: [],
          roughnessMaps: [],
          roughnessValue: material?.roughnessValue,
        };
        pendings.forEach(p => this._emitComplete(p.onComplete, fallback));
      });
  }

  _emitComplete(callback, payload) {
    // Defer completion by one macrotask so Vue can render the transient
    // loading state before it flips back to completed.
    setTimeout(() => {
      callback(payload);
    }, 0);
  }

  _buildMaterialKey(material) {
    const name = material?.name || "unnamed";
    const textures = material?.textures || {};
    return JSON.stringify({
      name,
      color: textures.color || [],
      normal: textures.normal || [],
      roughness: textures.roughness || [],
      roughnessValue: material?.roughnessValue ?? null,
    });
  }

  _loadTexture(path, colorSpace) {
    const textureKey = `${path}|${colorSpace}`;

    if (this.textureCache.has(textureKey)) {
      return Promise.resolve(this.textureCache.get(textureKey));
    }

    if (this.texturePending.has(textureKey)) {
      return this.texturePending.get(textureKey);
    }

    const loadPromise = new Promise((resolve, reject) => {
      // Use ImageBitmapLoader to decode in the background and prevent VR main-thread locks
      const loader = new THREE.ImageBitmapLoader();
      loader.setOptions({ imageOrientation: "flipY" }); // TextureLoader does flipY by default

      loader.load(
        path,
        (imageBitmap) => {
          // Wrap the ImageBitmap in a THREE.Texture
          const loadedTexture = new THREE.Texture(imageBitmap);
          loadedTexture.colorSpace = colorSpace;
          loadedTexture.anisotropy = this.maxAnisotropy;
          loadedTexture.minFilter = THREE.LinearMipmapLinearFilter;
          loadedTexture.magFilter = THREE.LinearFilter;
          loadedTexture.generateMipmaps = true;
          loadedTexture.needsUpdate = true;

          this.textureCache.set(textureKey, loadedTexture);
          this.texturePending.delete(textureKey);
          resolve(loadedTexture);
        },
        undefined,
        (err) => {
          this.texturePending.delete(textureKey);
          reject(err);
        },
      );
    });

    this.texturePending.set(textureKey, loadPromise);
    return loadPromise;
  }
}
