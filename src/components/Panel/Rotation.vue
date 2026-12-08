<script setup>
import { inject, ref, watch } from "vue";

const angles = [0, 45, 90, 135, 180];

const { selectedSurface, updateSelectedSurface } = inject("surfaceContext");

const selected = ref(0);

watch(selectedSurface, (value) => {
  if (value) selected.value = value.rotation;
});

const onButtonClick = (value) => {
  if (!selectedSurface.value) return;

  selected.value = value;
  updateSelectedSurface("rotation", value);
};
</script>

<template>
  <div class="flex flex-col gap-y-1 text-gray-800">
    <p>Rotation</p>
    <div class="flex w-full gap-x-2">
      <div
        v-for="angle in angles"
        :key="angle"
        class="relative flex w-10 cursor-pointer items-center justify-center border border-gray-300 p-2 text-sm shadow-sm"
        @click="
          () => {
            onButtonClick(angle);
          }
        "
      >
        {{ angle }}

        <div
          class="absolute -inset-px border-2 border-dotted border-gray-600"
          :class="angle == selected ? 'block' : 'hidden'"
        ></div>
      </div>
    </div>
  </div>
</template>
