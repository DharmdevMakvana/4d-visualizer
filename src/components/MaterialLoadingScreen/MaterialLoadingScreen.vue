<script setup>
import {
  computed,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from "vue";

const { materialLoadingStatus } = inject("loadingContext");

const dotCount = ref(0);
const isVisible = ref(false);
let timer = null;
let hideTimer = null;
let visibleSince = 0;
const MIN_VISIBLE_MS = 350;

const loadingLabel = computed(() => {
  return `Loading Material${".".repeat(dotCount.value + 1)}`;
});

onMounted(() => {
  timer = setInterval(() => {
    dotCount.value = (dotCount.value + 1) % 3;
  }, 320);
});

watch(
  materialLoadingStatus,
  (status) => {
    if (status === "loading") {
      visibleSince = Date.now();
      isVisible.value = true;
      if (hideTimer) {
        clearTimeout(hideTimer);
        hideTimer = null;
      }
      return;
    }

    const elapsed = Date.now() - visibleSince;
    const delay = Math.max(0, MIN_VISIBLE_MS - elapsed);

    if (hideTimer) {
      clearTimeout(hideTimer);
    }

    hideTimer = setTimeout(() => {
      isVisible.value = false;
      hideTimer = null;
    }, delay);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = null;
  }
});
</script>

<template>
  <div
    v-if="isVisible"
    class="fixed inset-0 z-[90] flex items-center justify-center bg-gray-100 opacity-80"
    ref="container"
  >
    <div
      class="flex flex-col items-center gap-1 font-extralight text-gray-950 drop-shadow-xl"
    >
      <p class="text-2xl select-none" ref="text">{{ loadingLabel }}</p>
    </div>
  </div>
</template>
