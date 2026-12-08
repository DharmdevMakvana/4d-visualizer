import * as THREE from "three";

function drawRotatedImage(ctx, img, x, y, width, height, angle) {
  ctx.save();
  ctx.translate(x + width / 2, y + height / 2); // move to image center
  ctx.rotate(angle); // in radians
  ctx.drawImage(img, -width / 2, -height / 2, width, height);
  ctx.restore();
}

function initRandomizedSkewCanvas(imgs, patternSize, groutSize, groutColor) {
  let firstImage = imgs[0].source.data;

  let imgWidth, imgHeight;
  let aspect = firstImage.width / firstImage.height;
  if (aspect > 1) {
    imgWidth = Math.min(1024, firstImage.width);
    imgHeight = imgWidth / aspect;
  } else {
    imgHeight = Math.min(1024, firstImage.height);
    imgWidth = imgHeight * aspect;
  }

  let canvas = document.createElement("canvas");
  canvas.width = imgWidth * 4;
  canvas.height = imgHeight * 4;
  let ctx = canvas.getContext("2d");

  ctx.fillStyle = "#f8f8f8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = groutColor;

  let groutX = (groutSize / patternSize.x) * canvas.width;
  let groutY = (groutSize / patternSize.y) * canvas.height;

  return { canvas, ctx, imgWidth, imgHeight, groutX, groutY };
}

export function createPattern(
  textures,
  type,
  materialSize,
  groutSize,
  groutColor,
  maxAnisotropy,
  pairTextures,
) {
  let canvasTextures = {};
  let patternSize;

  if (textures.colorMaps.length == 1) {
    let patternFunction;

    switch (type) {
      case "default":
        patternFunction = createDefaultTexture;
        patternSize = materialSize.clone().addScalar(groutSize);
        break;

      case "check":
        patternFunction = createCheckTexture;
        patternSize = materialSize
          .clone()
          .multiplyScalar(2)
          .addScalar(groutSize * 2);
        break;

      case "horizontal-skew":
        patternFunction = createHorizontalSkewTexture;
        patternSize = materialSize
          .clone()
          .multiplyScalar(2)
          .addScalar(groutSize * 2);
        break;

      case "vertical-skew":
        patternFunction = createVerticalSkewTexture;
        patternSize = materialSize
          .clone()
          .multiplyScalar(2)
          .addScalar(groutSize * 2);
        break;
    }

    let pairColorImg = pairTextures
      ? pairTextures["colorMaps"][0].source.data
      : null;
    let colorImg = textures["colorMaps"][0].source.data;
    let color = patternFunction(
      colorImg,
      patternSize,
      groutSize,
      groutColor,
      pairColorImg,
    );
    color.colorSpace = THREE.SRGBColorSpace;
    color.anisotropy = maxAnisotropy;
    canvasTextures.color = color;

    if (textures["roughnessMaps"][0]) {
      let pairRoughness = null;
      if (pairTextures && pairTextures["roughnessMaps"].length > 0) {
        pairRoughness = pairTextures["roughnessMaps"][0].source.data;
      } else if (pairTextures && !isNaN(pairTextures.roughnessValue)) {
        pairRoughness = pairTextures.roughnessValue;
      }

      let roughnessImg = textures["roughnessMaps"][0].source.data;
      let roughness = patternFunction(
        roughnessImg,
        patternSize,
        groutSize,
        "#dcdcdc",
        pairRoughness,
      );
      roughness.colorSpace = THREE.LinearSRGBColorSpace;
      roughness.anisotropy = maxAnisotropy;
      canvasTextures.roughness = roughness;
    }

    if (textures["normalMaps"][0]) {
      let pairNormalImg = null;
      if (pairTextures && pairTextures["normalMaps"].length > 0) {
        pairNormalImg = pairTextures["normalMaps"][0].source.data;
      }
      let normalImg = textures["normalMaps"][0].source.data;
      let normal = patternFunction(
        normalImg,
        patternSize,
        groutSize,
        "#5752F0",
        pairNormalImg,
      );
      normal.colorSpace = THREE.LinearSRGBColorSpace;
      normal.anisotropy = maxAnisotropy;
      canvasTextures.normal = normal;
    }
  } else {
    let patternFunction;

    switch (type) {
      case "default":
        patternFunction = createRandomizedDefaultTexture;
        patternSize = materialSize
          .clone()
          .multiplyScalar(4)
          .addScalar(groutSize * 4);
        break;

      case "check":
        patternFunction = createRandomizedCheckTexture;
        patternSize = materialSize
          .clone()
          .multiplyScalar(4)
          .addScalar(groutSize * 4);
        break;

      case "horizontal-skew":
        patternFunction = createRandomizedHorizontalSkewTexture;
        patternSize = materialSize
          .clone()
          .multiplyScalar(4)
          .addScalar(groutSize * 4);
        break;

      case "vertical-skew":
        patternFunction = createRandomizedVerticalSkewTexture;
        patternSize = materialSize
          .clone()
          .multiplyScalar(4)
          .addScalar(groutSize * 4);
        break;
    }

    let pairColorImg = pairTextures
      ? pairTextures["colorMaps"][0].source.data
      : null;
    let imgs = textures["colorMaps"];
    let color = patternFunction(
      imgs,
      patternSize,
      groutSize,
      groutColor,
      pairColorImg,
    );
    color.colorSpace = THREE.SRGBColorSpace;
    color.anisotropy = maxAnisotropy;
    canvasTextures.color = color;

    let roughnessColor = new THREE.Color()
      .setScalar(textures.roughnessValue)
      .getHexString();

    if (pairTextures && pairTextures["roughnessMaps"][0]) {
      let pairRoughnessImg = pairTextures["roughnessMaps"][0].source.data;

      let roughness = patternFunction(
        imgs,
        patternSize,
        groutSize,
        "#dcdcdc",
        pairRoughnessImg,
        "#" + roughnessColor,
      );
      roughness.colorSpace = THREE.LinearSRGBColorSpace;
      roughness.anisotropy = maxAnisotropy;
      // canvasTextures.color = roughness;
      canvasTextures.roughness = roughness;
    }

    // if (pairTextures && pairTextures["normalMaps"][0]) {
    //   let pairNormalImg = pairTextures["normalMaps"][0].source.data;

    //   let normal = patternFunction(
    //     imgs,
    //     patternSize,
    //     groutSize,
    //     "#dcdcdc",
    //     pairNormalImg,
    //     "#5752F0",
    //   );
    //   normal.colorSpace = THREE.LinearSRGBColorSpace;
    //   normal.anisotropy = maxAnisotropy;
    //   canvasTextures.normal = normal;
    // }
  }

  return {
    textures: canvasTextures,
    size: patternSize,
  };
}

function createDefaultTexture(img, patternSize, groutSize, groutColor) {
  let imgWidth, imgHeight;
  let aspect = img.width / img.height;
  if (aspect > 1) {
    imgWidth = Math.min(2048, img.width);
    imgHeight = imgWidth / aspect;
  } else {
    imgHeight = Math.min(2048, img.height);
    imgWidth = imgHeight * aspect;
  }

  let canvas = document.createElement("canvas");
  canvas.width = imgWidth;
  canvas.height = imgHeight;
  let ctx = canvas.getContext("2d");

  ctx.fillStyle = groutColor;

  let groutX = (groutSize / patternSize.x) * canvas.width;
  ctx.fillRect(canvas.width - groutX, 0, groutX, canvas.height);

  let groutY = (groutSize / patternSize.y) * canvas.height;
  ctx.fillRect(0, canvas.height - groutY, canvas.width, groutY);

  ctx.drawImage(img, 0, 0, canvas.width - groutX, canvas.height - groutY);

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}

function createCheckTexture(img, patternSize, groutSize, groutColor, pair) {
  let imgWidth, imgHeight;
  let aspect = img.width / img.height;
  if (aspect > 1) {
    imgWidth = Math.min(2048, img.width);
    imgHeight = imgWidth / aspect;
  } else {
    imgHeight = Math.min(2048, img.height);
    imgWidth = imgHeight * aspect;
  }

  let canvas = document.createElement("canvas");
  canvas.width = imgWidth * 2;
  canvas.height = imgHeight * 2;
  let ctx = canvas.getContext("2d");

  ctx.fillStyle = "#f8f8f8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = groutColor;

  let groutX = (groutSize / patternSize.x) * canvas.width;
  let groutY = (groutSize / patternSize.y) * canvas.height;
  let textureX = canvas.width * 0.5 - groutX;
  let textureY = canvas.height * 0.5 - groutY;

  for (let i = 0; i < 2; i++) {
    for (let j = 0; j < 2; j++) {
      let x0 = i * 0.5;
      let x1 = (i + 1) * 0.5;
      let y0 = j * 0.5;
      let y1 = (j + 1) * 0.5;

      ctx.fillStyle = groutColor;
      ctx.fillRect(
        canvas.width * x1 - groutX,
        canvas.height * y0,
        groutX,
        canvas.height * 0.5,
      );
      ctx.fillRect(
        canvas.width * x0,
        canvas.height * y1 - groutY,
        canvas.width * 0.5,
        groutY,
      );

      let diagonal = (i + j) % 2 == 0;

      if (diagonal) {
        ctx.drawImage(
          img,
          canvas.width * x0,
          canvas.height * y0,
          textureX,
          textureY,
        );
      } else if (pair && isNaN(pair)) {
        ctx.drawImage(
          pair,
          canvas.width * x0,
          canvas.height * y0,
          textureX,
          textureY,
        );
      } else if (pair !== null && !isNaN(pair)) {
        let c = "#" + new THREE.Color().setScalar(pair).getHexString();
        ctx.fillStyle = c;

        ctx.fillRect(canvas.width * x0, canvas.height * y0, textureX, textureY);
      }
    }
  }

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}

function createHorizontalSkewTexture(img, patternSize, groutSize, groutColor) {
  let imgWidth, imgHeight;
  let aspect = img.width / img.height;
  if (aspect > 1) {
    imgWidth = Math.min(2048, img.width);
    imgHeight = imgWidth / aspect;
  } else {
    imgHeight = Math.min(2048, img.height);
    imgWidth = imgHeight * aspect;
  }

  let canvas = document.createElement("canvas");
  canvas.width = imgWidth * 2;
  canvas.height = imgHeight * 2;
  let ctx = canvas.getContext("2d");

  ctx.fillStyle = groutColor;

  let groutX = (groutSize / patternSize.x) * canvas.width;
  ctx.fillRect(canvas.width * 0.25 - groutX, 0, groutX, canvas.height * 0.5);
  ctx.fillRect(canvas.width * 0.75 - groutX, 0, groutX, canvas.height * 0.5);
  ctx.fillRect(
    canvas.width * 0.5 - groutX,
    canvas.height * 0.5,
    groutX,
    canvas.height * 0.5,
  );
  ctx.fillRect(
    canvas.width - groutX,
    canvas.height * 0.5,
    groutX,
    canvas.height * 0.5,
  );

  let groutY = (groutSize / patternSize.y) * canvas.height;
  ctx.fillRect(0, canvas.height * 0.5 - groutY, canvas.width, groutY);
  ctx.fillRect(0, canvas.height - groutY, canvas.width, groutY);

  let textureWidth = canvas.width * 0.5 - groutX;
  let textureHeight = canvas.height * 0.5 - groutY;

  ctx.drawImage(img, 0, canvas.height * 0.5, textureWidth, textureHeight);
  ctx.drawImage(
    img,
    canvas.width * 0.5,
    canvas.height * 0.5,
    textureWidth,
    textureHeight,
  );
  ctx.drawImage(
    img,
    canvas.width * 0.25 - groutX - textureWidth,
    0,
    textureWidth,
    textureHeight,
  );
  ctx.drawImage(img, canvas.width * 0.25, 0, textureWidth, textureHeight);
  ctx.drawImage(img, canvas.width * 0.75, 0, textureWidth, textureHeight);

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}

function createVerticalSkewTexture(img, patternSize, groutSize, groutColor) {
  let imgWidth, imgHeight;
  let aspect = img.width / img.height;
  if (aspect > 1) {
    imgWidth = Math.min(2048, img.width);
    imgHeight = imgWidth / aspect;
  } else {
    imgHeight = Math.min(2048, img.height);
    imgWidth = imgHeight * aspect;
  }

  let canvas = document.createElement("canvas");
  canvas.width = imgWidth * 2;
  canvas.height = imgHeight * 2;
  let ctx = canvas.getContext("2d");

  ctx.fillStyle = groutColor;

  let groutX = (groutSize / patternSize.x) * canvas.width;
  ctx.fillRect(canvas.width * 0.5 - groutX, 0, groutX, canvas.height);
  ctx.fillRect(canvas.width - groutX, 0, groutX, canvas.height);

  let groutY = (groutSize / patternSize.y) * canvas.height;
  ctx.fillRect(
    canvas.width * 0.5,
    canvas.height * 0.5 - groutY,
    canvas.width * 0.5,
    groutY,
  );
  ctx.fillRect(
    canvas.width * 0.5,
    canvas.height - groutY,
    canvas.width * 0.5,
    groutY,
  );
  ctx.fillRect(0, canvas.height * 0.25 - groutY, canvas.width * 0.5, groutY);
  ctx.fillRect(0, canvas.height * 0.75 - groutY, canvas.width * 0.5, groutY);

  let textureWidth = canvas.width * 0.5 - groutX;
  let textureHeight = canvas.height * 0.5 - groutY;

  ctx.drawImage(img, canvas.width * 0.5, 0, textureWidth, textureHeight);
  ctx.drawImage(
    img,
    canvas.width * 0.5,
    canvas.height * 0.5,
    textureWidth,
    textureHeight,
  );
  ctx.drawImage(
    img,
    0,
    canvas.height * 0.25 - textureHeight - groutY,
    textureWidth,
    textureHeight,
  );
  ctx.drawImage(img, 0, canvas.height * 0.25, textureWidth, textureHeight);
  ctx.drawImage(img, 0, canvas.height * 0.75, textureWidth, textureHeight);

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}

function createRandomizedDefaultTexture(
  imgs,
  patternSize,
  groutSize,
  groutColor,
) {
  let firstImage = imgs[0].source.data;

  let imgWidth, imgHeight;
  let aspect = firstImage.width / firstImage.height;
  if (aspect > 1) {
    imgWidth = Math.min(1024, firstImage.width);
    imgHeight = imgWidth / aspect;
  } else {
    imgHeight = Math.min(1024, firstImage.height);
    imgWidth = imgHeight * aspect;
  }

  let canvas = document.createElement("canvas");
  canvas.width = imgWidth * 4;
  canvas.height = imgHeight * 4;
  let ctx = canvas.getContext("2d");

  ctx.fillStyle = groutColor;

  let groutX = (groutSize / patternSize.x) * canvas.width;
  ctx.fillRect(canvas.width * 0.25 - groutX, 0, groutX, canvas.height);
  ctx.fillRect(canvas.width * 0.5 - groutX, 0, groutX, canvas.height);
  ctx.fillRect(canvas.width * 0.75 - groutX, 0, groutX, canvas.height);
  ctx.fillRect(canvas.width - groutX, 0, groutX, canvas.height);

  let groutY = (groutSize / patternSize.y) * canvas.height;
  ctx.fillRect(0, canvas.height * 0.25 - groutY, canvas.width, groutY);
  ctx.fillRect(0, canvas.height * 0.5 - groutY, canvas.width, groutY);
  ctx.fillRect(0, canvas.height * 0.75 - groutY, canvas.width, groutY);
  ctx.fillRect(0, canvas.height - groutY, canvas.width, groutY);

  let added = 0;
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let x0 = i * 0.25;
      let y0 = j * 0.25;

      let imgIndex =
        added < imgs.length ? added : Math.floor(Math.random() * imgs.length);

      let angle = Math.ceil(Math.random() * 4) * Math.PI * 0.5;

      drawRotatedImage(
        ctx,
        imgs[imgIndex].source.data,
        canvas.width * x0,
        canvas.height * y0,
        imgWidth - groutX,
        imgHeight - groutY,
        angle,
      );

      added++;
    }
  }

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}

function createRandomizedCheckTexture(
  imgs,
  patternSize,
  groutSize,
  groutColor,
  pairImg,
  mainColor,
) {
  let firstImage = imgs[0].source.data;

  let imgWidth, imgHeight;
  let aspect = firstImage.width / firstImage.height;
  if (aspect > 1) {
    imgWidth = Math.min(1024, firstImage.width);
    imgHeight = imgWidth / aspect;
  } else {
    imgHeight = Math.min(1024, firstImage.height);
    imgWidth = imgHeight * aspect;
  }

  let canvas = document.createElement("canvas");
  canvas.width = imgWidth * 4;
  canvas.height = imgHeight * 4;
  let ctx = canvas.getContext("2d");

  ctx.fillStyle = "#f8f8f8";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = groutColor;

  let groutX = (groutSize / patternSize.x) * canvas.width;
  let groutY = (groutSize / patternSize.y) * canvas.height;
  let textureX = canvas.width * 0.25 - groutX;
  let textureY = canvas.height * 0.25 - groutY;

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let x0 = i * 0.25;
      let x1 = (i + 1) * 0.25;
      let y0 = j * 0.25;
      let y1 = (j + 1) * 0.25;

      ctx.fillStyle = groutColor;
      ctx.fillRect(
        canvas.width * x1 - groutX,
        canvas.height * y0,
        groutX,
        canvas.height * 0.25,
      );
      ctx.fillRect(
        canvas.width * x0,
        canvas.height * y1 - groutY,
        canvas.width * 0.25,
        groutY,
      );

      let diagonal = (i + j) % 2 == 0;

      if (diagonal) {
        if (mainColor) {
          ctx.fillStyle = mainColor;
          ctx.fillRect(
            canvas.width * x0,
            canvas.height * y0,
            textureX,
            textureY,
          );
        } else {
          let current = i * 4 + j;
          let imgIndex =
            current < imgs.length
              ? current
              : Math.floor(Math.random() * imgs.length);
          let angle = Math.ceil(Math.random() * 4) * Math.PI * 0.5;
          drawRotatedImage(
            ctx,
            imgs[imgIndex].source.data,
            canvas.width * x0,
            canvas.height * y0,
            textureX,
            textureY,
            angle,
          );
        }
      } else if (pairImg) {
        ctx.drawImage(
          pairImg,
          canvas.width * x0,
          canvas.height * y0,
          textureX,
          textureY,
        );
      }
    }
  }

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}

function createRandomizedHorizontalSkewTexture(
  imgs,
  patternSize,
  groutSize,
  groutColor,
) {
  let { canvas, ctx, imgWidth, imgHeight, groutX, groutY } =
    initRandomizedSkewCanvas(imgs, patternSize, groutSize, groutColor);

  let added = 0;

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let imgIndex =
        added < imgs.length ? added : Math.floor(Math.random() * imgs.length);
      let angle = Math.ceil(Math.random() * 4) * Math.PI * 0.5;

      if (j % 2 == 1) {
        let x0 = i * 0.25;
        let y0 = j * 0.25;

        let gx = (i + 1) * 0.25;
        let gy = (j + 1) * 0.25;

        ctx.fillRect(
          canvas.width * gx - groutX,
          canvas.height * y0,
          groutX,
          canvas.height * 0.25,
        );

        ctx.fillRect(
          canvas.width * x0,
          canvas.height * gy - groutY,
          canvas.width * 0.25,
          groutY,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );

        added++;
      } else if (i < 3) {
        let x0 = 0.25 * 0.5 + i * 0.25;
        let y0 = j * 0.25;

        let gx = 0.25 * 0.5 + (i + 1) * 0.25;
        let gy = (j + 1) * 0.25;

        ctx.fillRect(
          canvas.width * gx - groutX,
          canvas.height * y0,
          groutX,
          canvas.height * 0.25,
        );

        ctx.fillRect(
          canvas.width * x0,
          canvas.height * gy - groutY,
          canvas.width * 0.25,
          groutY,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );

        added++;
      } else {
        let x0 = 0.25 * 0.5 + i * 0.25;
        let y0 = j * 0.25;

        let gx = 0.25 * 0.5 + (i + 1) * 0.25;
        let gy = (j + 1) * 0.25;

        ctx.fillRect(
          canvas.width * x0,
          canvas.height * gy - groutY,
          canvas.width * 0.25,
          groutY,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );

        x0 = -0.25 * 0.5;
        y0 = j * 0.25;

        gx = -(0.25 * 0.5) + 0.25;
        gy = (j + 1) * 0.25;

        ctx.fillRect(
          canvas.width * gx - groutX,
          canvas.height * y0,
          groutX,
          canvas.height * 0.25,
        );

        ctx.fillRect(
          canvas.width * x0,
          canvas.height * gy - groutY,
          canvas.width * 0.25,
          groutY,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );
      }
    }
  }

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}

function createRandomizedVerticalSkewTexture(
  imgs,
  patternSize,
  groutSize,
  groutColor,
) {
  let { canvas, ctx, imgWidth, imgHeight, groutX, groutY } =
    initRandomizedSkewCanvas(imgs, patternSize, groutSize, groutColor);

  let added = 0;

  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let imgIndex =
        added < imgs.length ? added : Math.floor(Math.random() * imgs.length);
      let angle = Math.ceil(Math.random() * 4) * Math.PI * 0.5;

      if (i % 2 == 1) {
        let x0 = i * 0.25;
        let y0 = j * 0.25;

        let gx = (i + 1) * 0.25;
        let gy = (j + 1) * 0.25;

        ctx.fillRect(
          canvas.width * gx - groutX,
          canvas.height * y0,
          groutX,
          canvas.height * 0.25,
        );

        ctx.fillRect(
          canvas.width * x0,
          canvas.height * gy - groutY,
          canvas.width * 0.25,
          groutY,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );

        added++;
      } else if (j < 3) {
        let x0 = i * 0.25;
        let y0 = 0.25 * 0.5 + j * 0.25;

        let gx = (i + 1) * 0.25;
        let gy = 0.25 * 0.5 + (j + 1) * 0.25;

        ctx.fillRect(
          canvas.width * gx - groutX,
          canvas.height * y0,
          groutX,
          canvas.height * 0.25,
        );

        ctx.fillRect(
          canvas.width * x0,
          canvas.height * gy - groutY,
          canvas.width * 0.25,
          groutY,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );

        added++;
      } else {
        let x0 = i * 0.25;
        let y0 = 0.25 * 0.5 + j * 0.25;

        let gx = (i + 1) * 0.25;
        let gy = 0.25 * 0.5 + (j + 1) * 0.25;

        ctx.fillRect(
          canvas.width * gx - groutX,
          canvas.height * y0,
          groutX,
          canvas.height * 0.25,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );

        x0 = i * 0.25;
        y0 = -0.25 * 0.5;

        gx = (i + 1) * 0.25;
        gy = -(0.25 * 0.5) + 0.25;

        ctx.fillRect(
          canvas.width * gx - groutX,
          canvas.height * y0,
          groutX,
          canvas.height * 0.25,
        );

        ctx.fillRect(
          canvas.width * x0,
          canvas.height * gy - groutY,
          canvas.width * 0.25,
          groutY,
        );

        drawRotatedImage(
          ctx,
          imgs[imgIndex].source.data,
          canvas.width * x0,
          canvas.height * y0,
          imgWidth - groutX,
          imgHeight - groutY,
          angle,
        );
      }
    }
  }

  let texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true;
  texture.flipY = false;

  return texture;
}
