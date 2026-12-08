export let materialListPromise = null;
export let materialSetsPromise = null;
export let roomListPromise = null;

export function fetchMaterialList() {
  if (!materialListPromise) {
    materialListPromise = fetch("materialList.json")
      .then((res) => res.json())
      .catch((err) => {
        console.error("Failed to load materialList.json:", err);
        materialListPromise = null;
        throw err;
      });
  }
  return materialListPromise;
}

export function fetchMaterialSets() {
  if (!materialSetsPromise) {
    materialSetsPromise = fetch("materialSets.json")
      .then((res) => res.json())
      .catch((err) => {
        console.error("Failed to load materialSets.json:", err);
        materialSetsPromise = null;
        throw err;
      });
  }
  return materialSetsPromise;
}

export function fetchRoomList() {
  if (!roomListPromise) {
    roomListPromise = fetch("roomList.json")
      .then((res) => res.json())
      .then((data) => data.rooms ?? [])
      .catch((err) => {
        console.error("Failed to load roomList.json:", err);
        roomListPromise = null;
        throw err;
      });
  }
  return roomListPromise;
}

