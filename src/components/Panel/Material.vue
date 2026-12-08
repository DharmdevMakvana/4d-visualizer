<script setup>
import { inject, ref, toRaw, watch, computed } from "vue";

const { materialList, materialSets } = inject("materialContext");
const { selectedSurface, updateSelectedSurface } = inject("surfaceContext");


const selected = ref("default");
const selectedSize = ref([0, 0]);
const showCheckAlternatives = ref(false);
const checkPairs = ref(["default", "default"]);
const currentSet = ref("");

watch(
  selectedSurface,
  (value) => {
    if (value && materialSets.value) {
      selected.value = value.material.name;

      currentSet.value = materialSets.value[value.materialSet];
      showCheckAlternatives.value = value.layout == "check";
      checkPairs.value[1] =
        value.layout == "check" ? checkPairs.value[1] : "default";
    }
  },
  { deep: true },
);

const onButtonClick = (value) => {
  if (!selectedSurface.value || !materialList.value) return;

  selected.value = value;

  let material = {
    name: value,
    ...structuredClone(toRaw(materialList.value[value])),
  };

  selectedSize.value = material.size ? [...material.size] : [0, 0];
  checkPairs.value[0] = value;
  checkPairs.value[1] = "default";

  updateSelectedSurface("material", material);
};

const onAlternativeSelect = (e, materialName, selectedPair) => {
  // console.log(material, selected);

  if (selectedPair == 1) {
    onButtonClick(materialName);
  } else {
    checkPairs.value[1] = materialName;

    if (!materialList.value) return;

    let material = {
      name: selected.value,
      ...structuredClone(toRaw(materialList.value[selected.value])),
      pair: {
        name: materialName,
        ...structuredClone(toRaw(materialList.value[materialName])),
      },
    };

    updateSelectedSurface("material", material);
  }
};

const checkPairSize = (size) => {
  return size[0] == selectedSize.value[0] && size[1] == selectedSize.value[1];
};
</script>

<template>
  <div class="flex flex-col gap-y-2 text-gray-800">
    <p>Material</p>
    <div class="flex w-full flex-wrap gap-4">
      <div
        class="relative flex aspect-square w-[calc(50%-1rem)] cursor-pointer flex-col gap-y-1 bg-gray-100 shadow-lg md:w-full xl:w-[calc(50%-1rem)]"
        @click="
          () => {
            onButtonClick('default');
          }
        "
      >
        <!-- Img -->
        <div class="flex-1">
          <div class="h-full w-full">
            <img
              :src="'materials/default.png'"
              class="h-full w-full object-cover drop-shadow-md"
            />
          </div>
        </div>

        <!-- Info -->
        <div class="flex h-10 flex-col justify-center pb-1 pl-2 text-sm">
          <p>Default</p>
          <p></p>
        </div>

        <div
          class="absolute -inset-px border-2 border-dotted border-gray-600"
          :class="selected == 'default' ? 'block' : 'hidden'"
        ></div>
      </div>

      <div
        v-for="material in currentSet"
        :key="material"
        class="relative flex aspect-square w-[calc(50%-1rem)] cursor-pointer flex-col gap-y-1 bg-gray-100 shadow-lg md:w-full xl:w-[calc(50%-1rem)]"
      >
        <!-- Img -->
        <div
          class="flex-1"
          @click="
            () => {
              onButtonClick(material);
            }
          "
        >
          <div class="h-full w-full">
            <img
              :src="materialList[material].preview"
              class="h-full w-full object-cover drop-shadow-md"
            />
          </div>
        </div>

        <!-- Info -->
        <div class="flex h-10 flex-col justify-center pb-1 pl-2 text-sm">
          <p>{{ material }}</p>
          <p>
            {{
              `${materialList[material].size[0] * 10}x${materialList[material].size[1] * 10}mm`
            }}
          </p>
        </div>

        <div
          class="absolute -inset-px border-2 border-dotted border-gray-600"
          :class="material == selected ? 'block' : 'hidden'"
        ></div>

        <div
          class="absolute top-1 right-1 flex h-12 w-4 flex-col items-center justify-center gap-1"
          :class="showCheckAlternatives ? 'flex' : 'hidden'"
        >
          <button
            class="z-50 flex aspect-square cursor-pointer items-center justify-center rounded-full bg-white font-mono text-xs"
            :class="
              checkPairs[0] == material ? 'border-2 border-red-800' : 'border'
            "
            @click="
              (e) => {
                onAlternativeSelect(e, material, 1);
              }
            "
          >
            1
          </button>
          <button
            class="z-50 flex aspect-square cursor-pointer items-center justify-center rounded-full border bg-white font-mono text-xs"
            :class="[
              checkPairs[1] == material ? 'border-2 border-red-800' : 'border',
              !checkPairSize(materialList[material].size) &&
                'pointer-events-none opacity-20',
            ]"
            @click="
              (e) => {
                onAlternativeSelect(e, material, 2);
              }
            "
          >
            2
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
