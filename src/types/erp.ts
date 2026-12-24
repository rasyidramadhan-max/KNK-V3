export type TabId =
  | 'dashboard'
  | 'pos'
  | 'preorder'
  | 'settlement'
  | 'customers'
  | 'production'
  | 'products'
  | 'ingredients'
  | 'cashflow'
  | 'reconciliation'
  | 'analytics'
  | 'assets'
  | 'accounts'
  | 'appscript'
  | 'backup';

export type CloudSyncStatus = 'idle' | 'syncing' | 'synced' | 'error';

export type ViewMode = 'desktop' | 'mobile';

export type ProductCategory = 'Roti' | 'Pastry' | 'Kue' | 'Minuman';
export type PaymentMethod = 'Tunai' | 'QRIS' | 'Transfer';
export type POStatus = 'Menunggu' | 'Diproses' | 'Siap Diambil' | 'Selesai' | 'Dibatalkan';
export type CashflowType = 'masuk' | 'keluar';
export type AssetCategory =
  | 'Peralatan Dapur'
  | 'Elektronik & Pendingin'
  | 'Furnitur & Etalase'
  | 'Kendaraan'
  | 'Lainnya';
export type AssetCondition = 'Baik' | 'Perlu Perawatan' | 'Rusak';

export interface BrandConfig {
  name: string;
  subtitle: string;
  address: string;
  logo: string;
}

export interface BOMItem {
  ingredientId: string;
  qty: number;
}

export interface Product {
  id: string;
  image: string;
  name: string;
  category: ProductCategory | string;
  cost: number;
  price: number;
  stock: number;
  bom: BOMItem[];
}

export interface Ingredient {
  id: string;
  image?: string;
  name: string;
  unit: string;
  stock: number;
  minStock: number;
  costPerUnit: number;
}

export interface PurchaseItem {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
  actualTotal: number;
  unitCost: number;
}

export interface PurchaseNota {
  id: string;
  date: string;
  supplier: string;
  extraFee: number;
  total: number;
  items: PurchaseItem[];
  receiptPhotoId?: string;
}

export interface MaterialUsed {
  ingredientId: string;
  name: string;
  unit: string;
  qty: number;
}

export interface ProductionBatch {
  id: string;
  date: string;
  productId: string;
  productName: string;
  poId: string;
  qty: number;
  totalCost: number;
  note: string;
  materialsUsed: MaterialUsed[];
}

export interface OrderLineItem {
  id: string;
  name: string;
  price: number;
  qty: number;
  packGroup?: string;
}

export interface POPayment {
  date: string;
  amount: number;
  method: PaymentMethod | string;
  type: string;
}

export interface PreOrder {
  id: string;
  orderDate: string;
  dueDate: string;
  customer: string;
  phone: string;
  status: POStatus | string;
  subtotal: number;
  discount: number;
  shippingFee?: number;
  total: number;
  paidAmount: number;
  note: string;
  items: OrderLineItem[];
  payments: POPayment[];
  stockDeducted?: boolean;
  stockDeductedItems?: Record<string, number>;
  productionGroup?: string;
}

export interface Sale {
  id: string;
  date: string;
  customer: string;
  customerPhone?: string;
  payment: PaymentMethod | string;
  subtotal: number;
  discount: number;
  shippingFee?: number;
  total: number;
  items: OrderLineItem[];
}

export interface CashflowEntry {
  id: string;
  date: string;
  type: CashflowType;
  category: string;
  note: string;
  amount: number;
  receiptPhotoId?: string;
}

export type IngredientMovementType = 'masuk' | 'keluar';
export type IngredientMovementSource =
  | 'Nota Pembelian'
  | 'Produksi & BOM'
  | 'Rollback Produksi'
  | 'Penyesuaian Manual';

export interface IngredientMovement {
  id: string;
  date: string;
  ingredientId: string;
  ingredientName: string;
  unit: string;
  type: IngredientMovementType;
  source: IngredientMovementSource | string;
  qty: number;
  stockAfter: number;
  note: string;
  refId?: string;
}

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory | string;
  qty: number;
  price: number;
  purchaseDate: string;
  condition: AssetCondition | string;
  location: string;
}

export interface CustomerRecord {
  id: string;
  name: string;
  phone: string;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface AppState {
  brand: BrandConfig;
  products: Product[];
  ingredients: Ingredient[];
  ingredientMovements: IngredientMovement[];
  purchases: PurchaseNota[];
  productions: ProductionBatch[];
  preorders: PreOrder[];
  sales: Sale[];
  cashflow: CashflowEntry[];
  assets: Asset[];
  customers: CustomerRecord[];
}

export interface ReceiptData {
  title: string;
  id: string;
  date: string;
  customer: string;
  customerPhone?: string;
  dueDate?: string;
  note?: string;
  payment: string;
  items: OrderLineItem[];
  subtotal: number;
  discount: number;
  shippingFee?: number;
  total: number;
  paidAmount?: number;
  cashReceived?: number;
  change?: number;
}

export interface ReceiptTemplateConfig {
  storeName: string;
  address: string;
  phoneOrCode: string;
  cashierName: string;
  showLogo: boolean;
  showCashier: boolean;
  sawtoothEdge: boolean;
  footerTitle: string;
  footerSubtitle: string;
  bluetoothPrintMode?: 'graphic' | 'text';
  showQris?: boolean;
  qrisMode?: 'image' | 'code';
  qrisImageUrl?: string;
  qrisPayload?: string;
  qrisDynamicAmount?: boolean;
  qrisLabel?: string;
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'info';
}

export type UserRole = 'admin' | 'kasir' | 'produksi';

export interface UserAccountPublic {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  active: boolean;
  createdAt: string;
}

export interface StoredUserAccount extends UserAccountPublic {
  salt: string;
  passwordHash: string;
}

export interface AuthSession {
  user: UserAccountPublic;
  token: string;
  source: 'local' | 'cloud';
}
