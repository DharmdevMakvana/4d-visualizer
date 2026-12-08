import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
// import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

export default class AssetLoader {
  constructor(sources, onProgress) {
    this.sources = sources;
    this.onProgress = onProgress;

    this.loadedAssets = {};

    this.loaded = 0;
    this.toLoad = this.sources.length;
    this.callbacks = [];

    this.setLoaders();
    this.loadAssets();
  }

  setLoaders() {
    this.loadingManager = new THREE.LoadingManager();

    this.textureLoader = new THREE.TextureLoader(this.loadingManager);
    this.cubeTextureLoader = new THREE.CubeTextureLoader(this.loadingManager);
    this.gltfLoader = new GLTFLoader(this.loadingManager);

    this.loadingManager.onProgress = (assetName, progress, total) => {
      this.onProgress(assetName, progress, total);
    };
  }

  loadAssets() {
    this.sources.forEach((asset) => {
      switch (asset.type) {
        case "texture":
          let texture = this.textureLoader.load(asset.url);
          texture.flipY = false;
          texture.colorSpace = THREE.SRGBColorSpace;

          this.loadedAssets[asset.name] = texture;
          if (Object.keys(asset).includes("flipY")) {
            texture.flipY = asset.flipY;
          }
          this.checkLoaded();
          break;

        case "cubeTexture":
          this.loadedAssets[asset.name] = this.cubeTextureLoader.load(
            asset.url,
          );
          this.checkLoaded();
          break;

        case "gltf":
          this.gltfLoader.load(asset.url, (gltf) => {
            this.loadedAssets[asset.name] = gltf;
            this.checkLoaded();
          });
          break;
      }
    });
  }

  checkLoaded() {
    this.loaded++;
    if (this.loaded == this.toLoad) {
      this.callbacks.forEach((callback) => {
        callback(this.loadedAssets);
      });
    }
  }

  onLoad(callback) {
    if (this.loaded == this.toLoad) {
      callback(this.loadedAssets);
    } else {
      this.callbacks.push(callback);
    }
  }

  loadMaterial(material, onStart, onLoad) {
    onStart();

    let paths = material.textures;

    let colorMaps = [];
    let normalMaps = [];
    let roughnessMaps = [];

    let loaded = 0;
    let toLoad =
      paths.color.length + paths.normal.length + paths.roughness.length;
    let checkLoad = () => {
      loaded++;

      if (loaded == toLoad) {
        onLoad({ colorMaps, normalMaps, roughnessMaps });
      }
    };

    paths.color.forEach((path, index) => {
      this.textureLoader.load(path, (loadedTexture) => {
        colorMaps[index] = loadedTexture;
        checkLoad();
      });
    });

    paths.normal.forEach((path, index) => {
      this.textureLoader.load(path, (loadedTexture) => {
        normalMaps[index] = loadedTexture;
        checkLoad();
      });
    });

    paths.roughness.forEach((path, index) => {
      this.textureLoader.load(path, (loadedTexture) => {
        roughnessMaps[index] = loadedTexture;
        checkLoad();
      });
    });

    // onStart();

    // types.forEach((textureName) => {
    //   let path = `materials/${name}/${name}_${textureName}.jpg`;
    //   this.textureLoader.load(path, (loadedTexture) => {
    //     textureSet[textureName] = loadedTexture;
    //     loaded++;

    //     if (loaded == toLoad) {
    //       onLoad(textureSet);
    //     }
    //   });
    // });
  }
}
