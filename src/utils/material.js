import * as THREE from "three";

// Cache async computations per texture to avoid repeated GPU readbacks
const roughnessCache = new Map();
const brightnessCache = new Map();

export async function getAverageRoughness(
  roughnessMap,
  renderer,
  options = {},
) {
  const width = options.width || 64; // Lower res for performance
  const height = options.height || 64;

  // Ensure texture is ready
  if (!roughnessMap || !roughnessMap.image) {
    console.warn("Roughness map not ready or missing.");
    return 0.5; // fallback
  }

  const key = roughnessMap.uuid || roughnessMap.id;
  if (key && roughnessCache.has(key)) {
    return roughnessCache.get(key);
  }

  const promise = (async () => {
    // Create a render target
    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
    });

    // Create a simple material that samples the roughness map
    const material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: roughnessMap },
      },
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
      fragmentShader: `
      uniform sampler2D map;
      varying vec2 vUv;
      void main() {
        vec4 texColor = texture2D(map, vUv);
        // Assume roughness map is grayscale (use R channel)
        gl_FragColor = vec4(texColor.rrr, 1.0);
      }
    `,
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
    });

    // Create a full-screen quad to render the texture
    const geometry = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geometry, material);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 1;
    scene.add(mesh);

    // Render to target
    renderer.setRenderTarget(renderTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    // Read pixels
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(renderTarget, 0, 0, width, height, pixels);

    // Clean up
    renderTarget.dispose();
    material.dispose();
    geometry.dispose();

    // Compute average luminance (roughness from red channel)
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      sum += pixels[i]; // Red channel = roughness
    }
    const avg = sum / (width * height);
    return avg / 255; // Normalize to 0.0 - 1.0
  })();

  if (key) {
    roughnessCache.set(key, promise);
  }

  return promise;
}

/**
 * Samples a texture and returns the average brightness (0.0 - 1.0)
 * Uses perceptual luminance: 0.299*R + 0.587*G + 0.114*B
 * @param {THREE.Texture} texture - The input texture (e.g., map, emissiveMap, etc.)
 * @param {THREE.WebGLRenderer} renderer - Your Three.js renderer
 * @param {Object} options - Optional: { width, height } for resolution
 * @returns {Promise<number>} Average brightness value (0.0 to 1.0)
 */
export async function getAverageBrightness(texture, renderer, options = {}) {
  const width = options.width || 64;
  const height = options.height || 64;

  // Ensure texture is ready
  if (!texture || !texture.image) {
    console.warn("Texture not ready or missing.");
    return 0.5; // fallback
  }

  const key = texture.uuid || texture.id;
  if (key && brightnessCache.has(key)) {
    return brightnessCache.get(key);
  }

  const promise = (async () => {
    // Render target
    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
    });

    // Material to sample the texture
    const material = new THREE.ShaderMaterial({
      uniforms: {
        map: { value: texture },
      },
      vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
      fragmentShader: `
      uniform sampler2D map;
      varying vec2 vUv;
      void main() {
        vec4 texColor = texture2D(map, vUv);
        // Convert RGB to perceived brightness (luma)
        float luma = 0.299 * texColor.r + 0.587 * texColor.g + 0.114 * texColor.b;
        gl_FragColor = vec4(luma, luma, luma, 1.0);
      }
    `,
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
    });

    // Full-screen quad
    const geometry = new THREE.PlaneGeometry(2, 2);
    const mesh = new THREE.Mesh(geometry, material);

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    camera.position.z = 1;
    scene.add(mesh);

    // Render
    renderer.setRenderTarget(renderTarget);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);

    // Read pixels
    const pixels = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(renderTarget, 0, 0, width, height, pixels);

    // Cleanup
    renderTarget.dispose();
    material.dispose();
    geometry.dispose();

    // Compute average brightness
    let sum = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      sum += pixels[i]; // All channels are set to luma, so use red
    }
    const avg = sum / (width * height);
    return avg / 255; // Normalize to 0.0 - 1.0
  })();

  if (key) {
    brightnessCache.set(key, promise);
  }

  return promise;
}
