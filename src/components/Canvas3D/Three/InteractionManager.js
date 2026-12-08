import * as THREE from "three";

export default class InteractionManager {
    constructor(three) {
        this.three = three;

        this.raycaster = new THREE.Raycaster();
        this.state = {
            dragCheck: false,
            pointer: new THREE.Vector2(-1, -1),
            rayCheck: [],
            mouseDownPos: null
        };
    }

    setRayCheck(rayCheck) {
        this.state.rayCheck = rayCheck;
    }

    onMouseDown(e) {
        this.state.dragCheck = false;
        this.state.mouseDownPos = { x: e.offsetX, y: e.offsetY };
    }

    onMouseMove(e) {
        this.state.pointer.x = (e.offsetX / this.three.sizes.width) * 2 - 1;
        this.state.pointer.y = -(e.offsetY / this.three.sizes.height) * 2 + 1;

        if (this.state.mouseDownPos) {
            const dx = e.offsetX - this.state.mouseDownPos.x;
            const dy = e.offsetY - this.state.mouseDownPos.y;
            if (Math.sqrt(dx * dx + dy * dy) > 5) {
                this.state.dragCheck = true;
            }
        }
    }

    onMouseUp(e) {
        if (!this.three.currentRoom) return;
        if (this.state.dragCheck || e.button != 0) return;

        // Ensure pointer is up to date even if there was no mousemove
        this.state.pointer.x = (e.offsetX / this.three.sizes.width) * 2 - 1;
        this.state.pointer.y = -(e.offsetY / this.three.sizes.height) * 2 + 1;

        this.raycaster.setFromCamera(this.state.pointer, this.three.camera);

        // ── Surface hit-test (desktop) ────────────────────────────────────────
        let intersections = this.raycaster.intersectObjects(this.state.rayCheck, true);

        if (!intersections[0]) return;

        let surfaceName = null;
        let current = intersections[0].object;
        while (current) {
            if (this.three.currentRoom.surfaces[current.name]) {
                surfaceName = current.name;
                break;
            }
            current = current.parent;
        }

        if (surfaceName) {
            const surfaceState = structuredClone(this.three.currentRoom.surfaces[surfaceName].state);
            this.three.vueActions.setSelectedSurface(surfaceState);

            // In VR mode, open/update the radial menu on the surface
            if (this.three.vrMenu && this.three.renderer.xr.isPresenting) {
                const hit = intersections[0];
                const camWorldPos = new THREE.Vector3();
                this.three.camera.getWorldPosition(camWorldPos);

                const worldNormal = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
                if (hit.face) {
                    const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
                    worldNormal.applyMatrix3(normalMatrix).normalize();
                }

                this.three.vrMenu.setSurfaceContext?.(surfaceState, hit.point, worldNormal);

                if (this.three.vrMenu.meshGroup && this.three.vrMenu.meshGroup.visible) {
                    this.three.vrMenu.changeSurfaceContext?.(surfaceState, hit.point, camWorldPos, worldNormal);
                } else {
                    this.three.vrMenu.show(surfaceState, hit.point, camWorldPos, worldNormal);
                }
            }
        } else {
            this.three.vueActions.setSelectedSurface(null);
        }
    }

    _resolveHitName(hitObject) {
        let current = hitObject;
        while (current) {
            if (
                current.name &&
                (current.name.startsWith("vr_") || current.name.startsWith("vrlobby_room_"))
            ) {
                return current.name;
            }
            current = current.parent;
        }
        return hitObject?.name || "";
    }

    _collectUiTargets() {
        const targets = [];

        // Walk the full ancestor chain — a mesh inside a hidden Group must not receive hits
        const isActuallyVisible = (obj) => {
            let cur = obj;
            while (cur) {
                if (!cur.visible) return false;
                cur = cur.parent;
            }
            return true;
        };

        const addItems = (items) => {
            if (!items) return;
            items.forEach((item) => {
                if (item && isActuallyVisible(item)) targets.push(item);
            });
        };

        addItems(this.three.vrMenu?.items);
        addItems(this.three.vrRoomSelection?.items);
        addItems(this.three.vrMenu?.panel?.items);   // floating sub-panels

        return targets;
    }

    handleVRSelect(controller) {
        this.three.scene.updateMatrixWorld(true);
        controller.updateMatrixWorld(true);

        const tempMatrix = new THREE.Matrix4();
        tempMatrix.identity().extractRotation(controller.matrixWorld);
        this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
        this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tempMatrix);

        // Collect both UI targets AND RayCheck targets (Surfaces)
        const uiTargets = this._collectUiTargets();
        const allTargets = [...uiTargets, ...this.state.rayCheck];

        // Raycast against everything simultaneously
        let intersections = this.raycaster.intersectObjects(allTargets, true);

        if (this.three.debug) {
            console.log(`VR Select: ${intersections.length} hits`);
        }

        if (intersections.length > 0) {
            // Intersections are automatically sorted by distance.
            // We just iterate through from closest to farthest.
            for (const hit of intersections) {
                const hitObject = hit.object;
                const hitName = this._resolveHitName(hitObject);

                // --- 1. Is it a UI hit? ---
                if (hitName.startsWith("vr_") || hitName.startsWith("vrlobby_room_")) {
                    if (this.three.debug) console.log(`VR Hit (UI): "${hitName}"`);

                    if (hitName === "vr_exit") {
                        this.three.xrSessionManager?.endSession?.();
                        return; // Block raycast
                    }

                    if (hitName.startsWith("vrlobby_room_")) {
                        const roomName = hitName.replace("vrlobby_room_", "");
                        if (this.three.vrRoomSelection) this.three.vrRoomSelection.hide();

                        fetch(`rooms/${roomName}/room.json`)
                            .then((data) => data.json())
                            .then((data) => {
                                this.three.displayRoom(data);
                                setTimeout(() => {
                                    if (this.three.currentRoom) {
                                        const box = new THREE.Box3().setFromObject(this.three.currentRoom.group);
                                        const center = new THREE.Vector3();
                                        box.getCenter(center);
                                        this.three.playerRig.position.set(center.x, 0, center.z);
                                    }
                                }, 500);
                            })
                            .catch((error) => console.error("VR Lobby Load Failed:", error));
                        return; // Block raycast
                    }

                    if (hitName.startsWith("vr_")) {
                        if (this.three.vrMenu) this.three.vrMenu.onSelectRaw(hitName, hit.point);
                        return; // Block raycast
                    }
                }

                // --- 2. Is it a Surface hit? ---
                if (this.three.currentRoom) {
                    let surfaceName = null;
                    for (const [name, surface] of Object.entries(this.three.currentRoom.surfaces)) {
                        let current = hitObject;
                        while (current) {
                            if (current === surface.mesh || current === surface.node) {
                                surfaceName = name;
                                break;
                            }
                            current = current.parent;
                        }
                        if (surfaceName) break;
                    }

                    if (surfaceName) {
                        if (this.three.debug) console.log(`VR Hit (Surface): "${surfaceName}"`);

                        const surfaceState = structuredClone(this.three.currentRoom.surfaces[surfaceName].state);
                        const camWorldPos = new THREE.Vector3();
                        this.three.camera.getWorldPosition(camWorldPos);

                        const hitNormal = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
                        // Determine surface normal in world space
                        const worldNormal = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
                        const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
                        worldNormal.applyMatrix3(normalMatrix).normalize();

                        if (this.three.vrMenu) {
                            // Notify Vue of the new selection
                            this.three.vueActions.setSelectedSurface(surfaceState);
                            // Store the hit point and normal for loading visualizer placement
                            this.three.vrMenu.lastSurfaceHitPoint = hit.point.clone();
                            this.three.vrMenu.lastSurfaceNormal = worldNormal;

                            if (this.three.vrMenu.meshGroup && this.three.vrMenu.meshGroup.visible) {
                                // Menu is already open; instantly swap context without closing it
                                if (this.three.vrMenu.changeSurfaceContext) {
                                    this.three.vrMenu.changeSurfaceContext(surfaceState, hit.point, camWorldPos, worldNormal);
                                }
                            } else {
                                // Menu is closed; open it at the hit point
                                this.three.vrMenu.show(surfaceState, hit.point, camWorldPos, worldNormal);
                            }
                        }
                        return; // Block raycast from hitting anything behind this surface
                    }
                }
            }
        }
    }
}
