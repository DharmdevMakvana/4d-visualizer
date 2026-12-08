import * as THREE from "three";
import { VRButton } from "three/examples/jsm/webxr/VRButton.js";

class XRSessionManager {
    constructor(three) {
        this.three = three;
        this._raycaster = new THREE.Raycaster();
        this._tempMatrix = new THREE.Matrix4();
        this._maxLaserDistance = 5;
        this._hitMarkerRadius = 0.006;

        // Enable WebXR 
        this.three.renderer.xr.enabled = true;
        const vrButton = VRButton.createButton(this.three.renderer);
        vrButton.style.position = "absolute";
        vrButton.style.right = "16px";
        vrButton.style.bottom = "16px";
        vrButton.style.left = "auto";
        vrButton.style.top = "auto";
        this.three.container.appendChild(vrButton);

        this._addSessionListeners();
    }

    async setupControllers() {
        this.controllers = {
            left: this.three.renderer.xr.getController(0),
            right: this.three.renderer.xr.getController(1),
        };

        const onSelectStart = (event) => {
            event.target.userData.isSelecting = true;
        };

        const onSelectEnd = (event) => {
            event.target.userData.isSelecting = false;
            this.three.interactionManager.handleVRSelect(event.target);
        };

        [this.controllers.left, this.controllers.right].forEach((controller) => {
            controller.addEventListener("selectstart", onSelectStart);
            controller.addEventListener("selectend", onSelectEnd);

            controller.addEventListener("squeezestart", () => {
                const handedness = controller.inputSource?.handedness || (this.controllers.left === controller ? 'left' : 'right');
                if (handedness === 'right' && this.three.vrMenu) {
                    if (this.three.vrMenu.meshGroup.visible) {
                        this.three.vrMenu.hide();
                    } else {
                        let surfState = this.three.vrMenu.lastSurfaceState;
                        if (!surfState && this.three.currentRoom) {
                            const firstKey = Object.keys(this.three.currentRoom.surfaces)[0];
                            if (firstKey) {
                                surfState = structuredClone(this.three.currentRoom.surfaces[firstKey].state);
                            }
                        }
                        if (surfState) {
                            const camWorldPos = new THREE.Vector3();
                            this.three.camera.getWorldPosition(camWorldPos);
                            this.three.vrMenu.show(surfState, new THREE.Vector3(), camWorldPos);
                        }
                    }
                }
            });

            this.three.playerRig.add(controller);

            const geometry = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, 0, -5),
            ]);
            const material = new THREE.LineBasicMaterial({ color: 0x00ff00, transparent: true, opacity: 0.8, depthTest: false });
            const line = new THREE.Line(geometry, material);
            line.name = "laser";
            line.renderOrder = 900;
            controller.add(line);

            const hitMarker = this._createHitMarker();
            this.three.scene.add(hitMarker);
            controller.userData.hitMarker = hitMarker;
        });

        const controllerModelFactory = new (await import("three/examples/jsm/webxr/XRControllerModelFactory.js").then((m) => m.XRControllerModelFactory))();

        this.controllerGrips = {
            left: this.three.renderer.xr.getControllerGrip(0),
            right: this.three.renderer.xr.getControllerGrip(1),
        };

        this.controllerGrips.left.add(controllerModelFactory.createControllerModel(this.controllerGrips.left));
        this.three.playerRig.add(this.controllerGrips.left);

        this.controllerGrips.right.add(controllerModelFactory.createControllerModel(this.controllerGrips.right));
        this.three.playerRig.add(this.controllerGrips.right);
    }

    _addSessionListeners() {
        this.three.renderer.xr.addEventListener('sessionstart', () => {
            // When entering VR, hand off movement to VR locomotion
            // and disable desktop Orbit/FloorControls if present.
            if (this.three.currentRoom?.controls?.disable) {
                this.three.currentRoom.controls.disable();
            }

            if (this.three.currentRoom) {
                const box = new THREE.Box3().setFromObject(this.three.currentRoom.group);
                const center = new THREE.Vector3();
                box.getCenter(center);
                this.three.playerRig.position.set(center.x, 0, center.z);
                this.three.playerRig.rotation.set(0, 0, 0);
            } else {
                this.three.playerRig.position.set(0, 0, 0);
                this.three.playerRig.rotation.set(0, 0, 0);

                this.three.setLobbyVisible(true);

                const pos = new THREE.Vector3();
                const dir = new THREE.Vector3();
                this.three.camera.getWorldPosition(pos);
                this.three.camera.getWorldDirection(dir);
                if (this.three.vrRoomSelection) this.three.vrRoomSelection.show(pos, dir);
            }
        });

        this.three.renderer.xr.addEventListener('sessionend', () => {
            this.three.playerRig.position.set(0, 0, 0);
            this.three.playerRig.rotation.set(0, 0, 0);
            if (this.three.vrMenu) this.three.vrMenu.hide();
            if (this.three.vrRoomSelection) this.three.vrRoomSelection.hide();
            this.three.setLobbyVisible(false);

            this._hideControllerHitMarker(this.controllers?.left);
            this._hideControllerHitMarker(this.controllers?.right);

            // When exiting VR, restore desktop Orbit/FloorControls
            // to their initial state if available.
            if (this.three.currentRoom?.controls?.resetToInitial) {
                this.three.currentRoom.controls.resetToInitial();
                if (this.three.currentRoom.controls.enable) {
                    this.three.currentRoom.controls.enable();
                }
            }
        });
    }

    tick() {
        if (!this.three.renderer.xr.isPresenting) return;
        if (!this.controllers) return;

        const uiTargets = this.three.interactionManager?._collectUiTargets?.() ?? [];
        const surfaceTargets = this.three.interactionManager?.state?.rayCheck ?? [];

        this._updateControllerLaser(this.controllers.left, uiTargets, surfaceTargets);
        this._updateControllerLaser(this.controllers.right, uiTargets, surfaceTargets);
    }

    _updateControllerLaser(controller, uiTargets, surfaceTargets) {
        if (!controller) return;

        const laser = controller.getObjectByName("laser");
        if (!laser || !laser.visible) {
            this._hideControllerHitMarker(controller);
            return;
        }

        let laserDistance = this._maxLaserDistance;
        let hitPoint = null;

        const allTargets = [...uiTargets, ...surfaceTargets];

        if (allTargets.length > 0) {
            this.three.scene.updateMatrixWorld(true);
            controller.updateMatrixWorld(true);

            this._tempMatrix.identity().extractRotation(controller.matrixWorld);
            this._raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
            this._raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this._tempMatrix);

            const hits = this._raycaster.intersectObjects(allTargets, true);
            if (hits.length > 0) {
                laserDistance = Math.max(0.02, Math.min(this._maxLaserDistance, hits[0].distance));
                hitPoint = hits[0].point;
            }
        }

        const positions = laser.geometry?.attributes?.position;
        if (!positions || positions.count < 2) return;

        positions.setXYZ(1, 0, 0, -laserDistance);
        positions.needsUpdate = true;
        laser.geometry.computeBoundingSphere();

        if (hitPoint) {
            this._showControllerHitMarker(controller, hitPoint);
        } else {
            this._hideControllerHitMarker(controller);
        }
    }

    _createHitMarker() {
        const marker = new THREE.Mesh(
            new THREE.CircleGeometry(this._hitMarkerRadius, 24),
            new THREE.MeshBasicMaterial({
                color: 0x00ff66,
                toneMapped: false,
                depthTest: false,
                transparent: true,
                opacity: 0.95,
                side: THREE.DoubleSide,
            })
        );

        marker.name = "vr_laser_hit_marker";
        marker.renderOrder = 10000;
        marker.visible = false;
        return marker;
    }

    _showControllerHitMarker(controller, worldPoint) {
        const marker = controller?.userData?.hitMarker;
        if (!marker) return;

        marker.position.copy(worldPoint);
        // Billboard: face the camera so the flat circle is always visible
        const cam = this.three.camera;
        if (cam) marker.lookAt(cam.getWorldPosition(new THREE.Vector3()));
        marker.visible = true;
    }

    _hideControllerHitMarker(controller) {
        const marker = controller?.userData?.hitMarker;
        if (!marker) return;
        marker.visible = false;
    }

    endSession() {
        const session = this.three.renderer.xr.getSession();
        if (session) {
            session.end();
        }
    }
}

export default XRSessionManager;
