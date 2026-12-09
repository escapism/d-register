<script setup lang="ts">
import {
  ref,
  useTemplateRef,
  watch,
  onBeforeMount,
  computed,
  inject,
  reactive,
} from "vue";
import { liveQuery } from "dexie";
import { useObservable } from "@vueuse/rxjs";
import { db, type Term } from "@/db";
import { ulid } from "ulid";
import { gtmTrackEvent, gtmTrackError } from "@/utils/gtm.ts";
import ProductRegisterItem from "@/components/ProductRegisterItem.vue";
import ImportantNotice from "@/components/ImportantNotice.vue";
import TermFilterGroup from "@/components/TermFilterGroup.vue";
import CheckoutDialog from "@/components/CheckoutDialog.vue";
import AgeVerificationDialog from "@/components/AgeVerificationDialog.vue";
import { SETTING_SCHEMA } from "@/const/setting";
import { fetchTerms } from "@/composables/useTerms";
import {
  isBundle,
  getBundlePrice,
  getEffectiveStock,
  getEffectiveR18,
} from "@/utils/bundleHelper";

const openDialog = inject("globalDialog");
const popped = inject("globalPopup");
const verificationDialog = useTemplateRef("verificationDialog");

// DBから商品をリアルタイム取得
const products = useObservable(
  liveQuery(() => db.products.where("hidden").equals(0).sortBy("sortOrder")),
  [],
);
// セットの実効在庫・R18計算用に非表示含む全商品も取得
const allProducts = useObservable(liveQuery(() => db.products.toArray()), []);

// 表示用: 在庫とR18を実効値に置き換えた商品リスト
const displayProducts = computed(() => {
  const all = allProducts.value?.length ? allProducts.value : products.value;
  return (products.value || []).map((p) => {
    const eff = getEffectiveStock(p, all);
    return {
      ...p,
      stock: eff.stock,
      infiniteStock: eff.infinite ? 1 : 0,
      r18: getEffectiveR18(p, all) ? 1 : 0,
    } as typeof p;
  });
});
const allCategories = ref<Term[]>([]);
const allGenres = ref<Term[]>([]);
const activeCategoryId = ref<number | "all">("all"); // カテゴリー選択状態
const activeGenreId = ref<number | "all">("all"); // ジャンル選択状態
const order = ref<number[]>([]);

// 設定値
const settings = reactive<Record<string, any>>({});

// スキーマからデフォルト値を初期セット
SETTING_SCHEMA.forEach((s) => {
  settings[s.key] = s.default;
});

const existsProduct = ref<boolean>(true);
const hasOrder = ref<boolean>(false);

const isOpenCheckoutDialog = ref(false);
const orderSummary = ref<{ title: string; count: number }[]>([]);

const confirmed = ref(localStorage.getItem("confirmed"));

onBeforeMount(async () => {
  allCategories.value = await fetchTerms("category");
  allGenres.value = await fetchTerms("genre");

  // 設定取得
  const allOpts = await db.options.toArray();
  const optMap = Object.fromEntries(allOpts.map((o) => [o.key, o.value]));

  // DBの値があるものは上書き
  SETTING_SCHEMA.forEach((s) => {
    if (optMap[s.key] !== undefined) {
      settings[s.key] = optMap[s.key];
    }
  });
});

// 商品リストが読み込まれたら注文用配列を初期化
watch(
  products,
  async (newProducts) => {
    if (!newProducts) return;

    if (order.value.length === 0) {
      order.value = new Array(newProducts.length).fill(0);
    }
    existsProduct.value = !!newProducts.length;
    if (existsProduct.value && !confirmed.value) {
      localStorage.setItem("confirmed", "1");
      confirmed.value = "1";
    }
  },
  { deep: true, immediate: true },
);

// カテゴリー絞り込み
const filteredProducts = computed(() => {
  if (activeCategoryId.value === "all" && activeGenreId.value === "all") {
    return displayProducts.value;
  }
  return displayProducts.value.filter((p) => {
    const matchCat =
      activeCategoryId.value === "all" ||
      p.terms?.category?.includes(activeCategoryId.value as number);
    const matchGenre =
      activeGenreId.value === "all" ||
      p.terms?.genre?.includes(activeGenreId.value as number);
    return matchCat && matchGenre;
  });
});

const addOrder = (index: number) => {
  if (!displayProducts.value) return;
  const item = displayProducts.value[index];
  if (item.infiniteStock) {
    order.value[index]++;
  } else {
    order.value[index] = Math.min(order.value[index] + 1, item.stock);
  }
  gtmTrackEvent("add_order");
};

const total = ref(0);

const subOrder = (index) => {
  order.value[index] = Math.max(order.value[index] - 1, 0);
  gtmTrackEvent("sub_order");
};

const zeroOrder = (index) => {
  order.value[index] = 0;
  gtmTrackEvent("zero_order");
};

const handleClear = () => {
  gtmTrackEvent("clear_total");
  clearTotal();
};

const clearTotal = () => {
  if (!hasOrder.value) return;
  order.value = new Array(products.value.length).fill(0);
};

const getTotal = () => {
  return total.value.toLocaleString("ja-JP");
};

const columns = computed(() => {
  if (settings.numCols !== 3) return;
  return {
    "--columns": settings.numCols,
  };
});

watch(
  order,
  () => {
    hasOrder.value = order.value.filter((n) => n).length > 0;
    total.value = order.value.reduce(
      (acc, current, index) => acc + current * products.value[index].price,
      0,
    );
  },
  { deep: true },
);

const openCheckoutDialog = async () => {
  if (!hasOrder.value || isOpenCheckoutDialog.valie) return;

  // 注文があるものだけをサマリーに抽出
  orderSummary.value = displayProducts.value
    .map((p, i) => ({ title: p.title, count: order.value[i], r18: p.r18 }))
    .filter((item) => item.count > 0);

  // 年齢確認ロジック
  if (settings.showAgeVerification && orderSummary.value.some((i) => i.r18)) {
    const verified = await verificationDialog.value.show();
    if (verified === -1) {
      clearTotal();
      gtmTrackEvent("clear_r18");
      return;
    } else if (verified === 0) {
      gtmTrackEvent("cancel_r18");
      return;
    }
    gtmTrackEvent("valid_r18");
  }

  // 設定でダイアログを表示しない場合は即精算
  if (!settings.showCheckoutDialog) {
    executeCheckout();
    return;
  }

  isOpenCheckoutDialog.value = true;
};

const executeCheckout = async () => {
  try {
    // ULIDを生成
    const transactionId = ulid();

    await db.transaction("rw", [db.products, db.sales], async () => {
      for (let index = 0; index < order.value.length; index++) {
        const quantity = order.value[index];
        if (!quantity) continue;
        const listed = products.value[index];
        const item = await db.products.get(listed.id);
        if (!item) continue;

        if (isBundle(item)) {
          // --- セット販売 ---
          const all = await db.products.toArray();
          const byId = new Map(all.map((p) => [p.id, p]));
          const eff = getEffectiveStock(item, all);
          const sets = eff.infinite
            ? quantity
            : Math.min(quantity, eff.stock);
          if (!sets) continue;
          const setPrice = getBundlePrice(item);
          const stockMode =
            item.stockMode === "components" ? "components" : "self";
          const snapshot = item.bundleItems!.map((b) => ({
            productId: b.productId,
            productTitle: byId.get(b.productId)?.title || "",
            quantity: Math.max(1, Number(b.quantity) || 1),
            setPrice: Number(b.setPrice) || 0,
          }));

          // セット自体の行（集計対象外。別表と取消復元用）
          await db.sales.add({
            productId: item.id!,
            transactionId: transactionId,
            productTitle: item.title,
            quantity: sets,
            priceAtSale: setPrice,
            timestamp: new Date(),
            isBundleHeader: 1,
            bundleStockMode: stockMode,
            bundleInfiniteStock: item.infiniteStock ? 1 : 0,
            bundleSnapshot: snapshot,
          });

          if (stockMode === "self" && !item.infiniteStock) {
            await db.products.update(item.id!, {
              stock: Math.max(0, item.stock - sets),
            });
          }

          // 売上は構成品単位で計上する
          for (const snap of snapshot) {
            const comp = await db.products.get(snap.productId);
            if (!comp) continue;
            const compQty = snap.quantity * sets;
            const updates: Record<string, any> = {
              totalSalesAmount:
                (comp.totalSalesAmount || 0) + snap.setPrice * compQty,
            };
            if (stockMode === "components" && !comp.infiniteStock) {
              updates.stock = Math.max(0, comp.stock - compQty);
            }
            await db.products.update(comp.id!, updates);
            await db.sales.add({
              productId: comp.id!,
              transactionId: transactionId,
              productTitle: comp.title,
              quantity: compQty,
              priceAtSale: snap.setPrice,
              timestamp: new Date(),
              bundleProductId: item.id!,
            });
          }
        } else {
          // --- 通常販売 ---
          await db.products.update(item.id!, {
            stock: item.infiniteStock
              ? item.stock
              : Math.max(0, item.stock - quantity),
            totalSalesAmount:
              (item.totalSalesAmount || 0) + item.price * quantity,
          });
          await db.sales.add({
            productId: item.id!,
            transactionId: transactionId,
            productTitle: item.title,
            quantity: quantity,
            priceAtSale: item.price,
            timestamp: new Date(),
          });
        }
      }
    });

    order.value = new Array(products.value.length).fill(0);
    gtmTrackEvent("complete_checkout");
    popped("精算完了しました");
  } catch (error) {
    gtmTrackError("checkout");
    await openDialog("精算エラーが発生しました。");
  }
};
</script>

<template>
  <div class="container register-container">
    <ImportantNotice v-if="!confirmed" :first="true" />
    <div class="notice" v-else-if="!existsProduct">
      <p><router-link to="/admin">頒布物を登録</router-link>してください。</p>
    </div>
    <TermFilterGroup
      v-if="
        existsProduct &&
        settings.enableFiltering &&
        (allCategories.length || allGenres.length)
      "
      v-model:active-category="activeCategoryId"
      v-model:active-genre="activeGenreId"
      :categories="allCategories"
      :genres="allGenres"
      slug="register"
    />
    <ul class="product-list" :style="columns">
      <ProductRegisterItem
        v-for="item in filteredProducts"
        :key="item.id"
        :item="item"
        :order-count="order[displayProducts.indexOf(item)] || 0"
        :show-title="!!settings.showTitle"
        :show-stock="!!settings.showStock"
        :show-soldout-items="!!settings.showSoldoutItems"
        @add="addOrder(displayProducts.indexOf(item))"
        @sub="subOrder(displayProducts.indexOf(item))"
        @zero="zeroOrder(displayProducts.indexOf(item))"
      />
    </ul>
  </div>
  <div class="page-control checkout" v-if="existsProduct">
    <div class="total">{{ getTotal() }}円</div>
    <button
      class="checkout-btn"
      @click="openCheckoutDialog"
      :disabled="!hasOrder"
    >
      精算
    </button>
    <button
      class="clear-btn"
      @click="handleClear"
      aria-label="クリア"
      :disabled="!hasOrder"
    >
      <i-octicon-x-circle-fill-16 />
    </button>
  </div>
  <CheckoutDialog
    v-if="settings.showCheckoutDialog"
    v-model="isOpenCheckoutDialog"
    :order-summary="orderSummary"
    :total-price="total"
    :show-calculator="!!settings.showCalculator"
    @confirm="executeCheckout"
    @clear="handleClear"
    @cancel="gtmTrackEvent('cancel_checkout')"
  />
  <AgeVerificationDialog
    v-if="settings.showAgeVerification"
    ref="verificationDialog"
    :showCheckoutDialog="settings.showCheckoutDialog"
  />
</template>
