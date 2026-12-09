import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { PWAUpdateToast } from './components/common/PWAUpdateToast';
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
import { StockAdjustModal } from './components/modals/StockAdjustModal';
import { AccountsView } from './components/views/AccountsView';
import { AnalyticsView } from './components/views/AnalyticsView';
import { AppsScriptView } from './components/views/AppsScriptView';
import { AssetsView } from './components/views/AssetsView';
import { CashflowView } from './components/views/CashflowView';
import { CustomersView } from './components/views/CustomersView';
import { DashboardView } from './components/views/DashboardView';
import { DataBackupView } from './components/views/DataBackupView';
import { IngredientsView } from './components/views/IngredientsView';
import { LoginView } from './components/views/LoginView';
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
  AuthSession,
  BOMItem,
  BrandConfig,
  CashflowType,
  CloudSyncStatus,
  CustomerRecord,
  Ingredient,
  IngredientMovement,
  OrderLineItem,
  POStatus,
  PaymentMethod,
  PreOrder,
  Product,
  PurchaseItem,
  ReceiptData,
  ReceiptTemplateConfig,
  StoredUserAccount,
  TabId,
  ToastMessage,
  UserAccountPublic,
  UserRole,
  ViewMode,
} from './types/erp';
import {
  authenticateLocalAccount,
  canAccessTab,
  changeOwnLocalPassword,
  createLocalUserAccount,
  deleteLocalUserAccount,
  generateSessionToken,
  sanitizeStoredAccounts,
  setupFirstLocalAdmin,
  toPublicUser,
  updateLocalUserAccount,
} from './utils/authLogic';
import {
  changeCloudPassword,
  createCloudUser,
  deleteCloudUser,
  extractGasUrlFromSearch,
  fetchCloudAuthStatus,
  isValidGasUrl,
  loginCloudAccount,
  logoutCloudSession,
  pullFromGoogleSheets,
  pushToGoogleSheets,
  setupCloudAdmin,
  updateCloudUser,
} from './utils/cloudSync';
import {
  computeActualMarginReport,
  simulatePurchaseNotaMarginImpact,
  syncProductsCostFromBOM,
} from './utils/analyticsLogic';
import {
  resolveCustomerPhone,
  sanitizeCustomerRecord,
  syncCustomersFromTransactions,
  upsertCustomerRecord,
} from './utils/crmLogic';
import {
  applyManualIngredientAdjustment,
  applyManualProductStockAdjustment,
  applyPOPayment,
  applyPOStatusChange,
  applyPurchaseNota,
  assignPOProductionGroup,
  buildAssetsCSV,
  buildBackupFilename,
  buildCashflowCSV,
  buildPOReceiptData,
  calculateBOMCost,
  calculatePOTotals,
  checkoutCart,
  createBackupBundle,
  executeProductionBatch,
  normalizeProductionGroup,
  parseBackupPayload,
  resolveShippingFee,
  rollbackProductionBatch,
  safeParseArray,
  safeText,
  sanitizeIngredientMovementRecord,
  sanitizeOrderItems,
  sanitizePreOrderRecord,
  sanitizeProductionBatchRecord,
  updateCartItemPrice,
  updateExistingPO,
} from './utils/erpLogic';
import { downloadCSV, getIngredientFallbackImage, getProductFallbackImage } from './utils/format';

const STORAGE_KEY = 'bakeflow_erp_v4_data';
const ACCOUNTS_STORAGE_KEY = 'bakeflow_erp_accounts_v1';
const GAS_URL_KEY = 'bakeflow_gas_url';
const GAS_AUTOSYNC_KEY = 'bakeflow_gas_autosync';
const VIEW_MODE_KEY = 'bakeflow_erp_view_mode';
const SIDEBAR_COLLAPSED_KEY = 'bakeflow_erp_sidebar_collapsed';
const RECEIPT_FORMAT_KEY = 'bakeflow_print_format';
const RECEIPT_TEMPLATE_KEY = 'bakeflow_receipt_template';

function loadLocalAccounts(): StoredUserAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    return sanitizeStoredAccounts(JSON.parse(raw));
  } catch {
    return [];
  }
}

function saveLocalAccounts(accounts: StoredUserAccount[]): void {
  try {
    localStorage.setItem(ACCOUNTS_STORAGE_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota errors
  }
}

function loadInitialGasUrl(): string {
  try {
    if (typeof window !== 'undefined') {
      const fromQuery = extractGasUrlFromSearch(window.location.search);
      if (fromQuery) {
        localStorage.setItem(GAS_URL_KEY, fromQuery);
        return fromQuery;
      }
    }
    const saved = localStorage.getItem(GAS_URL_KEY);
    if (isValidGasUrl(saved)) return saved.trim();
  } catch {
    // ignore storage access issues
  }
  const envUrl = import.meta.env.VITE_GAS_URL;
  return isValidGasUrl(envUrl) ? envUrl.trim() : '';
}

function loadInitialAutoSync(): boolean {
  try {
    return localStorage.getItem(GAS_AUTOSYNC_KEY) !== 'false';
  } catch {
    return true;
  }
}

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
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return def;

    const rawProducts = Array.isArray(parsed.products) ? parsed.products : def.products;
    const products: Product[] = rawProducts
      .filter((p): p is Product => Boolean(p && typeof p === 'object' && !Array.isArray(p)))
      .map((p) => {
        const name = safeText(p.name, 'Produk') || 'Produk';
        const category = safeText(p.category, 'Roti') || 'Roti';
        const id = safeText(p.id, `PRD-${Math.random().toString(36).slice(2, 6)}`);
        const seedMatch = def.products.find((d) => d.id === id);
        const fallback = seedMatch?.image || getProductFallbackImage(name, category);
        return {
          id,
          name,
          category,
          cost: Number(p.cost) || 0,
          price: Number(p.price) || 0,
          stock: Number(p.stock) || 0,
          bom: safeParseArray<BOMItem>(p.bom).filter(
            (b): b is BOMItem => Boolean(b && typeof b === 'object')
          ),
          image: sanitizeImage(typeof p.image === 'string' ? p.image : '', fallback),
        };
      });

    const rawBrand = parsed.brand && typeof parsed.brand === 'object' ? parsed.brand : undefined;
    const rawBrandName = safeText(rawBrand?.name, '');
    const rawBrandLogo = safeText(rawBrand?.logo, '');
    const isOldDefaultLogo =
      !rawBrandLogo ||
      rawBrandLogo.includes('bakery_brand_logo_') ||
      rawBrandLogo.includes('placehold.co');
    const brand: BrandConfig = {
      name:
        !rawBrandName || rawBrandName === 'BakeFlow Artisan Bakery'
          ? def.brand.name
          : rawBrandName,
      subtitle: safeText(rawBrand?.subtitle, '') || def.brand.subtitle,
      address: safeText(rawBrand?.address, '') || def.brand.address,
      logo: isOldDefaultLogo
        ? SEED_IMAGES.brandLogo
        : sanitizeImage(rawBrandLogo, SEED_IMAGES.brandLogo),
    };

    const ingredients: Ingredient[] = (
      Array.isArray(parsed.ingredients) ? parsed.ingredients : def.ingredients
    )
      .filter((i): i is Ingredient => Boolean(i && typeof i === 'object' && !Array.isArray(i)))
      .map((i) => {
        const id = safeText(i.id, '');
        const name = safeText(i.name, 'Bahan') || 'Bahan';
        const unit = safeText(i.unit, 'gr') || 'gr';
        const seedMatch = def.ingredients.find((d) => d.id === id);
        const fallback = seedMatch?.image || getIngredientFallbackImage(name, unit);
        return {
          id,
          image: sanitizeImage(typeof i.image === 'string' ? i.image : '', fallback),
          name,
          unit,
          stock: Number(i.stock) || 0,
          minStock: Number(i.minStock) || 0,
          costPerUnit: Number(i.costPerUnit) || 0,
        };
      });

    const purchases = (Array.isArray(parsed.purchases) ? parsed.purchases : [])
      .filter((n) => Boolean(n && typeof n === 'object' && !Array.isArray(n)))
      .map((n) => ({
        id: safeText(n.id, ''),
        date: safeText(n.date, ''),
        supplier: safeText(n.supplier, ''),
        extraFee: Number(n.extraFee) || 0,
        total: Number(n.total) || 0,
        items: safeParseArray<PurchaseItem>(n.items).filter(
          (it): it is PurchaseItem => Boolean(it && typeof it === 'object')
        ),
      }));

    const productions = (Array.isArray(parsed.productions) ? parsed.productions : [])
      .map((b) => sanitizeProductionBatchRecord(b))
      .filter((b): b is NonNullable<ReturnType<typeof sanitizeProductionBatchRecord>> => b !== null);

    const preorders = (Array.isArray(parsed.preorders) ? parsed.preorders : [])
      .map((po) => sanitizePreOrderRecord(po))
      .filter((po): po is PreOrder => po !== null);

    const sales = (Array.isArray(parsed.sales) ? parsed.sales : [])
      .filter((s) => Boolean(s && typeof s === 'object' && !Array.isArray(s)))
      .map((s) => {
        const subtotal = Number(s.subtotal) || 0;
        const discount = Number(s.discount) || 0;
        const total = Number(s.total) || 0;
        return {
          id: safeText(s.id, ''),
          date: safeText(s.date, ''),
          customer: safeText(s.customer, 'Pelanggan Umum') || 'Pelanggan Umum',
          customerPhone: safeText(s.customerPhone, ''),
          payment: safeText(s.payment, 'QRIS') || 'QRIS',
          subtotal,
          discount,
          shippingFee: resolveShippingFee(subtotal, discount, total, s.shippingFee),
          total,
          items: sanitizeOrderItems(s.items),
        };
      });

    const cashflow = (Array.isArray(parsed.cashflow) ? parsed.cashflow : [])
      .filter((c) => Boolean(c && typeof c === 'object' && !Array.isArray(c)))
      .map((c) => ({
        id: safeText(c.id, ''),
        date: safeText(c.date, ''),
        type: c.type === 'keluar' ? ('keluar' as const) : ('masuk' as const),
        category: safeText(c.category, 'Lainnya') || 'Lainnya',
        note: safeText(c.note, ''),
        amount: Number(c.amount) || 0,
      }));

    const assets: Asset[] = (Array.isArray(parsed.assets) ? parsed.assets : def.assets)
      .filter((a): a is Asset => Boolean(a && typeof a === 'object' && !Array.isArray(a)))
      .map((a) => ({
        id: safeText(a.id, ''),
        name: safeText(a.name, 'Aset') || 'Aset',
        category: safeText(a.category, 'Lainnya') || 'Lainnya',
        qty: Number(a.qty) || 0,
        price: Number(a.price) || 0,
        purchaseDate: safeText(a.purchaseDate, ''),
        condition: safeText(a.condition, 'Baik') || 'Baik',
        location: safeText(a.location, ''),
      }));

    const ingredientMovements: IngredientMovement[] = (
      Array.isArray(parsed.ingredientMovements) ? parsed.ingredientMovements : []
    )
      .map((m) => sanitizeIngredientMovementRecord(m))
      .filter((m): m is IngredientMovement => m !== null);

    const customers: CustomerRecord[] = Array.isArray(parsed.customers)
      ? parsed.customers
          .map((c, idx) => sanitizeCustomerRecord(c, idx))
          .filter((c): c is CustomerRecord => c !== null)
      : syncCustomersFromTransactions([], sales, preorders);

    return {
      brand,
      products,
      ingredients,
      ingredientMovements,
      purchases,
      productions,
      preorders,
      sales,
      customers,
      cashflow,
      assets,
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

function loadInitialSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

export default function App() {
  const [state, setState] = useState<AppState>(loadInitialState);
  const [activeTab, setActiveTab] = useState<TabId>('dashboard');
  const [viewMode, setViewMode] = useState<ViewMode>(loadInitialViewMode);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState<boolean>(loadInitialSidebarCollapsed);
  const [cart, setCart] = useState<OrderLineItem[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Authentication state (session stays in memory only; never persist tokens in storage)
  const [localAccounts, setLocalAccounts] = useState<StoredUserAccount[]>(loadLocalAccounts);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [cloudAuthSupported, setCloudAuthSupported] = useState<boolean>(false);
  const [cloudHasAccounts, setCloudHasAccounts] = useState<boolean>(false);
  const [cloudUsers, setCloudUsers] = useState<UserAccountPublic[]>([]);
  const [cloudBrandName, setCloudBrandName] = useState<string | null>(null);
  const [isCheckingCloudAuth, setIsCheckingCloudAuth] = useState<boolean>(() =>
    isValidGasUrl(loadInitialGasUrl())
  );
  const [authError, setAuthError] = useState<string | null>(null);

  // Google Sheets (Apps Script) cloud sync state
  const [gasUrl, setGasUrl] = useState<string>(loadInitialGasUrl);
  const [autoSync, setAutoSync] = useState<boolean>(loadInitialAutoSync);
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const stateRef = useRef<AppState>(state);
  const gasUrlRef = useRef<string>(gasUrl);
  const autoSyncRef = useRef<boolean>(autoSync);
  const syncTimerRef = useRef<number | null>(null);
  const pushSeqRef = useRef(0);
  const hasCheckedBootAuthRef = useRef(false);

  stateRef.current = state;
  gasUrlRef.current = gasUrl;
  autoSyncRef.current = autoSync;

  // Modals state
  const [isBrandModalOpen, setBrandModalOpen] = useState(false);
  const [isProductModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editingBOMProduct, setEditingBOMProduct] = useState<Product | null>(null);
  const [isPOModalOpen, setPOModalOpen] = useState(false);
  const [editingPO, setEditingPO] = useState<PreOrder | null>(null);
  const [payingPO, setPayingPO] = useState<PreOrder | null>(null);
  const [preselectedProductionPoIds, setPreselectedProductionPoIds] = useState<string[]>([]);
  const [isIngredientModalOpen, setIngredientModalOpen] = useState(false);
  const [editingIngredient, setEditingIngredient] = useState<Ingredient | null>(null);
  const [isPurchaseNotaOpen, setPurchaseNotaOpen] = useState(false);
  const [preselectIngId, setPreselectIngId] = useState<string | null>(null);
  const [isStockAdjustModalOpen, setStockAdjustModalOpen] = useState(false);
  const [adjustingIngredient, setAdjustingIngredient] = useState<Ingredient | null>(null);
  const [adjustingInitialType, setAdjustingInitialType] = useState<'masuk' | 'keluar'>('masuk');
  const [isCashflowModalOpen, setCashflowModalOpen] = useState(false);
  const [isAssetModalOpen, setAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [receipts, setReceipts] = useState<ReceiptData[]>([]);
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

  const notify = useCallback(
    (message: string, type: ToastMessage['type'] = 'info', durationMs = 3000) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, message, type }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    []
  );

  useEffect(() => {
    document.title = `${state.brand.name} — ERP Bakery & POS`;
  }, [state.brand.name]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [activeTab]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current !== null) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const runPushToCloud = useCallback(
    async (
      overrideUrl?: string,
      stateOverride?: AppState,
      options?: { silentSuccess?: boolean }
    ) => {
      const targetUrl = (overrideUrl ?? gasUrlRef.current).trim();
      if (!isValidGasUrl(targetUrl)) {
        if (!options?.silentSuccess) {
          notify('URL Apps Script belum diisi atau tidak valid.', 'error');
        }
        return false;
      }

      const seq = ++pushSeqRef.current;
      setSyncStatus('syncing');
      setLastSyncError(null);

      const res = await pushToGoogleSheets(targetUrl, stateOverride ?? stateRef.current);
      if (seq !== pushSeqRef.current) {
        return res.ok;
      }

      if (!res.ok) {
        setSyncStatus('error');
        setLastSyncError(res.error);
        notify(`Gagal kirim ke Google Sheets: ${res.error}`, 'error');
        return false;
      }

      setSyncStatus('synced');
      setLastSyncAt(new Date().toISOString());
      setLastSyncError(null);
      if (!options?.silentSuccess) {
        notify(res.message, 'success');
      }
      return true;
    },
    [notify]
  );

  const commitState = useCallback(
    (nextState: AppState, syncToCloud = false) => {
      stateRef.current = nextState;
      setState(nextState);
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
      } catch {
        notify('Gagal menyimpan data lokal (penyimpanan penuh).', 'error');
      }

      if (syncToCloud && autoSyncRef.current && isValidGasUrl(gasUrlRef.current)) {
        if (syncTimerRef.current !== null) {
          window.clearTimeout(syncTimerRef.current);
        }
        setSyncStatus('syncing');
        syncTimerRef.current = window.setTimeout(() => {
          syncTimerRef.current = null;
          void runPushToCloud(gasUrlRef.current, stateRef.current, { silentSuccess: true });
        }, 450);
      }
    },
    [notify, runPushToCloud]
  );

  const handlePullFromCloud = useCallback(
    async (overrideUrl?: string, options?: { silentSuccess?: boolean }) => {
      const targetUrl = (overrideUrl ?? gasUrlRef.current).trim();
      if (!isValidGasUrl(targetUrl)) {
        if (!options?.silentSuccess) {
          notify('URL Apps Script belum diisi atau tidak valid.', 'error');
        }
        return false;
      }

      setSyncStatus('syncing');
      setLastSyncError(null);

      const res = await pullFromGoogleSheets(targetUrl, stateRef.current, getDefaultState());
      if (!res.ok) {
        setSyncStatus('error');
        setLastSyncError(res.error);
        if (!options?.silentSuccess) {
          notify(`Gagal tarik Google Sheets: ${res.error}`, 'error');
        }
        return false;
      }

      setSyncStatus('synced');
      setLastSyncAt(new Date().toISOString());
      setLastSyncError(null);

      if (res.isSheetEmpty) {
        if (!options?.silentSuccess) {
          notify(
            'Google Sheets terhubung (masih kosong). Klik "Simpan & Kirim ke GSheet" untuk mengisi data awal.',
            'info'
          );
        }
        return true;
      }

      commitState(res.state, false);
      if (!options?.silentSuccess) {
        notify('Data berhasil ditarik dari Google Sheets!', 'success');
      }
      return true;
    },
    [commitState, notify]
  );

  const checkCloudAuth = useCallback(
    async (
      targetUrl: string
    ): Promise<{ ok: boolean; authSupported: boolean; hasAccounts: boolean }> => {
      if (!isValidGasUrl(targetUrl)) {
        setCloudAuthSupported(false);
        setCloudHasAccounts(false);
        setCloudUsers([]);
        setCloudBrandName(null);
        setIsCheckingCloudAuth(false);
        return { ok: false, authSupported: false, hasAccounts: false };
      }

      setIsCheckingCloudAuth(true);
      try {
        const res = await fetchCloudAuthStatus(targetUrl);
        if (!res.ok) {
          setCloudAuthSupported(false);
          setCloudHasAccounts(false);
          setCloudUsers([]);
          return { ok: false, authSupported: false, hasAccounts: false };
        }
        setCloudAuthSupported(res.authSupported);
        setCloudHasAccounts(res.hasAccounts);
        setCloudUsers(res.users);
        setCloudBrandName(res.brandName || null);
        return {
          ok: true,
          authSupported: res.authSupported,
          hasAccounts: res.hasAccounts,
        };
      } finally {
        setIsCheckingCloudAuth(false);
      }
    },
    []
  );

  // Check cloud auth status on initial app mount if configured (no business data pulled before sign-in)
  useEffect(() => {
    if (hasCheckedBootAuthRef.current) return;
    hasCheckedBootAuthRef.current = true;
    if (isValidGasUrl(gasUrl) && typeof navigator !== 'undefined' && navigator.onLine !== false) {
      void checkCloudAuth(gasUrl);
    } else {
      setIsCheckingCloudAuth(false);
    }
  }, [checkCloudAuth, gasUrl]);

  const handleSaveGasUrl = useCallback(
    (url: string) => {
      const clean = url.trim();
      if (!isValidGasUrl(clean)) {
        notify('URL Apps Script tidak valid (harus diawali https://).', 'error');
        return;
      }
      gasUrlRef.current = clean;
      setGasUrl(clean);
      try {
        localStorage.setItem(GAS_URL_KEY, clean);
      } catch {
        // ignore storage errors
      }
      void checkCloudAuth(clean);
      void handlePullFromCloud(clean);
    },
    [checkCloudAuth, handlePullFromCloud, notify]
  );

  const handleClearGasUrl = useCallback(() => {
    if (syncTimerRef.current !== null) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    gasUrlRef.current = '';
    setGasUrl('');
    setSyncStatus('idle');
    setLastSyncError(null);
    setCloudAuthSupported(false);
    setCloudHasAccounts(false);
    setCloudUsers([]);
    setCloudBrandName(null);
    try {
      localStorage.removeItem(GAS_URL_KEY);
    } catch {
      // ignore storage errors
    }
    if (session?.source === 'cloud') {
      setSession(null);
      setCart([]);
      setAuthError(null);
      notify('Koneksi Google Sheets diputuskan. Silakan masuk dengan akun lokal.', 'info');
      return;
    }
    notify('Koneksi Google Sheets diputuskan. Mode penyimpanan lokal aktif.', 'info');
  }, [notify, session]);

  const handleToggleAutoSync = useCallback(
    (enabled: boolean) => {
      autoSyncRef.current = enabled;
      setAutoSync(enabled);
      try {
        localStorage.setItem(GAS_AUTOSYNC_KEY, String(enabled));
      } catch {
        // ignore storage errors
      }
      notify(
        enabled
          ? 'Sinkronisasi otomatis ke Google Sheets diaktifkan.'
          : 'Sinkronisasi otomatis dimatikan (gunakan tombol Kirim/Tarik manual).',
        'info'
      );
    },
    [notify]
  );

  const handleExportBackup = useCallback(() => {
    let receiptTemplate: Partial<ReceiptTemplateConfig> | undefined;
    let printFormat: string | null = null;
    try {
      const rawTpl = localStorage.getItem(RECEIPT_TEMPLATE_KEY);
      if (rawTpl) {
        receiptTemplate = JSON.parse(rawTpl) as Partial<ReceiptTemplateConfig>;
      }
      printFormat = localStorage.getItem(RECEIPT_FORMAT_KEY);
    } catch {
      // ignore optional receipt template read errors
    }

    const bundle = createBackupBundle({
      state,
      receiptTemplate,
      printFormat,
    });
    const filename = buildBackupFilename();
    const jsonText = JSON.stringify(bundle, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    notify(`File cadangan ${filename} berhasil diunduh.`, 'success');
  }, [notify, state]);

  const handleImportBackupFile = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const res = parseBackupPayload(text, getDefaultState());
        if (!res.ok) {
          notify(res.error, 'error');
          return;
        }
        setConfirmDialog({
          isOpen: true,
          title: 'Pulihkan Data dari File Backup?',
          message: `File berisi ${res.counts.products} produk, ${res.counts.preorders} Pre-Order, ${res.counts.sales} transaksi kasir, ${res.counts.customers} pelanggan, dan ${res.counts.cashflow} mutasi kas. Data saat ini akan diganti dengan isi file ini.`,
          onConfirm: () => {
            commitState(res.state, true);
            try {
              if (res.receiptTemplate) {
                localStorage.setItem(
                  RECEIPT_TEMPLATE_KEY,
                  JSON.stringify(res.receiptTemplate)
                );
              }
              if (res.printFormat) {
                localStorage.setItem(RECEIPT_FORMAT_KEY, res.printFormat);
              }
            } catch {
              // ignore storage errors
            }
            setCart([]);
            setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
            notify('Data berhasil dipulihkan dari file backup!', 'success');
          },
        });
      };
      reader.onerror = () => {
        notify('Gagal membaca file backup.', 'error');
      };
      reader.readAsText(file);
    },
    [commitState, notify]
  );

  const handleChangeViewMode = (mode: ViewMode) => {
    setViewMode(mode);
    localStorage.setItem(VIEW_MODE_KEY, mode);
    notify(`Tampilan diubah ke Mode ${mode === 'mobile' ? 'Handphone' : 'Desktop'}.`, 'info');
  };

  const handleToggleSidebar = useCallback(() => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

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

  const handleUpdateCartPrice = (productId: string, nextPrice: number) => {
    setCart((prev) => updateCartItemPrice(prev, productId, nextPrice));
  };

  const handleCheckoutPOS = (params: {
    customer: string;
    customerPhone?: string;
    payment: PaymentMethod;
    discount: number;
    shippingFee: number;
    cashReceived: number;
  }): boolean => {
    const resolvedPhone = resolveCustomerPhone(
      state.customers,
      params.customerPhone,
      params.customer
    );
    const res = checkoutCart(state, {
      items: cart,
      customer: params.customer,
      customerPhone: resolvedPhone,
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
    setReceipts([
      {
        title: 'STRUK KASIR',
        id: res.sale.id,
        date: res.sale.date,
        customer: res.sale.customer,
        customerPhone: res.sale.customerPhone || resolvedPhone,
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
      },
    ]);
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
        productionGroup: payload.productionGroup,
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
      const crmRes = upsertCustomerRecord(res.nextState.customers, {
        name: payload.customer,
        phone: payload.phone,
      });
      commitState({ ...res.nextState, customers: crmRes.customers }, true);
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
    const cleanGroup = normalizeProductionGroup(payload.productionGroup);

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
      ...(cleanGroup ? { productionGroup: cleanGroup } : {}),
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

    const crmRes = upsertCustomerRecord(state.customers, {
      name: po.customer,
      phone: po.phone,
      nowIso,
    });

    commitState(
      {
        ...state,
        preorders: [po, ...state.preorders],
        customers: crmRes.customers,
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

  const handleAssignPOGroup = (poIds: string[], groupName: string) => {
    if (poIds.length === 0) return;
    const cleanGroup = normalizeProductionGroup(groupName);
    const nextPreorders = assignPOProductionGroup(state.preorders, poIds, cleanGroup);
    commitState({ ...state, preorders: nextPreorders }, true);
    if (cleanGroup) {
      notify(`${poIds.length} PO dikelompokkan ke kloter "${cleanGroup}".`, 'success');
    } else {
      notify(`Kloter produksi dilepas dari ${poIds.length} PO.`, 'info');
    }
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
  const handleSaveIngredient = (data: Omit<Ingredient, 'id'>, editingId?: string) => {
    if (editingId) {
      const nextIngredients = state.ingredients.map((ing) =>
        ing.id === editingId ? { ...ing, ...data } : ing
      );
      commitState({ ...state, ingredients: nextIngredients }, true);
      notify('Data bahan baku diperbarui!', 'success');
    } else {
      const newIng: Ingredient = {
        id: 'BHN-' + Date.now().toString().slice(-4),
        ...data,
      };
      commitState({ ...state, ingredients: [newIng, ...state.ingredients] }, true);
      notify('Bahan baku baru ditambahkan!', 'success');
    }
    setIngredientModalOpen(false);
    setEditingIngredient(null);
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
    const marginImpact = simulatePurchaseNotaMarginImpact({
      products: state.products,
      ingredients: state.ingredients,
      notaItems: payload.items,
      updatePrice: payload.updatePrice,
    });
    const res = applyPurchaseNota(state, payload);
    if (!res.ok) {
      notify(res.error, 'error');
      return;
    }
    commitState(res.nextState, true);
    setPurchaseNotaOpen(false);
    notify(`Nota ${res.nota.id} tersimpan & stok bahan bertambah!`, 'success');
    if (marginImpact.impactedProducts.length > 0) {
      const sampleNames = marginImpact.impactedProducts
        .slice(0, 2)
        .map((p) => `${p.name} (${p.statusLabel} ${p.newMarginPct}%)`)
        .join(', ');
      const extraCount =
        marginImpact.impactedProducts.length > 2
          ? ` +${marginImpact.impactedProducts.length - 2} lainnya`
          : '';
      notify(
        `Alert Margin Otomatis: Kenaikan harga bahan menggerus margin ${sampleNames}${extraCount}. Cek Analitik & Margin!`,
        'error',
        6500
      );
    }
  };

  const handleSyncProductCostsFromBOM = (productIds?: string[]) => {
    const { nextProducts, updatedCount } = syncProductsCostFromBOM(
      state.products,
      state.ingredients,
      productIds
    );
    if (updatedCount === 0) {
      notify('Semua HPP katalog produk sudah selaras dengan HPP BOM terkini.', 'info');
      return;
    }
    commitState({ ...state, products: nextProducts }, true);
    notify(`HPP katalog pada ${updatedCount} produk disinkronkan dari BOM terkini!`, 'success');
  };

  const handleAdjustProductStock = (productId: string, delta: number) => {
    const res = applyManualProductStockAdjustment(state, { productId, delta });
    if (!res.ok) {
      notify(res.error, 'error');
      return;
    }
    commitState(res.nextState, true);
    notify(
      `Stok ${res.product.name} disesuaikan menjadi ${res.product.stock} pcs.`,
      'info'
    );
  };

  const handleAdjustIngredientStock = (params: {
    ingredientId: string;
    type: 'masuk' | 'keluar';
    qty: number;
    note: string;
  }): boolean => {
    const res = applyManualIngredientAdjustment(state, params);
    if (!res.ok) {
      notify(res.error, 'error');
      return false;
    }
    commitState(res.nextState, true);
    notify(
      `Stok ${res.ingredient.name} ${params.type === 'masuk' ? '+' : '-'}${res.movement.qty} ${res.ingredient.unit} (sisa ${res.ingredient.stock} ${res.ingredient.unit}).`,
      'success'
    );
    return true;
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

  // CRM Customer Handlers
  const handleSaveCustomer = (payload: {
    id?: string;
    name: string;
    phone: string;
    note: string;
  }) => {
    const res = upsertCustomerRecord(state.customers, payload);
    if (res.action === 'skipped') {
      notify('Lengkapi nama atau nomor WhatsApp pelanggan.', 'error');
      return;
    }
    commitState({ ...state, customers: res.customers }, true);
    notify(
      res.action === 'created'
        ? `Pelanggan "${res.customer?.name}" ditambahkan ke CRM!`
        : `Data pelanggan "${res.customer?.name}" diperbarui!`,
      'success'
    );
  };

  const handleDeleteCustomer = (customer: CustomerRecord) => {
    setConfirmDialog({
      isOpen: true,
      title: 'Hapus Pelanggan CRM?',
      message: `Kontak "${customer.name}" akan dihapus dari database CRM (riwayat transaksi POS/PO tetap tersimpan).`,
      onConfirm: () => {
        commitState(
          {
            ...state,
            customers: state.customers.filter((c) => c.id !== customer.id),
          },
          true
        );
        setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
        notify('Pelanggan dihapus dari CRM.', 'info');
      },
    });
  };

  const handleBackfillCustomers = () => {
    const prevCount = state.customers.length;
    const synced = syncCustomersFromTransactions(
      state.customers,
      state.sales,
      state.preorders
    );
    commitState({ ...state, customers: synced }, true);
    const added = Math.max(0, synced.length - prevCount);
    notify(
      added > 0
        ? `${added} pelanggan baru berhasil diimpor dari riwayat POS & PO!`
        : 'Seluruh data pelanggan dari POS & PO sudah tersinkron.',
      'success'
    );
  };

  const resetOpenModals = useCallback(() => {
    setBrandModalOpen(false);
    setProductModalOpen(false);
    setEditingProduct(null);
    setEditingBOMProduct(null);
    setPOModalOpen(false);
    setEditingPO(null);
    setPayingPO(null);
    setIngredientModalOpen(false);
    setEditingIngredient(null);
    setPurchaseNotaOpen(false);
    setStockAdjustModalOpen(false);
    setAdjustingIngredient(null);
    setCashflowModalOpen(false);
    setAssetModalOpen(false);
    setEditingAsset(null);
    setReceipts([]);
    setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
    setActiveTab('dashboard');
  }, []);

  // Auth & Account Handlers
  const handleConnectGasFromLogin = useCallback(
    async (url: string) => {
      const clean = url.trim();
      if (!isValidGasUrl(clean)) {
        setAuthError('URL Apps Script tidak valid (harus diawali https://).');
        return;
      }
      setAuthError(null);
      gasUrlRef.current = clean;
      setGasUrl(clean);
      try {
        localStorage.setItem(GAS_URL_KEY, clean);
      } catch {
        // ignore storage errors
      }
      const res = await checkCloudAuth(clean);
      if (!res.ok) {
        notify('Google Sheets belum merespons pemeriksaan akun. Mode lokal tetap aktif.', 'info');
        return;
      }
      if (!res.authSupported) {
        notify(
          'Google Sheets terhubung, tetapi Code.gs belum memiliki fitur akun. Masuk dengan akun lokal lalu perbarui Code.gs.',
          'info'
        );
        return;
      }
      notify('Terhubung ke akun Google Sheets!', 'success');
    },
    [checkCloudAuth, notify]
  );

  const handleSetupFirstAdmin = useCallback(
    async (params: { fullName: string; username: string; password: string }) => {
      setAuthError(null);
      if (isValidGasUrl(gasUrl) && cloudAuthSupported) {
        const res = await setupCloudAdmin(gasUrl, params);
        if (!res.ok) {
          setAuthError(res.error);
          return;
        }
        setCloudUsers(res.users);
        setCloudHasAccounts(true);
        setSession({ user: res.user, token: res.token, source: 'cloud' });
        setActiveTab('dashboard');
        notify(`Akun Owner ${res.user.fullName} berhasil dibuat di Google Sheets!`, 'success');
        void handlePullFromCloud(gasUrl, { silentSuccess: true });
        return;
      }

      const res = await setupFirstLocalAdmin(localAccounts, params);
      if (!res.ok) {
        setAuthError(res.error);
        return;
      }
      setLocalAccounts(res.nextAccounts);
      saveLocalAccounts(res.nextAccounts);
      setSession({ user: res.user, token: generateSessionToken(), source: 'local' });
      setActiveTab('dashboard');
      notify(`Akun Owner ${res.user.fullName} berhasil dibuat!`, 'success');
      if (isValidGasUrl(gasUrl)) {
        void handlePullFromCloud(gasUrl, { silentSuccess: true });
      }
    },
    [cloudAuthSupported, gasUrl, handlePullFromCloud, localAccounts, notify]
  );

  const handleLogin = useCallback(
    async (username: string, password: string) => {
      setAuthError(null);
      if (isValidGasUrl(gasUrl) && cloudAuthSupported) {
        const res = await loginCloudAccount(gasUrl, { username, password });
        if (!res.ok) {
          setAuthError(res.error);
          return;
        }
        setCloudUsers(res.users);
        setSession({ user: res.user, token: res.token, source: 'cloud' });
        setActiveTab('dashboard');
        notify(`Selamat datang, ${res.user.fullName}!`, 'success');
        void handlePullFromCloud(gasUrl, { silentSuccess: true });
        return;
      }

      const res = await authenticateLocalAccount(localAccounts, username, password);
      if (!res.ok) {
        setAuthError(res.error);
        return;
      }
      setSession({ user: res.user, token: generateSessionToken(), source: 'local' });
      setActiveTab('dashboard');
      notify(`Selamat datang, ${res.user.fullName}!`, 'success');
      if (isValidGasUrl(gasUrl)) {
        void handlePullFromCloud(gasUrl, { silentSuccess: true });
      }
    },
    [cloudAuthSupported, gasUrl, handlePullFromCloud, localAccounts, notify]
  );

  const handleLogout = useCallback(() => {
    if (session?.source === 'cloud' && isValidGasUrl(gasUrl)) {
      void logoutCloudSession(gasUrl, session.token);
    }
    setSession(null);
    setCart([]);
    setAuthError(null);
    resetOpenModals();
    notify('Anda telah keluar dari akun.', 'info');
  }, [gasUrl, notify, resetOpenModals, session]);

  const handleCreateUser = useCallback(
    async (params: {
      fullName: string;
      username: string;
      role: UserRole;
      password: string;
    }): Promise<boolean> => {
      if (!session) return false;
      if (session.source === 'cloud') {
        const res = await createCloudUser(gasUrl, session.token, params);
        if (!res.ok) {
          notify(res.error, 'error');
          return false;
        }
        setCloudUsers(res.users);
        notify(`Akun @${res.user.username} berhasil dibuat di Google Sheets!`, 'success');
        return true;
      }

      const res = await createLocalUserAccount(localAccounts, session.user, params);
      if (!res.ok) {
        notify(res.error, 'error');
        return false;
      }
      setLocalAccounts(res.nextAccounts);
      saveLocalAccounts(res.nextAccounts);
      notify(`Akun @${res.user.username} berhasil dibuat!`, 'success');
      return true;
    },
    [gasUrl, localAccounts, notify, session]
  );

  const handleUpdateUser = useCallback(
    async (params: {
      targetId: string;
      fullName?: string;
      role?: UserRole;
      active?: boolean;
      newPassword?: string;
    }): Promise<boolean> => {
      if (!session) return false;
      if (session.source === 'cloud') {
        const res = await updateCloudUser(gasUrl, session.token, params);
        if (!res.ok) {
          notify(res.error, 'error');
          return false;
        }
        setCloudUsers(res.users);
        const selfUpdated = res.users.find((u) => u.id === session.user.id);
        if (selfUpdated) {
          setSession((prev) => (prev ? { ...prev, user: selfUpdated } : prev));
        }
        notify('Data akun berhasil diperbarui!', 'success');
        return true;
      }

      const res = await updateLocalUserAccount(localAccounts, session.user, params);
      if (!res.ok) {
        notify(res.error, 'error');
        return false;
      }
      setLocalAccounts(res.nextAccounts);
      saveLocalAccounts(res.nextAccounts);
      if (res.updatedUser.id === session.user.id) {
        setSession((prev) => (prev ? { ...prev, user: res.updatedUser } : prev));
      }
      notify('Data akun berhasil diperbarui!', 'success');
      return true;
    },
    [gasUrl, localAccounts, notify, session]
  );

  const handleChangeOwnPassword = useCallback(
    async (params: { currentPassword: string; newPassword: string }): Promise<boolean> => {
      if (!session) return false;
      if (session.source === 'cloud') {
        const res = await changeCloudPassword(gasUrl, session.token, params);
        if (!res.ok) {
          notify(res.error, 'error');
          return false;
        }
        notify('Password Anda berhasil diubah!', 'success');
        return true;
      }

      const res = await changeOwnLocalPassword(localAccounts, session.user, params);
      if (!res.ok) {
        notify(res.error, 'error');
        return false;
      }
      setLocalAccounts(res.nextAccounts);
      saveLocalAccounts(res.nextAccounts);
      notify('Password Anda berhasil diubah!', 'success');
      return true;
    },
    [gasUrl, localAccounts, notify, session]
  );

  const handleDeleteUser = useCallback(
    async (targetUser: UserAccountPublic) => {
      if (!session) return;
      setConfirmDialog({
        isOpen: true,
        title: 'Hapus Akun Pengguna?',
        message: `Akun "${targetUser.fullName}" (@${targetUser.username}) akan dihapus permanen dan tidak bisa masuk lagi.`,
        onConfirm: () => {
          setConfirmDialog((prev) => ({ ...prev, isOpen: false }));
          if (session.source === 'cloud') {
            void deleteCloudUser(gasUrl, session.token, targetUser.id).then((res) => {
              if (!res.ok) {
                notify(res.error, 'error');
                return;
              }
              setCloudUsers(res.users);
              notify(`Akun @${targetUser.username} dihapus.`, 'info');
            });
            return;
          }

          const res = deleteLocalUserAccount(localAccounts, session.user, targetUser.id);
          if (!res.ok) {
            notify(res.error, 'error');
            return;
          }
          setLocalAccounts(res.nextAccounts);
          saveLocalAccounts(res.nextAccounts);
          notify(`Akun @${targetUser.username} dihapus.`, 'info');
        },
      });
    },
    [gasUrl, localAccounts, notify, session]
  );

  const handleSelectTab = useCallback(
    (tab: TabId) => {
      if (!session) return;
      if (!canAccessTab(session.user.role, tab)) {
        notify('Akun Anda tidak memiliki akses ke menu tersebut.', 'error');
        return;
      }
      setActiveTab(tab);
    },
    [notify, session]
  );

  const handleOpenBrandModalGuarded = useCallback(() => {
    if (!session || session.user.role !== 'admin') {
      notify('Hanya Owner / Admin yang dapat mengubah profil toko.', 'error');
      return;
    }
    setBrandModalOpen(true);
  }, [notify, session]);

  const unpaidPOCount = state.preorders.filter(
    (p) => p && p.status !== 'Dibatalkan' && (Number(p.total) || 0) - (Number(p.paidAmount) || 0) > 0
  ).length;
  const marginAlertCount = useMemo(
    () => computeActualMarginReport(state.products, state.ingredients).summary.alertCount,
    [state.products, state.ingredients]
  );

  const isMobileMode = viewMode === 'mobile';
  const loginBrand: BrandConfig = cloudBrandName
    ? { ...state.brand, name: cloudBrandName }
    : state.brand;
  const hasAnyAccounts = cloudAuthSupported
    ? cloudHasAccounts || cloudUsers.length > 0
    : localAccounts.length > 0;

  if (!session) {
    return (
      <ErrorBoundary onReset={() => setAuthError(null)}>
        <PWAUpdateToast />
        <ToastContainer toasts={toasts} />
        <LoginView
          brand={loginBrand}
          hasAccounts={hasAnyAccounts}
          isCheckingCloud={isCheckingCloudAuth}
          isCloudConnected={isValidGasUrl(gasUrl)}
          cloudAuthSupported={cloudAuthSupported}
          gasUrl={gasUrl}
          authError={authError}
          onLogin={handleLogin}
          onSetupFirstAdmin={handleSetupFirstAdmin}
          onConnectGasUrl={handleConnectGasFromLogin}
          onDisconnectGasUrl={handleClearGasUrl}
        />
      </ErrorBoundary>
    );
  }

  const effectiveTab: TabId = canAccessTab(session.user.role, activeTab)
    ? activeTab
    : 'dashboard';
  const isAdmin = session.user.role === 'admin';
  const canCreatePO = session.user.role === 'admin' || session.user.role === 'kasir';
  const directoryUsers: UserAccountPublic[] =
    session.source === 'cloud'
      ? cloudUsers.length > 0
        ? cloudUsers
        : [session.user]
      : localAccounts.map(toPublicUser);

  return (
    <ErrorBoundary onReset={resetOpenModals}>
      <div className={`min-h-screen ${isMobileMode ? 'bg-stone-800' : 'bg-stone-100'}`}>
      <PWAUpdateToast />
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
          activeTab={effectiveTab}
          onSelectTab={handleSelectTab}
          brand={state.brand}
          currentUser={session.user}
          unpaidCount={unpaidPOCount}
          marginAlertCount={marginAlertCount}
          onOpenBrandModal={handleOpenBrandModalGuarded}
          onExportBackup={handleExportBackup}
          onLogout={handleLogout}
          isCloudConnected={isValidGasUrl(gasUrl)}
          syncStatus={syncStatus}
          onPullCloud={() => void handlePullFromCloud()}
          onPushCloud={() => void runPushToCloud()}
          isMobileMode={isMobileMode}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleSidebar}
        />

        <div
          className={`flex-1 flex flex-col min-w-0 ${
            isMobileMode
              ? 'pb-20'
              : `${
                  isSidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
                } pb-24 lg:pb-8 transition-[padding] duration-200`
          }`}
        >
          <Header
            activeTab={effectiveTab}
            brand={state.brand}
            viewMode={viewMode}
            currentUser={session.user}
            canEditBrand={isAdmin}
            canCreatePO={canCreatePO}
            onChangeViewMode={handleChangeViewMode}
            onOpenBrandModal={handleOpenBrandModalGuarded}
            onOpenPOModal={() => {
              if (!canCreatePO) return;
              setEditingPO(null);
              setPOModalOpen(true);
            }}
            onOpenAccounts={() => handleSelectTab('accounts')}
            onLogout={handleLogout}
            isSidebarCollapsed={isSidebarCollapsed}
            onToggleSidebar={handleToggleSidebar}
          />

          <main className="flex-1 p-3 sm:p-6 space-y-3.5 sm:space-y-5 max-w-7xl w-full mx-auto">
            <ErrorBoundary resetKey={effectiveTab}>
            {effectiveTab === 'dashboard' && (
              <DashboardView
                state={state}
                userRole={session.user.role}
                isMobileMode={isMobileMode}
                onNavigate={handleSelectTab}
                onOpenBrandModal={handleOpenBrandModalGuarded}
                onProducePOs={(poIds) => {
                  if (!canAccessTab(session.user.role, 'production')) {
                    notify('Menu Produksi khusus untuk peran Produksi atau Owner.', 'info');
                    return;
                  }
                  if (poIds.length === 0) return;
                  setPreselectedProductionPoIds(poIds);
                  setActiveTab('production');
                }}
                onNotify={notify}
              />
            )}

            {effectiveTab === 'pos' && (
              <POSView
                products={state.products}
                sales={state.sales}
                preorders={state.preorders}
                customers={state.customers}
                brand={state.brand}
                cart={cart}
                isMobileMode={isMobileMode}
                onAddToCart={handleAddToCart}
                onUpdateCartQty={handleUpdateCartQty}
                onUpdateCartPrice={handleUpdateCartPrice}
                onClearCart={() => setCart([])}
                onPrintSale={(s) =>
                  setReceipts([
                    {
                      title: 'FAKTUR PENJUALAN',
                      id: s.id,
                      date: s.date,
                      customer: s.customer,
                      customerPhone: resolveCustomerPhone(
                        state.customers,
                        s.customerPhone,
                        s.customer
                      ),
                      payment: s.payment,
                      items: s.items,
                      subtotal: s.subtotal,
                      discount: s.discount,
                      shippingFee: resolveShippingFee(s.subtotal, s.discount, s.total, s.shippingFee),
                      total: s.total,
                    },
                  ])
                }
                onCheckout={handleCheckoutPOS}
              />
            )}

            {effectiveTab === 'preorder' && (
              <PreOrderView
                preorders={state.preorders}
                productions={state.productions}
                brand={state.brand}
                customers={state.customers}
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
                onAssignGroup={handleAssignPOGroup}
                onProducePO={(poId) => {
                  if (!canAccessTab(session.user.role, 'production')) {
                    notify('Menu Produksi khusus untuk peran Produksi atau Owner.', 'info');
                    return;
                  }
                  setPreselectedProductionPoIds([poId]);
                  setActiveTab('production');
                }}
                onProducePOs={(poIds) => {
                  if (!canAccessTab(session.user.role, 'production')) {
                    notify('Menu Produksi khusus untuk peran Produksi atau Owner.', 'info');
                    return;
                  }
                  if (poIds.length === 0) return;
                  setPreselectedProductionPoIds(poIds);
                  setActiveTab('production');
                }}
                onPrintPO={(po) => setReceipts([buildPOReceiptData(po)])}
                onBatchPrintPOs={(pos) => setReceipts(pos.map(buildPOReceiptData))}
                onOpenPayPO={(po) => setPayingPO(po)}
                onNotify={notify}
              />
            )}

            {effectiveTab === 'settlement' && (
              <SettlementView
                preorders={state.preorders}
                brand={state.brand}
                customers={state.customers}
                isMobileMode={isMobileMode}
                onOpenPayPO={(po) => setPayingPO(po)}
                onPrintPO={(po) => setReceipts([buildPOReceiptData(po)])}
                onNotify={notify}
              />
            )}

            {effectiveTab === 'customers' && (
              <CustomersView
                customers={state.customers}
                sales={state.sales}
                preorders={state.preorders}
                brand={state.brand}
                isMobileMode={isMobileMode}
                onSaveCustomer={handleSaveCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onBackfillFromHistory={handleBackfillCustomers}
                onPrintPO={(po) => setReceipts([buildPOReceiptData(po)])}
                onOpenPayPO={(po) => setPayingPO(po)}
                onPrintSale={(s) =>
                  setReceipts([
                    {
                      title: 'FAKTUR PENJUALAN',
                      id: s.id,
                      date: s.date,
                      customer: s.customer,
                      customerPhone: resolveCustomerPhone(
                        state.customers,
                        s.customerPhone,
                        s.customer
                      ),
                      payment: s.payment,
                      items: s.items,
                      subtotal: s.subtotal,
                      discount: s.discount,
                      shippingFee: resolveShippingFee(s.subtotal, s.discount, s.total, s.shippingFee),
                      total: s.total,
                    },
                  ])
                }
                onNotify={notify}
              />
            )}

            {effectiveTab === 'production' && (
              <ProductionView
                products={state.products}
                ingredients={state.ingredients}
                preorders={state.preorders}
                productions={state.productions}
                preselectedPoIds={preselectedProductionPoIds}
                onClearPreselectedPos={() => setPreselectedProductionPoIds([])}
                isMobileMode={isMobileMode}
                onExecuteProduction={handleExecuteProduction}
                onRollbackProduction={handleRollbackProduction}
                onMarkPOReady={(poId) => handleUpdatePOStatus(poId, 'Siap Diambil')}
                onAssignGroup={handleAssignPOGroup}
                onOpenBOMModal={(prod) => setEditingBOMProduct(prod)}
                onNotify={notify}
              />
            )}

            {effectiveTab === 'products' && (
              <ProductsView
                products={state.products}
                ingredients={state.ingredients}
                isMobileMode={isMobileMode}
                onOpenProductModal={(prod) => {
                  setEditingProduct(prod || null);
                  setProductModalOpen(true);
                }}
                onOpenBOMModal={(prod) => setEditingBOMProduct(prod)}
                onAdjustProductStock={handleAdjustProductStock}
                onDeleteProduct={handleDeleteProduct}
                onSyncProductCostsFromBOM={handleSyncProductCostsFromBOM}
              />
            )}

            {effectiveTab === 'ingredients' && (
              <IngredientsView
                ingredients={state.ingredients}
                movements={state.ingredientMovements}
                purchases={state.purchases}
                isMobileMode={isMobileMode}
                onOpenNewIngredient={() => {
                  setEditingIngredient(null);
                  setIngredientModalOpen(true);
                }}
                onEditIngredient={(ing) => {
                  setEditingIngredient(ing);
                  setIngredientModalOpen(true);
                }}
                onOpenPurchaseNota={(ingId) => {
                  setPreselectIngId(ingId || null);
                  setPurchaseNotaOpen(true);
                }}
                onOpenStockAdjust={(ing, initialType = 'masuk') => {
                  setAdjustingIngredient(ing || null);
                  setAdjustingInitialType(initialType);
                  setStockAdjustModalOpen(true);
                }}
                onDeleteIngredient={handleDeleteIngredient}
              />
            )}

            {effectiveTab === 'cashflow' && (
              <CashflowView
                cashflow={state.cashflow}
                sales={state.sales}
                preorders={state.preorders}
                isMobileMode={isMobileMode}
                onOpenNewCashflow={() => setCashflowModalOpen(true)}
                onExportCSV={() => {
                  const filename = `arus-kas-bakery-${new Date().toISOString().slice(0, 10)}.csv`;
                  downloadCSV(buildCashflowCSV(state.cashflow), filename);
                  notify(`File ${filename} berhasil diunduh.`, 'success');
                }}
              />
            )}

            {effectiveTab === 'analytics' && (
              <AnalyticsView
                products={state.products}
                ingredients={state.ingredients}
                sales={state.sales}
                preorders={state.preorders}
                isMobileMode={isMobileMode}
                onEditProduct={(prod) => {
                  setEditingProduct(prod);
                  setProductModalOpen(true);
                }}
                onOpenBOMModal={(prod) => setEditingBOMProduct(prod)}
                onSyncProductCostsFromBOM={handleSyncProductCostsFromBOM}
              />
            )}

            {effectiveTab === 'assets' && (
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

            {effectiveTab === 'accounts' && (
              <AccountsView
                session={session}
                users={directoryUsers}
                isCloudConnected={isValidGasUrl(gasUrl)}
                cloudAuthSupported={cloudAuthSupported}
                isMobileMode={isMobileMode}
                onCreateUser={handleCreateUser}
                onUpdateUser={handleUpdateUser}
                onDeleteUser={handleDeleteUser}
                onChangeOwnPassword={handleChangeOwnPassword}
                onLogout={handleLogout}
                onNavigateToAppsScript={() => handleSelectTab('appscript')}
              />
            )}

            {effectiveTab === 'appscript' && (
              <AppsScriptView
                gasUrl={gasUrl}
                autoSync={autoSync}
                syncStatus={syncStatus}
                lastSyncAt={lastSyncAt}
                lastSyncError={lastSyncError}
                isMobileMode={isMobileMode}
                onSaveGasUrl={handleSaveGasUrl}
                onClearGasUrl={handleClearGasUrl}
                onToggleAutoSync={handleToggleAutoSync}
                onPullFromCloud={(url) => void handlePullFromCloud(url)}
                onPushToCloud={(url) => void runPushToCloud(url)}
                onNotify={notify}
              />
            )}

            {effectiveTab === 'backup' && (
              <DataBackupView
                state={state}
                isMobileMode={isMobileMode}
                onExportBackup={handleExportBackup}
                onImportBackupFile={handleImportBackupFile}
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
              />
            )}
            </ErrorBoundary>
          </main>
        </div>

        <MobileBottomNav
          activeTab={effectiveTab}
          currentUser={session.user}
          unpaidCount={unpaidPOCount}
          marginAlertCount={marginAlertCount}
          onSelectTab={handleSelectTab}
          onOpenBrandModal={handleOpenBrandModalGuarded}
          onLogout={handleLogout}
          isCloudConnected={isValidGasUrl(gasUrl)}
          syncStatus={syncStatus}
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
        customers={state.customers}
        sales={state.sales}
        preorders={state.preorders}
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
        editingIngredient={editingIngredient}
        onClose={() => {
          setIngredientModalOpen(false);
          setEditingIngredient(null);
        }}
        onSave={handleSaveIngredient}
      />

      <PurchaseNotaModal
        isOpen={isPurchaseNotaOpen}
        preselectIngredientId={preselectIngId}
        ingredients={state.ingredients}
        products={state.products}
        onClose={() => setPurchaseNotaOpen(false)}
        onSave={handleSavePurchaseNota}
        onNotify={notify}
      />

      <StockAdjustModal
        isOpen={isStockAdjustModalOpen}
        ingredients={state.ingredients}
        initialIngredient={adjustingIngredient}
        initialType={adjustingInitialType}
        onClose={() => {
          setStockAdjustModalOpen(false);
          setAdjustingIngredient(null);
        }}
        onSubmit={handleAdjustIngredientStock}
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
        receipts={receipts}
        brand={state.brand}
        customers={state.customers}
        onClose={() => setReceipts([])}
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
    </ErrorBoundary>
  );
}
