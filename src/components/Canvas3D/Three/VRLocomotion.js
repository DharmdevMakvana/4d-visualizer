import * as THREE from "three";

export default class VRLocomotion {
    constructor(three) {
        this.three = three;

        // --- Teleport Marker (glowing green ring) ---
        const markerGeometry = new THREE.RingGeometry(0.225, 0.325, 32);
        markerGeometry.rotateX(-Math.PI / 2);
        const teleportColor = 0x2da7ff;
        const markerMaterial = new THREE.MeshBasicMaterial({
            color: teleportColor,
            side: THREE.DoubleSide,
            transparent: false,
            opacity: 1.0,
        });
        markerMaterial.toneMapped = false;
        this.marker = new THREE.Mesh(markerGeometry, markerMaterial);
        this.marker.visible = false;
        this.three.scene.add(this.marker);

        this.markerYOffset = 0.04;
        this._markerNormal = new THREE.Vector3(0, 1, 0);

        this.pulseTime = 0;

        // --- Teleport Arc: TubeGeometry mesh for real thickness ---
        this.arcMaterial = markerMaterial;
        this.glowMaterial = new THREE.MeshBasicMaterial({
            color: 0x0a4f8a,
            transparent: true,
            opacity: 0.35,
            side: THREE.DoubleSide,
        });
        this.glowMaterial.toneMapped = false;
        this.arcMesh = null;
        this.glowMesh = null;

        this.isTeleporting = false;
        this.canTeleport = false;
        this.teleportPosition = new THREE.Vector3();
        this.activeController = null;

        // --- Snap Turn State ---
        this.snapTurnCooldown = false;
        this.SNAP_ANGLE = Math.PI / 4;
        this.SNAP_COOLDOWN_MS = 300;

        this.three.renderer.xr.addEventListener('sessionstart', () => this.setupGamepadListeners());
    }

    setupGamepadListeners() {
        this.three.renderer.xr.getSession().addEventListener('inputsourceschange', () => { });
    }

    tick() {
        if (!this.three.renderer.xr.isPresenting) return;

        const session = this.three.renderer.xr.getSession();
        if (!session || !session.inputSources) return;

        let thumbstickPushed = false;
        let pushValue = 0;

        for (const source of session.inputSources) {
            if (!source.gamepad || source.gamepad.axes.length < 4) continue;

            const xAxis = source.gamepad.axes[2];
            const yAxis = source.gamepad.axes[3];

            // --- Snap Turn (right stick horizontal) ---
            if (source.handedness === 'right' && Math.abs(xAxis) > 0.6 && !this.snapTurnCooldown) {
                const direction = xAxis > 0 ? -1 : 1;
                this.three.playerRig.rotation.y += this.SNAP_ANGLE * direction;
                this.snapTurnCooldown = true;
                setTimeout(() => { this.snapTurnCooldown = false; }, this.SNAP_COOLDOWN_MS);
            }

            // --- Teleportation (left stick forward) ---
            if (source.handedness === 'left' && yAxis < -0.5) {
                thumbstickPushed = true;
                pushValue = Math.abs(yAxis);
                this.activeController = this.three.controllers?.left || this.three.renderer.xr.getController(0);
                break;
            }
        }

        if (thumbstickPushed) {
            this.updateTeleportArc(pushValue);
        } else {
            if (this.isTeleporting && this.canTeleport) {
                this.executeTeleport();
            }
            this.isTeleporting = false;
            this.canTeleport = false;
            this._hideArc();
            this.activeController = null;
        }

        if (this.isTeleporting && this.marker.visible) {
            this.pulseTime += this.three.clock.getDelta();
            const pulse = (Math.sin(this.pulseTime * 9) + 1) * 0.5;
            const scale = 1 + pulse * 0.2;
            this.marker.scale.set(scale, 1, scale);
            this.marker.material.opacity = 0.7 + pulse * 0.3;
        }
    }

    updateTeleportArc(strength) {
        if (!this.activeController) return;

        this.isTeleporting = true;

        const laser = this.activeController.getObjectByName("laser");
        if (laser) laser.visible = false;

        // --- Start: controller world position ---
        const startPos = new THREE.Vector3();
        this.activeController.getWorldPosition(startPos);

        // --- Controller direction (FULL direction, including vertical aim) ---
        const controllerDir = new THREE.Vector3(0, 0, -1);
        const tempMatrix = new THREE.Matrix4().identity().extractRotation(this.activeController.matrixWorld);
        controllerDir.applyMatrix4(tempMatrix);

        // --- Cast a ray from the controller in its actual direction ---
        // Project the ray forward and find where it hits the floor
        // This means pointing at your feet = teleport close, pointing ahead = teleport far
        let floorTargets = [];
        const roomFloor = this.three.currentRoom?.surfaces?._Floor?.mesh;
        if (roomFloor) {
            floorTargets = [roomFloor];
        } else if (this.three.currentRoom?.floorMesh) {
            floorTargets = [this.three.currentRoom.floorMesh];
        } else {
            floorTargets = this.three.controls?.floorControls?._floorMeshes || [];
        }

        const endPos = new THREE.Vector3();

        if (floorTargets.length > 0) {
            // Direct ray from controller
            const ray = new THREE.Raycaster(startPos, controllerDir);
            const directHits = ray.intersectObjects(floorTargets);

            if (directHits.length > 0) {
                const hit = directHits[0];
                endPos.copy(hit.point);
                if (hit.face) {
                    const normalMatrix = new THREE.Matrix3().getNormalMatrix(hit.object.matrixWorld);
                    this._markerNormal.copy(hit.face.normal).applyMatrix3(normalMatrix).normalize();
                    if (this._markerNormal.y < 0) this._markerNormal.multiplyScalar(-1);
                } else {
                    this._markerNormal.set(0, 1, 0);
                }
                this.canTeleport = true;
                this.marker.visible = true;
            } else {
                // Fallback: project forward on XZ, raycast down
                const flatDir = new THREE.Vector3(controllerDir.x, 0, controllerDir.z).normalize();
                const dist = 8 * strength;
                endPos.set(startPos.x + flatDir.x * dist, 0, startPos.z + flatDir.z * dist);

                const downRay = new THREE.Raycaster(
                    new THREE.Vector3(endPos.x, 10, endPos.z),
                    new THREE.Vector3(0, -1, 0)
                );
                const floorHits = downRay.intersectObjects(floorTargets);
                if (floorHits.length > 0) {
                    endPos.copy(floorHits[0].point);
                    this._markerNormal.set(0, 1, 0);
                    this.canTeleport = true;
                    this.marker.visible = true;
                } else {
                    this.canTeleport = false;
                    this.marker.visible = false;
                    this._hideArc();
                    return;
                }
            }
        } else {
            // No floor mesh, just project to y=0
            if (controllerDir.y < -0.1) {
                const t = -startPos.y / controllerDir.y;
                endPos.set(startPos.x + controllerDir.x * t, 0, startPos.z + controllerDir.z * t);
            } else {
                const flatDir = new THREE.Vector3(controllerDir.x, 0, controllerDir.z).normalize();
                endPos.set(startPos.x + flatDir.x * 8, 0, startPos.z + flatDir.z * 8);
            }
            this._markerNormal.set(0, 1, 0);
            this.canTeleport = true;
            this.marker.visible = true;
        }

        // --- Arc: height proportional to horizontal distance ---
        const hDist = new THREE.Vector2(endPos.x - startPos.x, endPos.z - startPos.z).length();
        const midX = (startPos.x + endPos.x) / 2;
        const midZ = (startPos.z + endPos.z) / 2;
        const peakY = Math.max(startPos.y, endPos.y) + Math.max(0.2, hDist * 0.15);
        const controlPoint = new THREE.Vector3(midX, peakY, midZ);

        const curve = new THREE.QuadraticBezierCurve3(startPos, controlPoint, endPos);
        this._removeArcMeshes();

        const tubeGeo = new THREE.TubeGeometry(curve, 30, 0.006, 6, false);
        this.arcMesh = new THREE.Mesh(tubeGeo, this.arcMaterial);
        this.arcMesh.renderOrder = 9990;
        this.three.scene.add(this.arcMesh);

        const glowGeo = new THREE.TubeGeometry(curve, 30, 0.015, 6, false);
        this.glowMesh = new THREE.Mesh(glowGeo, this.glowMaterial);
        this.glowMesh.renderOrder = 9989;
        this.three.scene.add(this.glowMesh);

        this.teleportPosition.copy(endPos);
        if (!this.marker.parent) this.three.scene.add(this.marker);
        this.marker.position.copy(endPos).add(this._markerNormal.clone().multiplyScalar(this.markerYOffset));
    }

    executeTeleport() {
        if (!this.canTeleport) return;

        this.three.playerRig.position.x = this.teleportPosition.x;
        this.three.playerRig.position.z = this.teleportPosition.z;

        if (this.activeController) {
            const laser = this.activeController.getObjectByName("laser");
            if (laser) laser.visible = true;
        }
    }

    _removeArcMeshes() {
        if (this.arcMesh) {
            this.arcMesh.geometry.dispose();
            this.three.scene.remove(this.arcMesh);
            this.arcMesh = null;
        }
        if (this.glowMesh) {
            this.glowMesh.geometry.dispose();
            this.three.scene.remove(this.glowMesh);
            this.glowMesh = null;
        }
    }

    _hideArc() {
        this.marker.visible = false;
        this._removeArcMeshes();

        if (this.activeController) {
            const laser = this.activeController.getObjectByName("laser");
            if (laser) laser.visible = true;
        }
    }
}
