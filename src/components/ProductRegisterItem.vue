<script setup lang="ts">
import type { Product } from "@/db";

const props = defineProps<{
  item: Product;
  orderCount: number;
  showTitle: boolean;
  showStock: boolean;
  showSoldoutItems: boolean;
}>();

const emit = defineEmits<{
  (e: 'add'): void;
  (e: 'sub'): void;
  (e: 'zero'): void;
}>();

const isSoldOut = (item: Product) => !item.infiniteStock && item.stock == 0;
</script>

<template>
  <li
    class="product-item"
    :class="{ 'is-sold-out': isSoldOut(item) }"
    v-show="showSoldoutItems || item.infiniteStock || item.stock > 0"
  >
    <div class="product-item-inner">
      <div class="sold-out-label" v-if="isSoldOut(item)"><span>完売</span></div>
      <div class="add-order" @click="emit('add')">
        <div class="product-item-title" v-if="showTitle && item.title && item.image">
          <i-octicon-apps-24
            v-if="item.bundleItems?.length"
            class="bundle-title-icon"
          />{{ item.title }}
        </div>
        <img src="@/assets/r18.svg" alt="R18" class="r18" v-if="item?.r18" />
        <div class="product-item-image">
          <div
            class="bundle-badge"
            v-if="item.bundleItems?.length && !(showTitle && item.title && item.image)"
          >
            <i-octicon-apps-24 /> セット
          </div>
          <div class="check" v-if="orderCount">
            <i-octicon-check-16 />
          </div>
          <img :src="item.image" alt="" v-if="item.image" />
          <div class="product-item-alt" v-else>
            <span>{{ item.title }}</span>
          </div>
          <div class="product-item-price">{{ item.price }}円</div>
        </div>
      </div>

      <div class="product-item-control">
        <div class="product-item-order" :class="{ ordered: orderCount }">
          <span>{{ orderCount }}</span>
          <span v-if="showStock && !item.infiniteStock">
            / {{ item.stock }}
          </span>
        </div>
        <button class="sub" aria-label="1つ減らす" @click="emit('sub')">
          <i-octicon-dash-16 />
        </button>
        <button class="trash" aria-label="0にする" @click="emit('zero')">
          <i-octicon-trash-24 />
        </button>
      </div>
    </div>
  </li>
</template>

<style scoped>
.bundle-badge {
  display: flex;
  position: absolute;
  top: 0.25rem;
  left: 0.25rem;
  z-index: 1;
  align-items: center;
  gap: 0.25em;
  padding: 0.15em 0.5em;
  border-radius: 1em;
  background: var(--blue);
  color: #fff;
  font-size: 0.75em;
  pointer-events: none;
}
.bundle-badge svg {
  width: 1em;
  height: 1em;
}
.bundle-title-icon {
  display: inline-block;
  width: 1em;
  height: 1em;
  margin-right: 0.35em;
  vertical-align: -0.15em;
}
</style>