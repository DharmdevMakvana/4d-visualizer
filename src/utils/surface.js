import * as THREE from "three";

export function getMeshNormal(node) {
  const geom = node.geometry.clone();

  // Jangan applyMatrix4 — baca vertex normals apa adanya
  if (!geom.attributes.normal) {
    geom.computeVertexNormals();
  }

  const normals = geom.attributes.normal;

  let nx = 0,
    ny = 0,
    nz = 0;
  for (let i = 0; i < normals.count; i++) {
    nx += normals.getX(i);
    ny += normals.getY(i);
    nz += normals.getZ(i);
  }

  return new THREE.Vector3(nx, ny, nz).normalize();
}

export function getMeshSize2D(node) {
  const geom = node.geometry.clone();
  geom.applyMatrix4(node.matrixWorld);
  geom.computeBoundingBox();

  const box = geom.boundingBox;
  const sizeX = Math.abs(box.max.x - box.min.x);
  const sizeY = Math.abs(box.max.y - box.min.y);
  const sizeZ = Math.abs(box.max.z - box.min.z);

  const eps = 1e-4;

  if (sizeY < eps) {
    return new THREE.Vector2(sizeX, sizeZ);
  } else if (sizeZ < eps) {
    return new THREE.Vector2(sizeX, sizeY);
  } else if (sizeX < eps) {
    return new THREE.Vector2(sizeZ, sizeY);
  }

  const sizes = [
    { axes: "XZ", val: sizeX * sizeZ },
    { axes: "XY", val: sizeX * sizeY },
    { axes: "YZ", val: sizeY * sizeZ },
  ];
  const largest = sizes.sort((a, b) => b.val - a.val)[0];

  if (largest.axes === "XZ") return new THREE.Vector2(sizeX, sizeZ);
  if (largest.axes === "XY") return new THREE.Vector2(sizeX, sizeY);
  return new THREE.Vector2(sizeY, sizeZ);
}
