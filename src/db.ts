import Dexie, { type Table } from 'dexie';
import {type TaxonomyName } from "@/const/taxonomy"

export interface BundleItem {
  productId: number;
  quantity: number;
  setPrice: number;
}

export type BundleStockMode = "self" | "components";

export interface Product {
  id?: number;
  title: string;
  price: number;
  stock: number;
  infiniteStock: 0 | 1;
  pubdate: string;
  cost: number | null;
  totalSalesAmount: number;
  image?: Blob | string;
  sortOrder: number;
  hidden: 0 | 1;
  r18: 0 | 1;
  terms: Record<string, number[]>;
  // セット（バンドル）用。bundleItems が非空の商品がセット
  bundleItems?: BundleItem[];
  stockMode?: BundleStockMode;
  imageManual?: 0 | 1;
}

export interface Term {
  id?: number;
  name: string;
  taxonomy: TaxonomyName;
  sortOrder: number;
}

export interface AppOption {
  key: string;
  value: any;
}

export interface BundleSnapshotItem {
  productId: number;
  productTitle: string;
  quantity: number;
  setPrice: number;
}

export interface Sale {
  id?: number;
  transactionId: string;
  productId: number;
  timestamp: Date;
  productTitle: string;
  quantity: number;
  priceAtSale: number;
  // セット販売用。isBundleHeader=1 の行はセット自体を表す集計対象外の行
  // （売上総額は構成品行でのみ数える）。取消時の在庫復元に使うスナップショットを持つ
  isBundleHeader?: 0 | 1;
  // 構成品行が、どのセットの構成品として売れたか
  bundleProductId?: number;
  bundleStockMode?: BundleStockMode;
  bundleInfiniteStock?: 0 | 1;
  bundleSnapshot?: BundleSnapshotItem[];
}

export class MyDatabase extends Dexie {
  products!: Table<Product>;
  terms!: Table<Term>;
  options!: Table<AppOption>;
  sales!: Table<Sale>;

  constructor() {
    super('DRegi');
    this.version(1).stores({
      products: '++id, title, sortOrder, hidden, *terms.category, *terms.genre',
      terms: '++id, taxonomy, sortOrder',
      options: 'key',
      sales: '++id, productId, transactionId, timestamp'
    });
  }
}

export const db = new MyDatabase();