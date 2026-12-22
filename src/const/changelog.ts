// アップデート情報。新しいバージョンを先頭に追加していく。
// version は package.json の version と一致させること。
// 前回表示したバージョンより新しい分が、起動時に一度だけモーダルで表示される。
export interface ChangelogEntry {
  version: string;
  date?: string;
  items: string[];
}

export const CHANGELOG: ChangelogEntry[] = [
  {
    version: "1.1",
    date: "2026-12-09",
    items: [
      "セット販売機能を追加しました。複数の頒布物をまとめて1つの頒布物として登録・販売できます",
    ],
  },
];
