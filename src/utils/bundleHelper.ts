import { type Product } from "@/db";
import { getImage } from "@/utils/imageHelper";
import { MAX_IMAGE_SIZE } from "@/const/number";

/** セットかどうか */
export function isBundle(product: Product | any): boolean {
  return !!product?.bundleItems?.length;
}

/** セット価格 = Σ セット内単価 × 個数 */
export function getBundlePrice(product: Product | any): number {
  if (!isBundle(product)) return Number(product?.price) || 0;
  return product.bundleItems.reduce(
    (acc: number, item: any) =>
      acc + (Number(item.setPrice) || 0) * (Number(item.quantity) || 0),
    0,
  );
}

/**
 * 実効在庫。構成品依存モードでは保存値ではなく都度計算する。
 * 無制限の構成品は計算から除外し、有限の構成品が無ければ無制限になる。
 * 構成品が見つからない（削除された等）場合は 0 として扱う。
 */
export function getEffectiveStock(
  product: Product,
  allProducts: Product[],
): { stock: number; infinite: boolean } {
  if (!isBundle(product) || product.stockMode !== "components") {
    return { stock: product.stock, infinite: !!product.infiniteStock };
  }
  let min: number | null = null;
  for (const item of product.bundleItems!) {
    const comp = allProducts.find((p) => p.id === item.productId);
    if (!comp) return { stock: 0, infinite: false };
    if (comp.infiniteStock) continue;
    const qty = Math.max(1, Number(item.quantity) || 1);
    const canMake = Math.floor((Number(comp.stock) || 0) / qty);
    min = min === null ? canMake : Math.min(min, canMake);
  }
  if (min === null) return { stock: 0, infinite: true };
  return { stock: min, infinite: false };
}

export interface BundleReferenceIssue {
  bundleTitle: string;
  removedCount: number;
}

/**
 * 構成品の参照整合性を検証し、不正な参照（存在しない・入れ子・自分自身）を除去する。
 * インポート時など外部データを取り込むときに使う。除去が発生したセットの一覧を返す。
 * 構成品が全て除去されたセットは通常の頒布物に戻す。
 */
export function pruneInvalidBundleItems(
  products: Product[],
): BundleReferenceIssue[] {
  const byId = new Map<number, Product>();
  products.forEach((p) => {
    if (p.id !== undefined) byId.set(p.id, p);
  });
  const issues: BundleReferenceIssue[] = [];
  products.forEach((p) => {
    if (!p.bundleItems?.length) return;
    const kept = p.bundleItems.filter((b) => {
      const comp = byId.get(b.productId);
      return !!comp && comp.id !== p.id && !comp.bundleItems?.length;
    });
    if (kept.length !== p.bundleItems.length) {
      issues.push({
        bundleTitle: p.title || "名称未設定",
        removedCount: p.bundleItems.length - kept.length,
      });
      if (kept.length) {
        p.bundleItems = kept;
      } else {
        p.bundleItems = undefined;
        p.stockMode = undefined;
      }
    }
  });
  return issues;
}

/** 実効R18。構成品のどれかがR18ならセットもR18 */
export function getEffectiveR18(
  product: Product,
  allProducts: Product[],
): boolean {
  if (product.r18) return true;
  if (!isBundle(product)) return false;
  return product.bundleItems!.some((item) => {
    const comp = allProducts.find((p) => p.id === item.productId);
    return !!comp?.r18;
  });
}

/**
 * 構成品の画像からコラージュ画像（正方形）を生成する。使うのは最初の4つまで。
 * 画像のない構成品はタイトルのタイルで埋める。
 */
export async function generateBundleImage(
  components: { title: string; image?: Blob | string }[],
): Promise<string> {
  const size = MAX_IMAGE_SIZE;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = "#e8e4dc";
  ctx.fillRect(0, 0, size, size);

  // コラージュに使うのは最初の4つまで
  const targets = components.slice(0, 4);

  const loadImg = async (comp: { image?: Blob | string }) => {
    const src = typeof comp.image === "string" && comp.image ? comp.image : "";
    return src ? await getImage(src) : null;
  };

  // 指定した矩形にcoverで描画（クリップは呼び出し側で設定）
  const drawCover = (
    img: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
  ) => {
    const scale = Math.max(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  };

  const drawTitle = (title: string, cx: number, cy: number, w: number) => {
    ctx.fillStyle = "#555";
    ctx.font = `${Math.max(12, Math.floor(w / 8))}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((title || "").slice(0, 12), cx, cy, w - 16);
  };

  if (targets.length === 3) {
    // 3つ: 継ぎ目が ｜→／＼ と分かれる形で三等分
    // 分岐点を高さ1/3の中央に置くと、3つの領域がちょうど同じ面積になる
    const F: [number, number] = [size / 2, size / 3];
    const polys: [number, number][][] = [
      [
        [0, 0],
        [size / 2, 0],
        F,
        [0, size],
      ],
      [
        [size / 2, 0],
        [size, 0],
        [size, size],
        F,
      ],
      [F, [0, size], [size, size]],
    ];
    for (let i = 0; i < 3; i++) {
      const pts = polys[i];
      const xs = pts.map((p) => p[0]);
      const ys = pts.map((p) => p[1]);
      const bx = Math.min(...xs);
      const by = Math.min(...ys);
      const bw = Math.max(...xs) - bx;
      const bh = Math.max(...ys) - by;
      const img = await loadImg(targets[i]);
      ctx.save();
      ctx.beginPath();
      pts.forEach(([px, py], j) =>
        j === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py),
      );
      ctx.closePath();
      ctx.clip();
      if (img) {
        drawCover(img, bx, by, bw, bh);
      } else {
        ctx.fillStyle = "#d8d2c4";
        ctx.fillRect(bx, by, bw, bh);
        const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
        const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
        drawTitle(targets[i].title, cx, cy, bw);
      }
      ctx.restore();
    }
    // 継ぎ目
    ctx.strokeStyle = "#e8e4dc";
    ctx.lineWidth = 6;
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(size / 2, 0);
    ctx.lineTo(F[0], F[1]);
    ctx.lineTo(0, size);
    ctx.moveTo(F[0], F[1]);
    ctx.lineTo(size, size);
    ctx.stroke();
  } else {
    // 配置（[x, y, w, h] をキャンバス比で指定）
    // 1つ: 全面 / 2つ: 左右2分割 / 4つ: 2x2
    const rects: [number, number, number, number][] =
      targets.length <= 1
        ? [[0, 0, 1, 1]]
        : targets.length === 2
          ? [
              [0, 0, 0.5, 1],
              [0.5, 0, 0.5, 1],
            ]
          : [
              [0, 0, 0.5, 0.5],
              [0.5, 0, 0.5, 0.5],
              [0, 0.5, 0.5, 0.5],
              [0.5, 0.5, 0.5, 0.5],
            ];

    for (let i = 0; i < targets.length; i++) {
      const comp = targets[i];
      const [rx, ry, rw, rh] = rects[i];
      const x = rx * size;
      const y = ry * size;
      const tileW = rw * size;
      const tileH = rh * size;
      const img = await loadImg(comp);
      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(x, y, tileW, tileH);
        ctx.clip();
        drawCover(img, x, y, tileW, tileH);
        ctx.restore();
      } else {
        ctx.fillStyle = "#d8d2c4";
        ctx.fillRect(x + 2, y + 2, tileW - 4, tileH - 4);
        drawTitle(comp.title, x + tileW / 2, y + tileH / 2, tileW);
      }
    }
  }

  const supportsWebp =
    canvas.toDataURL("image/webp").indexOf("data:image/webp") === 0;
  return canvas.toDataURL(supportsWebp ? "image/webp" : "image/jpeg", 0.75);
}
