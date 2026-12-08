import * as THREE from "three";
import * as lil from "three/examples/jsm/libs/lil-gui.module.min.js";
import Stats from "three/examples/jsm/libs/stats.module.js";
import RoomLoader from "./RoomLoader";
import MaterialLoader from "./MaterialLoader";
import { AnimatedLoadingText } from "./AnimatedLoadingText";
import VRMenuManager from "./VRMenuManager";
import VRLocomotion from "./VRLocomotion";
import VRConsole from "./VRConsole";
import VRRoomSelection from "./VRRoomSelection";
import RecorderManager from "./RecorderManager";
import InteractionManager from "./InteractionManager";
import XRSessionManager from "./XRSessionManager";

const params = {
  outputColorSpace: THREE.SRGBColorSpace,
  toneMapping: THREE.CineonToneMapping,
  toneMappingExposure: 1.2,
};

export default class Three {
  constructor(container, options) {
    this.container = container;
    this.canvas = this.container.querySelector("canvas");

    this.vueActions = options.vueActions || {};

    this.rooms = {};
    this.currentRoom = null;
    this.roomLoader = new RoomLoader();

    this.materials = {};
    this.materialsLoading = {};

    this.sizes = {
      width: this.container.offsetWidth,
      height: this.container.offsetHeight,
    };

    this.scene = new THREE.Scene();
    // this.scene.add(new THREE.AxesHelper(5));

    this.playerRig = new THREE.Group();
    this.playerRig.name = "PlayerRig";
    this.scene.add(this.playerRig);

    this._buildVrLobby();

    this.camera = new THREE.PerspectiveCamera(
      50,
      this.sizes.width / this.sizes.height,
      0.01,
      1000,
    );
    this.camera.position.set(5, 5, 5);
    this.camera.lookAt(0, 0, 0);

    this.playerRig.add(this.camera);

    const uiAmbient = new THREE.AmbientLight(0xffffff, 1.2);
    this.playerRig.add(uiAmbient);

    const uiLight = new THREE.DirectionalLight(0xffffff, 2.5);
    uiLight.position.set(0, 2, 0.5);
    uiLight.target = this.camera;
    this.playerRig.add(uiLight);

    // this.controls = new OrbitControls(this.camera, this.container);
    // this.controls.enableDamping = true;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setSize(this.sizes.width, this.sizes.height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.outputColorSpace = params.outputColorSpace;
    this.renderer.toneMapping = params.toneMapping;
    this.renderer.toneMappingExposure = params.toneMappingExposure;

    this.renderer.toneMappingExposure = params.toneMappingExposure;

    this.materialLoader = new MaterialLoader(this.renderer);

    this.debug = window.location.hash == "#panel";

    if (this.debug) {
      this._setPanel();
    }

    this.assets = {};
    let loader = new THREE.TextureLoader();
    this.assets["_default"] = loader.load("default.png");
    this.assets["_indicator"] = loader.load("indicator.jpg");

    this.interactionManager = new InteractionManager(this);
    this.xrSessionManager = new XRSessionManager(this);
    this.xrSessionManager.setupControllers();
    this.recorderManager = new RecorderManager(this);
    this._addEventListeners();

    this.vrMenu = new VRMenuManager(this);
    this.vrLocomotion = new VRLocomotion(this);
    this.vrConsole = new VRConsole(this);
    this.vrRoomSelection = new VRRoomSelection(this);

    // Desktop dock disabled — sidebar panel handles desktop; radial menu is VR-only
    // this.desktopDock = new DesktopMenuDock(this);

    // Map of AnimatedLoadingText instances keyed by surface.name
    this.loadingTexts = new Map();
  }

  get interactions() {
    return this.interactionManager.state;
  }

  get controllers() {
    return this.xrSessionManager.controllers;
  }

  _loadRoomAssets(data, callback) {
    let dir = data.directory;

    // Paths
    let modelPath = `${dir}/${data.model}`;

    let envmapPath = data.lights.envmap.paths.map((path) => {
      return `${dir}/${path}`;
    });

    let lightMapPaths = {};
    for (let [key, value] of Object.entries(data.lights.lightMaps)) {
      lightMapPaths[key] = `${dir}/${value}`;
    }

    let texturePaths = {};

    for (let [key, value] of Object.entries(data.staticObjects)) {
      if (value.texture) {
        texturePaths[key] = `${dir}/${value.texture}`;
      }
    }

    let paths = { modelPath, envmapPath, lightMapPaths, texturePaths };

    this.vueActions.setLoadingProgress(0);

    let onProgress = (progress) => {
      this.vueActions.setLoadingProgress(progress);
    };

    let onComplete = (assets) => {
      callback(assets);
    };

    this.roomLoader.load(paths, onProgress, onComplete);
  }

  _enableRoom(name, surfaces) {
    this.scene.clear();
    this.scene.add(this.playerRig); // Rig must survive clear
    this.setLobbyVisible(false);

    if (this.currentRoom) {
      this.currentRoom.disable();
    }

    this.currentRoom = this.rooms[name];
    this.currentRoom.enable();

    // Only offset the player rig when actually in VR.
    // In non-VR mode, the camera is positioned by FloorControls.
    if (this.renderer.xr.isPresenting) {
      const spawnPos = this.currentRoom.data.camera.position;
      this.playerRig.position.set(spawnPos[0], 0, spawnPos[2]);
    } else {
      this.playerRig.position.set(0, 0, 0);
    }

    if (surfaces) {
      // Loading materials
      let materials = {};
      let loaded = 0;
      let toLoad = 0;

      Object.values(surfaces).forEach((surface) => {
        let materialName = surface.material.name;
        if (
          materialName != "default" &&
          !Object.keys(materials).includes(materialName)
        ) {
          toLoad++;
          materials[materialName] = surface.material;
        }
      });

      Object.values(materials).forEach((material) => {
        let onStart = () => {
          this._setMaterialLoadingStatus("loading");
        };

        let onComplete = (materials) => {
          this.materials[material.name] = materials;
          this._setMaterialLoadingStatus("completed");

          loaded++;
          if (loaded == toLoad) {
            Object.values(surfaces).forEach((surface) => {
              if (surface.material.name != "default") {
                this.updateSurface(surface);
              }
            });
          }
        };

        this.materialLoader.load(material, onStart, onComplete);
      });
    }
  }

  _setPanel() {
    this.stats = new Stats();
    this.stats.showPanel(0);
    this.container.appendChild(this.stats.dom);

    this.panel = new lil.GUI({ width: 320 });

    let renderer = this.panel.addFolder("Renderer");
    renderer.add(this.renderer, "outputColorSpace", {
      Linear: THREE.LinearSRGBColorSpace,
      sRGB: THREE.SRGBColorSpace,
    });
    renderer
      .add(this.renderer, "toneMapping", {
        NoToneMapping: THREE.NoToneMapping,
        LinearToneMapping: THREE.LinearToneMapping,
        ReinhardToneMapping: THREE.ReinhardToneMapping,
        CineonToneMapping: THREE.CineonToneMapping,
        ACESFilmicToneMapping: THREE.ACESFilmicToneMapping,
        AgXToneMapping: THREE.AgXToneMapping,
        NeutralToneMapping: THREE.NeutralToneMapping,
      })
      .onChange((value) => {
        console.log(value);
      });
    renderer.add(this.renderer, "toneMappingExposure", 0, 3, 0.01);
  }

  _addEventListeners() {
    this.resizeList = [];
    window.addEventListener("resize", () => {
      this._onResize();
    });

    this.renderList = [];
    this.clock = new THREE.Clock();

    // WebXR requires setAnimationLoop instead of RequestAnimationFrame
    this.renderer.setAnimationLoop(() => {
      this._onTick();
    });

    this.container.addEventListener("mousedown", (e) => {
      this.interactionManager.onMouseDown(e);
    });

    this.container.addEventListener("mousemove", (e) => {
      this.interactionManager.onMouseMove(e);
    });

    this.container.addEventListener("mouseup", (e) => {
      this.interactionManager.onMouseUp(e);
    });
  }

  _buildVrLobby() {
    this.vrLobbyGroup = new THREE.Group();
    this.vrLobbyGroup.visible = false;

    const floorGeo = new THREE.PlaneGeometry(12, 12);
    floorGeo.rotateX(-Math.PI / 2);
    const lobbyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0.0,
    });
    const floor = new THREE.Mesh(floorGeo, lobbyMat);
    floor.position.y = 0;
    this.vrLobbyGroup.add(floor);

    const wallGeo = new THREE.PlaneGeometry(12, 6);
    const wall = new THREE.Mesh(wallGeo, lobbyMat.clone());
    wall.position.set(0, 3, -6);
    this.vrLobbyGroup.add(wall);

    const light = new THREE.HemisphereLight(0xffffff, 0xcccccc, 0.9);
    light.position.set(0, 4, 0);
    this.vrLobbyGroup.add(light);

    this.scene.add(this.vrLobbyGroup);
  }

  setLobbyVisible(visible) {
    if (!this.vrLobbyGroup) return;
    this.vrLobbyGroup.visible = visible;
    if (visible && !this.vrLobbyGroup.parent) this.scene.add(this.vrLobbyGroup);
  }

  returnToLobby() {
    if (this.currentRoom) {
      this.currentRoom.disable();
      if (this.currentRoom.group?.parent) {
        this.currentRoom.group.parent.remove(this.currentRoom.group);
      }
      if (this.currentRoom.floorMesh?.parent) {
        this.currentRoom.floorMesh.parent.remove(this.currentRoom.floorMesh);
      }
    }

    this.currentRoom = null;

    this.scene.clear();
    this.scene.add(this.playerRig);
    this.setLobbyVisible(true);

    if (this.renderer.xr.isPresenting && this.vrRoomSelection) {
      const pos = new THREE.Vector3();
      const dir = new THREE.Vector3();
      this.camera.getWorldPosition(pos);
      this.camera.getWorldDirection(dir);
      this.vrRoomSelection.show(pos, dir);
    }
  }

  // Event Listeners

  _onResize() {
    this.sizes.width = this.container.offsetWidth;
    this.sizes.height = this.container.offsetHeight;
    this.camera.aspect = this.sizes.width / this.sizes.height;
    this.camera.updateProjectionMatrix();
    if (!this.renderer.xr.isPresenting) {
      this.renderer.setSize(this.sizes.width, this.sizes.height);
    }
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));

    this.resizeList.forEach((fn) => {
      fn(this.sizes);
    });
  }

  _onTick() {
    if (this.debug) {
      this.stats.begin();
    }

    if (this.renderer.xr.isPresenting) {
      if (this.xrSessionManager) this.xrSessionManager.tick();
      if (this.vrLocomotion) this.vrLocomotion.tick();
    }

    if (this.vrRoomSelection) this.vrRoomSelection.tick();

    this.renderer.render(this.scene, this.camera);

    this.renderList.forEach((fn) => {
      fn(this.clock.getElapsedTime(), this.clock.getDelta());
    });

    if (this.debug) {
      this.stats.end();
    }
  }



  setRayCheck(rayCheck) {
    this.interactionManager.setRayCheck(rayCheck);
  }

  async displayRoom(data) {
    // console.log("displayRoom", data);

    if (this.rooms[data.name]) {
      this._enableRoom(data.name);
    } else {
      const { default: Room } = await import("./Room");
      this._loadRoomAssets(data, (assets) => {
        let room = new Room(this, data, assets);
        this.rooms[data.name] = room;
        this._enableRoom(data.name);
      });
    }
  }

  async displayRoomFromJsonFile(data) {
    console.log("displayRoomFromJsonFile", data);

    let roomName = data.room.name;

    if (this.rooms[roomName]) {
      this._enableRoom(roomName, data.surfaces);
    } else {
      const { default: Room } = await import("./Room");
      this._loadRoomAssets(data.room, (assets) => {
        let room = new Room(this, data.room, assets);
        this.rooms[roomName] = room;
        this._enableRoom(roomName, data.surfaces);
      });
    }
  }

  saveRoom() {
    if (!this.currentRoom) {
      return;
    }

    let toSave = {
      room: this.currentRoom.data.name,
      surfaces: {},
    };

    for (let [name, surface] of Object.entries(this.currentRoom.surfaces)) {
      toSave.surfaces[name] = { ...surface.state };
    }

    let json = JSON.stringify(toSave, null, 2);
    let blob = new Blob([json], { type: "application/json" });
    let url = URL.createObjectURL(blob);

    const a = document.createElement("a");
    a.href = url;
    a.download = "savedRoom.json";
    a.click();

    URL.revokeObjectURL(url);
  }

  saveVideo() {
    this.recorderManager.saveVideo();
  }

  _setMaterialLoadingStatus(status) {
    if (this.renderer.xr.isPresenting) return;
    if (this.vueActions.setMaterialLoadingStatus) {
      this.vueActions.setMaterialLoadingStatus(status);
    }
  }

  setShadowIntensity(v) {
    // Map 0–1 → exposure range 0.5–2.0
    this.renderer.toneMappingExposure = 0.5 + Math.max(0, Math.min(1, v)) * 1.5;
  }

  updateSurface(values, hitPoint = null, hitNormal = null) {
    if (!this.currentRoom.surfaces[values.name]) {
      return;
    }

    let surface = this.currentRoom.surfaces[values.name];
    let materialName = values.material.name;

    /* 
      If material has a pair for the check pattern, the first material is already loaded and every other parameter is same.
    */
    if (values.material.pair) {
      let pair = values.material.pair;
      let needsUpdate =
        materialName !== surface.state.material.name ||
        values.layout !== surface.state.layout ||
        values.rotation !== surface.state.rotation ||
        values.groutSize !== surface.state.groutSize ||
        values.groutColor !== surface.state.groutColor;

      let current = surface.state.material;
      let samePair = current.pair ? current.pair.name == pair.name : false;

      if (samePair && !needsUpdate) {
        return;
      }

      // Ensure both the base material and its pair are loaded before updating.
      const pairName = pair.name;

      // Helper to perform the final surface update once both textures exist (or previews)
      const applyPairMaterial = (baseMat = null, pairMat = null) => {
        const bm = baseMat || this.materials[materialName];
        const pm = pairMat || this.materials[pairName];
        if (!bm || !pm) {
          return;
        }
        surface.updateMaterial(
          values,
          bm,
          pm,
        );
        this.currentRoom.updateMaterials();
      };

      // Case 1: base material textures not yet loaded
      if (!this.materials[materialName]) {
        this.materialsLoading[materialName] = true;

        const onStartBase = () => {
          this._setMaterialLoadingStatus("loading");
          this._showLoadingText(surface, hitPoint, hitNormal);
          surface.setLoadingVisuals(true);
        };

        const onCompleteBase = (material) => {
          this.materials[materialName] = material;
          this.materialsLoading[materialName] = false;
          this._setMaterialLoadingStatus("completed");

          // After base is ready, ensure pair textures exist
          if (!this.materials[pairName]) {
            const onStartPair = () => {
              this._setMaterialLoadingStatus("loading");
            };

            const onCompletePair = (pairMaterial) => {
              this.materials[pairName] = pairMaterial;
              applyPairMaterial();
              this._setMaterialLoadingStatus("completed");
              this._hideLoadingText(surface);
              surface.setLoadingVisuals(false);
            };

            if (!this.materialsLoading[pairName]) {
              this.materialsLoading[pairName] = true;
              this.materialLoader.load(
                pair,
                onStartPair,
                (pairMaterial) => {
                  this.materialsLoading[pairName] = false;
                  onCompletePair(pairMaterial);
                },
                (progressiveMaterial) => {
                  // Apply preview immediately but don't cache
                  applyPairMaterial(null, progressiveMaterial);
                  surface.setLoadingVisuals(false);
                }
              );
            }
          } else {
            applyPairMaterial();
            this._hideLoadingText(surface);
            surface.setLoadingVisuals(false);
          }
        };

        this.materialLoader.load(
          values.material,
          () => {
            onStartBase();
          },
          (material) => {
            onCompleteBase(material);
          },
          (progressiveMaterial) => {
            // Apply preview immediately but don't cache
            applyPairMaterial(progressiveMaterial, null);
            surface.setLoadingVisuals(false);
          }
        );
      }
      // Case 2: base present, pair missing
      else if (!this.materials[pairName]) {
        this.materialsLoading[pairName] = true;

        const onStartPair = () => {
          this._setMaterialLoadingStatus("loading");
          this._showLoadingText(surface, hitPoint, hitNormal);
          surface.setLoadingVisuals(true);
        };

        const onCompletePair = (pairMaterial) => {
          this.materials[pairName] = pairMaterial;
          applyPairMaterial();
          this._setMaterialLoadingStatus("completed");
          this._hideLoadingText(surface);
          surface.setLoadingVisuals(false);
        };

        this.materialLoader.load(
          pair,
          onStartPair,
          (pairMaterial) => {
            this.materialsLoading[pairName] = false;
            onCompletePair(pairMaterial);
          },
          (progressiveMaterial) => {
            // Apply preview immediately but don't cache
            applyPairMaterial(null, progressiveMaterial);
            surface.setLoadingVisuals(false);
          }
        );
      }
      // Case 3: both already cached
      else {
        applyPairMaterial();
      }

      return;
    }

    let needsUpdate =
      materialName !== surface.state.material.name ||
      values.layout !== surface.state.layout ||
      values.rotation !== surface.state.rotation ||
      values.groutSize !== surface.state.groutSize ||
      values.groutColor !== surface.state.groutColor;

    if (!needsUpdate) {
      return;
    }

    if (materialName == "default") {
      if (materialName !== surface.state.material.name) {
        surface.updateMaterial(values);
      }
      return;
    }

    if (this.materials[materialName]) {
      surface.updateMaterial(values, this.materials[materialName]);
      this.currentRoom.updateMaterials();
    } else {
      this.materialsLoading[materialName] = true;

      const onStart = () => {
        this._setMaterialLoadingStatus("loading");
        this._showLoadingText(surface, hitPoint, hitNormal);
        surface.setLoadingVisuals(true);
      };

      const onComplete = (material) => {
        this.materials[materialName] = material;
        this.materialsLoading[materialName] = false;
        surface.updateMaterial(values, this.materials[materialName]);
        this._setMaterialLoadingStatus("completed");
        this.currentRoom.updateMaterials();
        this._hideLoadingText(surface);
        surface.setLoadingVisuals(false);
      };

      this.materialLoader.load(
        values.material,
        onStart,
        onComplete,
        (progressiveMaterial) => {
          // Apply preview immediately but don't cache it as 'final'
          surface.updateMaterial(values, progressiveMaterial);
          this.currentRoom.updateMaterials();
          surface.setLoadingVisuals(false);
        }
      );
    }
  }

  // Show animated loading text near the surface
  _showLoadingText(surface, hitPoint = null, hitNormal = null) {
    this._hideLoadingText(surface);
    const textInstance = new AnimatedLoadingText({
      text: 'Loading material',
      surface,
      targetPoint: hitPoint,
      targetNormal: hitNormal,
      camera: this.camera,
      scene: this.scene,
    });
    this.loadingTexts.set(surface.name, textInstance);

    if (!this._loadingTextUpdater) {
      this._loadingTextUpdater = (t, dt) => {
        this.loadingTexts.forEach(text => text.update());
      };
      // Note: Assuming renderList is correctly managed elsewhere or this is valid behavior
      // In many Three implementations, we'd add to an array or set.
      if (this.renderList) {
        this.renderList.push(this._loadingTextUpdater);
      }
    }
  }

  // Hide and dispose animated loading text for a specific surface
  _hideLoadingText(surface) {
    if (!surface) return;
    if (this.loadingTexts.has(surface.name)) {
      this.loadingTexts.get(surface.name).dispose();
      this.loadingTexts.delete(surface.name);
    }
  }
}
