<script setup>
import { inject, computed, watch } from "vue";
import Layout from "./Layout.vue";
import Rotation from "./Rotation.vue";
import Grout from "./Grout.vue";
import Material from "./Material.vue";

const { selectedSurface } = inject("surfaceContext");

</script>

<template>
  <div
    class="pointer-events-auto fixed right-0 bottom-0 left-0 z-10 h-64 translate-x-0 flex-col gap-8 overflow-y-scroll bg-gray-200 p-8 opacity-100 drop-shadow-2xl transition duration-500 sm:left-[unset] sm:h-full sm:w-1/2 md:w-2/5 lg:w-1/3 xl:w-1/4"
    :class="selectedSurface ? 'flex' : 'hidden'"
  >
    <p class="text-2xl text-gray-800">
      {{ selectedSurface ? selectedSurface.name : "Surface" }}
    </p>

    <div class="flex flex-col gap-y-8">
      <Layout />
      <Rotation />
      <Grout />
      <Material />
    </div>
  </div>
</template>
