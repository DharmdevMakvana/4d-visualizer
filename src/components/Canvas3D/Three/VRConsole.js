import * as THREE from "three";

export default class VRConsole {
    constructor(three) {
        this.three = three;

        this.enabled = Boolean(this.three.debug);

        this.logs = [];
        this.maxLogs = 15;

        // Create the canvas for text rendering
        this.canvasScale = 4; // Higher scale = sharper text
        this.canvasWidth = 512 * this.canvasScale;
        this.canvasHeight = 512 * this.canvasScale;

        this.canvas = document.createElement("canvas");
        this.canvas.width = this.canvasWidth;
        this.canvas.height = this.canvasHeight;
        this.ctx = this.canvas.getContext("2d");

        this.texture = new THREE.CanvasTexture(this.canvas);
        this.texture.generateMipmaps = false;
        this.texture.minFilter = THREE.LinearFilter;

        // Create the 3D plane
        const geometry = new THREE.PlaneGeometry(1, 1);
        const material = new THREE.MeshBasicMaterial({
            map: this.texture,
            transparent: true,
            side: THREE.DoubleSide,
            depthTest: false,
        });

        this.mesh = new THREE.Mesh(geometry, material);
        this.mesh.position.set(0, 0, -1.2); // Placed slightly in front of camera
        this.mesh.visible = false;

        // Parent to the camera so it follows headset rotation/position
        this.three.camera.add(this.mesh);

        if (this.enabled) {
            // Initial clear
            this.updateCanvas();
            this.hijackConsole();

            // Bind toggle to left controller X button (button 4 usually, or 3)
            this.setupGamepadListeners();
        }
    }

    setupGamepadListeners() {
        if (!this.enabled) return;
        this.three.renderer.xr.addEventListener('sessionstart', () => {
            const session = this.three.renderer.xr.getSession();
            if (session) {
                if (this.three.debug) {
                    console.log("XRSession started, binding squeeze");
                }
                session.addEventListener('squeezestart', (event) => {
                    if (event.inputSource.handedness === 'left') {
                        this.leftSqueezeStartTime = Date.now();
                    }
                });
                session.addEventListener('squeezeend', (event) => {
                    if (event.inputSource.handedness === 'left' && this.leftSqueezeStartTime) {
                        const duration = Date.now() - this.leftSqueezeStartTime;
                        if (duration > 1500) {
                            if (this.three.debug) {
                                console.log("Left VR Long Squeeze - clearing console");
                            }
                            this.clear();
                        } else {
                            if (this.three.debug) {
                                console.log("Left VR Short Squeeze - toggling console");
                            }
                            this.toggle();
                        }
                        this.leftSqueezeStartTime = 0;
                    }
                });
            }
        });
    }

    hijackConsole() {
        if (!this.enabled) return;
        const originalLog = console.log;
        const originalError = console.error;
        const originalWarn = console.warn;

        const addLog = (msg, color) => {
            this.logs.push({ text: msg, color });
            if (this.logs.length > this.maxLogs) {
                this.logs.shift();
            }
            this.updateCanvas();
        };

        console.log = (...args) => {
            originalLog.apply(console, args);
            addLog(args.map((a) => (typeof a === "object" ? JSON.stringify(a) : a)).join(" "), "#ffffff");
        };

        console.error = (...args) => {
            originalError.apply(console, args);
            addLog(args.map((a) => (typeof a === "object" ? JSON.stringify(a) : a)).join(" "), "#ff4444");
        };

        console.warn = (...args) => {
            originalWarn.apply(console, args);
            addLog(args.map((a) => (typeof a === "object" ? JSON.stringify(a) : a)).join(" "), "#ffaa00");
        };

        if (this.three.debug) {
            console.log("VR Console Initialized.");
        }
    }

    updateCanvas() {
        if (!this.enabled) return;
        // Background
        this.ctx.fillStyle = "rgba(0, 0, 0, 0.8)";
        this.ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);

        // Border
        this.ctx.strokeStyle = "#444444";
        this.ctx.lineWidth = 10;
        this.ctx.strokeRect(0, 0, this.canvasWidth, this.canvasHeight);

        // Header
        this.ctx.font = `bold ${24 * this.canvasScale}px monospace`;
        this.ctx.fillStyle = "#00ff00";
        this.ctx.fillText("VR Debug Console", 20 * this.canvasScale, 40 * this.canvasScale);

        // Draw lines
        this.ctx.font = `${16 * this.canvasScale}px monospace`;
        let y = 80 * this.canvasScale;
        const lineHeight = 24 * this.canvasScale;

        this.logs.forEach((log) => {
            this.ctx.fillStyle = log.color;
            this.ctx.fillText(log.text, 20 * this.canvasScale, y);
            y += lineHeight;
        });

        this.texture.needsUpdate = true;
    }

    toggle() {
        if (!this.enabled) return;
        this.mesh.visible = !this.mesh.visible;
    }

    clear() {
        if (!this.enabled) return;
        this.logs = [];
        if (this.three.debug) {
            console.log("Console Cleared");
        }
        this.updateCanvas();
    }
}
