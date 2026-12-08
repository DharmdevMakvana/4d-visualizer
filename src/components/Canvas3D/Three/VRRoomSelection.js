import * as THREE from "three";
import { Text } from "troika-three-text";
import { fetchRoomList } from "@/utils/dataCache";

/**
 * VRRoomSelection — A VR lobby menu that appears if the user enters WebXR without picking a room.
 */
export default class VRRoomSelection {
    constructor(three) {
        this.three = three;
        this.meshGroup = new THREE.Group();
        this.meshGroup.visible = false;
        this.meshGroup.name = "VRRoomSelectionGroup";

        this.textScale = 1.2;

        // State & Tracking
        this.items = []; // Raycast interactive items
        this.rooms = [];
        this.isBuilt = false;

        // Asynchronous showing state
        this.needsShow = false;
        this.pendingCameraPosition = new THREE.Vector3();
        this.pendingCameraDirection = new THREE.Vector3();

        this.followTargetPos = new THREE.Vector3();
        this.followTargetLook = new THREE.Vector3();
        this.followStart = false;

        // Visuals
        this.colors = {
            base: 0xffffff,
            border: 0xdddddd,
            text: "#2b2f36"
        };

        fetchRoomList()
            .then((rooms) => {
                this.rooms = rooms;
                this._build();
            })
            .catch((e) => console.error("VRRoomSelection: load failed", e));
    }

    _btn(text, w, h, bg, fg, fontSize, name, align = "center") {
        const group = new THREE.Group();
        group.name = name; // Important for nested raycasting

        const wM = w / 1000;
        const hM = h / 1000;

        // Background Panel
        if (bg && bg !== "transparent") {
            const geo = new THREE.PlaneGeometry(wM, hM);
            const mat = new THREE.MeshBasicMaterial({
                color: bg,
                side: THREE.FrontSide,
                depthTest: false
            });
            const m = new THREE.Mesh(geo, mat);
            m.name = name;
            m.renderOrder = 9998;
            group.add(m);
        } else {
            // Invisible hit plane for transparent buttons
            const geo = new THREE.PlaneGeometry(wM, hM);
            const mat = new THREE.MeshBasicMaterial({
                color: 0x000000,
                transparent: true,
                opacity: 0,
                side: THREE.FrontSide,
                depthTest: false
            });
            const hitPlane = new THREE.Mesh(geo, mat);
            hitPlane.name = name;
            hitPlane.renderOrder = 9998;
            group.add(hitPlane);
        }

        // SDF Text
        if (text) {
            const textMesh = new Text();
            textMesh.text = text;
            textMesh.fontSize = (fontSize * this.textScale) / 1100; // Normalizing scale
            textMesh.color = fg;
            textMesh.anchorX = align;
            textMesh.anchorY = "middle";
            textMesh.font = "https://fonts.gstatic.com/s/inter/v12/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMw2boKoduKmMEVuLyfAZJhjp-Ek-_EeA.woff";
            textMesh.depthTest = false;
            textMesh.renderOrder = 9999;
            textMesh.name = name;

            if (align === "left") {
                textMesh.position.x = -wM / 2 + 0.01;
            } else if (align === "right") {
                textMesh.position.x = wM / 2 - 0.01;
            }

            textMesh.position.z = 0.001;
            textMesh.sync();
            group.add(textMesh);
        }

        return group;
    }

    _build() {
        const panelWidth = 1.2;
        const baseHeight = 0.45;
        const rowHeight = 0.18;
        const panelHeight = baseHeight + (Math.ceil(this.rooms.length / 2) * rowHeight);

        // Main background panel
        const geo = new THREE.PlaneGeometry(panelWidth, panelHeight);
        const mat = new THREE.MeshBasicMaterial({ color: this.colors.base });
        const panel = new THREE.Mesh(geo, mat);
        this.meshGroup.add(panel);

        // Border
        const edges = new THREE.EdgesGeometry(geo);
        const edgeMat = new THREE.LineBasicMaterial({ color: this.colors.border, linewidth: 2 });
        const line = new THREE.LineSegments(edges, edgeMat);
        panel.add(line);

        // Title
        const title = this._btn("Select Room", 520, 90, "transparent", this.colors.text, 60, "_label");
        title.position.set(0, panelHeight / 2 - 0.08, 0.005);
        this.meshGroup.add(title);

        // Room Buttons (Grid)
        const cols = 2;
        let startY = panelHeight / 2 - 0.28;
        let startX = -0.3;

        this.rooms.forEach((room, index) => {
            const r = Math.floor(index / cols);
            const c = index % cols;

            const btn = this._btn(room, 440, 90, "#1f2229", "#ffffff", 44, `vrlobby_room_${room}`);
            btn.position.set(startX + (c * 0.6), startY - (r * rowHeight), 0.01);
            this.meshGroup.add(btn);
            this.items.push(btn);
        });

        // Exit VR Button
        const exitBtn = this._btn("Exit VR", 300, 70, "#8b0000", "#fff", 36, "vr_exit");
        exitBtn.position.set(0, -panelHeight / 2 + 0.12, 0.01);
        this.meshGroup.add(exitBtn);
        this.items.push(exitBtn);

        this.isBuilt = true;

        // Handle delayed spawn if "Enter VR" was clicked before fetch completed
        if (this.needsShow) {
            this.needsShow = false;
            this.show(this.pendingCameraPosition, this.pendingCameraDirection);
        }
    }

    show(cameraPosition, cameraDirection) {
        if (!this.isBuilt) {
            this.needsShow = true;
            this.pendingCameraPosition.copy(cameraPosition);
            this.pendingCameraDirection.copy(cameraDirection);
            return;
        }

        if (this.meshGroup.parent) this.meshGroup.parent.remove(this.meshGroup);

        this.three.scene.add(this.meshGroup);

        const spawnDistance = 2.0;
        this.followTargetPos.copy(cameraPosition).add(cameraDirection.multiplyScalar(spawnDistance));
        this.followTargetPos.y = cameraPosition.y;
        this.followTargetLook.copy(cameraPosition);
        this.meshGroup.position.copy(this.followTargetPos);
        this.meshGroup.lookAt(this.followTargetLook);
        this.followStart = true;

        this.meshGroup.visible = true;
    }

    hide() {
        this.meshGroup.visible = false;
        this.followStart = false;
    }

    tick() {
        if (!this.meshGroup.visible || !this.followStart) return;

        const camPos = new THREE.Vector3();
        const camDir = new THREE.Vector3();
        this.three.camera.getWorldPosition(camPos);
        this.three.camera.getWorldDirection(camDir);

        const targetPos = camPos.clone().add(camDir.multiplyScalar(2.0));
        targetPos.y = camPos.y;

        this.meshGroup.position.lerp(targetPos, 0.08);
        const lookAt = camPos.clone();
        this.meshGroup.lookAt(lookAt);
    }
}
