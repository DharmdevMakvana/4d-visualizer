import * as THREE from "three";

/**
 * DesktopMenuDock
 *
 * Persistent bottom-center trigger button, camera-attached.
 * Matches the same radius as the VRMenuRadial center hub (R.center = 0.058).
 * Shows vector.png logo inside the semicircle.
 */
export default class DesktopMenuDock {
    constructor(three) {
        this.three = three;

        this.group = new THREE.Group();
        this.group.name = "DesktopMenuDockGroup";

        this._triggerMesh = null;

        this._build();

        // Attach to camera → always screen-space
        this.three.camera.add(this.group);
    }

    _build() {
        // ── Semicircle: same radius as radial menu center hub ──
        // VRMenuRadial R.center = 0.058
        const R = 0.058;

        const shape = new THREE.Shape();
        // Upper half (dome): 0° (right) → 180° (left)
        shape.absarc(0, 0, R, 0, Math.PI, false);
        shape.closePath();

        const geo = new THREE.ShapeGeometry(shape, 48);
        const mat = new THREE.MeshBasicMaterial({
            color: 0x808080,   // #808080 per Figma design
            transparent: true,
            opacity: 0.30,
            side: THREE.DoubleSide,
            depthTest: false,
        });
        const disc = new THREE.Mesh(geo, mat);
        disc.name = "desktop_menu_trigger";
        disc.renderOrder = 52;
        this._triggerMesh = disc;
        this.group.add(disc);

        // ── Logo texture inside the button ──
        const logoHeight = R * 0.55;   // slightly smaller to match reference
        const logoGeo = new THREE.PlaneGeometry(1, 1);
        const logoMat = new THREE.MeshBasicMaterial({
            transparent: true,
            alphaTest: 0.05,
            depthTest: false,
            side: THREE.DoubleSide,
        });
        const logoMesh = new THREE.Mesh(logoGeo, logoMat);
        logoMesh.scale.set(logoHeight, logoHeight, 1);
        logoMesh.position.set(0, R * 0.5, 0.002);   // centered in dome
        logoMesh.renderOrder = 53;
        this.group.add(logoMesh);

        const loader = new THREE.TextureLoader();
        loader.load("Vector.png", (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            logoMat.map = tex;
            logoMat.needsUpdate = true;
            if (tex.image?.width && tex.image?.height) {
                const aspect = tex.image.width / tex.image.height;
                logoMesh.scale.set(logoHeight * aspect, logoHeight, 1);
            }
        });

        // ── Position: bottom-center of the camera view ──
        // At z=-1, viewport bottom edge ≈ y=-0.466 (FOV 50°).
        // Place center of semicircle at the bottom edge so the dome peeks up.
        this.group.position.set(0, -0.466, -1.0);
        this.group.rotation.set(0, 0, 0);
    }

    get items() {
        if (!this.group.visible) return [];
        return this._triggerMesh ? [this._triggerMesh] : [];
    }

    show() {
        if (this.three.renderer.xr.isPresenting) return;
        this.group.visible = true;
    }

    hide() {
        this.group.visible = false;
    }
}
