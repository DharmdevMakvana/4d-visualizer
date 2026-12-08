# Website Integration Guide

This project is a Vite + Vue + Three.js app that builds to static files. You can host it as a standalone page or embed it into an existing website.

## Quick Start (Standalone Hosting)

1) Install dependencies:

```bash
npm install
```

2) Build the production bundle:

```bash
npm run build
```

3) Deploy the contents of the `dist/` folder to your web server.

## Option A: Host as a Standalone Page

Use this if you want the app to live at its own URL.

- Upload `dist/` to a folder on your server.
- Ensure the server serves `index.html` for all app routes (typical SPA setup).
- The app references assets from `/` by default.

If you plan to host under a subpath (for example, `https://example.com/tiles/`):

1) Set the Vite base path in `vite.config.js`:

```js
export default defineConfig({
  base: "/tiles/",
  // ...rest
});
```

2) Rebuild and deploy.

## Option B: Embed in an Existing Website

Use this if you want to place the visualizer inside a page of your existing site.

### Recommended: Iframe Embed

This is the simplest and most reliable method, especially for WebXR and heavy Three.js rendering.

```html
<iframe
  src="https://example.com/tiles/"
  width="100%"
  height="720"
  style="border:0;"
  allow="xr-spatial-tracking; fullscreen;"
></iframe>
```

Notes:
- Keep HTTPS enabled to allow WebXR on supported devices.
- Adjust `height` for your layout.
- The `allow` attribute enables XR features in the iframe.

### Advanced: Mount Inside an Existing Page

If your site already uses a JavaScript build system, you can mount the app in a specific element.

1) Create a container in your HTML:

```html
<div id="app"></div>
```

2) Load the built JS/CSS from `dist/` in your page. This is usually done through your existing bundler or by copying the `dist/` output into your web assets.

3) Ensure the base path and asset URLs are correct for your site.

## Static Assets and Paths

- All materials, room configs, and images in `public/` are served from the web root.
- Examples:
  - `public/materialList.json` -> `/materialList.json`
  - `public/rooms/...` -> `/rooms/...`

If you use a subpath, make sure the Vite `base` is set to that subpath so these URLs resolve correctly.

## WebXR / HTTPS Requirements

- WebXR requires HTTPS on most devices.
- If you embed via iframe, the parent page must also be HTTPS.
- For local testing, use the HTTPS dev server (already configured in this project).

## Server Configuration Notes

- Enable long-lived caching for large textures and room assets.
- Keep `index.html` uncached or lightly cached if you update frequently.

## Build and Preview Locally

```bash
npm run build
npm run preview
```

The preview server serves the production build from `dist/` so you can validate asset paths before deploying.

## Common Pitfalls

- Wrong `base` path when hosting under a subdirectory.
- Hosting over HTTP instead of HTTPS (breaks WebXR).
- Missing `public/` assets in the deployed output.

If you want a deployment guide tailored to your hosting provider (Netlify, Vercel, Nginx, Apache, or IIS), tell me which one you use and I will add a dedicated section.
