import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/Addons.js";

export default class RoomLoader {
  constructor() {
    this.loadingManager = new THREE.LoadingManager();

    this.gltfLoader = new GLTFLoader(this.loadingManager);
    this.cubeTextureLoader = new THREE.CubeTextureLoader(this.loadingManager);
    this.textureLoader = new THREE.TextureLoader(this.loadingManager);
  }

  load(paths, onProgress, onComplete) {
    let assets = {};

    this.loadingManager.onProgress = (_, current, total) => {
      onProgress(current / total);
    };

    this.loadingManager.onLoad = () => {
      onComplete(assets);
    };

    this.gltfLoader.load(paths.modelPath, (gltf) => {
      assets["model"] = gltf;
    });

    this.cubeTextureLoader.load(paths.envmapPath, (envmap) => {
      assets["envmap"] = envmap;
    });

    assets.textures = {};
    for (let [key, value] of Object.entries(paths.texturePaths)) {
      this.textureLoader.load(value, (texture) => {
        assets.textures[key] = texture;
      });
    }

    assets.lightMaps = {};
    for (let [key, value] of Object.entries(paths.lightMapPaths)) {
      this.textureLoader.load(value, (texture) => {
        assets.lightMaps[key] = texture;
      });
    }
  }
}
