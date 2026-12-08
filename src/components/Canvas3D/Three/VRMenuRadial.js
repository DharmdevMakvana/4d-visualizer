import * as THREE from "three";
import { Text } from "troika-three-text";
import VRFloatingPanel from "./VRFloatingPanel.js";
import { fetchMaterialList, fetchRoomList } from "@/utils/dataCache";

/**
 * VRMenuRadial — Semicircular 5-segment radial menu (Tiles360° design).
 *
 * Layout (angles from +X axis, counter-clockwise):
 *   Tiles  ~18°  │  Shadow ~54°  │  Save Scene ~90° (top)  │  Info ~126°  │  Room ~162°
 *
 * Sub-items (outer ring, only visible when parent is active):
 *   Room  → Change ~201°, Layout ~234°, Grout ~267°
 *   Info  → Floor  ~162°, Wall   ~198°
 *
 * Name convention: all interactive mesh names start with "vr_" (required by InteractionManager).
 */

// ─── Color palette ─────────────────────────────────────────────────────────────
const C = {
    seg: 0x808080,   // normal segment fill (#808080 per Figma)
    segOpacity: 0.30, // 30% opacity per Figma
    active: 0x5B96C9,   // active segment fill (blue)
    activeOpacity: 0.85, // active segments stay mostly opaque
    center: 0x808080,   // center hub fill
    icon: "#FFFFFF",  // icon color (inactive)
    iconA: "#FFFFFF",  // icon color (active)
    lbl: "#D0D5DC",  // label text color (inactive)
    lblA: "#FFFFFF",  // label text color (active)
};

const FONT = "https://fonts.gstatic.com/s/inter/v12/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMw2boKoduKmMEVuLyfAZJhjp-Ek-_EeA.woff";

// ─── Menu data ─────────────────────────────────────────────────────────────────
const MAIN_ITEMS = [
    { id: "vr_tiles", label: "Tiles", icon: "▤", angle: 18 },
    { id: "vr_shadow", label: "Shadow", icon: "⊹", angle: 54 },
    { id: "vr_save", label: "Save\nScene", icon: "↓", angle: 90 },
    { id: "vr_info", label: "Info", icon: "≡", angle: 126 },
    { id: "vr_room", label: "Room", icon: "⌂", angle: 162 },
];

const ROOM_SUBS = [
    { id: "vr_room_change", label: "Change", icon: "↺", angle: 160 },
    { id: "vr_room_layout", label: "Layout", icon: "⊞", angle: 132 },
    { id: "vr_room_grout", label: "Grout", icon: "⌐", angle: 104 },
];

const INFO_SUBS = [
    { id: "vr_info_floor", label: "Floor", icon: "⊟", angle: 148 },
    { id: "vr_info_wall", label: "Wall", icon: "⊡", angle: 115 },
];

// ─── Class ─────────────────────────────────────────────────────────────────────
export default class VRMenuRadial {
    constructor(three) {
        this.three = three;

        this.meshGroup = new THREE.Group();
        this.meshGroup.visible = false;
        this.meshGroup.name = "VRMenuRadialGroup";

        // Public — consumed by InteractionManager & VRMenuManager
        // Internal tracking for dynamic items getter
        this._mainItems = [];
        this._hub = null;
        this._subItems = {}; // key -> Array of meshes
        this._panel = null;

        this.currentSurfaceState = null;
        this.lastSurfaceState = null;
        this.lastSurfaceNormal = null;
        this.lastSurfaceHitPoint = null;

        // Private state
        this._activeId = null;
        this._isBuilt = false;

        // Lookup tables
        this._segMeshes = {};  // id → THREE.Mesh
        this._segLabels = {};  // id → { icon: Text, lbl: Text }
        this._subGroups = {};  // key → THREE.Group

        // Radii (metres)
        this.R = {
            inner: 0.065,
            outer: 0.185,
            sub: 0.270,
            center: 0.058,
        };

        this.WEDGE_HALF = 17;   // half-width of main wedges in degrees
        this.WEDGE_HALF_SUB = 14;   // half-width of sub-wedges
        this.Z = 0.002;

        // Retained for Tiles panel (VRFloatingPanel reads these)
        this.materialsList = {};
        this.matKeys = [];
        this.roomList = [];

        this._panel = null;   // VRFloatingPanel, created in _build()

        // Fetch both lists in parallel (with shared caching) then build
        Promise.all([fetchMaterialList(), fetchRoomList()])
            .then(([materials, rooms]) => {
                this.materialsList = materials || {};
                this.matKeys = Object.keys(this.materialsList);
                this.roomList = rooms || [];
                this._build();
            })
            .catch((e) => {
                console.error("VRMenuRadial: data load failed", e);
                this._build();
            });
    }

    /** Dynamic items for raycasting — only returns visible segments */
    get items() {
        if (!this.meshGroup.visible) return [];
        const hits = [...this._mainItems];
        if (this._hub) hits.push(this._hub);

        // Add active sub-group items
        if (this._activeId) {
            const key = this._activeId.replace("vr_", "");
            if (this._subItems[key]) {
                hits.push(...this._subItems[key]);
            }
        }

        // Add floating panel items
        if (this._panel) {
            hits.push(...this._panel.items);
        }

        return hits;
    }

    // ─── Geometry helpers ────────────────────────────────────────────────────────

    /** Create an annular wedge mesh (flat ShapeGeometry). */
    _wedgeMesh(innerR, outerR, midDeg, halfDeg, hexColor, name) {
        const shape = new THREE.Shape();
        const s = (midDeg - halfDeg) * Math.PI / 180;
        const e = (midDeg + halfDeg) * Math.PI / 180;
        shape.absarc(0, 0, outerR, s, e, false);
        shape.absarc(0, 0, innerR, e, s, true);
        shape.closePath();

        const geo = new THREE.ShapeGeometry(shape, 48);
        const mat = new THREE.MeshBasicMaterial({
            color: hexColor,
            transparent: true,
            opacity: C.segOpacity,
            side: THREE.DoubleSide,
            depthTest: false,
        });
        const m = new THREE.Mesh(geo, mat);
        m.name = name;
        m.renderOrder = 50;
        return m;
    }

    /** Add a Troika SDF text label to a group. Returns the Text object. */
    _text(str, x, y, z, color, size, group) {
        const t = new Text();
        t.text = str;
        t.fontSize = size;
        t.color = color;
        t.anchorX = "center";
        t.anchorY = "middle";
        t.textAlign = "center";
        t.font = FONT;
        t.depthTest = false;
        t.renderOrder = 51;
        t.position.set(x, y, z);
        t.sync(() => {
            if (t.material) {
                t.material.depthTest = false;
                t.material.toneMapped = false;
                t.material.needsUpdate = true;
            }
        });
        group.add(t);
        return t;
    }

    /** Convert polar coords (degrees) → {x, y}. */
    _polar(r, deg) {
        const rad = deg * Math.PI / 180;
        return { x: r * Math.cos(rad), y: r * Math.sin(rad) };
    }

    // ─── Build ─────────────────────────────────────────────────────────────────────

    _build() {
        this._buildMainSegments();
        this._buildCenterHub();
        this._buildSubSegments(ROOM_SUBS, "room");
        this._buildSubSegments(INFO_SUBS, "info");

        // Floating sub-panels (child of this meshGroup)
        this._panel = new VRFloatingPanel(this.three);
        this._panel.attachTo(this.meshGroup);

        this._isBuilt = true;
        console.log(`VRMenuRadial: built — ${this.items.length} interactive targets`);
    }

    _buildMainSegments() {
        const midR = (this.R.inner + this.R.outer) / 2;

        MAIN_ITEMS.forEach(item => {
            const grp = new THREE.Group();
            grp.name = `grp_${item.id}`;

            const w = this._wedgeMesh(this.R.inner, this.R.outer, item.angle, this.WEDGE_HALF, C.seg, item.id);
            grp.add(w);
            this._mainItems.push(w);
            this._segMeshes[item.id] = w;

            const mp = this._polar(midR, item.angle);
            const iconT = this._text(item.icon, mp.x, mp.y + 0.016, this.Z, C.icon, 0.016, grp);
            const lblT = this._text(item.label, mp.x, mp.y - 0.011, this.Z, C.lbl, 0.009, grp);
            this._segLabels[item.id] = { icon: iconT, lbl: lblT };

            this.meshGroup.add(grp);
        });
    }

    _buildCenterHub() {
        // Semi-disc (0° → 180°) used as the Close raycaster target
        const shape = new THREE.Shape();
        shape.absarc(0, 0, this.R.center, 0, Math.PI, false);
        shape.closePath();

        const geo = new THREE.ShapeGeometry(shape, 48);
        const mat = new THREE.MeshBasicMaterial({ color: C.center, transparent: true, opacity: C.segOpacity, side: THREE.DoubleSide, depthTest: false });
        const hub = new THREE.Mesh(geo, mat);
        hub.name = "vr_close";
        hub.renderOrder = 52;
        this._hub = hub;
        this.meshGroup.add(hub);

        // Visual-only labels
        this._text("✕", 0, 0.040, this.Z + 0.001, "#FFFFFF", 0.012, this.meshGroup);
        this._text("Close", 0, 0.027, this.Z + 0.001, "#D0D5DC", 0.010, this.meshGroup);

        const loader = new THREE.TextureLoader();

        const addLogoPlane = (height, y, url) => {
            const geo = new THREE.PlaneGeometry(1, 1);
            const mat = new THREE.MeshBasicMaterial({
                transparent: true,
                depthTest: false,
                side: THREE.DoubleSide,
            });
            const mesh = new THREE.Mesh(geo, mat);
            mesh.scale.set(height, height, 1);
            mesh.position.set(0, y, this.Z + 0.002);
            mesh.renderOrder = 53;
            this.meshGroup.add(mesh);

            loader.load(url, (tex) => {
                tex.colorSpace = THREE.SRGBColorSpace;
                mat.map = tex;
                mat.needsUpdate = true;
                if (tex.image?.width && tex.image?.height) {
                    const aspect = tex.image.width / tex.image.height;
                    mesh.scale.set(height * aspect, height, 1);
                }
            });
        };

        // Brand mark
        addLogoPlane(this.R.center * 0.28, 0.004, "logo.png");
    }

    _buildSubSegments(defs, key) {
        const grp = new THREE.Group();
        grp.name = `subgrp_${key}`;
        grp.visible = false;

        const midR = (this.R.outer + this.R.sub) / 2;

        defs.forEach(item => {
            const iGrp = new THREE.Group();
            iGrp.name = `grp_${item.id}`;

            const w = this._wedgeMesh(this.R.outer, this.R.sub, item.angle, this.WEDGE_HALF_SUB, C.seg, item.id);
            iGrp.add(w);
            if (!this._subItems[key]) this._subItems[key] = [];
            this._subItems[key].push(w);
            this._segMeshes[item.id] = w;

            const mp = this._polar(midR, item.angle);
            const iconT = this._text(item.icon, mp.x, mp.y + 0.012, this.Z, C.icon, 0.014, iGrp);
            const lblT = this._text(item.label, mp.x, mp.y - 0.010, this.Z, C.lbl, 0.009, iGrp);
            this._segLabels[item.id] = { icon: iconT, lbl: lblT };

            grp.add(iGrp);
        });

        this._subGroups[key] = grp;
        this.meshGroup.add(grp);
    }

    // ─── State management ────────────────────────────────────────────────────────────────

    /**
     * Always returns the freshest surface state by reading directly from the live surface.
     * Falls back to the snapshot if the surface can't be found.
     */
    _freshSurfaceState() {
        const name = this.currentSurfaceState?.name;
        if (name && this.three.currentRoom?.surfaces?.[name]) {
            return structuredClone(this.three.currentRoom.surfaces[name].state);
        }
        return this.currentSurfaceState;
    }

    /** Activate a main segment (pass null to reset all). */
    _activate(id) {
        // Reset all main segments
        MAIN_ITEMS.forEach(item => {
            const m = this._segMeshes[item.id];
            const l = this._segLabels[item.id];
            if (m) { m.material.color.setHex(C.seg); m.material.opacity = C.segOpacity; }
            if (l) { l.icon.color = C.icon; l.icon.sync(); l.lbl.color = C.lbl; l.lbl.sync(); }
        });

        // Reset sub-segments and hide sub-groups
        [...ROOM_SUBS, ...INFO_SUBS].forEach(item => {
            const m = this._segMeshes[item.id];
            const l = this._segLabels[item.id];
            if (m) { m.material.color.setHex(C.seg); m.material.opacity = C.segOpacity; }
            if (l) { l.icon.color = C.icon; l.icon.sync(); l.lbl.color = C.lbl; l.lbl.sync(); }
        });
        Object.values(this._subGroups).forEach(g => { g.visible = false; });
        this._panel?.hide();

        if (!id) { this._activeId = null; return; }

        const m = this._segMeshes[id];
        const l = this._segLabels[id];
        if (m) { m.material.color.setHex(C.active); m.material.opacity = C.activeOpacity; }
        if (l) { l.icon.color = C.iconA; l.icon.sync(); l.lbl.color = C.lblA; l.lbl.sync(); }

        // Show matching sub-group (strip "vr_" prefix to get key)
        const key = id.replace("vr_", "");
        if (this._subGroups[key]) this._subGroups[key].visible = true;

        // Panels that open directly on main segment click
        if (id === "vr_shadow") this._panel?.show("shadow", this._freshSurfaceState());
        if (id === "vr_tiles") this._panel?.show("tiles", this._freshSurfaceState());

        this._activeId = id;
    }

    /** Highlight a sub-segment while keeping parent active. */
    _activateSub(id) {
        [...ROOM_SUBS, ...INFO_SUBS].forEach(item => {
            const m = this._segMeshes[item.id];
            const l = this._segLabels[item.id];
            const on = item.id === id;
            if (m) { m.material.color.setHex(on ? C.active : C.seg); m.material.opacity = on ? C.activeOpacity : C.segOpacity; }
            if (l) {
                l.icon.color = on ? C.iconA : C.icon; l.icon.sync();
                l.lbl.color = on ? C.lblA : C.lbl; l.lbl.sync();
            }
        });
    }

    _freshSurfaceState() {
        return this.currentSurfaceState || this.lastSurfaceState;
    }

    // ─── Public API ────────────────────────────────────────────────────────────────────

    show(surfaceState, intersectionPoint, cameraPosition, worldNormal = null) {
        if (!this._isBuilt) return;

        this.currentSurfaceState = surfaceState;
        this.lastSurfaceState = structuredClone(surfaceState);
        this.lastSurfaceNormal = worldNormal;

        const alreadyVisible = this.meshGroup.visible;

        if (this.meshGroup.parent) this.meshGroup.parent.remove(this.meshGroup);

        const rc = this.three.controllers?.right;
        if (rc) {
            rc.add(this.meshGroup);
            this.meshGroup.position.set(0, 0.08, -0.38);
            this.meshGroup.rotation.set(-0.35, 0, 0);
        } else {
            this.three.scene.add(this.meshGroup);
            this.meshGroup.position.copy(intersectionPoint);
        }

        this.meshGroup.visible = true;

        // Only reset sub-nav state on fresh open
        if (!alreadyVisible) {
            this._activate(null);
        }
    }

    /**
     * Desktop/web mode: attach the radial menu to the camera at a fixed
     * bottom-centre screen position (no surface context required).
     */
    showDesktop() {
        if (!this._isBuilt) return;

        // Hide the dock trigger while the menu is open
        this.three.desktopDock?.hide();

        if (this.meshGroup.parent) this.meshGroup.parent.remove(this.meshGroup);

        // Attach to camera → always screen-space
        this.three.camera.add(this.meshGroup);

        // Align the hub with the closed dock trigger
        const dockPos = this.three.desktopDock?.group?.position;
        if (dockPos) {
            this.meshGroup.position.copy(dockPos);
        } else {
            this.meshGroup.position.set(0, -0.466, -1.0);
        }
        this.meshGroup.rotation.set(0, 0, 0);

        this.meshGroup.visible = true;
        this._activate(null); // reset sub-nav on every open
    }

    hide() {
        this.meshGroup.visible = false;
        this.currentSurfaceState = null;
        this._panel?.hide();
        this._activate(null);

        // Restore the desktop dock trigger (only in non-XR mode)
        if (!this.three.renderer.xr.isPresenting) {
            this.three.desktopDock?.show();
        }
    }

    /** Update surface context without repositioning the menu (desktop). */
    setSurfaceContext(surfaceState, hitPoint, worldNormal) {
        this.currentSurfaceState = surfaceState;
        this.lastSurfaceState = structuredClone(surfaceState);
        this.lastSurfaceNormal = worldNormal;
        this.lastSurfaceHitPoint = hitPoint?.clone?.() ?? null;
    }

    changeSurfaceContext(surfaceState, intersectionPoint, cameraPosition, worldNormal) {
        if (!this.meshGroup.visible) return;

        // Update internal state
        this.currentSurfaceState = surfaceState;
        this.lastSurfaceState = structuredClone(surfaceState);
        this.lastSurfaceNormal = worldNormal;
        this.lastSurfaceHitPoint = intersectionPoint?.clone();

        // Reposition menu to the new surface hit point
        const rc = this.three.controllers?.right;
        if (!rc) {
            this.meshGroup.position.copy(intersectionPoint);
        }

        // If a floating panel is already open, force it to refresh its data
        // with the new surface state without actually hiding the panel UI component.
        if (this._panel && this._activeId) {
            const key = this._activeId.replace("vr_", "");
            // the floating panels use keys like 'tiles', 'shadow', 'grout', 'layout', 'rooms', 'info_floor', 'info_wall'
            // Need to determine the current panel mode from active segment id
            let panelMode = null;
            if (this._activeId === "vr_tiles") panelMode = "tiles";
            else if (this._activeId === "vr_shadow") panelMode = "shadow";
            else {
                // Check if a sub-item is active
                const activeSub = [...ROOM_SUBS, ...INFO_SUBS].find(sub =>
                    this._segMeshes[sub.id]?.material.color.getHex() === C.active
                );
                if (activeSub) {
                    const sid = activeSub.id;
                    if (sid === "vr_room_grout") panelMode = "grout";
                    if (sid === "vr_room_layout") panelMode = "layout";
                    if (sid === "vr_room_change") panelMode = "rooms";
                    if (sid === "vr_info_floor") panelMode = "info_floor";
                    if (sid === "vr_info_wall") panelMode = "info_wall";
                }
            }

            if (panelMode) {
                this._panel.show(panelMode, this._freshSurfaceState());
            }
        }
    }

    setHovered() { }

    onSelectRaw(hitName, hitPoint) {
        if (this.three.debug) console.log(`VRMenuRadial hit: "${hitName}"`);

        if (hitName === "vr_close") { this.hide(); return; }

        // Main segment toggle
        const mainItem = MAIN_ITEMS.find(i => i.id === hitName);
        if (mainItem) {
            this._activate(this._activeId === hitName ? null : hitName);
            if (hitName === "vr_save") this.three.recorderManager?.capture?.();
            return;
        }

        // Forward all vr_panel_* hits to the floating panel
        if (hitName.startsWith("vr_panel_")) {
            this._panel?.onSelectRaw(hitName, hitPoint);
            return;
        }

        // Room sub-items
        if (hitName === "vr_room_grout") {
            this._activateSub(hitName);
            this._panel?.show("grout", this._freshSurfaceState());
            return;
        }
        if (hitName === "vr_room_layout") {
            this._activateSub(hitName);
            this._panel?.show("layout", this._freshSurfaceState());
            return;
        }
        if (hitName === "vr_room_change") {
            this._activateSub(hitName);
            this._panel?.show("rooms", this._freshSurfaceState());
            return;
        }

        // Info sub-items
        if (hitName === "vr_info_floor") {
            this._activateSub(hitName);
            this._panel?.show("info_floor", this._freshSurfaceState());
            return;
        }
        if (hitName === "vr_info_wall") {
            this._activateSub(hitName);
            this._panel?.show("info_wall", this._freshSurfaceState());
            return;
        }
    }
}
