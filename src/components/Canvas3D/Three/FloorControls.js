import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as THREE from "three";
import gsap from "gsap/all";
import { clamp, lerp } from "three/src/math/MathUtils.js";

export default class FloorControls extends OrbitControls {
  constructor(object, domElement, settings = {}) {
    super(object, domElement);

    this._floorMeshes = settings.floorMeshes;
    this._obstacleMeshes = settings.obstacleMeshes || [];
    this._indicatorTexture = settings.indicator;
    this._initialPosition = settings.initialPosition;
    this._initialTarget = settings.initialTarget;
    this._limits = settings.limits;
    this._onChange = settings.onChange || (() => {});

    this.object.position.set(...this._initialPosition);

    this.target = new THREE.Vector3().lerpVectors(
      this.object.position,
      new THREE.Vector3(...this._initialTarget),
      0.5,
    );

    this._isTouchDevice =
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0 ||
      navigator.msMaxTouchPoints > 0;

    this.enableDamping = true;
    // this.enablePan = false;
    // this.enableZoom = false;
    this.rotateSpeed = 0.25;
    this.zoomSpeed = 0.15;
    this.panSpeed = 0.25;
    this.dampingFactor = 0.08;

    this._saveIds();
    this._setIndicator();
    this._setRaycaster();
    this._setVideoPath();

    this._addEventListeners();
  }

  _saveIds() {
    this._floorIds = [];
    this._floorMeshes.forEach((mesh) => {
      this._floorIds.push(mesh.uuid);
    });

    this._obstacleIds = [];
    this._obstacleMeshes.forEach((mesh) => {
      this._obstacleIds.push(mesh.uuid);
    });
  }

  _setIndicator() {
    this._indicatorTexture.minFilter = THREE.LinearMipmapLinearFilter;
    let geometry = new THREE.PlaneGeometry(0.3, 0.3);
    geometry.rotateX(-Math.PI * 0.5);
    let material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      alphaMap: this._indicatorTexture,
      color: 0x323232,
      depthWrite: false,
    });

    this.indicator = new THREE.Mesh(geometry, material);
    this.indicator.renderOrder = 1000;
    this.indicator.scale.set(0, 1, 0);
    this.indicator.position.y = this._limits.y[0];

    this._indicatorVisibilityTl = gsap.timeline().pause();

    this._indicatorVisibilityTl.to(this.indicator.scale, {
      x: 1,
      z: 1,
      ease: "back.out(4)",
      duration: 0.3,
    });

    this._indicatorVisibilityTl.to(
      material,
      {
        opacity: 1,
        duration: 0.3,
      },
      "<",
    );

    this._indicatorVisibilityTl.progress(0);
  }

  _setRaycaster() {
    this._raycaster = new THREE.Raycaster();
    this._pointer = new THREE.Vector2(-10, -10);
    this._rayCheck = [...this._floorMeshes, ...this._obstacleMeshes];
    this._intersected = null;
  }

  _setVideoPath() {
    let debug = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.1, 0.1),
      new THREE.MeshNormalMaterial(),
    );

    this.debug = debug;

    let path = {};

    let limits = this._limits;

    // Averages
    path.averages = {
      x: (limits.x[0] + limits.x[1]) * 0.5,
      y: (limits.y[0] + limits.y[1]) * 0.5,
      z: (limits.z[0] + limits.z[1]) * 0.5,
    };

    // Edges
    let offset = 0.3;
    path.edges = {
      x0: limits.x[0] + offset,
      x1: limits.x[1] - offset,
      z0: limits.z[0] + offset,
      z1: limits.z[1] - offset,
    };

    // Lengths
    path.lengths = {
      x: path.edges.x1 - path.edges.x0,
      z: path.edges.z1 - path.edges.z0,
    };

    // Targets
    path.directions = {
      x: new THREE.Vector3(0, 0, 1),
      z: new THREE.Vector3(1, 0, 0),
    };

    this.path = path;
  }

  _getPositionAtVideoPath(t) {
    let lenX = this.path.lengths.x;
    let lenZ = this.path.lengths.z;
    let l = t * (lenX + lenZ) * 2;

    let edges = this.path.edges;
    let averages = this.path.averages;
    let directions = this.path.directions;

    let position;
    let direction;

    if (l <= lenX) {
      let p = l / lenX;
      let x = lerp(edges.x0, edges.x1, p);
      let z = lerp(edges.z0, edges.z1, 0.1);
      position = new THREE.Vector3(x, averages.y, z);
      direction = directions.x.clone();
    } else if (l <= lenX + lenZ) {
      let p = (l - lenX) / lenZ;
      let x = lerp(edges.x0, edges.x1, 0.1);
      let z = lerp(edges.z0, edges.z1, p);
      position = new THREE.Vector3(x, averages.y, z);
      direction = directions.z.clone();
    } else if (l <= 2 * lenX + lenZ) {
      let p = (l - lenX - lenZ) / lenX;
      let x = lerp(edges.x1, edges.x0, p);
      let z = lerp(edges.z0, edges.z1, 0.9);
      position = new THREE.Vector3(x, averages.y, z);
      direction = directions.x.clone().multiplyScalar(-1);
    } else {
      let p = (l - lenX * 2 - lenZ) / lenZ;
      let x = lerp(edges.x0, edges.x1, 0.9);
      let z = lerp(edges.z1, edges.z0, p);
      position = new THREE.Vector3(x, averages.y, z);
      direction = directions.z.clone().multiplyScalar(-1);
    }

    direction.y -= 0.35;
    position.y *= 0.9;
    direction.normalize();

    return { position, direction };

    // let getPositionAndTarget = (t) => {
    //   let p;

    //   if (t <= 0.5) {
    //     let current = t * length;

    //     if (lengthX / current <= 1) {
    //       let localProgress = lengthX / current;
    //       let currentX = lerp(x0, x1, localProgress);
    //       p = new THREE.Vector3(currentX, y, z);
    //     } else {
    //       let localProgress = (current - lengthX) / lengthZ;
    //       let currentZ = lerp(z0, z1, localProgress);
    //       p = new THREE.Vector3(x, y, currentZ);
    //     }
    //   } else {
    //     p = new THREE.Vector3();
    //   }
    // };
  }

  _addEventListeners() {
    this._dragCheck = false;
    this._isDragging = false;
    this._cursorState = null;
    this._isIndicatorVisible = false;

    this._lastValidCameraPosition = new THREE.Vector3();
    let downDirection = new THREE.Vector3(0, -1, 0);

    let lx = this._limits.x;
    let ly = this._limits.y;
    let lz = this._limits.z;

    this.addEventListener("change", () => {
      if (!this.enabled) return;
      // Limit the camera's y-position

      this.object.position.y = clamp(this.object.position.y, ...ly);
      this.object.position.x = clamp(this.object.position.x, ...lx);
      this.object.position.z = clamp(this.object.position.z, ...lz);
      this._onChange();
    });

    if (this._isTouchDevice) {
      // this.domElement.addEventListener("touchstart", () => {
      //   this._onTouchStart();
      // });
      // this.domElement.addEventListener("touchmove", () => {
      //   this._onTouchMove();
      // });
      // this.domElement.addEventListener("touchend", (e) => {
      //   this._onTouchEnd(e);
      // });
    } else {
      // Store bound handlers so we can remove them later in remove()
      this._onMouseDownHandler = (e) => {
        this.onMouseDown(e);
      };
      this._onMouseMoveHandler = (e) => {
        this.onMouseMove(e);
      };
      this._onMouseUpHandler = (e) => {
        this.onMouseUp(e);
      };
      this._onContextMenuHandler = (e) => {
        e.preventDefault();
      };

      this.domElement.addEventListener("mousedown", this._onMouseDownHandler);
      this.domElement.addEventListener("mousemove", this._onMouseMoveHandler);
      this.domElement.addEventListener("mouseup", this._onMouseUpHandler);
      this.domElement.addEventListener(
        "contextmenu",
        this._onContextMenuHandler,
      );
    }
  }

  resetToInitial() {
    this.object.position.set(...this._initialPosition);
    this.target = new THREE.Vector3().lerpVectors(
      this.object.position,
      new THREE.Vector3(...this._initialTarget),
      0.5,
    );
    this.update();
  }

  onMouseDown(e) {
    if (e.button != 2) return;
    this._dragCheck = false;
    this._isDragging = true;
    this._cursorState = document.body.style.cursor;
  }

  onMouseMove(e) {
    this._dragCheck = true;
    this._setPointerCoordinates(e);

    if (this._isDragging) {
      document.body.style.cursor = "grab";
      this._hideIndicator();
    } else {
      document.body.style.cursor = this._isIndicatorVisible
        ? "pointer"
        : "auto";
    }
  }

  onMouseUp(e) {
    if (e.button != 2) return;
    this._isDragging = false;

    document.body.style.cursor = this._cursorState;

    if (this._dragCheck || !this._intersected) {
      return;
    }

    this._animateCamera();
  }

  _onTouchStart() {
    this._dragCheck = false;
  }

  _onTouchMove() {
    this._dragCheck = true;
  }

  _onTouchEnd(e) {
    if (this._dragCheck) {
      return;
    }

    this._setPointerCoordinates(e);
    let intersects = this._castRay();

    if (intersects.length == 0 || !this.enabled) {
      return;
    }

    let i = intersects[0];
    this._intersected = i;

    this.indicator.position.x = i.point.x;
    this.indicator.position.z = i.point.z;
    this._indicatorVisibilityTl.progress(1);

    this._animateCamera();
  }

  _showIndicator(point) {
    this._isIndicatorVisible = true;
    this.indicator.position.x = point.x;
    this.indicator.position.z = point.z;
    this._indicatorVisibilityTl.progress(0);
    this._indicatorVisibilityTl.play();
  }

  _hideIndicator() {
    this._isIndicatorVisible = false;
    this._indicatorVisibilityTl.reverse();
  }

  _animateCamera() {
    let p = this._intersected.point;

    let tl = gsap.timeline();

    let d = new THREE.Vector3()
      .subVectors(this.target, this.object.position)
      .normalize()
      .multiplyScalar(2);

    this._hideIndicator();
    this.enabled = false;
    tl.to(this.object.position, {
      x: p.x,
      y: 1.7,
      z: p.z,
      duration: 1.4,
      ease: "power2.inOut",
      delay: 0.3,

      onUpdate: () => {
        this.target = new THREE.Vector3().addVectors(this.object.position, d);
        this._onChange();
      },
      onComplete: () => {
        this.enabled = true;
      },
    });
  }

  _setPointerCoordinates(e) {
    if (e.type.startsWith("mouse")) {
      this._pointer.x = (e.offsetX / e.target.offsetWidth) * 2 - 1;
      this._pointer.y = -(e.offsetY / e.target.offsetHeight) * 2 + 1;
    } else {
      let t = e.changedTouches[0];
      this._pointer.x = (t.pageX / e.target.offsetWidth) * 2 - 1;
      this._pointer.y = -(t.pageY / e.target.offsetHeight) * 2 + 1;
    }
  }

  _castRay() {
    this._intersected = null;
    this._raycaster.setFromCamera(this._pointer, this.object);
    return this._raycaster.intersectObjects(this._rayCheck);
  }

  tick() {
    if (!this.enabled) {
      return;
    }

    this.update();

    if (this._isDragging || this._isTouchDevice) {
      return;
    }

    let intersects = this._castRay();

    if (
      intersects.length > 0 &&
      this._floorIds.includes(intersects[0].object.uuid) &&
      !this._isIndicatorVisible &&
      this.enabled
    ) {
      this._showIndicator(intersects[0].point);
      return;
    }

    if (this._isIndicatorVisible) {
      if (
        intersects.length == 0 ||
        this._obstacleIds.includes(intersects[0].object.uuid)
      ) {
        this._hideIndicator();
        return;
      }
    }

    if (intersects.length == 0 || !this._isIndicatorVisible || !this.enabled) {
      return;
    }

    this.indicator.rotation.y -= 0.008;

    let i = intersects[0];
    this._intersected = i;

    let smoothFactor = 0.15;
    let point = i.point;

    let targetX = point.x;
    let targetZ = point.z;
    let currentX = this.indicator.position.x;
    let currentZ = this.indicator.position.z;

    this.indicator.position.x += (targetX - currentX) * smoothFactor;
    this.indicator.position.z += (targetZ - currentZ) * smoothFactor;
  }

  enable() {
    this.enabled = true;
    this.object.position.set(...this._initialPosition);
    this.target = new THREE.Vector3().lerpVectors(
      this.object.position,
      new THREE.Vector3(...this._initialTarget),
      0.5,
    );
  }

  disable() {
    this.enabled = false;
  }

  remove() {
    this.dispose();

    if (!this._isTouchDevice && this.domElement) {
      if (this._onMouseDownHandler) {
        this.domElement.removeEventListener(
          "mousedown",
          this._onMouseDownHandler,
        );
      }
      if (this._onMouseMoveHandler) {
        this.domElement.removeEventListener(
          "mousemove",
          this._onMouseMoveHandler,
        );
      }
      if (this._onMouseUpHandler) {
        this.domElement.removeEventListener("mouseup", this._onMouseUpHandler);
      }
      if (this._onContextMenuHandler) {
        this.domElement.removeEventListener(
          "contextmenu",
          this._onContextMenuHandler,
        );
      }
    }
  }

  saveVideo(onStart, onUpdate, onComplete) {
    let animation = {
      progress: 0,
    };

    let tl = gsap.timeline();

    let duration = (this.path.lengths.x + this.path.lengths.z) * 3;

    tl.to(animation, {
      progress: 1,
      duration,
      ease: "none",
      onStart: () => {
        this.enabled = false;
        this.indicator.visible = false;
        onStart();
      },
      onUpdate: () => {
        let { position, direction } = this._getPositionAtVideoPath(
          animation.progress,
        );

        this.object.position.copy(position);
        this.object.lookAt(position.clone().add(direction));

        onUpdate();
        // this.debug.position.copy(position);
      },
      onComplete: () => {
        this.enabled = true;
        this.indicator.visible = true;
        onComplete();
      },
    });
  }
}
