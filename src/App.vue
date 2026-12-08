<script setup>
import LoadingScreen from "@/components/LoadingScreen/LoadingScreen.vue";
import MaterialLoadingScreen from "@/components/MaterialLoadingScreen/MaterialLoadingScreen.vue";
import Canvas3D from "@/components/Canvas3D/Canvas3D.vue";
import Panel from "@/components/Panel/Panel.vue";
import Rooms from "@/components/Rooms/Rooms.vue";
import { ref, provide, readonly, onMounted } from "vue";
import {
  fetchMaterialList,
  fetchMaterialSets,
} from "@/utils/dataCache";

/*
  Displaying rooms
*/
const canvasRef = ref();

const onSelectRoom = (room) => {
  if (canvasRef.value) {
    canvasRef.value.displayRoom(room);
  }
};

const onLoadJson = (json) => {
  if (canvasRef.value) {
    canvasRef.value.displayRoomFromJsonFile(json);
  }
};

const onSaveRoom = () => {
  if (canvasRef.value) {
    canvasRef.value.saveRoom();
  }
};

const onSaveVideo = () => {
  if (canvasRef.value) {
    canvasRef.value.saveVideo();
  }
};

/*
  Material Context
*/

const materialSets = ref();
const materialList = ref();

onMounted(() => {
  fetchMaterialList()
    .then((data) => {
      materialList.value = data;
    })
    .catch(() => {
      materialList.value = {};
    });

  fetchMaterialSets()
    .then((data) => {
      materialSets.value = data;
    })
    .catch(() => {
      materialSets.value = {};
    });
});

provide("materialContext", {
  materialSets: readonly(materialSets),
  materialList: readonly(materialList),
});

/*
  Surface Context
*/

const selectedSurface = ref(null);
const setSelectedSurface = (value) => {
  selectedSurface.value = value;
};
const updateSelectedSurface = (property, value) => {
  if (selectedSurface.value) {
    selectedSurface.value[property] = value;

    if (property == "layout" && selectedSurface.value.material.pair) {
      selectedSurface.value.material.pair = null;
    }
  }
};

provide("surfaceContext", {
  selectedSurface: readonly(selectedSurface),
  setSelectedSurface,
  updateSelectedSurface,
});

/*
  Loading Context
*/

const loadingProgress = ref(0);
const setLoadingProgress = (value) => {
  loadingProgress.value = value;
};
const materialLoadingStatus = ref("completed");
const materialLoadingCounter = ref(0);
const setMaterialLoadingStatus = (value) => {
  if (value === "reset") {
    materialLoadingCounter.value = 0;
    materialLoadingStatus.value = "completed";
    return;
  }

  if (value === "loading") {
    materialLoadingCounter.value += 1;
    materialLoadingStatus.value = "loading";
    return;
  }

  if (value === "completed") {
    materialLoadingCounter.value = Math.max(0, materialLoadingCounter.value - 1);
    materialLoadingStatus.value =
      materialLoadingCounter.value > 0 ? "loading" : "completed";
    return;
  }

  materialLoadingStatus.value = value;
};

provide("loadingContext", {
  loadingProgress: readonly(loadingProgress),
  setLoadingProgress,
  materialLoadingStatus: readonly(materialLoadingStatus),
  setMaterialLoadingStatus,
});
</script>

<template>
  <div class="w-full overflow-hidden bg-gray-300">
    <div
      class="container mx-auto flex min-h-screen flex-col items-center justify-center gap-8"
    >
      <Panel />
      <LoadingScreen />
      <MaterialLoadingScreen />
      <Rooms
        @select-room="onSelectRoom"
        @load-json="onLoadJson"
        @save-room="onSaveRoom"
        @save-video="onSaveVideo"
      />
      <Canvas3D ref="canvasRef" />
    </div>
  </div>
</template>
