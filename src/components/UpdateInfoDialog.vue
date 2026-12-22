<script setup lang="ts">
import { ref, onMounted } from "vue";
import { db } from "@/db";
import { CHANGELOG, type ChangelogEntry } from "@/const/changelog";
import { gtmTrackEvent } from "@/utils/gtm.ts";

// アップデート情報を表示済みのバージョンを options に記録し、
// バージョンが上がったときだけ一度表示する
const LAST_SEEN_KEY = "lastSeenVersion";

const isOpen = ref(false);
const entries = ref<ChangelogEntry[]>([]);

// "1.10" > "1.9" のように数値で比較する
const compareVersion = (a: string, b: string) => {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
};

onMounted(async () => {
  const current = APP_VERSION;
  if (!current) return;
  try {
    const opt = await db.options.get(LAST_SEEN_KEY);
    const lastSeen = typeof opt?.value === "string" ? opt.value : null;
    if (lastSeen === current) return;
    // 前回表示したバージョンより新しい分を表示する。
    // 記録がない場合（初回起動・この機能より前のバージョンからの更新）は最新分だけ表示する
    const targets = lastSeen
      ? CHANGELOG.filter((e) => compareVersion(e.version, lastSeen) > 0)
      : CHANGELOG.slice(0, 1);
    if (!targets.length) return;
    entries.value = targets;
    isOpen.value = true;
    gtmTrackEvent("update_dialog_open");
  } catch {
    // 読めなくてもアプリの動作は妨げない
  }
});

const close = async () => {
  isOpen.value = false;
  try {
    await db.options.put({ key: LAST_SEEN_KEY, value: APP_VERSION });
  } catch {
    // 保存できなければ次回起動時にまた表示されるだけ
  }
};
</script>

<template>
  <Teleport to="body">
    <Transition name="fade">
      <div v-if="isOpen" class="dialog-overlay" @click.self="close">
        <div role="dialog" aria-modal="true" class="update-dialog">
          <div class="dialog-content">
            <h2>アップデート情報</h2>
            <section v-for="entry in entries" :key="entry.version">
              <h3>
                v{{ entry.version }}
                <span v-if="entry.date" class="update-date">{{
                  entry.date
                }}</span>
              </h3>
              <ul>
                <li v-for="item in entry.items" :key="item">{{ item }}</li>
              </ul>
            </section>
            <p class="note">
              詳しい使い方は
              <a
                href="https://github.com/escapism/d-register/wiki"
                target="_blank"
                rel="noopener"
                >オンラインマニュアル</a
              >
              をご覧ください。
            </p>
            <div class="button-area">
              <button type="button" class="btn btn-confirm" @click="close">
                閉じる
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.update-dialog {
  max-width: 560px;
}
.update-dialog h2 {
  margin-top: 0;
}
.update-date {
  margin-left: 0.5em;
  font-size: 0.75em;
  font-weight: normal;
  opacity: 0.75;
}
.update-dialog ul {
  margin: 0.5em 0 1em;
  padding-left: 1.25em;
}
.update-dialog li {
  margin: 0.25em 0;
}
.note {
  font-size: 0.875em;
  opacity: 0.85;
}
</style>
