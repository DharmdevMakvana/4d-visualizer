import * as THREE from "three";
import Surface from "./Surface";
import FloorControls from "./FloorControls";
import { throttle } from "lodash";

export default class Room {
  constructor(three, data, assets) {
    this.three = three;
    this.data = data;
    this.assets = assets;

    this.group = new THREE.Group();
    this.surfaces = {};
    this.materials = [];

    this.rayCheck = [];
    this.obstacleMeshes = [];
    this.floorMeshes = [];

    if (this.three.debug) {
      this.debugFolder = this.three.panel.addFolder(this.data.name);
      this.debugFolder.hide();
    }

    this.addMeshes();
    this.addLights();
    this.addEventListeners();
  }

  addMeshes() {
    let model = this.assets.model;

    let nodes = {};
    model.scene.traverse((node) => {
      nodes[node.name] = node;
    });

    // Static objects
    for (let [name, properties] of Object.entries(this.data.staticObjects)) {
      if (nodes[name]) {
        let mesh = nodes[name].clone();
        mesh.material = new THREE.MeshBasicMaterial({
          side: THREE.DoubleSide,
        });

        let texture = this.assets.textures[name];
        if (texture) {
          texture.flipY = false;
          texture.colorSpace = THREE.SRGBColorSpace;
          mesh.material.map = texture;
        }

        if (properties.color) {
          mesh.material.color = new THREE.Color(properties.color);
        }

        this.group.add(mesh);
        this.rayCheck.push(mesh);
        this.obstacleMeshes.push(mesh);
      } else {
        console.error("Json file and the GLTF model do not match:", name);
      }
    }

    // Reflective surfaces
    for (let [name, properties] of Object.entries(
      this.data.reflectiveSurfaces,
    )) {
      if (nodes[name]) {
        let lightMap = this.assets.lightMaps[properties.lightMap];
        let surface = new Surface(this.three, nodes[name], {
          lightMap,
          lightMapIntensity: this.data.lights.lightMapIntensity,
          materialSet: properties.materialSet,
        });
        this.group.add(surface.mesh);
        this.materials.push(surface.material);
        this.surfaces[name] = surface;
        this.rayCheck.push(surface.mesh);
      } else {
        console.error("Json file and the GLTF model do not match:", name);
      }
    }

    // Non-Reflective surfaces
    for (let [name, properties] of Object.entries(
      this.data.nonReflectiveSurfaces,
    )) {
      if (nodes[name]) {
        let mesh = nodes[name].clone();
        mesh.material = new THREE.MeshStandardMaterial({
          side: THREE.DoubleSide,
          color: 0xd3d3d3,
          transparent: true,
          roughness: 1,
        });

        let lightMap = this.assets.lightMaps[properties.lightMap];
        mesh.material.lightMap = lightMap;
        mesh.material.lightMap.colorSpace = THREE.SRGBColorSpace;
        mesh.material.lightMapIntensity = this.data.lights.lightMapIntensity * 0.8;
        mesh.material.lightMap.channel = 1;
        mesh.material.lightMap.flipY = false;
        this.group.add(mesh);
        this.rayCheck.push(mesh);
        // this.obstacleMeshes.push(mesh);
      } else {
        console.error("Json file and the GLTF model do not match:", name);
      }
    }

    // Floor mesh
    // let floorMesh = new THREE.Mesh()

    let limits = this.data.camera.limits;
    let limitY = limits.y[0];

    let points = [
      [limits.x[0], limitY, limits.z[0]],
      [limits.x[1], limitY, limits.z[0]],
      [limits.x[1], limitY, limits.z[1]],
      [limits.x[0], limitY, limits.z[1]],
    ];

    let floorMeshVertices = [
      ...points[0],
      ...points[2],
      ...points[1],
      ...points[0],
      ...points[3],
      ...points[2],
    ];

    let geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(floorMeshVertices), 3),
    );
    let material = new THREE.MeshBasicMaterial({
      color: 0xff0000,
      transparent: true,
      opacity: 0.5,
    });
    this.floorMesh = new THREE.Mesh(geometry, material);
    this.three.scene.add(this.floorMesh);

    // console.log(this.data);
    // this.data.floorMeshes.forEach((name) => {
    //   this.floorMeshes.push(nodes[name]);
    // });
  }

  addLights() {
    let ambientLights = this.data.lights.ambientLights;
    ambientLights.forEach((light, index) => {
      let al = new THREE.AmbientLight(light.color, light.intensity);
      this.group.add(al);

      if (this.three.debug) {
        this.debugFolder.addColor(light, "color").onChange((value) => {
          al.color = new THREE.Color(value);
        });
        this.debugFolder
          .add(al, "intensity", 0, 2, 0.01)
          .name(`alIntensity${index}`);
      }
    });

    let directionalLights = this.data.lights.directionalLights;
    directionalLights.forEach((light, index) => {
      let dl = new THREE.DirectionalLight(light.color, light.intensity);
      dl.position.set(...light.position);
      let target = new THREE.Object3D();
      target.position.set(...light.target);
      dl.target = target;
      this.group.add(dl);

      if (this.three.debug) {
        this.debugFolder.addColor(light, "color").onChange((value) => {
          dl.color = new THREE.Color(value);
        });
        this.debugFolder
          .add(dl, "intensity", 0, 2, 0.01)
          .name(`dlIntensity${index}`);
      }
    });

    if (this.three.debug) {
      this.debugFolder
        .add(this.data.lights.envmap, "intensity", 0, 2, 0.01)
        .name("envmapIntensity")
        .onChange((value) => {
          this.three.scene.environmentIntensity = value;
        });
    }
  }

  setControls() {
    this.controls = new FloorControls(this.three.camera, this.three.canvas, {
      floorMeshes: [this.floorMesh],
      obstacleMeshes: this.obstacleMeshes,
      indicator: this.three.assets["_indicator"],
      initialPosition: this.data.camera.position,
      initialTarget: this.data.camera.target,
      limits: this.data.camera.limits,
      onChange: throttle(() => {
        this.updateMaterials();
      }, 1000 / 60),
    });

    this.group.add(this.controls.indicator);
    // this.group.add(this.controls.debug);
  }

  addEventListeners() {
    this.three.renderList.push(() => {
      if (this.controls) {
        this.controls.tick();
      }
    });
  }

  enable() {
    this.setControls();
    this.three.scene.add(this.group);

    this.three.renderer.toneMapping = this.data.renderer.toneMapping;
    this.three.renderer.toneMappingExposure =
      this.data.renderer.toneMappingExposure;
    this.three.renderer.setClearColor(this.data.renderer.background);
    this.three.interactions.rayCheck = this.rayCheck;
    this.three.scene.environment = this.assets.envmap;
    this.three.scene.environmentIntensity = this.data.lights.envmap.intensity;

    this.updateMaterials();

    setTimeout(() => {
      this.updateMaterials();
    }, 100);

    if (this.three.debug) this.debugFolder.show();
  }

  disable() {
    if (this.controls) this.controls.remove();
    this.group.remove(this.controls.indicator);
    this.controls = null;
    this.resetSurfaces();
    if (this.three.debug) this.debugFolder.hide();
  }

  updateMaterials() {
    this.materials.forEach((material) => {
      material.update();
    });
  }

  resetSurfaces() {
    Object.values(this.surfaces).forEach((surface) => {
      surface.reset();
    });
  }
}
