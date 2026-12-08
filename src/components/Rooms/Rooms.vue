<script setup>
import { onMounted, ref } from "vue";
import { fetchRoomList } from "@/utils/dataCache";

const emit = defineEmits(["selectRoom", "loadJson", "saveRoom", "saveVideo"]);

const rooms = ref([]);
onMounted(() => {
  fetchRoomList()
    .then((list) => {
      rooms.value = list;
    })
    .catch(() => {
      rooms.value = [];
    });
});

const isVisible = ref(true);

const onSelectRoom = (value) => {
  // Support both string (old format) and object (new format)
  const roomId = typeof value === "string" ? value : value.id;
  emit("selectRoom", roomId);

  setTimeout(() => {
    isVisible.value = false;
  }, 30);
};

const onSelectButtonClick = () => {
  isVisible.value = true;
};

const fileInput = ref();

const openFileManager = () => {
  fileInput.value.click();
};

const handleFile = (event) => {
  let file = event.target.files[0];
  if (!file) return;

  let reader = new FileReader();
  reader.onload = (e) => {
    try {
      let obj = JSON.parse(e.target.result);
      emit("loadJson", obj);

      setTimeout(() => {
        isVisible.value = false;
      }, 10);
    } catch (err) {
      console.error("Invalid JSON file", err);
    }
  };
  reader.readAsText(file);
};
</script>

<template>
  <div
    v-if="isVisible"
    class="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-48 bg-gray-50"
  >
    <div class="flex w-full flex-col items-center justify-center gap-12">
      <h1 class="text-3xl font-light text-gray-700">Select Room</h1>

      <div class="flex w-1/2 flex-row gap-12">
        <button
          v-for="room in rooms"
          :key="typeof room === 'string' ? room : room.id"
          class="w-fit cursor-pointer text-lg text-gray-400"
          @click="() => { onSelectRoom(room); }"
        >
          {{ typeof room === "string" ? room : room.label }}
        </button>
      </div>
    </div>

    <div>
      <h1
        class="cursor-pointer p-2 text-xl font-light text-gray-700 underline select-none"
        @click="openFileManager"
      >
        Load from JSON file
      </h1>
      <input
        ref="fileInput"
        type="file"
        accept=".json"
        class="hidden"
        @change="handleFile"
      />
    </div>
  </div>

  <div
    class="fixed bottom-0 left-0 z-20 flex gap-px drop-shadow-xl"
    v-if="!isVisible"
  >
    <button
      class="cursor-pointer bg-gray-100 p-2 text-gray-800"
      @click="onSelectButtonClick"
    >
      Select Room
    </button>

    <button
      class="cursor-pointer bg-gray-100 p-2 text-gray-800"
      @click="$emit('saveRoom')"
    >
      Save Room
    </button>

    <button
      class="cursor-pointer bg-gray-100 p-2 text-gray-800"
      @click="$emit('saveVideo')"
    >
      Save Video
    </button>
  </div>
</template>
