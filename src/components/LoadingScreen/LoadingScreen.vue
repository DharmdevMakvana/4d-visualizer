<script setup>
import { inject, ref, watch } from "vue";

const { loadingProgress } = inject("loadingContext");

const isVisible = ref(true);

watch(loadingProgress, (value) => {
  if (value == 1) {
    setTimeout(() => {
      isVisible.value = false;
    }, 500);
  } else {
    isVisible.value = true;
  }
});
</script>

<template>
  <div
    v-if="isVisible"
    class="fixed inset-0 z-[100] flex items-center justify-center bg-gray-100 opacity-100"
    ref="container"
  >
    <div
      class="flex flex-col items-center gap-1 font-extralight text-gray-950 drop-shadow-xl"
    >
      <p class="text-3xl" ref="progressText">
        {{ Math.floor(loadingProgress * 100) }}%
      </p>
      <p class="text-2xl select-none" ref="text">Loading</p>
    </div>
  </div>
</template>
