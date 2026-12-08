import * as THREE from "three";

const params = {};

export default class Stage {
  constructor(three) {
    this.three = three;
    this.assets = this.three.assets;

    this.setScene();
    this.setLights();

    if (this.three.debug) {
      this.setPanel();
    }
  }

  setScene() {
    let scene = this.three.scene;
    scene.environment = this.assets["envmap"];
    scene.environmentIntensity = 0.2;
    // scene.environmentIntensity = 2.3;
    scene.background = this.assets["envmap"];
    // scene.environmentRotation = new THREE.Euler(0, Math.PI, 0);
    // scene.backgroundBlurriness = 0.6;
  }

  setLights() {
    let scene = this.three.scene;

    let al = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(al);
  }

  setPanel() {
    // let folder = this.three.panel.addFolder("Environment");
  }
}
