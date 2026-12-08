<script setup>
import { inject, ref, watch } from "vue";

const types = {
  0: {
    name: "default",
    icon: "layout_default.png",
  },
  1: {
    name: "check",
    icon: "layout_check.png",
  },
  2: {
    name: "horizontal-skew",
    icon: "layout_horizontal.png",
  },
  3: {
    name: "vertical-skew",
    icon: "layout_vertical.png",
  },
};

const { selectedSurface, updateSelectedSurface } = inject("surfaceContext");

const selected = ref("default");

watch(selectedSurface, (value) => {
  if (value) selected.value = value.layout;
});

const onButtonClick = (value) => {
  if (!selectedSurface.value) return;

  selected.value = value;
  updateSelectedSurface("layout", value);
};
</script>

<template>
  <div class="flex flex-col gap-y-1 text-gray-800">
    <p>Layout</p>
    <div class="flex h-8 w-full gap-x-2">
      <div
        v-for="(value, key) in types"
        :key="key"
        class="relative aspect-square h-8 cursor-pointer"
        @click="
          () => {
            onButtonClick(value.name);
          }
        "
      >
        <img :src="value.icon" class="shadow-md" />

        <div
          class="absolute -inset-px border-2 border-dotted border-gray-600"
          :class="value.name == selected ? 'block' : 'hidden'"
        ></div>
      </div>
    </div>
  </div>
</template>
