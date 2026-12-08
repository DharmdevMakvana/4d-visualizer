import * as THREE from "three";

export function getMeshSize2D(node) {
  let mesh = node.clone();
  mesh.position.set(0, 0, 0);
  mesh.rotation.set(0, 0, 0);
  mesh.geometry.computeBoundingBox();

  let box = mesh.geometry.boundingBox;

  return new THREE.Vector2(
    Math.abs(box.max.x - box.min.x),
    Math.abs(box.max.y - box.min.y),
  );
}
