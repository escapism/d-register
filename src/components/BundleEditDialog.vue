<script setup lang="ts">
import { computed, watch } from "vue";
import { selectAllText } from "@/utils/productHelper";
import { gtmTrackEvent } from "@/utils/gtm.ts";
import {
  getBundlePrice,
  getEffectiveStock,
  generateBundleImage,
} from "@/utils/bundleHelper";

const props = defineProps<{
  modelValue: boolean;
  item: any; // EditableProduct
  allProducts: any[];
}>();

const emit = defineEmits<{
  (e: "update:modelValue", value: boolean): void;
}>();

const isBundle = computed(() => props.item.bundleItems !== undefined);

// 他のセットの構成品になっている頒布物はセット化できない（入れ子防止）
const usedInBundles = computed(() =>
  props.item.id === undefined
    ? []
    : (props.allProducts || []).filter(
        (p) =>
          p.id !== props.item.id &&
          p.bundleItems?.some((b: any) => b.productId === props.item.id),
      ),
);
const canBundle = computed(
  () => isBundle.value || usedInBundles.value.length === 0,
);

const bundleTotal = computed(() => getBundlePrice(props.item));

// 構成品候補: 保存済み・自分以外・セット以外（入れ子禁止）
const bundleCandidates = computed(() =>
  (props.allProducts || []).filter(
    (p) =>
      p.id !== undefined &&
      p.id !== props.item.id &&
      !(p.bundleItems && p.bundleItems.length),
  ),
);

const getBundleItem = (productId: number) =>
  props.item.bundleItems?.find((b: any) => b.productId === productId);

const enableBundle = () => {
  if (props.item.bundleItems === undefined) {
    props.item.bundleItems = [];
    if (!props.item.stockMode) props.item.stockMode = "self";
  }
};

const toggleBundleItem = (candidate: any, checked: boolean) => {
  if (!canBundle.value) return;
  enableBundle();
  const idx = props.item.bundleItems.findIndex(
    (b: any) => b.productId === candidate.id,
  );
  if (checked && idx === -1) {
    props.item.bundleItems.push({
      productId: candidate.id,
      quantity: 1,
      setPrice: Number(candidate.price) || 0,
    });
  } else if (!checked && idx !== -1) {
    props.item.bundleItems.splice(idx, 1);
  }
  gtmTrackEvent("toggle_bundle_item");
};

// サムネイルのタップで選択/解除（未設定なら自動でセット化）
const onThumbTap = (candidate: any) => {
  toggleBundleItem(candidate, !getBundleItem(candidate.id));
};

const disableBundle = () => {
  props.item.bundleItems = undefined;
  props.item.stockMode = undefined;
  // 自動生成したコラージュ画像が残ると解除したことが見た目で分からないので消す
  // （手動で設定した画像はそのまま残す）
  if (!props.item.imageManual) {
    props.item.image = null;
  }
  gtmTrackEvent("toggle_bundle");
};

const bundleEffectiveStock = computed(() =>
  getEffectiveStock(props.item, props.allProducts || []),
);

const regenerateBundleImage = async () => {
  if (!props.item.bundleItems?.length) return;
  const components = props.item.bundleItems
    .map((b: any) => props.allProducts?.find((p) => p.id === b.productId))
    .filter(Boolean)
    .map((p: any) => ({ title: p.title, image: p.image }));
  if (!components.length) return;
  const image = await generateBundleImage(components);
  if (image) {
    props.item.image = image;
    props.item.imageManual = 0;
  }
};

// 構成品の選択が変わったら、手動画像でない限りコラージュを再生成
watch(
  () =>
    Array.isArray(props.item.bundleItems)
      ? props.item.bundleItems.map((b: any) => b.productId).join(",")
      : "",
  (val, oldVal) => {
    if (val && val !== oldVal && !props.item.imageManual) {
      regenerateBundleImage();
    }
  },
);

const close = () => emit("update:modelValue", false);
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div
        v-show="modelValue"
        class="dialog-overlay"
        @click.self="close"
      >
        <div role="dialog" class="confirm-dialog bundle-dialog">
          <div class="dialog-content">
            <h2>セット設定</h2>
            <p class="bundle-dialog-title">
              {{ item.title || "名称未設定" }}
            </p>

            <p class="note">
              構成品はサムネイルをタップして選んでください。選択するとこの頒布物はセットになります。
            </p>
            <p class="note bundle-blocked-note" v-if="!isBundle && usedInBundles.length">
              この頒布物は「{{
                usedInBundles
                  .map((p: any) => p.title || "名称未設定")
                  .join("、")
              }}」の構成品のため、セット化できません。先にそちらのセットから構成品を外してください。
            </p>

            <ul class="bundle-thumbs" v-if="bundleCandidates.length">
              <li v-for="candidate in bundleCandidates" :key="candidate.id">
                <button
                  type="button"
                  class="bundle-thumb"
                  :class="{ 'is-selected': !!getBundleItem(candidate.id) }"
                  :disabled="!canBundle"
                  @click="onThumbTap(candidate)"
                >
                  <img
                    v-if="candidate.image"
                    :src="candidate.image"
                    alt=""
                  />
                  <span v-else class="bundle-thumb-alt">{{
                    candidate.title || "名称未設定"
                  }}</span>
                  <span v-if="candidate.image" class="bundle-thumb-title">{{
                    candidate.title || "名称未設定"
                  }}</span>
                  <span class="bundle-thumb-check" v-if="getBundleItem(candidate.id)">
                    <i-octicon-check-16 />
                  </span>
                </button>
              </li>
            </ul>
            <p v-else class="note">
              構成品にできる頒布物がありません（保存済みの頒布物が対象です）
            </p>

            <template v-if="isBundle && item.bundleItems.length">
              <ul class="bundle-selected-list">
                <li v-for="b in item.bundleItems" :key="b.productId">
                  <span class="bundle-selected-title">{{
                    bundleCandidates.find((c) => c.id === b.productId)
                      ?.title || "名称未設定"
                  }}</span>
                  <span class="input-with-unit">
                    <input
                      type="number"
                      min="1"
                      inputmode="decimal"
                      v-model.number="b.quantity"
                      class="bundle-item-number"
                      @focus="selectAllText"
                    />
                    <span>個</span>
                  </span>
                  <span class="input-with-unit">
                    <input
                      type="number"
                      min="0"
                      inputmode="decimal"
                      v-model.number="b.setPrice"
                      @focus="selectAllText"
                    />
                    <span>円/個</span>
                  </span>
                </li>
              </ul>

              <div class="bundle-stock-mode">
                <span>在庫管理:</span>
                <label class="checkbox-label">
                  <input type="radio" value="self" v-model="item.stockMode" />
                  セット独立
                </label>
                <label class="checkbox-label">
                  <input
                    type="radio"
                    value="components"
                    v-model="item.stockMode"
                  />
                  構成品依存
                </label>
                <span v-if="item.stockMode === 'components'" class="note">
                  実効在庫:
                  {{
                    bundleEffectiveStock.infinite
                      ? "無制限"
                      : bundleEffectiveStock.stock
                  }}
                </span>
              </div>

              <div class="bundle-image-row">
                <span
                  >セット価格:
                  {{ bundleTotal.toLocaleString("ja-JP") }}円</span
                >
                <button
                  type="button"
                  class="btn btn-file"
                  @click="regenerateBundleImage"
                >
                  画像を自動生成
                </button>
                <span v-if="!item.imageManual" class="note"
                  >画像は構成品から自動生成されます</span
                >
              </div>
            </template>
            <p v-else-if="isBundle" class="note">
              構成品を1つ以上選択してください（未選択だと通常の頒布物として保存されます）
            </p>

            <div class="button-area">
              <button
                v-if="isBundle"
                @click="disableBundle"
                class="btn btn-cancel"
              >
                セットを解除
              </button>
              <button @click="close" class="btn btn-confirm">閉じる</button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.bundle-dialog {
  max-width: 720px;
}
.bundle-dialog-title {
  font-weight: 700;
}
.bundle-thumbs {
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(88px, 1fr));
  gap: 1px;
  margin: 1em 0;
  padding: 0;
}
.bundle-thumbs li {
  min-width: 0;
}
.bundle-thumb {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 1 / 1;
  overflow: hidden;
  box-shadow: 0 0 0 1px var(--border-color);
  cursor: pointer;
}
.bundle-thumb:disabled {
  opacity: 0.45;
}
.bundle-blocked-note {
  color: #ff6b6b;
}
.bundle-thumb img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  object-position: 50% 0;
}
.bundle-thumb-alt {
  display: grid;
  position: absolute;
  inset: 0;
  align-items: center;
  justify-content: center;
  padding: 0.5em;
  font-size: 0.75em;
  text-align: center;
}
.bundle-thumb.is-selected {
  box-shadow: 0 0 0 3px var(--blue);
}
.bundle-thumb-check {
  display: flex;
  position: absolute;
  right: 0.25rem;
  bottom: 0.25rem;
  z-index: 1;
  align-items: center;
  justify-content: center;
  width: 1.5em;
  height: 1.5em;
  border-radius: 50%;
  background: var(--green);
  color: #fff;
}
.bundle-thumb-title {
  position: absolute;
  top: 0;
  left: 0;
  z-index: 1;
  width: 100%;
  overflow: hidden;
  padding: 0.5em 1em;
  background: rgba(0, 0, 0, 0.65);
  color: #fff;
  font-size: 0.75em;
  text-align: left;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.bundle-selected-list {
  list-style: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  margin: 1rem 0;
  padding: 0;
  border-top: 1px solid var(--border-color);
}
.bundle-selected-list li {
  display: grid;
  grid-column: span 3;
  grid-template-columns: subgrid;
  align-items: center;
  gap: 0.75rem;
  padding: .25rem 0;
  font-size: .875rem;
  white-space: nowrap;
  border-bottom: 1px solid var(--border-color);
}
.bundle-selected-title {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
}
.bundle-selected-list input[type="number"] {
  width: 4em;
}
.bundle-selected-list input.bundle-item-number {
  width: 3em;
}
/* 単位列は共通定義だと 1em 固定で「円/個」がはみ出すので、内容幅に合わせる */
.bundle-selected-list .input-with-unit {
  grid-template-columns: 1fr auto;
}
.bundle-stock-mode {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin: 1rem 0;
  font-size: .875rem;
}
.bundle-image-row {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-wrap: wrap;
  margin: 1rem 0;
  font-size: .875rem;
}
.bundle-image-row .btn-file {
  width: fit-content;
}
</style>
