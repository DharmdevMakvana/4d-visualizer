<script setup>
import ColorPicker from "primevue/colorpicker";
import Slider from "primevue/slider";
import { inject, ref, watch } from "vue";
import { debounce } from "lodash";

const { selectedSurface, updateSelectedSurface } = inject("surfaceContext");


const color = ref("ffffff");
watch(
  color,
  debounce((value) => {
    updateSelectedSurface("groutColor", value);
  }, 300),
);

const size = ref(0);
watch(
  size,
  debounce((value) => {
    updateSelectedSurface("groutSize", value);
  }, 300),
);

watch(selectedSurface, (value) => {
  if (value) {
    size.value = value.groutSize;
    color.value = value.groutColor;
  }
});
</script>

<template>
  <div class="flex flex-col gap-y-1 text-gray-800">
    <p>Grout</p>
    <div class="flex h-8 w-full items-center gap-x-4">
      <ColorPicker v-model="color" class="w-12" />
      <div class="flex flex-1 items-center gap-x-2">
        <Slider v-model="size" class="w-32" :step="1" :min="0" :max="20" />
        <p class="shrink-0 text-gray-800">{{ size }}mm</p>
      </div>
    </div>
  </div>
</template>
