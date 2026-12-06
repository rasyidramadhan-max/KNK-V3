import { useCallback, useEffect, useRef, useState } from 'react';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { ToastContainer } from './components/common/ToastContainer';
import { Header } from './components/layout/Header';
import { MobileBottomNav } from './components/layout/MobileNav';
import { Sidebar } from './components/layout/Sidebar';
import { AssetModal } from './components/modals/AssetModal';
import { BOMModal } from './components/modals/BOMModal';
import { BrandModal } from './components/modals/BrandModal';
import { CashflowModal } from './components/modals/CashflowModal';
import { ConfirmModal } from './components/modals/ConfirmModal';
import { IngredientModal } from './components/modals/IngredientModal';
import { PayPOModal } from './components/modals/PayPOModal';
import { PreOrderModal, type PreOrderFormPayload } from './components/modals/PreOrderModal';
import { ProductModal } from './components/modals/ProductModal';
import { PurchaseNotaModal } from './components/modals/PurchaseNotaModal';
import { ReceiptModal } from './components/modals/ReceiptModal';
import { AppsScriptView } from './components/views/AppsScriptView';
import { AssetsView } from './components/views/AssetsView';
import { CashflowView } from './components/views/CashflowView';
import { DashboardView } from './components/views/DashboardView';
import { IngredientsView } from './components/views/IngredientsView';
import { POSView } from './components/views/POSView';
import { PreOrderView } from './components/views/PreOrderView';
import { ProductionView } from './components/views/ProductionView';
import { ProductsView } from './components/views/ProductsView';
import { SettlementView } from './components/views/SettlementView';
import { getDefaultState } from './data/defaultState';
import { SEED_IMAGES } from './data/seedImages';
import type {
  AppState,
  Asset,
  BOMItem,
  BrandConfig,
  CashflowType,
  Ingredient,
  OrderLineItem,
  POStatus,
  PaymentMethod,
  PreOrder,
  Product,
  PurchaseItem,
  ReceiptData,
  TabId,
  ToastMessage,
  ViewMode,
} from './types/erp';
import {
  applyPOPayment,
  applyPOStatusChange,
  applyPurchaseNota,
  buildAssetsCSV,
  buildCashflowCSV,
  calculateBOMCost,
  calculatePOTotals,
  checkoutCart,
  executeProductionBatch,
  resolveShippingFee,
  rollbackProductionBatch,
  updateExistingPO,
} from './utils/erpLogic';
import { extractGasConfigFromSearch, isSheetPayloadEmpty } from './utils/cloudLink';
import { downloadCSV, getProductFallbackImage } from './utils/format';

const STORAGE_KEY = 'bakeflow_erp_v4_data';
const GAS_URL_KEY = 'bakeflow_erp_gas_url';
const GAS_AUTO_KEY = 'bakeflow_erp_gas_autosync';
const VIEW_MODE_KEY = 'bakeflow_erp_view_mode';
const ENV_GAS_URL = (import.meta.env.VITE_GAS_URL || '').trim();

function sanitizeImage(url: string | undefined, fallback: string): string {
  if (!url || url.trim() === '' || url.includes('placehold.co')) {
    return fallback;
  }
  return url;
}

function loadInitialState(): AppState {
  const def = getDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const products = (parsed.products || def.products).map((p) => {
      const seedMatch = def.products.find((d) => d.id === p.id);
      const fallback = seedMatch?.image || getProductFallbackImage(p.name, p.category);
      return {
        ...p,
        bom: p.bom || [],
        image: sanitizeImage(p.image, fallback),
      };
    });
    const rawBrandName = parsed.brand?.name;
    const rawBrandLogo = parsed.brand?.logo;
    const isOldDefaultLogo =
      !rawBrandLogo ||
      rawBrandLogo.includes('bakery_brand_logo_') ||
      rawBrandLogo.includes('placehold.co');
    const brand: BrandConfig = {
      name:
        !rawBrandName || rawBrandName === 'BakeFlow Artisan Bakery'
          ? def.brand.name
          : rawBrandName,
      subtitle: parsed.brand?.subtitle || def.brand.subtitle,
      address: parsed.brand?.address || def.brand.address,
      logo: isOldDefaultLogo ? SEED_IMAGES.brandLogo : sanitizeImage(rawBrandLogo, SEED_IMAGES.brandLogo),
    };
    const preorders = (parsed.preorders || []).map((po) => ({
      ...po,
      shippingFee: resolveShippingFee(po.subtotal, po.discount, po.total, po.shippingFee),
    }));
    const sales = (parsed.sales || []).map((s) => ({
      ...s,
      shippingFee: resolveShippingFee(s.subtotal, s.discount, s.total, s.shippingFee),
    }));
    return {
      brand,
      products,
      ingredients: parsed.ingredients || def.ingredients,
      purchases: parsed.purchases || [],
      productions: parsed.productions || [],
      preorders,
      sales,
      cashflow: parsed.cashflow || [],
      assets: parsed.assets || def.assets,
    };
  } catch {
    return def;
  }
}

function loadInitialViewMode(): ViewMode {
  try {
    const saved = localStorage.getItem(VIEW_MODE_KEY);
    if (saved === 'mobile' || saved === 'desktop') return saved;
  } catch {
    // ignore storage errors
  }
  return typeof window !== 'undefined' && window.innerWidth < 1024 ? 'mobile' : 'desktop';
}

export default function App() {
  const [state, setState] = useState<AppState>(loadInitialState);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [viewMode, setViewMode] = useState<ViewMode>(loadInitialViewMode);
  const [cart, setCart] = useState<OrderLineItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Google Apps Script settings (priority: ?gas= share link -> localStorage -> VITE_GAS_URL)
  const [initialGasMeta] = useState<{
    url: string;
    autoSync: boolean;
    fromShareLink: boolean;
  }>(() => {
    if (typeof window !== 'undefined') {
      const fromUrl = extractGasConfigFromSearch(window.location.search);
      if (fromUrl) {
        try {
          localStorage.setItem(GAS_URL_KEY, fromUrl.gasUrl);
          localStorage.setItem(GAS_AUTO_KEY, fromUrl.autoSync ? 'true' : 'false');
          const cleanUrl = new URL(window.location.href);
          cleanUrl.searchParams.delete('gas');
          cleanUrl.searchParams.delete('autosync');
          window.history.replaceState({}, '', cleanUrl.toString());
        } catch {
          // ignore storage/history errors
        }
        return { url: fromUrl.gasUrl, autoSync: fromUrl.autoSync, fromShareLink: true };
      }
    }
    const savedUrl = localStorage.getItem(GAS_URL_KEY) || '';
    const effectiveUrl = savedUrl || ENV_GAS_URL;
    const savedAuto = localStorage.getItem(GAS_AUTO_KEY);
    const effectiveAuto =
      savedAuto !== null ? savedAuto === 'true' : Boolean(effectiveUrl);
    if (effectiveUrl && !savedUrl) {
      try {
        localStorage.setItem(GAS_URL_KEY, effectiveUrl);
        if (savedAuto === null) {
          localStorage.setItem(GAS_AUTO_KEY, 'true');
        }
      } catch {
        // ignore storage errors
      }
    }
    return { url: effectiveUrl, autoSync: effectiveAuto, fromShareLink: false };
  });

  const [gasUrl, setGasUrl] = useState<string>(initialGasMeta.url);
  const [autoSync, setAutoSync] = useState<boolean>(initialGasMeta.autoSync);
  const [isSyncing, setIsSyncing] = useState(false);
  const didInitialPullRef = useRef(false);

  // Modals state
  const [isBrandModalOpen, setBrandModalOpen] = useState(false);
  const [isProductModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingBOMProduct, setEditingBOMProduct] = useState<Product | null>(null);
  const [isPOModalOpen, setPOModalOpen] = useState(false);
  const [editingPO, setEditingPO] = useState<PreOrder | null>(null);
  const [payingPO, setPayingPO] = useState<PreOrder | null>(null);
  const [preselectedProductionPoId, setPreselectedProductionPoId] = useState<string | null>(null);
  const [isIngredientModalOpen, setIngredientModalOpen] = useState(false);
  const [isPurchaseNotaOpen, setPurchaseNotaOpen] = useState(false);
  const [preselectIngId, setPreselectIngId] = useState<string | null>(null);
  const [isCashflowModalOpen, setCashflowModalOpen] = useState(false);
  const [isAssetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    onConfirm: () => void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  useEffect(() => {
    document.title = `${state.brand.name} — ERP Bakery & POS`;
  }, [state.brand.name]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  const syncWithGoogleSheets = useCallback(
    async (mode: 'push' | 'pull', silent = false, overrideState?: AppState) => {
      const targetUrl = localStorage.getItem(GAS_URL_KEY) || gasUrl;
      if (!targetUrl) {
        if (!silent) notify('Masukkan URL Google Apps Script terlebih dahulu.', 'error');
        return;
      }
      setIsSyncing(true);
      try {
        if (!silent) {
          notify(
            mode === 'push'
              ? 'Mengirim data ke Google Sheets...'
              : 'Mengambil data dari Google Sheets...',
            'info'
          );
        }
        if (mode === 'push') {
          await fetch(targetUrl, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify({ action: 'syncAll', payload: overrideState || state }),
          });
          if (!silent) notify('Data berhasil dikirim ke Google Sheets!', 'success');
        } else {
          const res = await fetch(targetUrl);
          const json = (await res.json()) as {
            status: string;
            data?: Partial<AppState>;
            message?: string;
          };
          if (json.status === 'success' && json.data) {
            if (isSheetPayloadEmpty(json.data)) {
              if (!silent) {
                notify(
                  'Google Sheets masih kosong. Klik Push ke Sheets dari perangkat utama terlebih dahulu.',
                  'info'
                );
              }
              return;
            }
            const def = getDefaultState();
            const incomingProducts = (json.data.products || []).map((p) => {
              const seedMatch = def.products.find((d) => d.id === p.id);
              const fallback = seedMatch?.image || getProductFallbackImage(p.name, p.category);
              return {
                ...p,
                bom: p.bom || [],
                image: sanitizeImage(p.image, fallback),
              };
            });
            setState((prev) => {
              const pulledBrandName = json.data?.brand?.name;
              const pulledBrandLogo = json.data?.brand?.logo;
              const isOldPulledBrand =
                !pulledBrandName || pulledBrandName === 'BakeFlow Artisan Bakery';
              const isOldPulledLogo =
                !pulledBrandLogo ||
                pulledBrandLogo.includes('bakery_brand_logo_') ||
                pulledBrandLogo.includes('placehold.co');
              const incomingBrand: BrandConfig =
                json.data?.brand && json.data.brand.name
                  ? {
                      name: isOldPulledBrand ? def.brand.name : pulledBrandName,
                      subtitle: json.data.brand.subtitle || prev.brand.subtitle,
                      address: json.data.brand.address || prev.brand.address,
                      logo: isOldPulledLogo
                        ? SEED_IMAGES.brandLogo
                        : sanitizeImage(pulledBrandLogo, prev.brand.logo || SEED_IMAGES.brandLogo),
                    }
                  : prev.brand;
              const incomingPreorders = (json.data?.preorders || []).map((po) => ({
                ...po,
                shippingFee: resolveShippingFee(po.subtotal, po.discount, po.total, po.shippingFee),
                stockDeducted: po.stockDeducted ?? (po.status === 'Selesai'),
              }));
              const incomingSales = (json.data?.sales || []).map((s) => ({
                ...s,
                shippingFee: resolveShippingFee(s.subtotal, s.discount, s.total, s.shippingFee),
              }));
              const merged: AppState = {
                ...prev,
                ...json.data,
                brand: incomingBrand,
                products: incomingProducts.length > 0 ? incomingProducts : prev.products,
                preorders: json.data?.preorders ? incomingPreorders : prev.preorders,
                sales: json.data?.sales ? incomingSales : prev.sales,
              };
              localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
              return merged;
            });
            if (!silent) notify('Data berhasil diambil dari Google Sheets!', 'success');
          } else {
            throw new Error(json.message || 'Gagal membaca data');
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Kesalahan jaringan';
        if (!silent) notify(`Sinkronisasi gagal: ${msg}`, 'error');
      } finally {
        setIsSyncing(false);
      }
    },
    [gasUrl, notify, state]
  );

  useEffect(() => {
    if (didInitialPullRef.current) return;
    didInitialPullRef.current = true;
    if (initialGasMeta.url) {
      if (initialGasMeta.fromShareLink) {
        notify('Perangkat terhubung ke Google Sheets! Mengambil data terbaru...', 'info');
      }
      void syncWithGoogleSheets('pull', !initialGasMeta.fromShareLink);
    }
  }, [initialGasMeta, notify, syncWithGoogleSheets]);

  const commitState = useCallback(
    (nextState: AppState, triggerAutoSync = true) => {
      setState(nextState);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
        if (
          triggerAutoSync &&
          localStorage.getItem(GAS_AUTO_KEY) === 'true' &&
          localStorage.getItem(GAS_URL_KEY)
        ) {
          void syncWithGoogleSheets('push', true, nextState);
        }
      } catch {
        notify('Gagal menyimpan data lokal (penyimpanan penuh).', 'error');
      }
    },
    [notify, syncWithGoogleSheets]
  );

  const handleChangeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem(VIEW_MODE_KEY, mode);
    notify(`Tampilan diubah ke Mode ${mode === 'mobile' ? 'Handphone' : 'Desktop'}.`, 'info');
  };

  // POS Handlers
  const handleAddToCart = (productId: string) => {
    const prod = state.products.find((p) => p.id === productId);
    if (!prod || prod.stock <= 0) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.id === productId);
      if (existing) {
        if (existing.qty >= prod.stock) {
          notify('Melebihi stok etalase!', 'error');
          return prev;
        }
        return prev.map((c) => (c.id === productId ? { ...c, qty: c.qty + 1 } : c));
      }
      return [...prev, { id: prod.id, name: prod.name, price: Number(prod.price), qty: 1 }];
    });
  };

  const handleUpdateCartQty = (productId: string, delta: number) => {
    const prod = state.products.find((p) => p.id === productId);
    setCart((prev) =>
      prev.flatMap((item) => {
        if (item.id !== productId) return [item];
        const nextQty = item.qty + delta;
        if (nextQty <= 0) return [];
        if (prod && nextQty > prod.stock) {
          notify('Stok etalase tidak mencukupi.', 'error');
          return [item];
        }
        return [{ ...item, qty: nextQty }];
      })
    );
  };

  const handleCheckoutPOS = (params: {
    customer: string;
    payment: PaymentMethod;
    discount: number;
    shippingFee: number;
    cashReceived: number;
  }): boolean => {
    const res = checkoutCart(state, {
      items: cart,
      customer: params.customer,
      payment: params.payment,
      discount: params.discount,
      shippingFee: params.shippingFee,
      cashReceived: params.cashReceived,
    });
    if (!res.ok) {
      notify(res.error, 'error');
      return false;
    }
    commitState(res.nextState, true);
    setCart([]);
    setReceipt({
      title: 'STRUK KASIR',
      id: res.sale.id,
      date: res.sale.date,
      customer: res.sale.customer,
      payment: res.sale.payment,
      items: res.sale.items,
      subtotal: res.sale.subtotal,
      discount: res.sale.discount,
      shippingFee: res.sale.shippingFee,
      total: res.sale.total,
      cashReceived: params.payment === 'Tunai' ? params.cashReceived : undefined,
      change:
        params.payment === 'Tunai' && params.cashReceived > 0
          ? Math.max(0, params.cashReceived - res.sale.total)
          : undefined,
    });
    notify(`Transaksi ${res.sale.id} berhasil!`, 'success');
    return true;
  };

  // Pre-Order Handlers
  const handleSavePO = (payload: PreOrderFormPayload) => {
    if (payload.poId) {
      const res = updateExistingPO(state, {
        poId: payload.poId,
        customer: payload.customer,
        phone: payload.phone,
        dueDate: payload.dueDate,
        note: payload.note,
        items: payload.items,
        discount: payload.discount,
        shippingFee: payload.shippingFee,
        paidAmount: payload.dp,
        paymentMethod: payload.dpMethod,
      });
      if (!res.ok) {
        notify(res.error, 'error');
        return;
      }
      commitState(res.nextState, true);
      setPOModalOpen(false);
      setEditingPO(null);
      notify(`Pre-Order ${payload.poId} berhasil diperbarui!`, 'success');
      return;
    }

    const totals = calculatePOTotals(
      payload.items,
      payload.discount,
      payload.dp,
      payload.shippingFee
    );
    const nowIso = new Date().toISOString();
    const poId = 'PO-' + Date.now().toString().slice(-6);

    const po: PreOrder = {
      id: poId,
      orderDate: nowIso,
      dueDate: payload.dueDate,
      customer: payload.customer,
      phone: payload.phone,
      status: 'Menunggu',
      subtotal: totals.subtotal,
      discount: totals.discount,
      shippingFee: totals.shippingFee,
      total: totals.total,
      paidAmount: totals.dp,
      note: payload.note,
      items: payload.items,
      payments:
        totals.dp > 0
          ? [
              {
                date: nowIso,
                amount: totals.dp,
                method: payload.dpMethod,
                type: totals.dp >= totals.total ? 'Lunas di Awal' : 'DP Awal',
              },
            ]
          : [],
    };

    const nextCashflow =
      totals.dp > 0
        ? [
            {
              id: 'CF-' + Date.now().toString().slice(-6),
              date: nowIso,
              type: 'masuk' as const,
              category: totals.dp >= totals.total ? 'Pelunasan Pre-Order' : 'DP Pre-Order',
              note: `${totals.dp >= totals.total ? 'Lunas' : 'DP'} Pre-Order #${poId} (${po.customer} - ${payload.dpMethod})`,
              amount: totals.dp,
            },
            ...state.cashflow,
          ]
        : state.cashflow;

    commitState(
      {
        ...state,
        preorders: [po, ...state.preorders],
        cashflow: nextCashflow,
      },
      true
    );
    setPOModalOpen(false);
    setEditingPO(null);
    notify(`Pre-Order ${poId} berhasil dibuat!`, 'success');
  };

  const handleUpdatePOStatus = (poId: string, status: POStatus) => {
    const res = applyPOStatusChange(state, poId, status);
    commitState(res.nextState, true);
    if (res.stockAction === 'deducted') {
      if (res.shortItems.length > 0) {
        notify(
          `${poId} Selesai & stok terpotong (catatan: stok kurang pada ${res.shortItems.join(', ')}; jalankan Produksi & BOM agar bahan baku terpotong).`,
          'info'
        );
      } else {
        notify(
          `${poId} Selesai! Stok produk terpotong (${res.deductedDetails.join(', ')}).`,
          'success'
        );
      }
    } else if (res.stockAction === 'restored') {
      notify(`Status ${poId} diubah ke ${status} & stok produk dikembalikan.`, 'info');
    } else {
      notify(`Status ${poId} diubah ke ${status}.`, 'info');
    }
  };

  const handleSubmitPOPayment = (poId: string, amount: number, method: PaymentMethod) => {
    const res = applyPOPayment(state, { poId, amount, method });
    if (!res.ok) {
      notify(res.error, 'error');
      return;
    }
    commitState(res.nextState, true);
    setPayingPO(null);
    notify(`Pembayaran untuk ${poId} tercatat!`, 'success');
  };

  // Production & BOM Handlers
  const handleExecuteProduction = (params: {
    productId: string;
    qty: number;
    poIds: string[];
    note: string;
    autoUpdatePOStatus: boolean;
  }): boolean => {
    const res = executeProductionBatch(state, params);
    if (!res.ok) {
      notify(res.error, 'error');
      return false;
    }
    commitState(res.nextState, true);
    notify(
      `Batch ${res.batch.id}: +${res.batch.qty} pcs ${res.batch.productName} selesai & bahan terpotong!`,
      'success'
    );
    return true;
  };

  const handleRollbackProduction = (batchId: string) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Batalkan Batch Produksi?',
      message: 'Stok bahan baku akan dikembalikan ke gudang dan stok produk akan dikurangi.',
      onConfirm: () => {
        const next = rollbackProductionBatch(state, batchId);
        commitState(next, true);
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        notify(`Batch ${batchId} berhasil dibatalkan (rollback).`, 'info');
      },
    });
  };

  const handleSaveBOM = (productId: string, bom: BOMItem[], updateCost: boolean) => {
    const nextProducts = state.products.map((p) => {
      if (p.id !== productId) return p;
      return {
        ...p,
        bom,
        cost: updateCost ? Math.round(calculateBOMCost(bom, state.ingredients)) : p.cost,
      };
    });
    commitState({ ...state, products: nextProducts }, true);
    setEditingBOMProduct(null);
    notify('Resep BOM berhasil disimpan!', 'success');
  };

  // Product Catalog Handlers
  const handleSaveProduct = (data: Omit<Product, 'id' | 'bom'>, editingId?: string) => {
    if (editingId) {
      const nextProducts = state.products.map((p) =>
        p.id === editingId ? { ...p, ...data } : p
      );
      commitState({ ...state, products: nextProducts }, true);
      notify('Produk diperbarui!', 'success');
    } else {
      const newProduct: Product = {
        id: 'PRD-' + Date.now().toString().slice(-4),
        ...data,
        bom: [],
      };
      commitState({ ...state, products: [newProduct, ...state.products] }, true);
      notify('Produk baru ditambahkan!', 'success');
    }
    setProductModalOpen(false);
    setEditingProduct(null);
  };

  const handleDeleteProduct = (product: Product) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Hapus Produk?',
      message: `Produk "${product.name}" akan dihapus dari katalog.`,
      onConfirm: () => {
        commitState(
          { ...state, products: state.products.filter((p) => p.id !== product.id) },
          true
        );
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        notify('Produk dihapus.', 'info');
      },
    });
  };

  // Ingredients & Purchase Nota Handlers
  const handleSaveIngredient = (data: Omit<Ingredient, 'id'>) => {
    const newIng: Ingredient = {
      id: 'BHN-' + Date.now().toString().slice(-4),
      ...data,
    };
    commitState({ ...state, ingredients: [newIng, ...state.ingredients] }, true);
    setIngredientModalOpen(false);
    notify('Bahan baku baru ditambahkan!', 'success');
  };

  const handleDeleteIngredient = (ing: Ingredient) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Hapus Bahan Baku?',
      message: `Bahan "${ing.name}" akan dihapus dari daftar gudang.`,
      onConfirm: () => {
        commitState(
          { ...state, ingredients: state.ingredients.filter((i) => i.id !== ing.id) },
          true
        );
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        notify('Bahan baku dihapus.', 'info');
      },
    });
  };

  const handleSavePurchaseNota = (payload: {
    notaNo: string;
    date: string;
    supplier: string;
    extraFee: number;
    items: PurchaseItem[];
    updatePrice: boolean;
    recordCashflow: boolean;
  }) => {
    const res = applyPurchaseNota(state, payload);
    if (!res.ok) {
      notify(res.error, 'error');
      return;
    }
    commitState(res.nextState, true);
    setPurchaseNotaOpen(false);
    notify(`Nota ${res.nota.id} tersimpan & stok bahan bertambah!`, 'success');
  };

  // Cashflow Handlers
  const handleSaveCashflow = (payload: {
    type: CashflowType;
    category: string;
    amount: number;
    note: string;
  }) => {
    const entry = {
      id: 'CF-' + Date.now().toString().slice(-6),
      date: new Date().toISOString(),
      ...payload,
    };
    commitState({ ...state, cashflow: [entry, ...state.cashflow] }, true);
    setCashflowModalOpen(false);
    notify('Mutasi kas berhasil dicatat!', 'success');
  };

  // Assets Handlers
  const handleSaveAsset = (
    data: Omit<Asset, 'id'>,
    editingId?: string,
    recordCashflow?: boolean
  ) => {
    if (editingId) {
      const nextAssets = state.assets.map((a) =>
        a.id === editingId ? { ...a, ...data } : a
      );
      commitState({ ...state, assets: nextAssets }, true);
      notify('Data aset diperbarui!', 'success');
    } else {
      const newId = 'AST-' + Date.now().toString().slice(-4);
      const nextAssets = [{ id: newId, ...data }, ...state.assets];
      const nextCashflow =
        recordCashflow && data.price * data.qty > 0
          ? [
              {
                id: 'CF-' + Date.now().toString().slice(-6),
                date: new Date().toISOString(),
                type: 'keluar' as const,
                category: 'Pembelian Aset',
                note: `Beli Aset #${newId} - ${data.name} (${data.qty} unit)`,
                amount: data.price * data.qty,
              },
              ...state.cashflow,
            ]
          : state.cashflow;
      commitState({ ...state, assets: nextAssets, cashflow: nextCashflow }, true);
      notify('Aset baru ditambahkan!', 'success');
    }
    setAssetModalOpen(false);
    setEditingAsset(null);
  };

  const handleDeleteAsset = (asset: Asset) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Hapus Aset?',
      message: `Data aset "${asset.name}" akan dihapus dari daftar inventaris.`,
      onConfirm: () => {
        commitState(
          { ...state, assets: state.assets.filter((a) => a.id !== asset.id) },
          true
        );
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        notify('Aset dihapus.', 'info');
      },
    });
  };

  const unpaidPOCount = state.preorders.filter(
    (p) => p.status !== 'Dibatalkan' && Number(p.total) - Number(p.paidAmount) > 0
  ).length;

  const isMobileMode = viewMode === 'mobile';

  return (
    <div className={`min-h-screen ${isMobileMode ? 'bg-stone-800' : 'bg-stone-100'}`}>
      <ToastContainer toasts={toasts} />

      <div
        id="app-shell"
        className={`min-h-screen flex flex-col ${
          isMobileMode
            ? 'max-w-[430px] mx-auto bg-stone-100 shadow-2xl relative'
            : ''
        }`}
      >
        <Sidebar
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          brand={state.brand}
          unpaidCount={unpaidPOCount}
          hasGasUrl={Boolean(gasUrl)}
          isSyncing={isSyncing}
          onOpenBrandModal={() => setBrandModalOpen(true)}
          onSyncNow={(mode) => void syncWithGoogleSheets(mode)}
          isMobileMode={isMobileMode}
        />

        <div
          className={`flex-1 flex flex-col min-w-0 ${
            isMobileMode ? 'pb-20' : 'lg:pl-64 pb-24 lg:pb-8'
          }`}
        >
          <Header
            activeTab={activeTab}
            brand={state.brand}
            viewMode={viewMode}
            hasGasUrl={Boolean(gasUrl)}
            isSyncing={isSyncing}
            onPullSync={() => void syncWithGoogleSheets('pull')}
            onChangeViewMode={handleChangeViewMode}
            onOpenBrandModal={() => setBrandModalOpen(true)}
            onOpenPOModal={() => {
              setEditingPO(null);
              setPOModalOpen(true);
            }}
          />

          <main className="flex-1 p-3 sm:p-6 space-y-3.5 sm:space-y-5 max-w-7xl w-full mx-auto">
            {activeTab === 'dashboard' && (
              <DashboardView
                state={state}
                isMobileMode={isMobileMode}
                onNavigate={setActiveTab}
                onOpenBrandModal={() => setBrandModalOpen(true)}
              />
            )}

            {activeTab === 'pos' && (
              <POSView
                products={state.products}
                sales={state.sales}
                cart={cart}
                isMobileMode={isMobileMode}
                onAddToCart={handleAddToCart}
                onUpdateCartQty={handleUpdateCartQty}
                onClearCart={() => setCart([])}
                onPrintSale={(s) =>
                  setReceipt({
                    title: 'FAKTUR PENJUALAN',
                    id: s.id,
                    date: s.date,
                    customer: s.customer,
                    payment: s.payment,
                    items: s.items,
                    subtotal: s.subtotal,
                    discount: s.discount,
                    shippingFee: resolveShippingFee(s.subtotal, s.discount, s.total, s.shippingFee),
                    total: s.total,
                  })
                }
                onCheckout={handleCheckoutPOS}
              />
            )}

            {activeTab === 'preorder' && (
              <PreOrderView
                preorders={state.preorders}
                productions={state.productions}
                isMobileMode={isMobileMode}
                onOpenNewPO={() => {
                  setEditingPO(null);
                  setPOModalOpen(true);
                }}
                onEditPO={(po) => {
                  setEditingPO(po);
                  setPOModalOpen(true);
                }}
                onUpdateStatus={handleUpdatePOStatus}
                onProducePO={(poId) => {
                  setPreselectedProductionPoId(poId);
                  setActiveTab('production');
                }}
                onPrintPO={(po) =>
                  setReceipt({
                    title: 'FAKTUR PRE-ORDER',
                    id: po.id,
                    date: po.orderDate,
                    customer: po.customer,
                    customerPhone: po.phone,
                    dueDate: po.dueDate,
                    note: po.note,
                    payment: po.paidAmount >= po.total ? 'LUNAS' : 'DP / CICILAN',
                    items: po.items,
                    subtotal: po.subtotal,
                    discount: po.discount,
                    shippingFee: resolveShippingFee(
                      po.subtotal,
                      po.discount,
                      po.total,
                      po.shippingFee
                    ),
                    total: po.total,
                    paidAmount: po.paidAmount,
                  })
                }
                onOpenPayPO={(po) => setPayingPO(po)}
              />
            )}

            {activeTab === 'settlement' && (
              <SettlementView
                preorders={state.preorders}
                isMobileMode={isMobileMode}
                onOpenPayPO={(po) => setPayingPO(po)}
                onPrintPO={(po) =>
                  setReceipt({
                    title: 'FAKTUR PRE-ORDER',
                    id: po.id,
                    date: po.orderDate,
                    customer: po.customer,
                    customerPhone: po.phone,
                    dueDate: po.dueDate,
                    note: po.note,
                    payment: po.paidAmount >= po.total ? 'LUNAS' : 'DP / CICILAN',
                    items: po.items,
                    subtotal: po.subtotal,
                    discount: po.discount,
                    shippingFee: resolveShippingFee(
                      po.subtotal,
                      po.discount,
                      po.total,
                      po.shippingFee
                    ),
                    total: po.total,
                    paidAmount: po.paidAmount,
                  })
                }
              />
            )}

            {activeTab === 'production' && (
              <ProductionView
                products={state.products}
                ingredients={state.ingredients}
                preorders={state.preorders}
                productions={state.productions}
                preselectedPoId={preselectedProductionPoId}
                onClearPreselectedPo={() => setPreselectedProductionPoId(null)}
                isMobileMode={isMobileMode}
                onExecuteProduction={handleExecuteProduction}
                onRollbackProduction={handleRollbackProduction}
                onMarkPOReady={(poId) => handleUpdatePOStatus(poId, 'Siap Diambil')}
                onOpenBOMModal={(prod) => setEditingBOMProduct(prod)}
                onNotify={notify}
              />
            )}

            {activeTab === 'products' && (
              <ProductsView
                products={state.products}
                isMobileMode={isMobileMode}
                onOpenProductModal={(prod) => {
                  setEditingProduct(prod || null);
                  setProductModalOpen(true);
                }}
                onOpenBOMModal={(prod) => setEditingBOMProduct(prod)}
                onDeleteProduct={handleDeleteProduct}
              />
            )}

            {activeTab === 'ingredients' && (
              <IngredientsView
                ingredients={state.ingredients}
                purchases={state.purchases}
                isMobileMode={isMobileMode}
                onOpenNewIngredient={() => setIngredientModalOpen(true)}
                onOpenPurchaseNota={(ingId) => {
                  setPreselectIngId(ingId || null);
                  setPurchaseNotaOpen(true);
                }}
                onDeleteIngredient={handleDeleteIngredient}
              />
            )}

            {activeTab === 'cashflow' && (
              <CashflowView
                cashflow={state.cashflow}
                isMobileMode={isMobileMode}
                onOpenNewCashflow={() => setCashflowModalOpen(true)}
                onExportCSV={() => {
                  const filename = `arus-kas-bakery-${new Date().toISOString().slice(0, 10)}.csv`;
                  downloadCSV(buildCashflowCSV(state.cashflow), filename);
                  notify(`File ${filename} berhasil diunduh.`, 'success');
                }}
              />
            )}

            {activeTab === 'assets' && (
              <AssetsView
                assets={state.assets}
                isMobileMode={isMobileMode}
                onOpenAssetModal={(asset) => {
                  setEditingAsset(asset || null);
                  setAssetModalOpen(true);
                }}
                onDeleteAsset={handleDeleteAsset}
                onExportCSV={() => {
                  const filename = `daftar-aset-bakery-${new Date().toISOString().slice(0, 10)}.csv`;
                  downloadCSV(buildAssetsCSV(state.assets), filename);
                  notify(`File ${filename} berhasil diunduh.`, 'success');
                }}
              />
            )}

            {activeTab === 'appscript' && (
              <AppsScriptView
                gasUrl={gasUrl}
                autoSync={autoSync}
                isSyncing={isSyncing}
                isMobileMode={isMobileMode}
                onSaveConfig={(url, nextAuto) => {
                  setGasUrl(url);
                  setAutoSync(nextAuto);
                  localStorage.setItem(GAS_URL_KEY, url);
                  localStorage.setItem(GAS_AUTO_KEY, nextAuto ? 'true' : 'false');
                  notify('Pengaturan Google Apps Script disimpan!', 'success');
                }}
                onSync={(mode) => void syncWithGoogleSheets(mode)}
                onResetDemo={() =>
                  setConfirmDialog({
                    isOpen: true,
                    title: 'Reset Data Demo?',
                    message:
                      'Seluruh data lokal akan dikembalikan ke data contoh awal bakery.',
                    onConfirm: () => {
                      const def = getDefaultState();
                      commitState(def, false);
                      setCart([]);
                      setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
                      notify('Data demo berhasil direset.', 'info');
                    },
                  })
                }
                onNotify={notify}
              />
            )}
          </main>
        </div>

        <MobileBottomNav
          activeTab={activeTab}
          unpaidCount={unpaidPOCount}
          hasGasUrl={Boolean(gasUrl)}
          onSelectTab={setActiveTab}
          onOpenBrandModal={() => setBrandModalOpen(true)}
          isMobileMode={isMobileMode}
        />
      </div>

      {/* Modals */}
      <BrandModal
        isOpen={isBrandModalOpen}
        brand={state.brand}
        onClose={() => setBrandModalOpen(false)}
        onSave={(brand) => {
          commitState({ ...state, brand }, true);
          setBrandModalOpen(false);
          notify('Logo & nama toko berhasil diperbarui!', 'success');
        }}
      />

      <ProductModal
        isOpen={isProductModalOpen}
        editingProduct={editingProduct}
        onClose={() => {
          setProductModalOpen(false);
          setEditingProduct(null);
        }}
        onSave={handleSaveProduct}
      />

      <BOMModal
        product={editingBOMProduct}
        ingredients={state.ingredients}
        onClose={() => setEditingBOMProduct(null)}
        onSave={handleSaveBOM}
        onNotify={notify}
      />

      <PreOrderModal
        isOpen={isPOModalOpen}
        editingPO={editingPO}
        products={state.products}
        isMobileMode={isMobileMode}
        onClose={() => {
          setPOModalOpen(false);
          setEditingPO(null);
        }}
        onSave={handleSavePO}
        onNotify={notify}
      />

      <PayPOModal
        po={payingPO}
        onClose={() => setPayingPO(null)}
        onSubmit={handleSubmitPOPayment}
      />

      <IngredientModal
        isOpen={isIngredientModalOpen}
        onClose={() => setIngredientModalOpen(false)}
        onSave={handleSaveIngredient}
      />

      <PurchaseNotaModal
        isOpen={isPurchaseNotaOpen}
        preselectIngredientId={preselectIngId}
        ingredients={state.ingredients}
        onClose={() => setPurchaseNotaOpen(false)}
        onSave={handleSavePurchaseNota}
        onNotify={notify}
      />

      <CashflowModal
        isOpen={isCashflowModalOpen}
        onClose={() => setCashflowModalOpen(false)}
        onSave={handleSaveCashflow}
      />

      <AssetModal
        isOpen={isAssetModalOpen}
        editingAsset={editingAsset}
        onClose={() => {
          setAssetModalOpen(false);
          setEditingAsset(null);
        }}
        onSave={handleSaveAsset}
      />

      <ReceiptModal
        receipt={receipt}
        brand={state.brand}
        onClose={() => setReceipt(null)}
        onNotify={notify}
      />

      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        onCancel={() => setConfirmDialog((prev) => ({ ...prev, isOpen: false }))}
        onConfirm={confirmDialog.onConfirm}
      />

      <OfflineIndicator />
    </div>
  );
}
