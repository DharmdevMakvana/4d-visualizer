import * as THREE from "three";
import { Text } from "troika-three-text";

/**
 * VRFloatingPanel — Floating card panels for the Tiles360° radial menu.
 *
 * Panels: grout · layout · shadow · tiles · info
 * Each panel is a flat THREE.Group (card + controls).
 * All panels are children of the radial menu group (attached via attachTo()).
 *
 * Interactive mesh names follow "vr_panel_<panel>_<action>" convention.
 */

const FONT = "https://fonts.gstatic.com/s/inter/v12/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMw2boKoduKmMEVuLyfAZJhjp-Ek-_EeA.woff";

const PC = {
    cardBg: 0xEFF1F4,
    cardShadow: 0xC8CACD,
    cardEdge: 0xD2D5DA,
    inputBg: 0xFFFFFF,
    btnBg: 0xE0E3E8,
    btnActive: 0x5B96C9,
    text: "#2C2C2C",
    textLight: "#4F5560",
    textWhite: "#FFFFFF",
    sliderTrack: 0xD0D3D8,
    sliderFill: 0x5B96C9,
};

// Per-panel offsets relative to menu group (right-controller local space)
// Menu outer radius = 0.185m  →  leave ~0.14m gap before each panel edge
const PANEL_POS = {
    grout: new THREE.Vector3(-0.52, 0.10, 0.005),  // W=0.36 → right edge at -0.34
    layout: new THREE.Vector3(-0.54, 0.10, 0.005),  // W=0.38 → right edge at -0.35
    shadow: new THREE.Vector3(0.40, 0.15, 0.005),  // W=0.36, H=0.13 → left edge at +0.22
    tiles: new THREE.Vector3(0.40, 0.10, 0.005),  // W=0.38 → left edge at +0.21
    info: new THREE.Vector3(-0.52, 0.10, 0.005),  // W=0.36 → right edge at -0.34
    rooms: new THREE.Vector3(-0.62, 0.18, 0.005),  // W=0.68 → right edge at -0.28
};

// Shared loader + cache for preview thumbnails (tiles, rooms, info images)
const previewLoader = new THREE.TextureLoader();
const previewCache = new Map();

function loadPreviewTexture(url, onLoad) {
    if (!url) return;
    if (previewCache.has(url)) {
        onLoad(previewCache.get(url));
        return;
    }
    previewLoader.load(
        url,
        (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            previewCache.set(url, tex);
            onLoad(tex);
        },
        undefined,
        (err) => {
            console.error("Preview texture load failed:", url, err);
        }
    );
}

export default class VRFloatingPanel {
    constructor(three) {
        this.three = three;
        this._panels = {};      // panelName → THREE.Group
        this._panelItems = {};      // panelName → Array<THREE.Mesh>  (raycaster targets)
        this._live = {};      // live update references keyed by name
        this._active = null;    // currently visible panel name
        this._surfaceState = null;

        // Internal state mirrors surface state for live control updates
        this._ctrl = {
            groutSize: 4,
            groutColor: "ffffff",
            rotation: 45,
            layoutType: "default",
            freeDesign: false,
            rotateByClick: false,
            shadowIntensity: 0.5,
            tilesPage: 0,
            tilesPerPage: 4,
        };

        this._build();
    }

    // ─── Low-level helpers ────────────────────────────────────────────────────────

    _plane(w, h, color, name, ro = 100) {
        const m = new THREE.Mesh(
            new THREE.PlaneGeometry(w, h),
            new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthTest: false })
        );
        m.name = name || "";
        m.renderOrder = ro;
        return m;
    }

    _text(str, x, y, z, color, size, group, alignX = "center") {
        const t = new Text();
        t.text = str;
        t.fontSize = size;
        t.color = color;
        t.anchorX = alignX;
        t.anchorY = "middle";
        t.textAlign = alignX;
        t.font = FONT;
        t.depthTest = false;
        t.renderOrder = 102;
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

    /** Card: shadow + bg + border. Center at (0,0). Returns the group — add controls to it. */
    _card(w, h) {
        const g = new THREE.Group();

        // Drop shadow plane
        const sh = this._plane(w + 0.005, h + 0.005, PC.cardShadow, "", 97);
        sh.position.set(0.0025, -0.0025, -0.001);
        g.add(sh);

        // Main background
        const bg = this._plane(w, h, PC.cardBg, "", 98);
        g.add(bg);

        // Border
        const edge = new THREE.LineSegments(
            new THREE.EdgesGeometry(new THREE.PlaneGeometry(w, h)),
            new THREE.LineBasicMaterial({ color: PC.cardEdge, depthTest: false })
        );
        edge.renderOrder = 99;
        g.add(edge);

        return g;
    }

    /**
     * A plain button: bg plane + text label.
     * bg mesh is the raycaster target; caller must push to _panelItems[name] if needed.
     */
    _btn(text, x, y, bw, bh, name, group, active = false) {
        const bg = this._plane(bw, bh, active ? PC.btnActive : PC.btnBg, name, 101);
        bg.position.set(x, y, 0.002);
        group.add(bg);

        const lbl = this._text(text, x, y, 0.003, active ? PC.textWhite : PC.text, bh * 0.52, group);
        return { bg, lbl };
    }

    /** Toggle pill (click-interactive; caller pushes track to _panelItems). */
    _toggle(x, y, pW, pH, isOn, name, group) {
        const track = this._plane(pW, pH, isOn ? PC.btnActive : PC.btnBg, name, 101);
        track.position.set(x, y, 0.002);
        group.add(track);

        const r = pH * 0.40;
        const offX = isOn ? x + pW / 2 - r - 0.003 : x - pW / 2 + r + 0.003;
        const thumb = new THREE.Mesh(
            new THREE.CircleGeometry(r, 20),
            new THREE.MeshBasicMaterial({ color: 0xFFFFFF, depthTest: false })
        );
        thumb.position.set(offX, y, 0.003);
        thumb.renderOrder = 102;
        group.add(thumb);

        const lblX = isOn ? x - pW * 0.18 : x + pW * 0.18;
        const lbl = this._text(isOn ? "On" : "Off", lblX, y, 0.003, isOn ? PC.textWhite : PC.text, pH * 0.52, group);
        return { track, thumb, lbl, pW, pH, x, y };
    }

    /** Row of angle buttons. Returns refs map: angle → { bg, lbl }. */
    _angleRow(cx, y, rowW, btnH, selected, prefix, group) {
        const vals = [0, 45, 90, 135, 180];
        const btnW = rowW / (vals.length + 0.6);
        const gap = (rowW - vals.length * btnW) / (vals.length - 1);
        const refs = {};

        vals.forEach((v, i) => {
            const bx = cx - rowW / 2 + btnW / 2 + i * (btnW + gap);
            const isOn = v === selected;
            const { bg, lbl } = this._btn(String(v), bx, y, btnW, btnH, `${prefix}_${v}`, group, isOn);
            refs[v] = { bg, lbl };
        });
        return refs;
    }

    /** Colored circle swatch (raycaster target). */
    _swatch(x, y, r, hexColor, name, group) {
        const m = new THREE.Mesh(
            new THREE.CircleGeometry(r, 24),
            new THREE.MeshBasicMaterial({ color: hexColor, depthTest: false })
        );
        m.position.set(x, y, 0.002);
        m.renderOrder = 102;
        m.name = name;
        group.add(m);

        const ring = new THREE.Mesh(
            new THREE.RingGeometry(r, r + 0.003, 24),
            new THREE.MeshBasicMaterial({ color: PC.cardEdge, depthTest: false })
        );
        ring.position.set(x, y, 0.0015);
        ring.renderOrder = 101;
        group.add(ring);
        return m;
    }

    /**
     * Horizontal slider track + fill + thumb (visual only).
     * Returns { fill, thumb, trackW, trackCenter } for live updates.
     * Caller adds - / + buttons separately for VR interaction.
     */
    _slider(cx, cy, trackW, pct, group) {
        const tH = 0.007;
        const T = 0.002;

        const track = this._plane(trackW, tH, PC.sliderTrack, "", 101);
        track.position.set(cx, cy, T);
        group.add(track);

        const fill = this._plane(trackW, tH, PC.sliderFill, "", 101);
        fill.scale.x = Math.max(0.001, pct);
        fill.position.set(cx - trackW / 2 + (trackW * pct) / 2, cy, T + 0.001);
        group.add(fill);

        const thumb = new THREE.Mesh(
            new THREE.CircleGeometry(0.009, 20),
            new THREE.MeshBasicMaterial({ color: PC.sliderFill, depthTest: false })
        );
        thumb.position.set(cx - trackW / 2 + trackW * pct, cy, T + 0.002);
        thumb.renderOrder = 103;
        group.add(thumb);

        return { fill, thumb, trackW, cx };
    }

    // ─── Panel builders ───────────────────────────────────────────────────────────

    _build() {
        this._panels.grout = this._buildGrout();
        this._panels.layout = this._buildLayout();
        this._panels.shadow = this._buildShadow();
        this._panels.tiles = this._buildTiles();
        this._panels.info = this._buildInfo();
        this._panels.rooms = this._buildRooms();

        Object.entries(this._panels).forEach(([name, p]) => {
            p.visible = false;
            p.position.copy(PANEL_POS[name] ?? PANEL_POS.grout);
        });
    }

    _buildGrout() {
        const W = 0.36, H = 0.30;
        const TW = 0.22;   // slider track width
        const T = 0.003;  // z above card face
        const items = [];
        this._panelItems.grout = items;

        const g = this._card(W, H);
        g.name = "vrpanel_grout";

        // Title
        this._text("Grout", 0, H / 2 - 0.022, T, PC.text, 0.016, g);

        // Separator line
        const sep = this._plane(W - 0.020, 0.001, PC.cardEdge, "", 100);
        sep.position.set(0, H / 2 - 0.040, T);
        g.add(sep);

        // ── Ground Size ──
        this._text("Ground Size:", -W / 2 + 0.015, H / 2 - 0.065, T, PC.text, 0.010, g, "left");
        const groutSlider = this._slider(0, H / 2 - 0.095, TW, this._ctrl.groutSize / 20, g);
        this._live.groutSlider = groutSlider;
        const groutSizeLbl = this._text(
            `${this._ctrl.groutSize} mm`, W / 2 - 0.028, H / 2 - 0.065, T, PC.textLight, 0.010, g
        );
        this._live.groutSizeLbl = groutSizeLbl;

        const decG = this._btn("−", -TW / 2 - 0.030, H / 2 - 0.095, 0.038, 0.038, "vr_panel_grout_dec", g);
        const incG = this._btn("+", TW / 2 + 0.030, H / 2 - 0.095, 0.038, 0.038, "vr_panel_grout_inc", g);
        items.push(decG.bg, incG.bg);

        // ── Ground Color ──
        this._text("Ground Color:", -W / 2 + 0.015, H / 2 - 0.140, T, PC.text, 0.010, g, "left");

        const swatches = [
            { hex: 0xFFFFFF, name: "vr_panel_grout_color_ffffff" },
            { hex: 0xAAAAAA, name: "vr_panel_grout_color_aaaaaa" },
            { hex: 0x555555, name: "vr_panel_grout_color_555555" },
        ];
        swatches.forEach((s, i) => {
            const sw = this._swatch(-W / 2 + 0.070 + i * 0.058, H / 2 - 0.178, 0.016, s.hex, s.name, g);
            items.push(sw);
        });

        // ── Laying angle ──
        this._text("Laying angle:", -W / 2 + 0.015, H / 2 - 0.225, T, PC.text, 0.010, g, "left");
        const groutAngleRefs = this._angleRow(0, H / 2 - 0.258, W - 0.025, 0.025,
            this._ctrl.rotation, "vr_panel_grout_angle", g);
        Object.values(groutAngleRefs).forEach(r => items.push(r.bg));
        this._live.groutAngleRefs = groutAngleRefs;

        return g;
    }

    _buildLayout() {
        const W = 0.38, H = 0.36;
        const T = 0.003;
        const items = [];
        this._panelItems.layout = items;

        const g = this._card(W, H);
        g.name = "vrpanel_layout";

        // Title
        this._text("Layout", 0, H / 2 - 0.022, T, PC.text, 0.016, g);

        const sep = this._plane(W - 0.020, 0.001, PC.cardEdge, "", 100);
        sep.position.set(0, H / 2 - 0.040, T);
        g.add(sep);

        // ── Toggles ──
        this._text("Free Design:", -W / 2 + 0.015, H / 2 - 0.062, T, PC.text, 0.010, g, "left");
        const fdToggle = this._toggle(W / 2 - 0.060, H / 2 - 0.062, 0.060, 0.022, this._ctrl.freeDesign, "vr_panel_layout_freedesign", g);
        items.push(fdToggle.track);
        this._live.fdToggle = fdToggle;

        this._text("Rotate By Click:", -W / 2 + 0.015, H / 2 - 0.095, T, PC.text, 0.010, g, "left");
        const rbcToggle = this._toggle(W / 2 - 0.060, H / 2 - 0.095, 0.060, 0.022, this._ctrl.rotateByClick, "vr_panel_layout_rotatebclick", g);
        items.push(rbcToggle.track);
        this._live.rbcToggle = rbcToggle;

        // ── Layout type icons (2 × 2) ──
        const types = [
            { id: "default", label: "Standard" },
            { id: "check", label: "Chess" },
            { id: "horizontal-skew", label: "H.Skew" },
            { id: "vertical-skew", label: "V.Skew" },
        ];
        const iW = 0.076, iH = 0.060;
        const cols = 2;
        const startX = -W / 2 + 0.060 + iW / 2;
        const startY = H / 2 - 0.158;
        const layoutRefs = {};

        types.forEach((tp, i) => {
            const col = i % cols, row = Math.floor(i / cols);
            const lx = startX + col * (iW + 0.050);
            const ly = startY - row * (iH + 0.024);
            const isOn = tp.id === this._ctrl.layoutType;

            const bg = this._plane(iW, iH, isOn ? PC.btnActive : PC.inputBg, `vr_panel_layout_type_${tp.id}`, 101);
            bg.position.set(lx, ly, T);
            g.add(bg);
            items.push(bg);

            const lbl = this._text(tp.label, lx, ly - iH / 2 - 0.009, T, PC.textLight, 0.009, g);
            layoutRefs[tp.id] = { bg, lbl };
        });
        this._live.layoutRefs = layoutRefs;

        // ── Laying angle ──
        this._text("Laying angle:", -W / 2 + 0.015, H / 2 - 0.316, T, PC.text, 0.010, g, "left");
        const layoutAngleRefs = this._angleRow(0, H / 2 - 0.344, W - 0.025, 0.025,
            this._ctrl.rotation, "vr_panel_layout_angle", g);
        Object.values(layoutAngleRefs).forEach(r => items.push(r.bg));
        this._live.layoutAngleRefs = layoutAngleRefs;

        return g;
    }

    _buildShadow() {
        const W = 0.36, H = 0.130;
        const T = 0.003;
        const CX = 0, CY = -H / 2 + 0.048;
        const TW = W - 0.040;   // slider spans most of card width
        const items = [];
        this._panelItems.shadow = items;

        const g = this._card(W, H);
        g.name = "vrpanel_shadow";

        this._text("Adjust Shadow/Light", 0, H / 2 - 0.026, T, PC.text, 0.011, g);

        const shadowSlider = this._slider(CX, CY, TW, this._ctrl.shadowIntensity, g);
        this._live.shadowSlider = shadowSlider;
        this._live.shadowSliderGroup = g;
        this._live.shadowSliderCx = CX;
        this._live.shadowSliderTW = TW;

        // Invisible wide hit strip over the full slider track (interactive drag target)
        const hitStrip = this._plane(TW, 0.036, 0x000000, "vr_panel_shadow_slider", 102);
        hitStrip.material.transparent = true;
        hitStrip.material.opacity = 0;
        hitStrip.position.set(CX, CY, T + 0.003);
        g.add(hitStrip);
        items.push(hitStrip);

        return g;
    }

    _buildTiles() {
        const W = 0.38, H = 0.40;
        const T = 0.003;
        const ITEM_H = 0.050;
        const items = [];
        this._panelItems.tiles = items;

        const g = this._card(W, H);
        g.name = "vrpanel_tiles";

        // Title
        this._text("Tiles", -W / 2 + 0.020, H / 2 - 0.022, T, PC.text, 0.016, g, "left");

        // Search field
        const sfBg = this._plane(W * 0.62, 0.030, PC.inputBg, "", 101);
        sfBg.position.set(-W / 2 + W * 0.62 / 2 + 0.010, H / 2 - 0.055, T);
        g.add(sfBg);
        this._text("Search Tiles", sfBg.position.x, H / 2 - 0.055, T, "#BBBBBB", 0.010, g);

        // Filter button
        const filterBtn = this._btn("Filter", W / 2 - 0.037, H / 2 - 0.055, 0.065, 0.030, "vr_panel_tiles_filter", g);
        items.push(filterBtn.bg);

        // Laying angle row
        this._text("Laying angle:", -W / 2 + 0.015, H / 2 - 0.100, T, PC.text, 0.010, g, "left");
        const tilesAngleRefs = this._angleRow(0, H / 2 - 0.128, W - 0.025, 0.025,
            this._ctrl.rotation, "vr_panel_tiles_angle", g);
        Object.values(tilesAngleRefs).forEach(r => items.push(r.bg));
        this._live.tilesAngleRefs = tilesAngleRefs;

        // Sort row
        this._text("Sort:", -W / 2 + 0.015, H / 2 - 0.165, T, PC.text, 0.010, g, "left");
        const sortBg = this._plane(W * 0.55, 0.028, PC.inputBg, "", 101);
        sortBg.position.set(W / 2 - W * 0.55 / 2 - 0.010, H / 2 - 0.165, T);
        g.add(sortBg);
        this._text("Newest first", sortBg.position.x, H / 2 - 0.165, T, PC.text, 0.010, g);

        // ── Tile list area (populated dynamically) ──
        this._live.tilesGroup = g;
        this._live.tilesListStartY = H / 2 - 0.206;
        this._live.tilesItemH = ITEM_H;
        this._live.tilesItemW = W - 0.018;
        this._live.tilesDynItems = [];   // { bg, name, size }

        // Paging buttons — placed BELOW the card (outside the white background)
        const prevBtn = this._btn("◀ Prev", -W / 4, -(H / 2 + 0.022), 0.096, 0.030, "vr_panel_tiles_prev", g);
        const nextBtn = this._btn("Next ▶", W / 4 + 0.02, -(H / 2 + 0.022), 0.096, 0.030, "vr_panel_tiles_next", g);
        items.push(prevBtn.bg, nextBtn.bg);

        return g;
    }

    _buildRooms() {
        const W = 0.68, H = 0.52;
        const T = 0.003;
        const items = [];
        this._panelItems.rooms = items;

        const g = this._card(W, H);
        g.name = "vrpanel_rooms";

        // ── Title row ──────────────────────────────────────────────────────────
        this._text("Change Room", -W / 2 + 0.018, H / 2 - 0.022, T, PC.text, 0.016, g, "left");

        // Search field (visual only)
        const sfBg = this._plane(0.20, 0.028, PC.inputBg, "", 101);
        sfBg.position.set(W / 2 - 0.112, H / 2 - 0.022, T);
        g.add(sfBg);
        this._text("Search Room", W / 2 - 0.112, H / 2 - 0.022, T, "#BBBBBB", 0.009, g);

        // Separator
        const sep = this._plane(W - 0.020, 0.001, PC.cardEdge, "", 100);
        sep.position.set(0, H / 2 - 0.044, T);
        g.add(sep);

        // ── Filter tabs row ────────────────────────────────────────────────────
        // Built dynamically in _populateRoomList based on available categories
        this._live.roomsFilterGroup = g;
        this._live.roomsFilterY = H / 2 - 0.063;
        this._live.roomsFilterItems = [];
        this._live.roomsActiveFilter = "All";

        // ── Grid area ─────────────────────────────────────────────────────────
        this._live.roomsGroup = g;
        this._live.roomsPanelW = W;
        this._live.roomsPanelH = H;
        this._live.roomsDynItems = [];
        this._live.roomsAllData = [];   // full list of room objects
        this._live.roomsFiltered = [];   // filtered view
        this._live.roomsPage = 0;
        this._live.roomsPerPage = 4;    // 2 cols × 2 rows

        // Paging buttons
        const prevBtn = this._btn("\u25c4 Prev", -W / 4, -(H / 2 - 0.022), 0.096, 0.030, "vr_panel_rooms_prev", g);
        const nextBtn = this._btn("Next \u25ba", W / 4 + 0.02, -(H / 2 - 0.022), 0.096, 0.030, "vr_panel_rooms_next", g);
        items.push(prevBtn.bg, nextBtn.bg);

        return g;
    }

    _populateRoomList(rooms) {
        const { roomsGroup: g, roomsPanelW: W, roomsPanelH: H,
            roomsDynItems, roomsFilterItems } = this._live;
        if (!g) return;

        // Normalize: accept string[] or object[]
        const allData = rooms.map(r =>
            typeof r === "string"
                ? { id: r, label: r.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase()), category: "Room", preview: null }
                : r
        );
        this._live.roomsAllData = allData;
        this._live.roomsPage = 0;
        this._live.roomsActiveFilter = "All";

        // ── Rebuild filter tabs ────────────────────────────────────────────────
        roomsFilterItems.forEach(m => g.remove(m));
        this._live.roomsFilterItems = [];

        const categories = ["All", ...new Set(allData.map(r => r.category).filter(Boolean))];
        const TAB_H = 0.022, TAB_GAP = 0.008;
        const tabY = this._live.roomsFilterY;

        const filterMeshMap = {};   // cat → bgMesh
        let tx = -W / 2 + 0.016;
        categories.forEach(cat => {
            const tw = Math.max(0.06, cat.length * 0.0068);
            const isActive = cat === "All";
            const bg = this._plane(tw, TAB_H, isActive ? PC.btnActive : PC.btnBg,
                `vr_panel_rooms_filter_${cat}`, 101);
            bg.position.set(tx + tw / 2, tabY, 0.003);
            g.add(bg);

            this._text(cat, tx + tw / 2, tabY, 0.005,
                isActive ? PC.textWhite : PC.text, 0.008, g);

            filterMeshMap[cat] = bg;
            this._live.roomsFilterItems.push(bg);
            this._panelItems.rooms.push(bg);
            tx += tw + TAB_GAP;
        });

        this._live.roomsCategories = categories;
        this._live.roomsFilterMeshMap = filterMeshMap;
        this._refreshRoomGrid();
    }

    _refreshRoomGrid() {
        const { roomsGroup: g, roomsPanelW: W, roomsPanelH: H,
            roomsDynItems, roomsAllData, roomsActiveFilter,
            roomsPage, roomsPerPage, roomsFilterMeshMap } = this._live;
        if (!g) return;

        // Sync filter tab highlight colors
        if (roomsFilterMeshMap) {
            Object.entries(roomsFilterMeshMap).forEach(([cat, bg]) => {
                bg.material.color.setHex(cat === roomsActiveFilter ? PC.btnActive : PC.btnBg);
            });
        }

        // Clear previous grid items
        roomsDynItems.forEach(({ meshes }) => meshes.forEach(m => g.remove(m)));
        // Remove raycaster items except filter + paging buttons (those are static)
        this._live.roomsDynItems = [];
        // Also strip old grid entries from panelItems.rooms (keep filter + prev/next)
        this._panelItems.rooms = this._panelItems.rooms.filter(
            m => m.name === "vr_panel_rooms_prev" || m.name === "vr_panel_rooms_next"
                || m.name.startsWith("vr_panel_rooms_filter_")
        );

        // Filter
        const filtered = roomsActiveFilter === "All"
            ? roomsAllData
            : roomsAllData.filter(r => r.category === roomsActiveFilter);
        this._live.roomsFiltered = filtered;

        const COLS = 2;
        const THUMB_W = (W - 0.050) / COLS - 0.012;
        const THUMB_H = 0.105;
        const LABEL_H = 0.018;
        const CELL_H = THUMB_H + LABEL_H + 0.008;
        const COL_GAP = 0.014;
        const ROW_GAP = 0.012;
        const GRID_TOP = H / 2 - 0.105;   // below filter tabs
        const ROWS = 2;
        const perPage = COLS * ROWS;
        this._live.roomsPerPage = perPage;

        const start = roomsPage * perPage;
        const slice = filtered.slice(start, start + perPage);

        slice.forEach((room, i) => {
            const col = i % COLS;
            const row = Math.floor(i / COLS);
            const cx = -W / 2 + 0.025 + col * (THUMB_W + COL_GAP) + THUMB_W / 2;
            const cy = GRID_TOP - row * (CELL_H + ROW_GAP) - THUMB_H / 2;

            const meshes = [];

            // Thumbnail background
            const thumbBg = this._plane(THUMB_W, THUMB_H, PC.inputBg,
                `vr_panel_rooms_item_${room.id}`, 101);
            thumbBg.position.set(cx, cy, 0.003);
            g.add(thumbBg);
            meshes.push(thumbBg);
            this._panelItems.rooms.push(thumbBg);

            // Thumbnail image
            if (room.preview) {
                const imgMesh = this._plane(THUMB_W, THUMB_H, 0xFFFFFF, "", 102);
                imgMesh.position.set(cx, cy, 0.004);
                g.add(imgMesh);
                meshes.push(imgMesh);
                loadPreviewTexture(room.preview, (tex) => {
                    imgMesh.material.map = tex;
                    imgMesh.material.needsUpdate = true;
                });
            }

            // Room label below thumb
            const labelY = cy - THUMB_H / 2 - LABEL_H / 2 - 0.004;
            const lbl = this._text(
                room.label ?? room.id,
                cx, labelY, 0.004, PC.text, 0.010, g
            );
            meshes.push(lbl);

            this._live.roomsDynItems.push({ meshes });
        });

        // Register grid items with rayCheck if currently active
        if (this._active === "rooms") {
            this._live.roomsDynItems.forEach(({ meshes }) => meshes.forEach(m => {
                if (m.name?.startsWith("vr_panel_rooms_item_") &&
                    !this.three.interactions.rayCheck.includes(m)) {
                    this.three.interactions.rayCheck.push(m);
                }
            }));
        }
    }

    _buildInfo() {
        const W = 0.36, H = 0.38;
        const T = 0.003;
        const items = [];
        this._panelItems.info = items;

        const g = this._card(W, H);
        g.name = "vrpanel_info";

        // Dynamic title ("Floor" or "Wall")
        this._live.infoTitle = this._text("Floor", 0, H / 2 - 0.022, T, PC.text, 0.016, g);

        const sep = this._plane(W - 0.020, 0.001, PC.cardEdge, "", 100);
        sep.position.set(0, H / 2 - 0.040, T);
        g.add(sep);

        // Image area
        const imgBg = this._plane(W - 0.030, 0.165, PC.inputBg, "", 101);
        imgBg.position.set(0, H / 2 - 0.128, T);
        g.add(imgBg);

        const imgMesh = this._plane(W - 0.030, 0.165, 0xFFFFFF, "vrpanel_info_img", 102);
        imgMesh.position.set(0, H / 2 - 0.128, T + 0.001);
        g.add(imgMesh);
        this._live.infoImgMesh = imgMesh;

        // Info rows
        const fields = [
            { key: "name", bold: true, label: null, y: H / 2 - 0.232 },
            { key: "size", bold: false, label: "Size:", y: H / 2 - 0.264 },
            { key: "finish", bold: false, label: "Finish:", y: H / 2 - 0.294 },
            { key: "thickness", bold: false, label: "Thickness:", y: H / 2 - 0.324 },
            { key: "surface", bold: false, label: "Surface:", y: H / 2 - 0.354 },
        ];

        fields.forEach(f => {
            if (f.label) {
                this._text(f.label, -W / 2 + 0.015, f.y, T, PC.text, 0.010, g, "left");
            }
            const valX = f.bold ? 0 : -W / 2 + 0.098;
            const valAlgn = f.bold ? "center" : "left";
            const sz = f.bold ? 0.012 : 0.010;
            const valLbl = this._text("—", valX, f.y, T, f.bold ? PC.text : PC.textLight, sz, g, valAlgn);
            this._live[`info_${f.key}`] = valLbl;
        });

        return g;
    }

    // ─── Dynamic tile list ────────────────────────────────────────────────────────

    _populateTileList() {
        const {
            tilesGroup: g, tilesListStartY: startY,
            tilesItemH: itemH, tilesItemW: itemW, tilesDynItems
        } = this._live;

        // Clear previous dynamic items from group and raycaster list
        tilesDynItems.forEach(({ bg, n, s, thumb }) => {
            g.remove(bg); g.remove(n); g.remove(s);
            if (thumb) g.remove(thumb);
            const idx = this._panelItems.tiles.indexOf(bg);
            if (idx > -1) this._panelItems.tiles.splice(idx, 1);
        });
        this._live.tilesDynItems = [];

        const radial = this.three.vrMenu?.radial;
        const keys = radial?.matKeys ?? [];
        const mats = radial?.materialsList ?? {};
        const start = this._ctrl.tilesPage * this._ctrl.tilesPerPage;

        const THUMB_SIZE = 0.040;
        const TEXT_OFFSET_X = -itemW / 2 + THUMB_SIZE + 0.018;

        for (let i = 0; i < this._ctrl.tilesPerPage; i++) {
            const idx = start + i;
            if (idx >= keys.length) break;
            const key = keys[idx];
            const mat = mats[key] || {};
            const sizeArr = mat.size || [];
            const sizeStr = sizeArr.length >= 2 ? `${sizeArr[0]}mm × ${sizeArr[1]}mm` : "";
            const y = startY - i * (itemH + 0.007);

            const bg = this._plane(itemW, itemH, PC.inputBg, `vr_panel_tiles_item_${key}`, 101);
            bg.position.set(0, y, 0.003);
            g.add(bg);

            // Thumbnail image (left side of row)
            const thumbMesh = this._plane(THUMB_SIZE, THUMB_SIZE, 0xEEEEEE, "", 102);
            thumbMesh.position.set(-itemW / 2 + THUMB_SIZE / 2 + 0.006, y, 0.004);
            g.add(thumbMesh);

            if (mat.preview) {
                loadPreviewTexture(mat.preview, (tex) => {
                    thumbMesh.material.map = tex;
                    thumbMesh.material.needsUpdate = true;
                });
            }

            const nText = this._text(key, TEXT_OFFSET_X, y + itemH * 0.20, 0.004, PC.text, 0.010, g, "left");
            const sText = this._text(sizeStr, TEXT_OFFSET_X, y - itemH * 0.18, 0.004, PC.textLight, 0.009, g, "left");

            this._panelItems.tiles.push(bg);
            this._live.tilesDynItems.push({ bg, n: nText, s: sText, thumb: thumbMesh });
        }

        // Re-register with rayCheck if currently active
        if (this._active === "tiles") {
            this._live.tilesDynItems.forEach(({ bg }) => {
                if (!this.three.interactions.rayCheck.includes(bg)) {
                    this.three.interactions.rayCheck.push(bg);
                }
            });
        }
    }

    // ─── Live updaters ────────────────────────────────────────────────────────────

    _updateSlider(sliderRef, pct) {
        const { fill, thumb, trackW, cx } = sliderRef;
        const p = Math.max(0.001, pct);
        fill.scale.x = p;
        fill.position.x = cx - trackW / 2 + (trackW * p) / 2;
        thumb.position.x = cx - trackW / 2 + trackW * p;
    }

    _updateAngleRow(refs, val) {
        if (!refs) return;
        Object.entries(refs).forEach(([v, { bg, lbl }]) => {
            const on = parseInt(v) === val;
            bg.material.color.setHex(on ? PC.btnActive : PC.btnBg);
            lbl.color = on ? PC.textWhite : PC.text;
            lbl.sync();
        });
    }

    _updateToggle(ref, isOn) {
        const { track, thumb, lbl, pW, pH, x, y } = ref;
        track.material.color.setHex(isOn ? PC.btnActive : PC.btnBg);
        const r = pH * 0.40;
        thumb.position.x = isOn ? x + pW / 2 - r - 0.003 : x - pW / 2 + r + 0.003;
        lbl.text = isOn ? "On" : "Off";
        lbl.color = isOn ? PC.textWhite : PC.text;
        lbl.sync();
    }

    _updateLayoutType(type) {
        const refs = this._live.layoutRefs;
        if (!refs) return;
        Object.entries(refs).forEach(([id, { bg, lbl }]) => {
            const isActive = id === type;
            bg.material.color.setHex(isActive ? PC.btnActive : PC.inputBg);
            lbl.color = isActive ? PC.textWhite : PC.text;
            lbl.sync();
        });
    }

    // ─── Info panel population ────────────────────────────────────────────────────

    _populateInfo(surfaceState, which) {
        if (this._live.infoTitle) {
            this._live.infoTitle.text = which === "wall" ? "Wall" : "Floor";
            this._live.infoTitle.sync();
        }

        const matName = surfaceState?.material?.name;
        if (!matName) return;

        const radial = this.three.vrMenu?.radial;
        const matData = radial?.materialsList?.[matName] ?? surfaceState?.material ?? {};
        const sizeArr = matData.size ?? [];
        const sizeStr = sizeArr.length >= 2 ? `${sizeArr[0]}mm × ${sizeArr[1]}mm` : "—";

        const set = (key, val) => {
            const t = this._live[`info_${key}`];
            if (t) { t.text = val || "—"; t.sync(); }
        };

        set("name", matName);
        set("size", sizeStr);
        set("finish", matData.finish || null);
        set("thickness", matData.thickness || null);
        set("surface", matData.surface || null);

        if (matData.preview) {
            loadPreviewTexture(matData.preview, (tex) => {
                this._live.infoImgMesh.material.map = tex;
                this._live.infoImgMesh.material.needsUpdate = true;
            });
        }
    }

    // ─── rayCheck helpers ─────────────────────────────────────────────────────────

    _registerPanel(name) {
        const items = this._panelItems[name] ?? [];
        items.forEach(item => {
            if (item.visible && !this.three.interactions.rayCheck.includes(item)) {
                this.three.interactions.rayCheck.push(item);
            }
        });
    }

    _deregisterPanel(name) {
        const items = this._panelItems[name] ?? [];
        items.forEach(item => {
            const idx = this.three.interactions.rayCheck.indexOf(item);
            if (idx > -1) this.three.interactions.rayCheck.splice(idx, 1);
        });
    }

    // ─── Public API ───────────────────────────────────────────────────────────────

    /** Attach all panel groups to the menu THREE.Group. Called from VRMenuRadial._build(). */
    attachTo(parent) {
        Object.values(this._panels).forEach(p => parent.add(p));
    }

    /**
     * Items for the currently active panel — read by InteractionManager._collectUiTargets().
     * Returns empty array when no panel is active.
     */
    get items() {
        if (!this._active) return [];
        return this._panelItems[this._active] ?? [];
    }

    /**
     * Show a panel.
     * name: "grout" | "layout" | "shadow" | "tiles" | "info_floor" | "info_wall"
     */
    show(name, surfaceState) {
        this._surfaceState = surfaceState ?? this._surfaceState;

        // Resolve info sub-type → "info" with side-effect
        let resolvedInfo = null;
        if (name === "info_floor" || name === "info_wall") {
            resolvedInfo = name === "info_wall" ? "wall" : "floor";
            name = "info";
        }

        // Hide current
        if (this._active && this._panels[this._active]) {
            this._panels[this._active].visible = false;
            this._deregisterPanel(this._active);
        }

        if (!name || !this._panels[name]) { this._active = null; return; }

        // Sync controls from surface state before making visible
        if (surfaceState) {
            if (name === "grout") {
                const gs = surfaceState.groutSize ?? this._ctrl.groutSize;
                this._ctrl.groutSize = gs;
                this._updateSlider(this._live.groutSlider, gs / 20);
                if (this._live.groutSizeLbl) { this._live.groutSizeLbl.text = `${gs} mm`; this._live.groutSizeLbl.sync(); }
            }
            if (name === "grout" || name === "layout" || name === "tiles") {
                this._ctrl.rotation = surfaceState.rotation ?? this._ctrl.rotation;
                this._updateAngleRow(this._live.groutAngleRefs, this._ctrl.rotation);
                this._updateAngleRow(this._live.layoutAngleRefs, this._ctrl.rotation);
                this._updateAngleRow(this._live.tilesAngleRefs, this._ctrl.rotation);
            }
            if (name === "layout") {
                this._ctrl.layoutType = surfaceState.layout ?? this._ctrl.layoutType;
                this._updateLayoutType(this._ctrl.layoutType);
            }
        }

        if (name === "tiles") this._populateTileList();
        if (name === "rooms") this._populateRoomList(this.three.vrMenu?.radial?.roomList ?? []);
        if (resolvedInfo) this._populateInfo(this._surfaceState, resolvedInfo);

        this._active = name;
        this._panels[name].visible = true;
        this._registerPanel(name);
    }

    hide() {
        if (this._active && this._panels[this._active]) {
            this._panels[this._active].visible = false;
            this._deregisterPanel(this._active);
        }
        this._active = null;
    }

    onSelectRaw(hitName, hitPoint) {
        const us = () => this._surfaceState ? structuredClone(this._surfaceState) : null;

        // ── Grout ──────────────────────────────────────────────────────────────────
        if (hitName === "vr_panel_grout_dec" || hitName === "vr_panel_grout_inc") {
            this._ctrl.groutSize = Math.min(20, Math.max(0, this._ctrl.groutSize + (hitName.endsWith("inc") ? 1 : -1)));
            this._updateSlider(this._live.groutSlider, this._ctrl.groutSize / 20);
            if (this._live.groutSizeLbl) { this._live.groutSizeLbl.text = `${this._ctrl.groutSize} mm`; this._live.groutSizeLbl.sync(); }
            const uv = us(); if (uv) { uv.groutSize = this._ctrl.groutSize; this.three.updateSurface(uv, this.three.vrMenu?.lastSurfaceHitPoint, this.three.vrMenu?.lastSurfaceNormal); this._surfaceState = uv; if (this.three.vrMenu) this.three.vrMenu.currentSurfaceState = uv; }
            return;
        }
        if (hitName.startsWith("vr_panel_grout_color_")) {
            const hex = hitName.replace("vr_panel_grout_color_", "");
            this._ctrl.groutColor = hex;
            const uv = us(); if (uv) { uv.groutColor = hex; this.three.updateSurface(uv, this.three.vrMenu?.lastSurfaceHitPoint, this.three.vrMenu?.lastSurfaceNormal); this._surfaceState = uv; if (this.three.vrMenu) this.three.vrMenu.currentSurfaceState = uv; }
            return;
        }
        if (hitName.startsWith("vr_panel_grout_angle_")) {
            this._ctrl.rotation = parseInt(hitName.replace("vr_panel_grout_angle_", ""), 10);
            this._updateAngleRow(this._live.groutAngleRefs, this._ctrl.rotation);
            const uv = us(); if (uv) { uv.rotation = this._ctrl.rotation; this.three.updateSurface(uv, this.three.vrMenu?.lastSurfaceHitPoint, this.three.vrMenu?.lastSurfaceNormal); this._surfaceState = uv; if (this.three.vrMenu) this.three.vrMenu.currentSurfaceState = uv; }
            return;
        }

        // ── Layout ────────────────────────────────────────────────────────────────
        if (hitName.startsWith("vr_panel_layout_type_")) {
            this._ctrl.layoutType = hitName.replace("vr_panel_layout_type_", "");
            this._updateLayoutType(this._ctrl.layoutType);
            const uv = us(); if (uv) { uv.layout = this._ctrl.layoutType; this.three.updateSurface(uv, this.three.vrMenu?.lastSurfaceHitPoint, this.three.vrMenu?.lastSurfaceNormal); this._surfaceState = uv; if (this.three.vrMenu) this.three.vrMenu.currentSurfaceState = uv; }
            return;
        }
        if (hitName.startsWith("vr_panel_layout_angle_")) {
            this._ctrl.rotation = parseInt(hitName.replace("vr_panel_layout_angle_", ""), 10);
            this._updateAngleRow(this._live.layoutAngleRefs, this._ctrl.rotation);
            const uv = us(); if (uv) { uv.rotation = this._ctrl.rotation; this.three.updateSurface(uv, this.three.vrMenu?.lastSurfaceHitPoint, this.three.vrMenu?.lastSurfaceNormal); this._surfaceState = uv; if (this.three.vrMenu) this.three.vrMenu.currentSurfaceState = uv; }
            return;
        }
        if (hitName === "vr_panel_layout_freedesign") {
            this._ctrl.freeDesign = !this._ctrl.freeDesign;
            this._updateToggle(this._live.fdToggle, this._ctrl.freeDesign);
            return;
        }
        if (hitName === "vr_panel_layout_rotatebclick") {
            this._ctrl.rotateByClick = !this._ctrl.rotateByClick;
            this._updateToggle(this._live.rbcToggle, this._ctrl.rotateByClick);
            return;
        }

        // ── Shadow ────────────────────────────────────────────────────────────────
        if (hitName === "vr_panel_shadow_slider" && hitPoint) {
            const localPt = this._live.shadowSliderGroup.worldToLocal(hitPoint.clone());
            const cx = this._live.shadowSliderCx;
            const tw = this._live.shadowSliderTW;
            const pct = Math.min(1, Math.max(0, (localPt.x - (cx - tw / 2)) / tw));
            this._ctrl.shadowIntensity = +pct.toFixed(2);
            this._updateSlider(this._live.shadowSlider, pct);
            this.three.setShadowIntensity?.(pct);
            return;
        }

        // ── Tiles ─────────────────────────────────────────────────────────────────
        if (hitName.startsWith("vr_panel_tiles_angle_")) {
            this._ctrl.rotation = parseInt(hitName.replace("vr_panel_tiles_angle_", ""), 10);
            this._updateAngleRow(this._live.tilesAngleRefs, this._ctrl.rotation);
            const uv = us(); if (uv) { uv.rotation = this._ctrl.rotation; this.three.updateSurface(uv, this.three.vrMenu?.lastSurfaceHitPoint, this.three.vrMenu?.lastSurfaceNormal); this._surfaceState = uv; if (this.three.vrMenu) this.three.vrMenu.currentSurfaceState = uv; }
            return;
        }
        if (hitName.startsWith("vr_panel_tiles_item_")) {
            const key = hitName.replace("vr_panel_tiles_item_", "");
            const mats = this.three.vrMenu?.radial?.materialsList ?? {};
            const uv = us();
            if (uv && mats[key]) {
                try {
                    uv.material = { name: key, ...mats[key] };
                    this.three.updateSurface(uv, this.three.vrMenu?.lastSurfaceHitPoint, this.three.vrMenu?.lastSurfaceNormal);
                    this._surfaceState = uv;
                    if (this.three.vrMenu) this.three.vrMenu.currentSurfaceState = uv;
                } catch (e) {
                    console.error("VR tiles material apply failed:", key, e);
                }
            }
            return;
        }
        if (hitName === "vr_panel_tiles_prev") {
            if (this._ctrl.tilesPage > 0) { this._ctrl.tilesPage--; this._populateTileList(); }
            return;
        }
        if (hitName === "vr_panel_tiles_next") {
            const keys = this.three.vrMenu?.radial?.matKeys ?? [];
            const max = Math.ceil(keys.length / this._ctrl.tilesPerPage) - 1;
            if (this._ctrl.tilesPage < max) { this._ctrl.tilesPage++; this._populateTileList(); }
            return;
        }

        // ── Rooms ────────────────────────────────────────────────────────────────
        if (hitName.startsWith("vr_panel_rooms_filter_")) {
            const cat = hitName.replace("vr_panel_rooms_filter_", "");
            this._live.roomsActiveFilter = cat;
            this._live.roomsPage = 0;
            this._refreshRoomGrid();
            return;
        }
        if (hitName === "vr_panel_rooms_prev") {
            if (this._live.roomsPage > 0) { this._live.roomsPage--; this._refreshRoomGrid(); }
            return;
        }
        if (hitName === "vr_panel_rooms_next") {
            const filtered = this._live.roomsFiltered ?? [];
            const max = Math.ceil(filtered.length / this._live.roomsPerPage) - 1;
            if (this._live.roomsPage < max) { this._live.roomsPage++; this._refreshRoomGrid(); }
            return;
        }
        if (hitName.startsWith("vr_panel_rooms_item_")) {
            const roomId = hitName.replace("vr_panel_rooms_item_", "");
            fetch(`rooms/${roomId}/room.json`)
                .then(r => r.json())
                .then(data => { this.three.displayRoom?.(data); })
                .catch(e => console.error("Room load failed:", e));
            this.hide();
            this.three.vrMenu?.hide?.();
            return;
        }
    }
}