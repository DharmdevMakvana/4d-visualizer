<script setup>
import Three from "./Three/MainThree";
import { ref, onMounted, useTemplateRef, inject, watch, toRaw } from "vue";

const container = useTemplateRef("container");
let three;

const { setLoadingProgress, setMaterialLoadingStatus } =
  inject("loadingContext");
const { selectedSurface, setSelectedSurface } = inject("surfaceContext");

const savingVideo = ref(false);
const setSavingVideo = (value) => {
  savingVideo.value = value;
};

onMounted(() => {
  three = new Three(container.value, {
    vueActions: {
      setLoadingProgress,
      setSelectedSurface,
      setMaterialLoadingStatus,
      setSavingVideo,
    },
  });
});

// Displaying rooms
const displayRoom = (roomName) => {
  if (!three) {
    return;
  }

  setSelectedSurface(null);

  fetch(`rooms/${roomName}/room.json`)
    .then((data) => data.json())
    .then((data) => {
      three.displayRoom(data);
    })
    .catch((error) => {
      console.log(error);
    });
};

const displayRoomFromJsonFile = (json) => {
  if (!three) {
    return;
  }

  setSelectedSurface(null);

  fetch(`rooms/${json.room}/room.json`)
    .then((data) => data.json())
    .then((data) => {
      let roomData = { ...json };
      roomData.room = data;
      three.displayRoomFromJsonFile(roomData);
    })
    .catch((error) => {
      console.log(error);
    });
};

const saveRoom = () => {
  if (three) {
    three.saveRoom();
  }
};

const saveVideo = () => {
  if (three) {
    three.saveVideo();
  }
};

defineExpose({ displayRoom, displayRoomFromJsonFile, saveRoom, saveVideo });

// Updating surfaces
watch(
  selectedSurface,
  (value) => {
    if (!three) {
      return;
    }

    if (!value) {
      return;
    }

    let values = structuredClone(toRaw(value));
    three.updateSurface(values);
  },
  { deep: true },
);
</script>

<template>
  <div class="absolute top-0 left-0 h-screen w-full overflow-hidden">
    <div ref="container" class="relative h-full w-full overflow-hidden">
      <canvas class="absolute inset-0 block"></canvas>
    </div>
  </div>

  <!-- Video overlay -->
  <div
    class="pointer-events-auto fixed inset-0 z-[1000] cursor-auto bg-white opacity-[0.01]"
    :class="savingVideo ? 'block' : 'hidden'"
  ></div>
</template>
