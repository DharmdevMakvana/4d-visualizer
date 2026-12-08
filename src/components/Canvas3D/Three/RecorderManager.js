/**
 * RecorderManager — Handles WebRTC recording from the canvas stream.
 */
export default class RecorderManager {
    constructor(three) {
        this.three = three;

        let stream = this.three.canvas.captureStream(60);

        const preferredTypes = [
            "video/webm; codecs=vp9",
            "video/webm; codecs=vp8",
            "video/webm"
        ];

        let chosenType = "";
        if (typeof MediaRecorder !== "undefined") {
            for (const type of preferredTypes) {
                if (MediaRecorder.isTypeSupported(type)) {
                    chosenType = type;
                    break;
                }
            }
        }

        try {
            const options = {
                videoBitsPerSecond: 7_000_000,
            };
            if (chosenType) options.mimeType = chosenType;
            this.recorder = new MediaRecorder(stream, options);
        } catch (err) {
            console.warn("RecorderManager: MediaRecorder unsupported, disabling recording.", err);
            this.recorder = null;
            return;
        }

        this.chunks = [];

        this.recorder.ondataavailable = (e) => {
            if (e.data.size > 0) this.chunks.push(e.data);
        };

        this.recorder.onstop = () => {
            let blob = new Blob(this.chunks, { type: "video/webm" });
            let url = URL.createObjectURL(blob);
            let a = document.createElement("a");
            a.href = url;
            a.download = "room.webm";
            a.click();
            URL.revokeObjectURL(url);
            this.chunks = [];
        };
    }

    saveVideo() {
        if (!this.three.currentRoom) {
            return;
        }

        if (!this.recorder) {
            console.warn("RecorderManager: recorder not available in this browser.");
            return;
        }

        let onStart = () => {
            this.recorder.start();
            this.three.vueActions.setSavingVideo(true);
            this.three.vueActions.setSelectedSurface(null);
        };

        let onUpdate = () => {
            this.three.currentRoom.updateMaterials();
        };

        let onComplete = () => {
            this.recorder.stop();
            this.three.currentRoom.updateMaterials();
            setTimeout(() => {
                this.three.currentRoom.updateMaterials();
                this.three.vueActions.setSavingVideo(false);
            }, 50);
        };

        this.three.currentRoom.controls.saveVideo(onStart, onUpdate, onComplete);
    }
}
