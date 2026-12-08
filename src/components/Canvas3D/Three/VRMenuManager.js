import VRMenuRadial from "./VRMenuRadial.js";

/**
 * VRMenuManager — Proxy that delegates to the active menu implementation.
 * Switch at runtime via URL hash: #radial (default: radial).
 */
export default class VRMenuManager {
    constructor(three) {
        this.three = three;
        this.radial = new VRMenuRadial(three);

        // Determine which menu to use
        this._mode = "radial";
        console.log(`VRMenu mode: ${this._mode}`);
    }

    get _active() {
        return this.radial;
    }

    // --- Proxied properties ---
    get meshGroup() { return this._active.meshGroup; }
    get items() { return this._active.items; }
    get lastSurfaceState() { return this._active.lastSurfaceState; }
    get currentSurfaceState() { return this._active.currentSurfaceState; }
    set currentSurfaceState(val) { this._active.currentSurfaceState = val; }
    get panel() { return this._active._panel ?? null; }

    get lastSurfaceHitPoint() { return this._active.lastSurfaceHitPoint; }
    set lastSurfaceHitPoint(val) { this._active.lastSurfaceHitPoint = val; }
    get lastSurfaceNormal() { return this._active.lastSurfaceNormal; }
    set lastSurfaceNormal(val) { this._active.lastSurfaceNormal = val; }

    // --- Proxied methods ---
    show(surfaceState, intersectionPoint, cameraPosition, intersectionNormal) {
        this._active.show(surfaceState, intersectionPoint, cameraPosition, intersectionNormal);
    }

    hide() {
        this._active.hide();
    }

    showDesktop() {
        this._active.showDesktop?.();
    }

    changeSurfaceContext(surfaceState, hitPoint, cameraPosition, worldNormal) {
        this._active.changeSurfaceContext?.(surfaceState, hitPoint, cameraPosition, worldNormal);
    }

    setSurfaceContext(surfaceState, hitPoint, worldNormal) {
        this._active.setSurfaceContext?.(surfaceState, hitPoint, worldNormal);
    }

    onSelectRaw(hitName, hitPoint) {
        this._active.onSelectRaw(hitName, hitPoint);
    }

    setHovered(mesh) {
        this._active.setHovered?.(mesh);
    }
}
