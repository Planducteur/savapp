/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  InventoryItem,
  CatalogServiceItem,
  POSSale,
  POSCartLineItem,
  POSHeldCart,
  Client,
  ShopPaymentMethod,
  PaymentMethodFamily,
} from '@/src/types';
import { api, computeFrTvaIntracom } from '@/src/services/api';
import { CompanySearchBox } from '@/src/components/clients/CompanySearchBox';
import { PrintDocumentButton } from '@/src/components/common/PrintDocument';
import { PageHeader } from '@/src/components/common/PageHeader';
import { AuditIntegrityModal } from '@/src/components/common/AuditIntegrityModal';
import {
  findClientByLoyaltyCode,
  getClientLoyaltyCode,
  isLoyaltyBarcodeFormat,
} from '@/src/utils/loyaltyCard';
import {
  ShoppingCart,
  Search,
  Trash2,
  CreditCard,
  Banknote,
  SendHorizontal,
  FileSpreadsheet,
  CheckCircle2,
  Printer,
  X,
  Plus,
  Minus,
  Monitor,
  ArrowUpDown,
  PauseCircle,
  Layers,
  RotateCcw,
  Landmark,
  Lock,
  Unlock,
  Package,
  Wrench,
  LayoutGrid,
  ChevronRight,
  ChevronLeft,
  UserPlus,
  UserCheck,
  AlertCircle,
  Check,
  Ticket,
  FileText,
  Wallet,
  Sparkles,
  Percent,
  User,
  Building2,
  GripVertical,
  EyeOff,
  Eye,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
} from 'lucide-react';

interface POSCaisseViewProps {
  onSaleCompleted: () => void;
}

type CatalogTab = 'stock' | 'services';
type ToastState = { type: 'success' | 'error' | 'info'; message: string } | null;

const INITIAL_POS_CLIENT_FORM = {
  clientType: 'particulier' as 'particulier' | 'professionnel',
  civility: 'M.' as 'M.' | 'Mme',
  firstName: '',
  lastName: '',
  company: '',
  siret: '',
  tvaIntracom: '',
  phone: '',
  secondaryPhone: '',
  email: '',
  address: '',
  addressComplement: '',
  postalCode: '',
  city: '',
  internalNotes: '',
};

const getClientDisplayName = (c: Client): string => {
  const person = `${c.firstName || ''} ${c.lastName || ''}`.trim();
  if (c.clientType === 'professionnel' && c.company) {
    return person ? `${c.company} (${person})` : c.company;
  }
  return person || c.company || 'Client';
};

export const POSCaisseView: React.FC<POSCaisseViewProps> = ({ onSaleCompleted }) => {
  const [refreshTick, setRefreshTick] = useState(0);
  const triggerRefresh = () => {
    setRefreshTick((t) => t + 1);
    onSaleCompleted();
  };

  // Live data from store
  const zReport = api.getZReport();
  const zCumulatives =
    zReport.status === 'closed' && zReport.cumulativeTotals
      ? zReport.cumulativeTotals
      : api.getZReportCumulatives(zReport);
  const previousClosingFloat = api.getPreviousClosingCashFloat();
  const shopInfo = api.getShopInfo();
  const currentUser = api.getCurrentUser();
  const allInventory = api.getInventory();
  const catalogServices = api.getCatalogServices();
  const allClients = api.getClients();
  const allCreditNotes = api.getCreditNotes();
  const allVouchers = api.getVouchers();
  const heldCarts = api.getHeldCarts();
  const allShopPaymentMethods = api.getPaymentMethods();
  const configuredPaymentMethods = useMemo(() => {
    const enabled = allShopPaymentMethods.filter((m) => m.enabled);
    return enabled.length > 0 ? enabled : allShopPaymentMethods;
  }, [allShopPaymentMethods]);

  // Notification Toast (replaces window.alert)
  const [toast, setToast] = useState<ToastState>(null);
  const showToast = (type: 'success' | 'error' | 'info', message: string) => {
    setToast({ type, message });
  };
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Catalog navigation & filters
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [catalogTab, setCatalogTab] = useState<CatalogTab>('stock');
  const [onlyInStock, setOnlyInStock] = useState(true);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [tactileMode, setTactileMode] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [reorderMode, setReorderMode] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const [scanAlert, setScanAlert] = useState<{
    itemName: string;
    stockNote?: string;
    stockSeverity?: 'critical' | 'warning';
    warrantyNote?: string;
    warrantyNone?: boolean;
  } | null>(null);

  useEffect(() => {
    if (!scanAlert) return;
    const timer = setTimeout(() => setScanAlert(null), 6500);
    return () => clearTimeout(timer);
  }, [scanAlert]);

  // Keyboard shortcut F2 -> focus catalog search, Escape -> clear search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape' && document.activeElement === searchInputRef.current) {
        setSearchQuery('');
        searchInputRef.current?.blur();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cart & Client state
  const [cart, setCart] = useState<POSCartLineItem[]>([]);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [clientSearch, setClientSearch] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);

  // Cart adjustments (Avoir, Bon d'achat, Réduction %)
  const [discountPercent, setDiscountPercent] = useState<number>(0);
  const [discountPercentInput, setDiscountPercentInput] = useState<string>('10');
  const [appliedCreditNote, setAppliedCreditNote] = useState<{
    id: string;
    code: string;
    remainingAmountTTC: number;
  } | null>(null);
  const [appliedVoucher, setAppliedVoucher] = useState<{
    id: string;
    code: string;
    remainingAmount: number;
  } | null>(null);
  const [activeAdjustmentPanel, setActiveAdjustmentPanel] = useState<
    'avoir' | 'bon_achat' | 'reduction' | null
  >(null);
  const [creditNoteCodeInput, setCreditNoteCodeInput] = useState<string>('');
  const [voucherCodeInput, setVoucherCodeInput] = useState<string>('');

  const availableCreditNotes = useMemo(() => {
    return allCreditNotes
      .filter((cn) => cn.status === 'active' && cn.remainingAmountTTC > 0)
      .sort((a, b) => {
        if (!selectedClient) return 0;
        const aMatch = a.clientId === selectedClient.id ? 1 : 0;
        const bMatch = b.clientId === selectedClient.id ? 1 : 0;
        return bMatch - aMatch;
      });
  }, [allCreditNotes, selectedClient]);

  const availableVouchers = useMemo(() => {
    const todayStr = new Date().toISOString().slice(0, 10);
    return allVouchers
      .filter(
        (v) =>
          v.status === 'valid' &&
          v.remainingAmount > 0 &&
          (!v.expiresAt || v.expiresAt.slice(0, 10) >= todayStr)
      )
      .sort((a, b) => {
        if (!selectedClient) return 0;
        const aMatch = a.clientId === selectedClient.id ? 1 : 0;
        const bMatch = b.clientId === selectedClient.id ? 1 : 0;
        return bMatch - aMatch;
      });
  }, [allVouchers, selectedClient]);

  // Register Open / Close states
  const [openingFloatInput, setOpeningFloatInput] = useState<number>(previousClosingFloat);
  useEffect(() => {
    setOpeningFloatInput(previousClosingFloat);
  }, [zReport.status, previousClosingFloat]);

  // Checkout Modal
  const defaultPm =
    configuredPaymentMethods.find((m) => m.isDefault) || configuredPaymentMethods[0];
  const [showCheckoutModal, setShowCheckoutModal] = useState(false);
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState<string>(
    defaultPm?.id || 'pm_card'
  );
  const [cashGiven, setCashGiven] = useState<number>(0);
  const [receiptSale, setReceiptSale] = useState<POSSale | null>(null);
  const [receiptPaperWidth, setReceiptPaperWidth] = useState<'80mm' | '58mm'>('80mm');

  const activePaymentMethod: ShopPaymentMethod | undefined =
    configuredPaymentMethods.find((m) => m.id === selectedPaymentMethodId) || defaultPm;

  // Action Modals
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [movementType, setMovementType] = useState<'in' | 'out'>('in');
  const [movementAmount, setMovementAmount] = useState<string>('');
  const [movementReason, setMovementReason] = useState<string>('');

  const [showBankDepositModal, setShowBankDepositModal] = useState(false);
  const [bankDepositAmount, setBankDepositAmount] = useState<string>('');
  const [bankDepositNote, setBankDepositNote] = useState<string>('Remise espèces en banque');

  const [showFreeLineModal, setShowFreeLineModal] = useState(false);
  const [freeLineName, setFreeLineName] = useState('');
  const [freeLinePriceTTC, setFreeLinePriceTTC] = useState('');
  const [freeLineTva, setFreeLineTva] = useState<number>(20);
  const [freeLineQty, setFreeLineQty] = useState<number>(1);

  const [showHoldModal, setShowHoldModal] = useState(false);
  const [holdNoteInput, setHoldNoteInput] = useState('');
  const [showHeldListModal, setShowHeldListModal] = useState(false);

  const [showReprintModal, setShowReprintModal] = useState(false);

  const [showRefundModal, setShowRefundModal] = useState(false);
  const [refundSaleId, setRefundSaleId] = useState<string>('');
  const [refundAmountInput, setRefundAmountInput] = useState<string>('');
  const [refundMethodId, setRefundMethodId] = useState<string>(
    configuredPaymentMethods.find((m) => m.family === 'cash')?.id || defaultPm?.id || 'pm_cash'
  );
  const [refundReason, setRefundReason] = useState<string>('Retour article comptoir');

  const [showXReportModal, setShowXReportModal] = useState(false);
  const [showAuditIntegrityModal, setShowAuditIntegrityModal] = useState(false);

  const [showZReportModal, setShowZReportModal] = useState(false);
  const [actualCashInput, setActualCashInput] = useState<number>(zReport.cashClosingExpected);
  const [bankDepositAtCloseInput, setBankDepositAtCloseInput] = useState<number>(0);

  const [showNewClientModal, setShowNewClientModal] = useState(false);
  const [newClientForm, setNewClientForm] = useState(INITIAL_POS_CLIENT_FORM);
  const [newClientError, setNewClientError] = useState<string | null>(null);

  // Stock & Service filtering (strictly boutique stock in POS)
  const boutiqueInventory = useMemo(
    () => allInventory.filter((i) => i.stockType === 'boutique'),
    [allInventory]
  );

  const unavailableStockCount = useMemo(
    () => boutiqueInventory.filter((i) => i.posUnavailable).length,
    [boutiqueInventory]
  );

  const unavailableServiceCount = useMemo(
    () => catalogServices.filter((s) => s.posUnavailable).length,
    [catalogServices]
  );

  const stockItems = useMemo(() => {
    return boutiqueInventory
      .filter((item) => {
        if (!showUnavailable && !reorderMode && item.posUnavailable) return false;
        if (onlyInStock && !reorderMode && item.quantity <= 0) return false;
        return true;
      })
      .sort(
        (a, b) =>
          (a.posSortOrder ?? Number.MAX_SAFE_INTEGER) - (b.posSortOrder ?? Number.MAX_SAFE_INTEGER)
      );
  }, [boutiqueInventory, onlyInStock, showUnavailable, reorderMode]);

  const stockCategories = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of stockItems) {
      const cat = item.category?.trim() || 'Divers';
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [stockItems]);

  const serviceCategories = useMemo(() => {
    const map = new Map<string, number>();
    for (const srv of catalogServices) {
      if (!showUnavailable && !reorderMode && srv.posUnavailable) continue;
      const cat = srv.category?.trim() || 'Prestations';
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }, [catalogServices, showUnavailable, reorderMode]);

  const filteredStockItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return stockItems.filter((item) => {
      if (!q && !reorderMode && tactileMode && selectedCategory && selectedCategory !== '__ALL__') {
        const cat = item.category?.trim() || 'Divers';
        if (cat !== selectedCategory) return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        (item.barcode && item.barcode.toLowerCase().includes(q)) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [stockItems, searchQuery, tactileMode, selectedCategory, reorderMode]);

  const filteredServices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalogServices
      .filter((srv) => {
        if (!showUnavailable && !reorderMode && srv.posUnavailable) return false;
        if (!q && !reorderMode && tactileMode && selectedCategory && selectedCategory !== '__ALL__') {
          const cat = srv.category?.trim() || 'Prestations';
          if (cat !== selectedCategory) return false;
        }
        if (!q) return true;
        return (
          srv.name.toLowerCase().includes(q) ||
          srv.brand.toLowerCase().includes(q) ||
          srv.model.toLowerCase().includes(q) ||
          srv.category.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) =>
          (a.posSortOrder ?? Number.MAX_SAFE_INTEGER) - (b.posSortOrder ?? Number.MAX_SAFE_INTEGER)
      );
  }, [catalogServices, searchQuery, tactileMode, selectedCategory, showUnavailable, reorderMode]);

  const matchingClients = useMemo(() => {
    const q = clientSearch.trim().toLowerCase();
    if (!q) return allClients.slice(0, 8);
    const cleanQ = q.replace(/[\s.-]/g, '');
    return allClients
      .filter(
        (c) =>
          getClientDisplayName(c).toLowerCase().includes(q) ||
          c.phone.replace(/[\s.-]/g, '').includes(cleanQ) ||
          (c.secondaryPhone && c.secondaryPhone.replace(/[\s.-]/g, '').includes(cleanQ)) ||
          (c.email && c.email.toLowerCase().includes(q)) ||
          (c.company && c.company.toLowerCase().includes(q)) ||
          (c.siret && c.siret.replace(/\s+/g, '').includes(cleanQ)) ||
          (c.city && c.city.toLowerCase().includes(q)) ||
          getClientLoyaltyCode(c).toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allClients, clientSearch]);

  // Helpers: discreet stock & warranty alert on scan/add
  const triggerScanAlertForStock = (item: InventoryItem, cartQtyAfter: number, fromScan: boolean) => {
    const remaining = item.quantity - cartQtyAfter;
    const min = item.minThreshold || 0;
    let stockNote: string | undefined;
    let stockSeverity: 'critical' | 'warning' | undefined;

    if (remaining <= 0) {
      stockNote = 'Fin de lot : dernier exemplaire disponible ajouté au panier.';
      stockSeverity = 'critical';
    } else if (remaining <= min) {
      stockNote = `Stock critique : plus que ${remaining} restant(s) après cette vente (seuil ${min}).`;
      stockSeverity = 'warning';
    }

    let warrantyNote: string | undefined;
    let warrantyNone = false;
    if (fromScan || stockNote) {
      if (item.warrantyMonths === 0) {
        warrantyNote = 'Sans garantie (consommable)';
        warrantyNone = true;
      } else if (item.warrantyMonths && item.warrantyMonths > 0) {
        warrantyNote = `Garantie ${item.warrantyMonths} mois${item.warrantyTerms ? ` · ${item.warrantyTerms}` : ''}`;
      }
    }

    if (stockNote || (fromScan && warrantyNote)) {
      setScanAlert({
        itemName: item.name,
        stockNote,
        stockSeverity,
        warrantyNote,
        warrantyNone,
      });
    }
  };

  const handleTogglePosUnavailable = (
    e: React.MouseEvent,
    kind: 'stock' | 'services',
    id: string,
    name: string
  ) => {
    e.stopPropagation();
    const nextUnavailable = api.togglePosItemAvailability(kind, id);
    if (nextUnavailable === null) return;
    triggerRefresh();
    showToast(
      'info',
      nextUnavailable
        ? `${name} marqué indisponible en caisse.`
        : `${name} de nouveau disponible en caisse.`
    );
  };

  const handleDropReorder = (kind: 'stock' | 'services', targetId: string) => {
    if (!draggedId || draggedId === targetId) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const baseList =
      kind === 'stock' ? filteredStockItems.map((i) => i.id) : filteredServices.map((s) => s.id);
    const fromIdx = baseList.indexOf(draggedId);
    const toIdx = baseList.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedId(null);
      setDragOverId(null);
      return;
    }
    const nextOrder = [...baseList];
    const [moved] = nextOrder.splice(fromIdx, 1);
    nextOrder.splice(toIdx, 0, moved);
    api.reorderPosItems(kind, nextOrder);
    setDraggedId(null);
    setDragOverId(null);
    triggerRefresh();
  };

  // Cart manipulation
  const addStockToCart = (item: InventoryItem, fromScan = false) => {
    if (zReport.status === 'closed') {
      showToast('error', 'Veuillez ouvrir la session de caisse avant de saisir une vente.');
      return;
    }
    if (item.posUnavailable) {
      showToast('error', `${item.name} est temporairement indisponible en caisse.`);
      return;
    }
    if (item.quantity <= 0) {
      showToast('error', `${item.name} est en rupture de stock.`);
      return;
    }
    const existing = cart.find((c) => c.id === item.id && c.kind === 'stock');
    if (existing) {
      if (existing.quantity >= item.quantity) {
        showToast('info', `Stock maximum atteint pour ${item.name} (${item.quantity}).`);
        return;
      }
      const nextQty = existing.quantity + 1;
      setCart((prev) =>
        prev.map((c) =>
          c.id === item.id && c.kind === 'stock' ? { ...c, quantity: nextQty } : c
        )
      );
      triggerScanAlertForStock(item, nextQty, fromScan);
    } else {
      setCart((prev) => [
        ...prev,
        {
          id: item.id,
          name: item.name,
          sku: item.sku,
          sellPriceHT: item.sellPriceHT,
          sellPriceTTC: item.sellPriceTTC,
          tvaRate: item.tvaRate || 20,
          quantity: 1,
          kind: 'stock',
          maxStock: item.quantity,
        },
      ]);
      triggerScanAlertForStock(item, 1, fromScan);
    }
  };

  const addServiceToCart = (srv: CatalogServiceItem) => {
    if (zReport.status === 'closed') {
      showToast('error', 'Veuillez ouvrir la session de caisse avant de saisir une vente.');
      return;
    }
    if (srv.posUnavailable) {
      showToast('error', `${srv.name} est temporairement indisponible en caisse.`);
      return;
    }
    const lineId = `srv_${srv.id}`;
    const existing = cart.find((c) => c.id === lineId);
    if (existing) {
      setCart((prev) =>
        prev.map((c) => (c.id === lineId ? { ...c, quantity: c.quantity + 1 } : c))
      );
    } else {
      const priceTTC = srv.priceTTC;
      const priceHT = srv.priceHT > 0 ? srv.priceHT : Number((priceTTC / 1.2).toFixed(2));
      setCart((prev) => [
        ...prev,
        {
          id: lineId,
          name: `${srv.name}${srv.model ? ` (${srv.brand} ${srv.model})` : ''}`,
          sku: `SRV-${srv.category.slice(0, 4).toUpperCase()}`,
          sellPriceHT: priceHT,
          sellPriceTTC: priceTTC,
          tvaRate: 20,
          quantity: 1,
          kind: 'service',
        },
      ]);
    }
    if (srv.warrantyMonths !== undefined) {
      setScanAlert({
        itemName: srv.name,
        warrantyNote:
          srv.warrantyMonths === 0
            ? 'Sans garantie'
            : `Garantie prestation ${srv.warrantyMonths} mois`,
        warrantyNone: srv.warrantyMonths === 0,
      });
    }
  };

  const handleBarcodeEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !searchQuery.trim()) return;
    // 1. Check loyalty card barcode first so scanning a client card anywhere on POS selects the client automatically
    const loyaltyClient = findClientByLoyaltyCode(allClients, searchQuery);
    if (loyaltyClient) {
      e.preventDefault();
      setSelectedClient(loyaltyClient);
      setClientSearch('');
      setSearchQuery('');
      showToast(
        'success',
        `Client fidélité ajouté : ${getClientDisplayName(loyaltyClient)} (${loyaltyClient.loyaltyPoints || 0} pts)`
      );
      return;
    }

    const q = searchQuery.trim().toLowerCase();
    // Search all boutique items so scanning an unavailable/out-of-stock item gives clear feedback
    const exactMatch = boutiqueInventory.find(
      (i) => (i.barcode && i.barcode.toLowerCase() === q) || i.sku.toLowerCase() === q
    );
    if (exactMatch) {
      e.preventDefault();
      addStockToCart(exactMatch, true);
      setSearchQuery('');
      if (!exactMatch.posUnavailable && exactMatch.quantity > 0) {
        showToast('success', `Article ajouté : ${exactMatch.name}`);
      }
    }
  };

  const updateCartQty = (lineId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.id !== lineId) return c;
          const nextQty = c.quantity + delta;
          if (nextQty <= 0) return null;
          if (c.kind === 'stock' && c.maxStock !== undefined && nextQty > c.maxStock) {
            showToast('info', `Stock maximum disponible : ${c.maxStock}`);
            return c;
          }
          return { ...c, quantity: nextQty };
        })
        .filter(Boolean) as POSCartLineItem[]
    );
  };

  const removeFromCart = (lineId: string) => {
    setCart((prev) => prev.filter((c) => c.id !== lineId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscountPercent(0);
    setAppliedCreditNote(null);
    setAppliedVoucher(null);
    setActiveAdjustmentPanel(null);
  };

  // Totals
  const grossHT = useMemo(
    () => Number(cart.reduce((sum, c) => sum + c.sellPriceHT * c.quantity, 0).toFixed(2)),
    [cart]
  );
  const grossTTC = useMemo(
    () => Number(cart.reduce((sum, c) => sum + c.sellPriceTTC * c.quantity, 0).toFixed(2)),
    [cart]
  );
  const discountFactor = 1 - Math.min(100, Math.max(0, discountPercent)) / 100;
  const totalTTC =
    discountPercent > 0 ? Number((grossTTC * discountFactor).toFixed(2)) : grossTTC;
  const discountAmount =
    discountPercent > 0 ? Number((grossTTC - totalTTC).toFixed(2)) : 0;
  const totalHT =
    discountPercent > 0 ? Number((grossHT * discountFactor).toFixed(2)) : grossHT;
  const totalTVA = Number((totalTTC - totalHT).toFixed(2));
  const creditNoteDiscount = appliedCreditNote
    ? Number(Math.min(totalTTC, appliedCreditNote.remainingAmountTTC).toFixed(2))
    : 0;
  const voucherDiscount = appliedVoucher
    ? Number(
        Math.min(Math.max(0, totalTTC - creditNoteDiscount), appliedVoucher.remainingAmount).toFixed(2)
      )
    : 0;
  const netPayableTTC = Number(
    Math.max(0, totalTTC - creditNoteDiscount - voucherDiscount).toFixed(2)
  );
  const totalQty = cart.reduce((sum, c) => sum + c.quantity, 0);
  const changeDue = Number(Math.max(0, cashGiven - netPayableTTC).toFixed(2));

  // Handlers
  const handleOpenSession = () => {
    const val = Number(openingFloatInput);
    if (Number.isNaN(val) || val < 0) {
      showToast('error', 'Montant de fond de caisse invalide.');
      return;
    }
    const opened = api.openCashRegisterSession(val);
    showToast(
      'success',
      `Session ouverte avec un fond de caisse de ${opened.cashOpeningDrawer.toFixed(2)} €`
    );
    triggerRefresh();
  };

  const handleProcessSale = () => {
    if (cart.length === 0) return;
    const chosenFamily: PaymentMethodFamily = activePaymentMethod?.family || 'card';
    const chosenLabel = activePaymentMethod?.label || 'Carte bancaire';
    if (netPayableTTC > 0 && chosenFamily === 'cash' && cashGiven < netPayableTTC) {
      showToast('error', 'Le montant remis en espèces est inférieur au total à encaisser.');
      return;
    }

    try {
      const effectiveMethod: PaymentMethodFamily | 'voucher' | 'avoir' =
        netPayableTTC === 0
          ? creditNoteDiscount > 0 && voucherDiscount === 0
            ? 'avoir'
            : voucherDiscount > 0
            ? 'voucher'
            : chosenFamily
          : chosenFamily;

      const sale = api.processPOSCheckout({
        items: cart,
        paymentMethod: effectiveMethod,
        paymentMethodId: activePaymentMethod?.id,
        paymentMethodLabel: chosenLabel,
        amountReceived: chosenFamily === 'cash' ? cashGiven : undefined,
        clientId: selectedClient?.id,
        clientName: selectedClient ? getClientDisplayName(selectedClient) : 'Client Comptoir',
        discountPercent: discountPercent > 0 ? discountPercent : undefined,
        creditNoteId: appliedCreditNote?.id,
        creditNoteCode: appliedCreditNote?.code,
        creditNoteAmountApplied: creditNoteDiscount > 0 ? creditNoteDiscount : undefined,
        voucherCode: appliedVoucher?.code,
        voucherAmountApplied: voucherDiscount > 0 ? voucherDiscount : undefined,
      });
      setReceiptSale(sale);
      clearCart();
      setShowCheckoutModal(false);
      showToast('success', `Ticket ${sale.saleNumber} encaissé (${sale.totalTTC.toFixed(2)} €).`);
      triggerRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Erreur lors de la validation du paiement.');
    }
  };

  const handleSaveMovement = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(movementAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      showToast('error', 'Veuillez saisir un montant valide supérieur à 0 €.');
      return;
    }
    try {
      api.addCashDrawerMovement(movementType, amt, movementReason);
      setShowMovementModal(false);
      setMovementAmount('');
      setMovementReason('');
      showToast(
        'success',
        `${movementType === 'in' ? 'Entrée' : 'Sortie'} de ${amt.toFixed(2)} € enregistrée en caisse.`
      );
      triggerRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Erreur lors du mouvement de caisse.');
    }
  };

  const handleSaveBankDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(bankDepositAmount);
    if (Number.isNaN(amt) || amt <= 0) {
      showToast('error', 'Montant de dépôt banque invalide.');
      return;
    }
    if (amt > zReport.cashClosingExpected) {
      showToast('error', 'Le dépôt dépasse le solde théorique disponible en caisse.');
      return;
    }
    try {
      api.addCashDrawerMovement('bank_deposit', amt, bankDepositNote);
      setShowBankDepositModal(false);
      setBankDepositAmount('');
      showToast('success', `Dépôt banque de ${amt.toFixed(2)} € déduit du tiroir-caisse.`);
      triggerRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Erreur lors du dépôt banque.');
    }
  };

  const handleApplyCreditNote = (codeOrId: string) => {
    const clean = codeOrId.trim().toUpperCase();
    if (!clean) return;
    const found = allCreditNotes.find(
      (cn) =>
        cn.status === 'active' &&
        cn.remainingAmountTTC > 0 &&
        (cn.id.toUpperCase() === clean || cn.creditNumber.toUpperCase() === clean)
    );
    if (!found) {
      showToast('error', 'Avoir introuvable ou solde épuisé.');
      return;
    }
    setAppliedCreditNote({
      id: found.id,
      code: found.creditNumber,
      remainingAmountTTC: found.remainingAmountTTC,
    });
    setCreditNoteCodeInput('');
    setActiveAdjustmentPanel(null);
    showToast(
      'success',
      `Avoir ${found.creditNumber} appliqué (solde disponible : ${found.remainingAmountTTC.toFixed(2)} €).`
    );
  };

  const handleApplyVoucherCode = (codeOrId: string) => {
    const clean = codeOrId.trim().toUpperCase();
    if (!clean) return;
    const todayStr = new Date().toISOString().slice(0, 10);
    const found = allVouchers.find(
      (v) =>
        (v.code.toUpperCase() === clean || v.id.toUpperCase() === clean) &&
        v.status === 'valid' &&
        v.remainingAmount > 0 &&
        (!v.expiresAt || v.expiresAt.slice(0, 10) >= todayStr)
    );
    if (!found) {
      showToast('error', "Bon d'achat introuvable, expiré ou déjà utilisé.");
      return;
    }
    setAppliedVoucher({
      id: found.id,
      code: found.code,
      remainingAmount: found.remainingAmount,
    });
    setVoucherCodeInput('');
    setActiveAdjustmentPanel(null);
    showToast(
      'success',
      `Bon d'achat ${found.code} appliqué (solde disponible : ${found.remainingAmount.toFixed(2)} €).`
    );
  };

  const handleApplyDiscountPercent = (pct: number) => {
    if (Number.isNaN(pct) || pct < 0 || pct > 100) {
      showToast('error', 'Le pourcentage de réduction doit être compris entre 0 % et 100 %.');
      return;
    }
    const cleanPct = Number(pct.toFixed(2));
    setDiscountPercent(cleanPct);
    setActiveAdjustmentPanel(null);
    if (cleanPct === 0) {
      showToast('info', 'Pourcentage de réduction retiré.');
    } else {
      showToast('success', `Réduction de ${cleanPct} % appliquée au panier.`);
    }
  };

  const handleAddFreeLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (zReport.status === 'closed') {
      showToast('error', 'Ouvrez la session de caisse pour ajouter une ligne libre.');
      return;
    }
    const ttc = Number(freeLinePriceTTC);
    if (!freeLineName.trim() || Number.isNaN(ttc) || ttc <= 0) {
      showToast('error', 'Veuillez renseigner un libellé et un prix TTC valide.');
      return;
    }
    const qty = Math.max(1, Number(freeLineQty) || 1);
    const ht = Number((ttc / (1 + freeLineTva / 100)).toFixed(2));
    const line: POSCartLineItem = {
      id: `free_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: freeLineName.trim(),
      sku: 'LIGNE-LIBRE',
      sellPriceHT: ht,
      sellPriceTTC: Number(ttc.toFixed(2)),
      tvaRate: freeLineTva,
      quantity: qty,
      kind: 'custom',
    };
    setCart((prev) => [...prev, line]);
    setShowFreeLineModal(false);
    setFreeLineName('');
    setFreeLinePriceTTC('');
    setFreeLineQty(1);
    showToast('success', `Ligne libre "${line.name}" ajoutée au panier.`);
  };

  const handleConfirmHoldCart = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;
    api.holdCart({
      items: cart,
      clientId: selectedClient?.id,
      clientName: selectedClient ? getClientDisplayName(selectedClient) : 'Client Comptoir',
      note: holdNoteInput.trim() || undefined,
    });
    clearCart();
    setSelectedClient(null);
    setHoldNoteInput('');
    setShowHoldModal(false);
    showToast('info', 'Panier mis en attente. Vous pouvez le reprendre à tout moment.');
    triggerRefresh();
  };

  const handleResumeHeldCart = (held: POSHeldCart) => {
    if (cart.length > 0) {
      api.holdCart({
        items: cart,
        clientId: selectedClient?.id,
        clientName: selectedClient ? getClientDisplayName(selectedClient) : 'Client Comptoir',
        note: 'Sauvegarde auto avant reprise',
      });
    }
    setCart(held.items);
    if (held.clientId) {
      const matched = allClients.find((c) => c.id === held.clientId) || null;
      setSelectedClient(matched);
    } else {
      setSelectedClient(null);
    }
    api.deleteHeldCart(held.id);
    setShowHeldListModal(false);
    showToast('success', 'Panier repris dans la caisse.');
    triggerRefresh();
  };

  const handleProcessRefund = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(refundAmountInput);
    if (Number.isNaN(amt) || amt <= 0) {
      showToast('error', 'Montant de remboursement invalide.');
      return;
    }
    const chosenRefundPm =
      configuredPaymentMethods.find((m) => m.id === refundMethodId) || configuredPaymentMethods[0];
    try {
      const { creditNote } = api.refundPOSSale({
        saleId: refundSaleId || undefined,
        amountTTC: amt,
        paymentMethod: chosenRefundPm?.family || 'cash',
        paymentMethodLabel: chosenRefundPm?.label || 'Espèces',
        reason: refundReason,
      });
      setShowRefundModal(false);
      setRefundAmountInput('');
      setRefundSaleId('');
      showToast(
        'success',
        `Remboursement ${creditNote.creditNumber} enregistré (-${amt.toFixed(2)} €).`
      );
      triggerRefresh();
    } catch (err: any) {
      showToast('error', err?.message || 'Erreur lors du remboursement.');
    }
  };

  const handleCloseZReport = () => {
    const closed = api.closeZReport(actualCashInput, bankDepositAtCloseInput);
    setShowZReportModal(false);
    showToast(
      'success',
      `Clôture Z validée. Fond conservé pour la prochaine ouverture : ${(closed.carryoverFloatNextSession ?? closed.cashClosingActual).toFixed(2)} €.`
    );
    triggerRefresh();
  };

  const handleQuickCreateClient = (e: React.FormEvent) => {
    e.preventDefault();
    setNewClientError(null);

    if (newClientForm.clientType === 'professionnel') {
      if (!newClientForm.company.trim() || !newClientForm.phone.trim()) {
        setNewClientError(
          'Veuillez renseigner la raison sociale (société) et le téléphone principal du client professionnel.'
        );
        return;
      }
    } else if (
      !newClientForm.firstName.trim() ||
      !newClientForm.lastName.trim() ||
      !newClientForm.phone.trim()
    ) {
      setNewClientError('Veuillez renseigner au minimum le prénom, le nom et le téléphone.');
      return;
    }

    const created = api.createClient({
      clientType: newClientForm.clientType,
      civility: newClientForm.civility,
      firstName: newClientForm.firstName.trim(),
      lastName: newClientForm.lastName.trim(),
      company:
        newClientForm.clientType === 'professionnel'
          ? newClientForm.company.trim() || undefined
          : undefined,
      siret:
        newClientForm.clientType === 'professionnel'
          ? newClientForm.siret.trim() || undefined
          : undefined,
      tvaIntracom:
        newClientForm.clientType === 'professionnel'
          ? newClientForm.tvaIntracom.trim() || computeFrTvaIntracom(newClientForm.siret) || undefined
          : undefined,
      phone: newClientForm.phone.trim(),
      secondaryPhone: newClientForm.secondaryPhone.trim() || undefined,
      email: newClientForm.email.trim(),
      address: newClientForm.address.trim(),
      addressComplement: newClientForm.addressComplement.trim() || undefined,
      postalCode: newClientForm.postalCode.trim(),
      city: newClientForm.city.trim(),
      internalNotes: newClientForm.internalNotes.trim() || undefined,
      rgpdConsentDate: new Date().toISOString(),
    });
    setSelectedClient(created);
    setNewClientForm(INITIAL_POS_CLIENT_FORM);
    setNewClientError(null);
    setShowNewClientModal(false);
    setClientSearch('');
    showToast('success', `Client ${getClientDisplayName(created)} créé et sélectionné.`);
    triggerRefresh();
  };

  const sessionSales = zReport.sessionSales || [];
  const cashMovements = zReport.cashMovements || [];
  const nextOpeningCarryoverPreview = Math.max(
    0,
    Number((actualCashInput - Math.min(actualCashInput, bankDepositAtCloseInput)).toFixed(2))
  );

  return (
    <div className="space-y-4">
      {/* Toast Notification Banner */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 flex items-center gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold transition-all ${
            toast.type === 'success'
              ? 'bg-slate-900 text-slate-200 border-slate-900'
              : toast.type === 'error'
              ? 'bg-rose-950 text-rose-50 border-rose-700'
              : 'bg-slate-900 text-white border-slate-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-slate-500 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-slate-500 shrink-0" />
          )}
          <span>{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="ml-2 opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Top Header */}
      <PageHeader
        tab="pos"
        icon={
          <div className="p-2 rounded-lg bg-slate-900 text-white">
            <Monitor className="w-4 h-4" />
          </div>
        }
      />

      {/* Register Status & Action Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-[0_1px_2px_rgba(15,23,42,0.03)] px-5 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {zReport.status === 'open' ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50/70 text-emerald-800 border border-emerald-200/70">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              Session ouverte
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50/60 text-rose-800 border border-rose-200/70">
              <Lock className="w-3 h-3 text-rose-500" />
              Session fermée
            </span>
          )}

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-sky-50/70 text-sky-900 border border-sky-200/70 font-mono text-xs font-bold tabular-nums">
            <Banknote className="w-3.5 h-3.5 text-sky-600" />
            <span>Caisse : {zReport.cashClosingExpected.toFixed(2)} €</span>
          </div>

          <div className="hidden md:flex items-center gap-1.5 text-xs text-slate-500 pl-2 border-l border-slate-200">
            <span className="font-medium text-slate-700">{shopInfo.name || 'Boutique SAV'}</span>
            <span>·</span>
            <span>{currentUser.name}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={zReport.status === 'closed'}
            onClick={() => {
              setMovementType('in');
              setMovementAmount('');
              setMovementReason('');
              setShowMovementModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-teal-200/60 bg-teal-50/50 hover:bg-teal-100/60 text-teal-800 text-xs font-medium transition-colors disabled:opacity-40"
          >
            <ArrowUpDown className="w-3.5 h-3.5 text-teal-600" />
            <span>Mouvement</span>
          </button>

          <button
            type="button"
            disabled={cart.length === 0 || zReport.status === 'closed'}
            onClick={() => setShowHoldModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-200/60 bg-amber-50/50 hover:bg-amber-100/60 text-amber-800 text-xs font-medium transition-colors disabled:opacity-40"
          >
            <PauseCircle className="w-3.5 h-3.5 text-amber-600" />
            <span>Mettre en attente</span>
          </button>

          <button
            type="button"
            onClick={() => setShowHeldListModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-orange-200/60 bg-orange-50/50 hover:bg-orange-100/60 text-orange-800 text-xs font-medium transition-colors"
          >
            <Layers className="w-3.5 h-3.5 text-orange-600" />
            <span>En attente</span>
            {heldCarts.length > 0 && (
              <span className="px-1.5 py-0.2 rounded-full bg-orange-500 text-white text-[10px] font-bold">
                {heldCarts.length}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={sessionSales.length === 0}
            onClick={() => {
              if (sessionSales.length === 1) {
                setReceiptSale(sessionSales[0]);
              } else {
                setShowReprintModal(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-violet-200/60 bg-violet-50/50 hover:bg-violet-100/60 text-violet-800 text-xs font-medium transition-colors disabled:opacity-40"
          >
            <Printer className="w-3.5 h-3.5 text-violet-600" />
            <span>Réimprimer</span>
          </button>

          <button
            type="button"
            disabled={zReport.status === 'closed'}
            onClick={() => {
              setRefundSaleId(sessionSales[0]?.id || '');
              setRefundAmountInput(sessionSales[0] ? String(sessionSales[0].totalTTC) : '');
              setShowRefundModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-rose-200/60 bg-rose-50/50 hover:bg-rose-100/60 text-rose-700 text-xs font-medium transition-colors disabled:opacity-40"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-500" />
            <span>Rembourser</span>
          </button>

          <button
            type="button"
            disabled={zReport.status === 'closed'}
            onClick={() => {
              setBankDepositAmount('');
              setShowBankDepositModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-200/60 bg-blue-50/50 hover:bg-blue-100/60 text-blue-800 text-xs font-medium transition-colors disabled:opacity-40"
          >
            <Landmark className="w-3.5 h-3.5 text-blue-600" />
            <span>Dépôt banque</span>
          </button>

          <button
            type="button"
            onClick={() => setShowXReportModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-indigo-200/60 bg-indigo-50/50 hover:bg-indigo-100/60 text-indigo-800 text-xs font-medium transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-indigo-600" />
            <span>X-Report</span>
          </button>

          <button
            type="button"
            onClick={() => setShowAuditIntegrityModal(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-emerald-200/70 bg-emerald-50/50 hover:bg-emerald-100/60 text-emerald-800 text-xs font-medium transition-colors cursor-pointer"
            title="Vérifier l'intégrité SHA-256 du chaînage NF525 (Art. 286 CGI)"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            <span>Intégrité</span>
          </button>

          {zReport.status === 'open' ? (
            <button
              type="button"
              onClick={() => {
                setActualCashInput(zReport.cashClosingExpected);
                setBankDepositAtCloseInput(0);
                setShowZReportModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-purple-200/70 bg-purple-50/60 hover:bg-purple-100/70 text-purple-800 text-xs font-semibold transition-colors shadow-2xs"
            >
              <Lock className="w-3.5 h-3.5 text-purple-600" />
              <span>Clôturer</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleOpenSession}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-900 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors shadow-2xs"
            >
              <Unlock className="w-3.5 h-3.5 text-white" />
              <span>Ouvrir la caisse</span>
            </button>
          )}
        </div>
      </div>

      {/* Closed Register Opening Prompt (Automatic Previous Closing Float Carryover) */}
      {zReport.status === 'closed' && (
        <div className="pos-closed-banner bg-gradient-to-r from-rose-50/40 via-white to-emerald-50/40 rounded-xl border border-rose-200/70 shadow-2xs p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-rose-50/80 text-rose-800 border border-rose-200/70 text-xs font-semibold">
              <Lock className="w-3.5 h-3.5 text-rose-500" />
              <span>
                {zReport.closedAt
                  ? `Session clôturée le ${new Date(zReport.closedAt).toLocaleString('fr-FR')}`
                  : 'Caisse fermée par défaut'}
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900">
              {zReport.closedAt
                ? 'Ouverture de caisse avec reprise du fond de fermeture précédent'
                : 'Ouvrir la session de caisse'}
            </h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              {zReport.closedAt ? (
                <>
                  Le montant laissé en caisse lors de la clôture précédente (
                  <span className="font-bold font-mono text-sky-800">
                    {previousClosingFloat.toFixed(2)} €
                  </span>
                  ) est automatiquement repris comme fond initial pour la nouvelle session.
                </>
              ) : (
                'La caisse est fermée tant que vous ne l’ouvrez pas manuellement. Renseignez votre fond de caisse initial puis cliquez sur « Ouvrir la caisse ».'
              )}
            </p>
          </div>

          <div className="w-full md:w-auto flex flex-col sm:flex-row items-stretch sm:items-end gap-3 bg-emerald-50/40 p-4 rounded-xl border border-emerald-200/60">
            <div>
              <label className="block text-[11px] font-semibold text-emerald-900/80 mb-1">
                Fond de caisse d'ouverture (€)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={openingFloatInput}
                onChange={(e) => setOpeningFloatInput(Number(e.target.value))}
                className="w-full sm:w-44 px-3 py-2 rounded-lg border border-emerald-200/80 bg-white font-mono font-bold text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-200/60 focus:border-emerald-300"
              />
            </div>
            <button
              type="button"
              onClick={handleOpenSession}
              className="px-5 py-2.5 rounded-lg border border-slate-900 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-2xs transition-colors whitespace-nowrap"
            >
              <Unlock className="w-4 h-4 text-white" />
              <span>Ouvrir la caisse ({Number(openingFloatInput || 0).toFixed(2)} €)</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Split View: Catalog Left (8 cols) & Cart Right (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Search, Mode Tabs & Tactile Catalog */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
            {/* Search Input (F2) */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Rechercher produit, code-barres ou carte fidélité... (F2)"
                value={searchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  if (isLoyaltyBarcodeFormat(next)) {
                    const matchedClient = findClientByLoyaltyCode(allClients, next);
                    if (matchedClient) {
                      setSelectedClient(matchedClient);
                      setClientSearch('');
                      setSearchQuery('');
                      showToast(
                        'success',
                        `Client fidélité ajouté : ${getClientDisplayName(matchedClient)} (${matchedClient.loyaltyPoints || 0} pts)`
                      );
                      return;
                    }
                  }
                  setSearchQuery(next);
                }}
                onKeyDown={handleBarcodeEnter}
                className="w-full text-xs pl-10 pr-10 py-2.5 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15 focus:border-slate-400"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Catalog Tabs + En stock + + Ligne libre + Tactile */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setCatalogTab('stock');
                    setSelectedCategory(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    catalogTab === 'stock'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                  }`}
                >
                  <Package className="w-3.5 h-3.5" />
                  <span>Stock</span>
                </button>

                {catalogTab === 'stock' && (
                  <button
                    type="button"
                    onClick={() => setOnlyInStock((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      onlyInStock
                        ? 'bg-slate-50 text-slate-900 border-slate-300'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {onlyInStock && <Check className="w-3 h-3" />}
                    <span>En stock</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setCatalogTab('services');
                    setSelectedCategory(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    catalogTab === 'services'
                      ? 'bg-slate-900 text-white shadow-2xs'
                      : 'bg-slate-100 text-slate-600 hover:text-slate-900 hover:bg-slate-200'
                  }`}
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Services</span>
                </button>

                {((catalogTab === 'stock' && unavailableStockCount > 0) ||
                  (catalogTab === 'services' && unavailableServiceCount > 0)) && (
                  <button
                    type="button"
                    onClick={() => setShowUnavailable((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      showUnavailable
                        ? 'bg-rose-50/80 text-rose-800 border-rose-200/80'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                    title="Afficher ou masquer les articles marqués indisponibles"
                  >
                    <EyeOff className="w-3 h-3" />
                    <span>
                      Indispo ({catalogTab === 'stock' ? unavailableStockCount : unavailableServiceCount})
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={zReport.status === 'closed'}
                  onClick={() => setShowFreeLineModal(true)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ligne libre</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setReorderMode((v) => !v);
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    reorderMode
                      ? 'bg-violet-50/90 text-violet-800 border-violet-200/90'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                  title="Réorganiser l'ordre des boutons produits par glisser-déposer"
                >
                  <GripVertical className="w-3.5 h-3.5" />
                  <span>{reorderMode ? 'Terminer' : 'Réorganiser'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setTactileMode((v) => !v);
                    setSelectedCategory(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    tactileMode
                      ? 'bg-slate-50 text-slate-900 border-slate-300'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Tactile</span>
                </button>
              </div>
            </div>

            {/* Discreet Scan Alert Banner (Stock critique / Fin de lot / Garantie) */}
            {scanAlert && (
              <div
                className={`flex items-start justify-between gap-2.5 px-3 py-2 rounded-lg border text-[11px] transition-all ${
                  scanAlert.stockSeverity === 'critical'
                    ? 'bg-rose-50/80 border-rose-200/80 text-rose-900'
                    : scanAlert.stockSeverity === 'warning'
                    ? 'bg-amber-50/80 border-amber-200/80 text-amber-900'
                    : 'bg-blue-50/60 border-blue-200/70 text-slate-800'
                }`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                  <span className="font-semibold truncate">{scanAlert.itemName}</span>
                  {scanAlert.stockNote && (
                    <span className="inline-flex items-center gap-1 font-medium">
                      <AlertTriangle
                        className={`w-3.5 h-3.5 shrink-0 ${
                          scanAlert.stockSeverity === 'critical' ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      />
                      <span>{scanAlert.stockNote}</span>
                    </span>
                  )}
                  {scanAlert.warrantyNote && (
                    <span
                      className={`inline-flex items-center gap-1 ${
                        scanAlert.warrantyNone ? 'text-amber-800 font-medium' : 'text-slate-600'
                      }`}
                    >
                      {scanAlert.warrantyNone ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      ) : (
                        <ShieldCheck className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                      )}
                      <span>{scanAlert.warrantyNote}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setScanAlert(null)}
                  className="text-slate-400 hover:text-slate-700 shrink-0"
                  title="Fermer l'alerte"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Reorder Mode Helper Bar */}
            {reorderMode && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-violet-50/60 border border-violet-200/70 text-[11px] text-violet-900">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <GripVertical className="w-3.5 h-3.5 text-violet-600" />
                  Glissez-déposez les cartes pour personnaliser l’ordre en caisse.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    api.reorderPosItems(catalogTab, null);
                    triggerRefresh();
                    showToast('info', 'Ordre par défaut rétabli.');
                  }}
                  className="font-semibold text-violet-700 hover:text-violet-900 underline cursor-pointer"
                >
                  Réinitialiser l’ordre
                </button>
              </div>
            )}
          </div>

          {/* Tactile Breadcrumb */}
          {tactileMode && !searchQuery.trim() && (
            <div className="flex items-center gap-1.5 text-xs text-slate-500 px-1">
              <button
                type="button"
                onClick={() => setSelectedCategory(null)}
                className={`inline-flex items-center gap-1 hover:text-slate-900 font-medium ${
                  !selectedCategory ? 'text-slate-900 font-semibold' : ''
                }`}
              >
                {selectedCategory && <ChevronLeft className="w-3.5 h-3.5" />}
                <span>{catalogTab === 'stock' ? 'Stock' : 'Services'}</span>
              </button>
              {selectedCategory && (
                <>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-900">
                    {selectedCategory === '__ALL__' ? 'Tout voir' : selectedCategory}
                  </span>
                </>
              )}
            </div>
          )}

          {/* Tactile Category Folder Tiles (Root Level) */}
          {tactileMode && !reorderMode && !searchQuery.trim() && !selectedCategory ? (
            catalogTab === 'stock' ? (
              stockCategories.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
                  Aucun article disponible dans le stock{onlyInStock ? ' (filtre "En stock" actif)' : ''}.
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {stockCategories.map((cat) => (
                    <button
                      type="button"
                      key={cat.name}
                      onClick={() => setSelectedCategory(cat.name)}
                      className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-900 hover:shadow-xs text-left transition-all flex flex-col justify-between min-h-[88px] group"
                    >
                      <div className="font-semibold text-xs text-slate-900 truncate">
                        {cat.name}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mt-4">
                        <span>
                          {cat.count} article{cat.count > 1 ? 's' : ''}
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900 transition-colors" />
                      </div>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => setSelectedCategory('__ALL__')}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50 hover:border-slate-900 hover:bg-white text-left transition-all flex flex-col justify-between min-h-[88px] group"
                  >
                    <div className="font-semibold text-xs text-slate-900">Tout voir</div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-4">
                      <span>
                        {stockItems.length} article{stockItems.length > 1 ? 's' : ''}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900 transition-colors" />
                    </div>
                  </button>
                </div>
              )
            ) : serviceCategories.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
                Aucune prestation enregistrée dans le catalogue services.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {serviceCategories.map((cat) => (
                  <button
                    type="button"
                    key={cat.name}
                    onClick={() => setSelectedCategory(cat.name)}
                    className="p-4 rounded-xl border border-slate-200 bg-white hover:border-slate-900 hover:shadow-xs text-left transition-all flex flex-col justify-between min-h-[88px] group"
                  >
                    <div className="font-semibold text-xs text-slate-900 truncate">{cat.name}</div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mt-4">
                      <span>
                        {cat.count} service{cat.count > 1 ? 's' : ''}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900 transition-colors" />
                    </div>
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setSelectedCategory('__ALL__')}
                  className="p-4 rounded-xl border border-slate-200 bg-slate-50 hover:border-slate-900 hover:bg-white text-left transition-all flex flex-col justify-between min-h-[88px] group"
                >
                  <div className="font-semibold text-xs text-slate-900">Tout voir</div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 mt-4">
                    <span>
                      {catalogServices.length} service{catalogServices.length > 1 ? 's' : ''}
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-slate-900 transition-colors" />
                  </div>
                </button>
              </div>
            )
          ) : catalogTab === 'stock' ? (
            /* Stock Products Grid */
            filteredStockItems.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
                Aucun article trouvé pour cette recherche ou catégorie.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredStockItems.map((item) => {
                  const inCart =
                    cart.find((c) => c.id === item.id && c.kind === 'stock')?.quantity || 0;
                  const isOut = item.quantity <= 0;
                  const isUnavailable = Boolean(item.posUnavailable);
                  const isLow = !isOut && item.quantity <= (item.minThreshold || 3);
                  const isDragOver = reorderMode && dragOverId === item.id && draggedId !== item.id;
                  return (
                    <div
                      key={item.id}
                      role="button"
                      tabIndex={0}
                      draggable={reorderMode}
                      onDragStart={() => {
                        if (!reorderMode) return;
                        setDraggedId(item.id);
                      }}
                      onDragOver={(e) => {
                        if (!reorderMode) return;
                        e.preventDefault();
                        if (dragOverId !== item.id) setDragOverId(item.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverId === item.id) setDragOverId(null);
                      }}
                      onDrop={(e) => {
                        if (!reorderMode) return;
                        e.preventDefault();
                        handleDropReorder('stock', item.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOverId(null);
                      }}
                      onClick={() => {
                        if (reorderMode) return;
                        if (isUnavailable) {
                          showToast('error', `${item.name} est indisponible en caisse.`);
                          return;
                        }
                        if (isOut || zReport.status === 'closed') return;
                        addStockToCart(item);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (reorderMode || isOut || zReport.status === 'closed') return;
                          addStockToCart(item);
                        }
                      }}
                      className={`group relative p-3.5 rounded-xl border text-left flex flex-col justify-between transition-all select-none ${
                        isDragOver
                          ? 'border-violet-400 border-dashed bg-violet-50/50 scale-[1.01]'
                          : draggedId === item.id
                          ? 'opacity-45 border-violet-300'
                          : isUnavailable
                          ? 'bg-rose-50/35 border-rose-200/70 opacity-75 cursor-pointer'
                          : isOut || zReport.status === 'closed'
                          ? 'bg-slate-50 border-slate-200 opacity-55 cursor-not-allowed'
                          : reorderMode
                          ? 'bg-white border-violet-200/80 hover:border-violet-400 cursor-grab active:cursor-grabbing'
                          : 'bg-white border-slate-200 hover:border-slate-900 hover:shadow-xs active:scale-[0.98] cursor-pointer'
                      }`}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-1 mb-1">
                          <span className="text-[10px] text-slate-400 font-mono truncate inline-flex items-center gap-1 min-w-0">
                            {reorderMode && (
                              <GripVertical className="w-3 h-3 text-violet-500 shrink-0" />
                            )}
                            <span className="truncate">{item.sku}</span>
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {isUnavailable ? (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-rose-100/80 text-rose-700 border border-rose-200/70">
                                Indispo
                              </span>
                            ) : (
                              <span
                                className={`text-[10px] font-mono px-1.5 py-0.2 rounded font-semibold ${
                                  isLow
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200/70'
                                    : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {item.quantity}
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={(e) =>
                                handleTogglePosUnavailable(e, 'stock', item.id, item.name)
                              }
                              title={
                                isUnavailable
                                  ? 'Rendre disponible en caisse'
                                  : 'Marquer indisponible en caisse (1 clic)'
                              }
                              className={`p-1 rounded-md border transition-all cursor-pointer ${
                                isUnavailable
                                  ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-white border-slate-200/80 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/70 opacity-0 group-hover:opacity-100 focus:opacity-100'
                              }`}
                            >
                              {isUnavailable ? (
                                <Eye className="w-3 h-3" />
                              ) : (
                                <EyeOff className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="font-semibold text-xs text-slate-900 line-clamp-2 leading-snug">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 truncate">
                          <span className="truncate">{item.category}</span>
                          {item.warrantyMonths === 0 && (
                            <span className="text-[9px] text-amber-700 shrink-0">· Sans gar.</span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-100">
                        <span className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                          {item.sellPriceTTC.toFixed(2)} €
                        </span>
                        {inCart > 0 && (
                          <span className="text-xs font-bold text-white bg-slate-900 px-2 py-0.5 rounded-full font-mono">
                            ×{inCart}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            /* Services Grid */
            filteredServices.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-xs text-slate-500">
                Aucune prestation trouvée.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {filteredServices.map((srv) => {
                  const inCart = cart.find((c) => c.id === `srv_${srv.id}`)?.quantity || 0;
                  const isUnavailable = Boolean(srv.posUnavailable);
                  const isDragOver = reorderMode && dragOverId === srv.id && draggedId !== srv.id;
                  return (
                    <div
                      key={srv.id}
                      role="button"
                      tabIndex={0}
                      draggable={reorderMode}
                      onDragStart={() => {
                        if (!reorderMode) return;
                        setDraggedId(srv.id);
                      }}
                      onDragOver={(e) => {
                        if (!reorderMode) return;
                        e.preventDefault();
                        if (dragOverId !== srv.id) setDragOverId(srv.id);
                      }}
                      onDragLeave={() => {
                        if (dragOverId === srv.id) setDragOverId(null);
                      }}
                      onDrop={(e) => {
                        if (!reorderMode) return;
                        e.preventDefault();
                        handleDropReorder('services', srv.id);
                      }}
                      onDragEnd={() => {
                        setDraggedId(null);
                        setDragOverId(null);
                      }}
                      onClick={() => {
                        if (reorderMode) return;
                        if (isUnavailable) {
                          showToast('error', `${srv.name} est indisponible en caisse.`);
                          return;
                        }
                        if (zReport.status === 'closed') return;
                        addServiceToCart(srv);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          if (reorderMode || zReport.status === 'closed') return;
                          addServiceToCart(srv);
                        }
                      }}
                      className={`group relative p-3.5 rounded-xl border text-left flex flex-col justify-between transition-all select-none ${
                        isDragOver
                          ? 'border-violet-400 border-dashed bg-violet-50/50 scale-[1.01]'
                          : draggedId === srv.id
                          ? 'opacity-45 border-violet-300'
                          : isUnavailable
                          ? 'bg-rose-50/35 border-rose-200/70 opacity-75 cursor-pointer'
                          : zReport.status === 'closed'
                          ? 'bg-slate-50 border-slate-200 opacity-50 cursor-not-allowed'
                          : reorderMode
                          ? 'bg-white border-violet-200/80 hover:border-violet-400 cursor-grab active:cursor-grabbing'
                          : 'bg-white border-slate-200 hover:border-slate-900 hover:shadow-xs active:scale-[0.98] cursor-pointer'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-900 bg-slate-50 px-1.5 py-0.5 rounded truncate">
                            {reorderMode && (
                              <GripVertical className="w-3 h-3 text-violet-500 shrink-0" />
                            )}
                            <span className="truncate">{srv.category}</span>
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            {isUnavailable ? (
                              <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-rose-100/80 text-rose-700 border border-rose-200/70">
                                Indispo
                              </span>
                            ) : srv.brand ? (
                              <span className="text-[10px] text-slate-400 truncate max-w-[60px]">
                                {srv.brand}
                              </span>
                            ) : null}
                            <button
                              type="button"
                              onClick={(e) =>
                                handleTogglePosUnavailable(e, 'services', srv.id, srv.name)
                              }
                              title={
                                isUnavailable
                                  ? 'Rendre disponible en caisse'
                                  : 'Marquer indisponible en caisse (1 clic)'
                              }
                              className={`p-1 rounded-md border transition-all cursor-pointer ${
                                isUnavailable
                                  ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-700 hover:bg-emerald-100'
                                  : 'bg-white border-slate-200/80 text-slate-400 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50/70 opacity-0 group-hover:opacity-100 focus:opacity-100'
                              }`}
                            >
                              {isUnavailable ? (
                                <Eye className="w-3 h-3" />
                              ) : (
                                <EyeOff className="w-3 h-3" />
                              )}
                            </button>
                          </div>
                        </div>
                        <div className="font-semibold text-xs text-slate-900 line-clamp-2 leading-snug">
                          {srv.name}
                        </div>
                        {srv.model && (
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                            {srv.model}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-3 mt-2 border-t border-slate-100">
                        <span className="text-sm font-bold text-slate-900 font-mono tabular-nums">
                          {srv.priceTTC.toFixed(2)} €
                        </span>
                        {inCart > 0 && (
                          <span className="text-xs font-bold text-white bg-slate-900 px-2 py-0.5 rounded-full font-mono">
                            ×{inCart}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>

        {/* Right Column (4 cols): Cart, Client Selector & Encaisser */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-4 sticky top-4 flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="w-4 h-4 text-slate-800" />
              <h2 className="text-sm font-bold text-slate-900">Panier</h2>
              {totalQty > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-slate-900 text-white text-[10px] font-bold font-mono">
                  {totalQty}
                </span>
              )}
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs text-rose-600 hover:text-rose-800 font-medium"
              >
                Vider
              </button>
            )}
          </div>

          {/* Cart Items or Empty Placeholder */}
          {cart.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center text-center text-slate-400 space-y-2.5">
              <LayoutGrid className="w-8 h-8 text-slate-300" />
              <span className="text-xs font-medium">Sélectionnez un article</span>
            </div>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {cart.map((line) => (
                <div
                  key={line.id}
                  className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 text-xs flex items-center justify-between gap-2"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-semibold text-slate-900 truncate">{line.name}</span>
                      {line.kind !== 'stock' && (
                        <span className="text-[9px] font-bold uppercase px-1.5 py-0.2 rounded bg-slate-100 text-slate-900 shrink-0">
                          {line.kind === 'service'
                            ? 'Service'
                            : line.kind === 'giftcard'
                            ? 'Cadeau'
                            : 'Libre'}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {line.sellPriceTTC.toFixed(2)} € × {line.quantity} ={' '}
                      <span className="font-semibold text-slate-800">
                        {(line.sellPriceTTC * line.quantity).toFixed(2)} €
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.id, -1)}
                      className="w-6 h-6 rounded bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <span className="w-6 text-center font-bold font-mono tabular-nums">
                      {line.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(line.id, 1)}
                      className="w-6 h-6 rounded bg-white border border-slate-300 hover:bg-slate-100 flex items-center justify-center"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(line.id)}
                      className="p-1 text-slate-400 hover:text-rose-600 ml-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Applied Adjustments Chips */}
          {(discountAmount > 0 || appliedCreditNote || appliedVoucher) && (
            <div className="flex flex-wrap gap-1.5">
              {discountAmount > 0 && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 text-xs font-medium">
                  <Percent className="w-3.5 h-3.5" />
                  <span>
                    Remise {discountPercent}% (-{discountAmount.toFixed(2)} €)
                  </span>
                  <button
                    type="button"
                    onClick={() => setDiscountPercent(0)}
                    className="text-slate-700 hover:text-slate-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
              {appliedCreditNote && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 text-xs font-medium">
                  <FileText className="w-3.5 h-3.5" />
                  <span>
                    Avoir {appliedCreditNote.code} (-{creditNoteDiscount.toFixed(2)} €)
                  </span>
                  <button
                    type="button"
                    onClick={() => setAppliedCreditNote(null)}
                    className="text-slate-700 hover:text-slate-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
              {appliedVoucher && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 text-xs font-medium">
                  <Ticket className="w-3.5 h-3.5" />
                  <span>
                    Bon {appliedVoucher.code} (-{voucherDiscount.toFixed(2)} €)
                  </span>
                  <button
                    type="button"
                    onClick={() => setAppliedVoucher(null)}
                    className="text-slate-700 hover:text-slate-900"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              )}
            </div>
          )}

          {/* Totals Box + Line AFTER Net à payer for Avoir / Bon d'achat / Réduction % */}
          {cart.length > 0 && (
            <div className="p-3 bg-slate-100 rounded-lg space-y-1.5 font-mono text-xs tabular-nums border border-slate-200">
              <div className="flex justify-between text-slate-600">
                <span>Total HT :</span>
                <span>{totalHT.toFixed(2)} €</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>TVA :</span>
                <span>{totalTVA.toFixed(2)} €</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-slate-900 font-semibold">
                  <span>Réduction ({discountPercent}%) :</span>
                  <span>-{discountAmount.toFixed(2)} €</span>
                </div>
              )}
              {creditNoteDiscount > 0 && (
                <div className="flex justify-between text-slate-900 font-semibold">
                  <span>Avoir ({appliedCreditNote?.code}) :</span>
                  <span>-{creditNoteDiscount.toFixed(2)} €</span>
                </div>
              )}
              {voucherDiscount > 0 && (
                <div className="flex justify-between text-slate-900 font-semibold">
                  <span>Bon d'achat ({appliedVoucher?.code}) :</span>
                  <span>-{voucherDiscount.toFixed(2)} €</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-base text-slate-900 pt-1 border-t border-slate-300">
                <span>Net à payer :</span>
                <span>{netPayableTTC.toFixed(2)} €</span>
              </div>

              {/* Row directly after Net à payer: Avoir, Bon d'achat, Réduction % */}
              <div className="pt-2 border-t border-slate-200/80 space-y-2 font-sans">
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setActiveAdjustmentPanel((prev) => (prev === 'avoir' ? null : 'avoir'))
                    }
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                      activeAdjustmentPanel === 'avoir' || appliedCreditNote
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <FileText className="w-3 h-3 shrink-0" />
                    <span>Avoir</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveAdjustmentPanel((prev) =>
                        prev === 'bon_achat' ? null : 'bon_achat'
                      )
                    }
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                      activeAdjustmentPanel === 'bon_achat' || appliedVoucher
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Ticket className="w-3 h-3 shrink-0" />
                    <span>Bon d'achat</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveAdjustmentPanel((prev) =>
                        prev === 'reduction' ? null : 'reduction'
                      )
                    }
                    className={`inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border text-[11px] font-semibold transition-colors ${
                      activeAdjustmentPanel === 'reduction' || discountPercent > 0
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <Percent className="w-3 h-3 shrink-0" />
                    <span>Réduction %</span>
                  </button>
                </div>

                {activeAdjustmentPanel === 'avoir' && (
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={creditNoteCodeInput}
                        onChange={(e) => setCreditNoteCodeInput(e.target.value.toUpperCase())}
                        placeholder="N° Avoir (ex: AV-2026-0001)"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-slate-300 text-xs font-mono uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyCreditNote(creditNoteCodeInput)}
                        className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0"
                      >
                        Appliquer
                      </button>
                    </div>
                    {availableCreditNotes.length > 0 ? (
                      <div className="max-h-28 overflow-y-auto space-y-1">
                        {availableCreditNotes.map((cn) => (
                          <button
                            type="button"
                            key={cn.id}
                            onClick={() => handleApplyCreditNote(cn.id)}
                            className="w-full px-2 py-1.5 rounded border border-slate-200 hover:border-slate-400 hover:bg-slate-50/50 flex items-center justify-between text-left text-[11px]"
                          >
                            <span className="truncate">
                              <strong className="font-mono">{cn.creditNumber}</strong> ·{' '}
                              {cn.clientName}
                            </span>
                            <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                              {cn.remainingAmountTTC.toFixed(2)} €
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        Aucun avoir actif disponible.
                      </p>
                    )}
                  </div>
                )}

                {activeAdjustmentPanel === 'bon_achat' && (
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-2">
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={voucherCodeInput}
                        onChange={(e) => setVoucherCodeInput(e.target.value.toUpperCase())}
                        placeholder="Code bon d'achat (ex: BON-1234)"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-slate-300 text-xs font-mono uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyVoucherCode(voucherCodeInput)}
                        className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0"
                      >
                        Appliquer
                      </button>
                    </div>
                    {availableVouchers.length > 0 ? (
                      <div className="max-h-28 overflow-y-auto space-y-1">
                        {availableVouchers.map((v) => (
                          <button
                            type="button"
                            key={v.id}
                            onClick={() => handleApplyVoucherCode(v.code)}
                            className="w-full px-2 py-1.5 rounded border border-slate-200 hover:border-slate-400 hover:bg-slate-50/50 flex items-center justify-between text-left text-[11px]"
                          >
                            <span className="truncate">
                              <strong className="font-mono">{v.code}</strong> ·{' '}
                              {v.clientName || 'Client'}
                            </span>
                            <span className="font-mono font-bold text-slate-900 shrink-0 ml-2">
                              {v.remainingAmount.toFixed(2)} €
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-400">
                        Aucun bon d'achat valide disponible.
                      </p>
                    )}
                  </div>
                )}

                {activeAdjustmentPanel === 'reduction' && (
                  <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-2">
                    <div className="grid grid-cols-5 gap-1">
                      {[5, 10, 15, 20, 0].map((pct) => (
                        <button
                          type="button"
                          key={pct}
                          onClick={() => handleApplyDiscountPercent(pct)}
                          className={`py-1 rounded border text-[11px] font-bold font-mono ${
                            discountPercent === pct
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {pct === 0 ? '0%' : `-${pct}%`}
                        </button>
                      ))}
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        max="100"
                        value={discountPercentInput}
                        onChange={(e) => setDiscountPercentInput(e.target.value)}
                        placeholder="% personnalisé"
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded border border-slate-300 text-xs font-mono font-bold"
                      />
                      <button
                        type="button"
                        onClick={() => handleApplyDiscountPercent(Number(discountPercentInput))}
                        className="px-2.5 py-1.5 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0"
                      >
                        Appliquer %
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Bottom Client Selector Bar (Search + + + Comptoir) */}
          <div className="pt-2 border-t border-slate-100 space-y-2.5 relative">
            {selectedClient && (
              <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                <div className="flex items-center gap-1.5 text-slate-900 font-medium truncate">
                  <UserCheck className="w-3.5 h-3.5 text-slate-900 shrink-0" />
                  <span className="truncate">{getClientDisplayName(selectedClient)}</span>
                  <span className="text-slate-900 font-mono text-[11px] shrink-0">
                    {selectedClient.phone}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedClient(null)}
                  className="text-slate-900 hover:text-slate-900 ml-1"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Rechercher client (nom, tél, carte fidélité...)"
                  value={clientSearch}
                  onFocus={() => setShowClientDropdown(true)}
                  onBlur={() => setTimeout(() => setShowClientDropdown(false), 180)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || !clientSearch.trim()) return;
                    const matched = findClientByLoyaltyCode(allClients, clientSearch);
                    if (matched) {
                      e.preventDefault();
                      setSelectedClient(matched);
                      setClientSearch('');
                      setShowClientDropdown(false);
                      showToast(
                        'success',
                        `Client fidélité ajouté : ${getClientDisplayName(matched)} (${matched.loyaltyPoints || 0} pts)`
                      );
                    }
                  }}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (isLoyaltyBarcodeFormat(next)) {
                      const matched = findClientByLoyaltyCode(allClients, next);
                      if (matched) {
                        setSelectedClient(matched);
                        setClientSearch('');
                        setShowClientDropdown(false);
                        showToast(
                          'success',
                          `Client fidélité ajouté : ${getClientDisplayName(matched)} (${matched.loyaltyPoints || 0} pts)`
                        );
                        return;
                      }
                    }
                    setClientSearch(next);
                    setShowClientDropdown(true);
                  }}
                  className="w-full pl-8 pr-2 py-2 rounded-lg border border-slate-200 bg-slate-50 focus:bg-white text-xs focus:outline-none focus:ring-1 focus:ring-slate-900"
                />

                {showClientDropdown && matchingClients.length > 0 && (
                  <div className="absolute bottom-full left-0 right-0 mb-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-44 overflow-y-auto z-30">
                    {matchingClients.map((client) => (
                      <button
                        type="button"
                        key={client.id}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setSelectedClient(client);
                          setClientSearch('');
                          setShowClientDropdown(false);
                        }}
                        className="w-full px-3 py-2 text-left hover:bg-slate-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between text-xs"
                      >
                        <span className="font-semibold text-slate-900 truncate">
                          {getClientDisplayName(client)}
                        </span>
                        <span className="text-[11px] text-slate-500 font-mono ml-2">
                          {client.phone}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                title="Créer un nouveau client"
                onClick={() => setShowNewClientModal(true)}
                className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0"
              >
                <UserPlus className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedClient(null);
                  setClientSearch('');
                  showToast('info', 'Vente affectée au Client Comptoir.');
                }}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold shrink-0 transition-colors ${
                  !selectedClient
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Comptoir
              </button>
            </div>

            {/* Encaisser CTA */}
            <button
              type="button"
              disabled={cart.length === 0 || zReport.status === 'closed'}
              onClick={() => {
                setCashGiven(Math.ceil(netPayableTTC));
                setShowCheckoutModal(true);
              }}
              className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {cart.length > 0
                  ? `Encaisser · ${netPayableTTC.toFixed(2)} €`
                  : 'Encaisser'}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ================= MODALS ================= */}

      {/* 1. Checkout Modal */}
      {showCheckoutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">
                Encaissement{' '}
                {selectedClient
                  ? `— ${getClientDisplayName(selectedClient)}`
                  : '— Client Comptoir'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCheckoutModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div className="text-center p-4 bg-slate-50 rounded-xl border border-slate-200 font-mono">
                <span className="text-slate-500 block text-xs mb-1 font-sans">
                  Net à Encaisser TTC
                </span>
                <span className="text-2xl font-bold text-slate-900 tabular-nums">
                  {netPayableTTC.toFixed(2)} €
                </span>
                {discountAmount > 0 && (
                  <span className="text-[11px] text-slate-900 block mt-1 font-sans">
                    Réduction {discountPercent}% : -{discountAmount.toFixed(2)} €
                  </span>
                )}
                {creditNoteDiscount > 0 && (
                  <span className="text-[11px] text-slate-900 block mt-0.5 font-sans">
                    Avoir ({appliedCreditNote?.code}) déduit : -{creditNoteDiscount.toFixed(2)} €
                  </span>
                )}
                {voucherDiscount > 0 && (
                  <span className="text-[11px] text-slate-900 block mt-0.5 font-sans">
                    Bon d'achat ({appliedVoucher?.code}) déduit : -{voucherDiscount.toFixed(2)} €
                  </span>
                )}
              </div>

              {netPayableTTC > 0 && (
                <div>
                  <label className="block text-slate-600 font-medium mb-1.5">
                    Moyen de Paiement
                  </label>
                  <div
                    className={`grid gap-2 ${
                      configuredPaymentMethods.length <= 2
                        ? 'grid-cols-2'
                        : 'grid-cols-2 sm:grid-cols-3'
                    }`}
                  >
                    {configuredPaymentMethods.map((pm) => {
                      const isSelected = activePaymentMethod?.id === pm.id;
                      const IconComponent =
                        pm.family === 'cash'
                          ? Banknote
                          : pm.family === 'card'
                          ? CreditCard
                          : pm.family === 'transfer'
                          ? SendHorizontal
                          : pm.family === 'cheque'
                          ? FileText
                          : pm.family === 'finance'
                          ? Sparkles
                          : Wallet;
                      return (
                        <button
                          type="button"
                          key={pm.id}
                          onClick={() => setSelectedPaymentMethodId(pm.id)}
                          className={`flex flex-col items-center justify-center p-3 rounded-lg border font-medium text-center transition-colors ${
                            isSelected
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <IconComponent className="w-4 h-4 mb-1" />
                          <span className="line-clamp-1">{pm.label}</span>
                          {pm.badge && (
                            <span
                              className={`text-[9px] mt-0.5 px-1.5 rounded ${
                                isSelected
                                  ? 'bg-white/20 text-white'
                                  : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {pm.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {netPayableTTC > 0 && activePaymentMethod?.family === 'cash' && (
                <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5">
                  <div>
                    <label className="block text-slate-900 font-medium mb-1">
                      Espèces remises par le client (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={netPayableTTC}
                      value={cashGiven}
                      onChange={(e) => setCashGiven(Number(e.target.value))}
                      className="w-full p-2 text-base font-bold font-mono tabular-nums rounded border border-slate-300 bg-white text-slate-900"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      { label: 'Exact', val: netPayableTTC },
                      { label: '10 €', val: 10 },
                      { label: '20 €', val: 20 },
                      { label: '50 €', val: 50 },
                      { label: '100 €', val: 100 },
                    ].map((preset) => (
                      <button
                        type="button"
                        key={preset.label}
                        onClick={() => setCashGiven(preset.val)}
                        className="px-2 py-1 rounded bg-white border border-slate-300 text-slate-900 text-[11px] font-semibold hover:bg-slate-100"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 font-mono text-sm pt-1 border-t border-slate-200">
                    <span>Monnaie à rendre :</span>
                    <span>{changeDue.toFixed(2)} €</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={handleProcessSale}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-bold shadow-sm transition-colors"
              >
                {netPayableTTC === 0
                  ? 'Valider la Vente (Soldée) & Imprimer Ticket'
                  : "Valider l'Encaissement & Imprimer Ticket"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Receipt Modal (New Sale & Réimprimer) */}
      {receiptSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden flex flex-col">
            {/* Header with format selector (matching intake receipts) */}
            <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 print:hidden">
              <div className="flex items-center gap-2 text-slate-800 font-bold text-sm">
                <CheckCircle2 className="w-4 h-4 text-slate-700" />
                <span className="font-sans">Ticket de Caisse</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center bg-slate-200/70 p-0.5 rounded-lg text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setReceiptPaperWidth('80mm')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      receiptPaperWidth === '80mm'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    80 mm
                  </button>
                  <button
                    type="button"
                    onClick={() => setReceiptPaperWidth('58mm')}
                    className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                      receiptPaperWidth === '58mm'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    58 mm
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setReceiptSale(null)}
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Preview Stage */}
            <div className="p-6 bg-slate-100 flex flex-col items-center max-h-[65vh] overflow-y-auto">
              <div
                id="pos-print-receipt"
                className={`printable-receipt bg-white text-slate-900 font-mono shadow-md border border-slate-300 rounded-xs space-y-3 transition-all ${
                  receiptPaperWidth === '80mm'
                    ? 'w-[320px] p-5 text-xs'
                    : 'w-[250px] p-4 text-[11px]'
                }`}
              >
                <div className="text-center space-y-0.5 border-b border-dashed border-slate-300 pb-3">
                  <div className={`font-bold uppercase ${receiptPaperWidth === '80mm' ? 'text-sm' : 'text-xs'}`}>
                    {shopInfo.name || 'sav.app BOUTIQUE'}
                  </div>
                  {(receiptSale.printCount || 0) >= 1 ? (
                    <div className="my-1.5 border-2 border-slate-900 px-2 py-1 text-center text-slate-900">
                      <div className="text-xs font-black tracking-[0.2em]">DUPLICATA</div>
                      <div className="text-[9px] font-semibold">
                        Copie n° {receiptSale.printCount} · Impression n° {(receiptSale.printCount || 0) + 1}
                      </div>
                      {receiptSale.lastPrintedAt && (
                        <div className="text-[9px] text-slate-700">
                          Préc. : {new Date(receiptSale.lastPrintedAt).toLocaleString('fr-FR')}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[9px] font-semibold tracking-[0.18em] text-slate-400">
                      ORIGINAL
                    </div>
                  )}
                  <div className="text-[11px] text-slate-500">Ticket N° : {receiptSale.saleNumber}</div>
                  <div className="text-[10px] text-slate-400">
                    {new Date(receiptSale.timestamp).toLocaleString('fr-FR')} · {receiptSale.cashierName}
                  </div>
                  {receiptSale.clientName && (
                    <div className="text-[11px] text-slate-600">Client : {receiptSale.clientName}</div>
                  )}
                </div>

                <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3">
                  {receiptSale.items.map((line, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="flex justify-between gap-2 items-start">
                        <span className="flex-1 min-w-0 break-words">
                          {line.quantity}x {line.name}
                        </span>
                        <span className="shrink-0 tabular-nums">{line.totalTTC.toFixed(2)} €</span>
                      </div>
                      {line.generatedVoucherCode && (
                        <div className="text-[10px] text-pink-700 font-bold">
                          Code Carte Cadeau : {line.generatedVoucherCode}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-slate-600">
                    <span>Total HT :</span>
                    <span className="tabular-nums">{receiptSale.totalHT.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>TVA :</span>
                    <span className="tabular-nums">{receiptSale.totalTVA.toFixed(2)} €</span>
                  </div>
                  {receiptSale.discountAmount ? (
                    <div className="flex justify-between text-slate-900">
                      <span>Remise ({receiptSale.discountPercent}%) :</span>
                      <span className="tabular-nums">-{receiptSale.discountAmount.toFixed(2)} €</span>
                    </div>
                  ) : null}
                  {receiptSale.creditNoteDiscount ? (
                    <div className="flex justify-between text-slate-900">
                      <span>Avoir ({receiptSale.creditNoteCode}) :</span>
                      <span className="tabular-nums">-{receiptSale.creditNoteDiscount.toFixed(2)} €</span>
                    </div>
                  ) : null}
                  {receiptSale.voucherDiscount ? (
                    <div className="flex justify-between text-slate-900">
                      <span>Bon d'achat ({receiptSale.voucherCode}) :</span>
                      <span className="tabular-nums">-{receiptSale.voucherDiscount.toFixed(2)} €</span>
                    </div>
                  ) : null}
                  <div
                    className={`flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200 ${
                      receiptPaperWidth === '80mm' ? 'text-sm' : 'text-xs'
                    }`}
                  >
                    <span>Total TTC :</span>
                    <span className="tabular-nums">{receiptSale.totalTTC.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between gap-2 text-[11px] text-slate-500 pt-1">
                    <span>Règlement :</span>
                    <span className="text-right">{receiptSale.paymentMethodLabel || receiptSale.paymentMethod.toUpperCase()}</span>
                  </div>
                  {receiptSale.changeGiven ? (
                    <div className="flex justify-between text-slate-900 font-semibold">
                      <span>Monnaie rendue :</span>
                      <span className="tabular-nums">{receiptSale.changeGiven.toFixed(2)} €</span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>

            {/* Footer actions */}
            <div className="px-5 py-3.5 border-t border-slate-200 bg-white space-y-2 print:hidden">
              <div className="text-[11px] text-slate-500 text-center">
                Format ticket client : <span className="font-mono font-semibold text-slate-700">{receiptPaperWidth}</span>
              </div>
              <div className="flex gap-2 font-sans">
                <PrintDocumentButton
                  targetId="pos-print-receipt"
                  documentTitle={`Ticket_Caisse_${receiptSale.saleNumber}_${receiptPaperWidth}${
                    (receiptSale.printCount || 0) >= 1
                      ? `_DUPLICATA_${(receiptSale.printCount || 0) + 1}`
                      : ''
                  }`}
                  pageSize={receiptPaperWidth}
                  label={(receiptSale.printCount || 0) >= 1 ? 'Réimprimer (DUPLICATA)' : 'Imprimer'}
                  onAfterPrint={() => {
                    const updated = api.recordPosSalePrint(receiptSale.id);
                    if (updated) {
                      setReceiptSale(updated);
                      triggerRefresh();
                    }
                  }}
                  className="flex-1 py-2 bg-slate-100 hover:bg-slate-200 disabled:opacity-75 text-slate-800 rounded-lg font-medium flex items-center justify-center gap-1.5 text-xs cursor-pointer"
                  iconClassName="w-3.5 h-3.5"
                />
                <button
                  type="button"
                  onClick={() => setReceiptSale(null)}
                  className="flex-1 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold text-xs cursor-pointer"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Mouvement d'espèces Modal */}
      {showMovementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveMovement}
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">Mouvement d'espèces</h2>
              <button
                type="button"
                onClick={() => setShowMovementModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setMovementType('in')}
                  className={`py-2.5 rounded-lg border font-bold ${
                    movementType === 'in'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  + Entrée espèces
                </button>
                <button
                  type="button"
                  onClick={() => setMovementType('out')}
                  className={`py-2.5 rounded-lg border font-bold ${
                    movementType === 'out'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  - Sortie espèces
                </button>
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">Montant (€)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={movementAmount}
                  onChange={(e) => setMovementAmount(e.target.value)}
                  placeholder="Ex: 50.00"
                  className="w-full p-2.5 rounded-lg border border-slate-300 font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">Motif</label>
                <input
                  type="text"
                  required
                  value={movementReason}
                  onChange={(e) => setMovementReason(e.target.value)}
                  placeholder="Ex: Appoint monnaie, achat fournitures..."
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMovementModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold"
                >
                  Enregistrer
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 4. Dépôt banque Modal */}
      {showBankDepositModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveBankDeposit}
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-slate-900" />
                <h2 className="text-base font-semibold text-slate-900">Dépôt d'espèces en banque</h2>
              </div>
              <button
                type="button"
                onClick={() => setShowBankDepositModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex justify-between font-mono">
                <span className="font-sans text-slate-600">Solde caisse théorique actuel :</span>
                <span className="font-bold text-slate-900">
                  {zReport.cashClosingExpected.toFixed(2)} €
                </span>
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Montant remis en banque (€)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  max={zReport.cashClosingExpected}
                  required
                  value={bankDepositAmount}
                  onChange={(e) => setBankDepositAmount(e.target.value)}
                  placeholder="Ex: 200.00"
                  className="w-full p-2.5 rounded-lg border border-slate-300 font-mono font-bold text-sm"
                />
              </div>
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Référence / Bordereau
                </label>
                <input
                  type="text"
                  value={bankDepositNote}
                  onChange={(e) => setBankDepositNote(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBankDepositModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-900 text-white rounded-lg font-semibold"
                >
                  Valider le dépôt
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 5. + Ligne libre Modal */}
      {showFreeLineModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleAddFreeLine}
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">+ Ajouter une ligne libre</h2>
              <button
                type="button"
                onClick={() => setShowFreeLineModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-medium mb-1">Désignation</label>
                <input
                  type="text"
                  required
                  value={freeLineName}
                  onChange={(e) => setFreeLineName(e.target.value)}
                  placeholder="Ex: Main d'œuvre express, Nettoyage connecteur..."
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-700 font-medium mb-1">Prix TTC (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={freeLinePriceTTC}
                    onChange={(e) => setFreeLinePriceTTC(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-medium mb-1">TVA (%)</label>
                  <select
                    value={freeLineTva}
                    onChange={(e) => setFreeLineTva(Number(e.target.value))}
                    className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value={20}>20 %</option>
                    <option value={10}>10 %</option>
                    <option value={5.5}>5.5 %</option>
                    <option value={0}>0 %</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-700 font-medium mb-1">Qté</label>
                  <input
                    type="number"
                    min="1"
                    value={freeLineQty}
                    onChange={(e) => setFreeLineQty(Number(e.target.value))}
                    className="w-full p-2.5 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowFreeLineModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold"
                >
                  Ajouter au panier
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 7. Mettre en attente Modal */}
      {showHoldModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleConfirmHoldCart}
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-sm font-semibold text-slate-900">Mettre le panier en attente</h2>
              <button
                type="button"
                onClick={() => setShowHoldModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div>
                <label className="block text-slate-700 font-medium mb-1">
                  Note / Repère (optionnel)
                </label>
                <input
                  type="text"
                  value={holdNoteInput}
                  onChange={(e) => setHoldNoteInput(e.target.value)}
                  placeholder="Ex: Client cherche sa CB, devis en cours..."
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowHoldModal(false)}
                  className="px-3.5 py-2 text-slate-600"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-500 hover:bg-slate-800 text-white rounded-lg font-bold"
                >
                  Mettre en attente
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 8. En attente List Modal */}
      {showHeldListModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">
                Paniers en attente ({heldCarts.length})
              </h2>
              <button
                type="button"
                onClick={() => setShowHeldListModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-2.5 max-h-96 overflow-y-auto text-xs">
              {heldCarts.length === 0 ? (
                <div className="py-10 text-center text-slate-400">
                  Aucun panier en attente pour le moment.
                </div>
              ) : (
                heldCarts.map((held) => {
                  const heldTotal = held.items.reduce(
                    (sum, i) => sum + i.sellPriceTTC * i.quantity,
                    0
                  );
                  return (
                    <div
                      key={held.id}
                      className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900">
                          {held.clientName || 'Client Comptoir'} ·{' '}
                          <span className="font-mono">{heldTotal.toFixed(2)} €</span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {new Date(held.createdAt).toLocaleTimeString('fr-FR')} ·{' '}
                          {held.items.length} ligne(s)
                          {held.note ? ` · ${held.note}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleResumeHeldCart(held)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800"
                        >
                          Reprendre
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            api.deleteHeldCart(held.id);
                            triggerRefresh();
                          }}
                          className="p-1.5 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* 9. Réimprimer Tickets Modal */}
      {showReprintModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">
                Réimprimer un ticket de la session
              </h2>
              <button
                type="button"
                onClick={() => setShowReprintModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 space-y-2 max-h-96 overflow-y-auto text-xs">
              {sessionSales.map((s) => {
                const copies = s.printCount || 0;
                return (
                  <button
                    type="button"
                    key={s.id}
                    onClick={() => {
                      setShowReprintModal(false);
                      setReceiptSale(s);
                    }}
                    className="w-full p-3 rounded-lg border border-slate-200 hover:border-slate-400 hover:bg-slate-50/70 flex items-center justify-between text-left transition-colors"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-bold text-slate-900">{s.saleNumber}</span>
                        {copies >= 1 ? (
                          <span className="px-1.5 py-0.5 rounded border border-amber-200/80 bg-amber-50/80 text-amber-800 text-[10px] font-semibold">
                            Duplicata · {copies} impr.
                          </span>
                        ) : (
                          <span className="px-1.5 py-0.5 rounded border border-slate-200/80 bg-slate-50 text-slate-500 text-[10px] font-medium">
                            Original
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {new Date(s.timestamp).toLocaleTimeString('fr-FR')} ·{' '}
                        {s.clientName || 'Client Comptoir'} ·{' '}
                        {s.paymentMethodLabel || s.paymentMethod.toUpperCase()}
                      </div>
                    </div>
                    <span className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                      {s.totalTTC.toFixed(2)} €
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 10. Rembourser Modal */}
      {showRefundModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleProcessRefund}
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <RotateCcw className="w-4 h-4 text-rose-600" />
                <h2 className="text-base font-semibold text-slate-900">
                  Remboursement Client
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowRefundModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              {sessionSales.length > 0 && (
                <div>
                  <label className="block text-slate-700 font-medium mb-1">
                    Ticket d'origine (optionnel)
                  </label>
                  <select
                    value={refundSaleId}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRefundSaleId(val);
                      const found = sessionSales.find((s) => s.id === val);
                      if (found) setRefundAmountInput(String(found.totalTTC));
                    }}
                    className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    <option value="">Remboursement libre sans ticket</option>
                    {sessionSales.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.saleNumber} — {s.clientName || 'Comptoir'} ({s.totalTTC.toFixed(2)} €)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-medium mb-1">
                    Montant remboursé (€)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={refundAmountInput}
                    onChange={(e) => setRefundAmountInput(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-300 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-medium mb-1">Mode</label>
                  <select
                    value={refundMethodId}
                    onChange={(e) => setRefundMethodId(e.target.value)}
                    className="w-full p-2.5 rounded-lg border border-slate-300 bg-white"
                  >
                    {configuredPaymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.label}
                        {pm.family === 'cash' ? ' (déduit caisse)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-700 font-medium mb-1">Motif</label>
                <input
                  type="text"
                  required
                  value={refundReason}
                  onChange={(e) => setRefundReason(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRefundModal(false)}
                  className="px-4 py-2 text-slate-600"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg font-semibold"
                >
                  Confirmer le remboursement
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* 11. X-Report Modal (Intermediate Non-Closing Report) */}
      {showXReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-slate-900" />
                <h2 className="text-base font-semibold text-slate-900">
                  X-Report — Situation Intermédiaire (Sans Clôture)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowXReportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div id="pos-print-xreport" className="p-6 space-y-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 font-mono space-y-1.5 tabular-nums">
                <div className="flex justify-between font-sans text-slate-600">
                  <span>Ouverture :</span>
                  <span className="font-mono">
                    {new Date(zReport.openedAt).toLocaleString('fr-FR')}
                  </span>
                </div>
                <div className="flex justify-between font-sans text-slate-600">
                  <span>Nombre de ventes :</span>
                  <span className="font-bold">{zReport.salesCount}</span>
                </div>
                <div className="flex justify-between font-sans text-slate-600">
                  <span>Total HT / TVA :</span>
                  <span className="font-mono">
                    {zReport.totalHT.toFixed(2)} € / {zReport.totalTVA.toFixed(2)} €
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-200">
                  <span>Chiffre d'affaires TTC :</span>
                  <span>{zReport.totalTTC.toFixed(2)} €</span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-indigo-200/70 bg-indigo-50/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-sans font-semibold text-indigo-950 text-[11px]">
                    Cumuls NF525 (provisoires)
                  </span>
                  <span className="text-[10px] font-mono text-indigo-700">Art. 286 CGI</span>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
                  <div className="p-2 rounded bg-white/90 border border-slate-200/70">
                    <div className="font-sans text-[10px] text-slate-500">
                      Jour ({zCumulatives.day.salesCount} v.)
                    </div>
                    <div className="font-bold text-slate-900">
                      {zCumulatives.day.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-slate-500">
                      HT {zCumulatives.day.totalHT.toFixed(2)} €
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/90 border border-slate-200/70">
                    <div className="font-sans text-[10px] text-slate-500">
                      Mois ({zCumulatives.month.salesCount} v.)
                    </div>
                    <div className="font-bold text-slate-900">
                      {zCumulatives.month.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-slate-500">
                      HT {zCumulatives.month.totalHT.toFixed(2)} €
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/90 border border-slate-200/70">
                    <div className="font-sans text-[10px] text-slate-500">
                      Année ({zCumulatives.year.salesCount} v.)
                    </div>
                    <div className="font-bold text-slate-900">
                      {zCumulatives.year.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-slate-500">
                      HT {zCumulatives.year.totalHT.toFixed(2)} €
                    </div>
                  </div>
                  <div className="p-2 rounded bg-indigo-50/90 border border-indigo-200/80">
                    <div className="font-sans text-[10px] font-semibold text-indigo-800">
                      Grand Total perpétuel ({zCumulatives.perpetual.salesCount} v.)
                    </div>
                    <div className="font-bold text-indigo-950">
                      {zCumulatives.perpetual.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-indigo-700">
                      HT {zCumulatives.perpetual.totalHT.toFixed(2)} €
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 font-mono tabular-nums">
                <div className="p-3 rounded-lg border border-slate-200 space-y-1">
                  <div className="font-sans font-bold text-slate-700 mb-1">Paiements</div>
                  {zReport.breakdownByPayment.byLabel &&
                  Object.keys(zReport.breakdownByPayment.byLabel).length > 0 ? (
                    Object.entries(zReport.breakdownByPayment.byLabel).map(([label, total]) => (
                      <div key={label} className="flex justify-between">
                        <span className="truncate pr-2">{label} :</span>
                        <span>{Number(total || 0).toFixed(2)} €</span>
                      </div>
                    ))
                  ) : (
                    <>
                      <div className="flex justify-between">
                        <span>Carte :</span>
                        <span>{zReport.breakdownByPayment.card.toFixed(2)} €</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Espèces :</span>
                        <span>{zReport.breakdownByPayment.cash.toFixed(2)} €</span>
                      </div>
                      <div className="flex justify-between">
                        <span>Virement :</span>
                        <span>{zReport.breakdownByPayment.transfer.toFixed(2)} €</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between">
                    <span>Avoirs :</span>
                    <span>{(zReport.breakdownByPayment.avoir || 0).toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Bons d'achat :</span>
                    <span>{(zReport.breakdownByPayment.voucher || 0).toFixed(2)} €</span>
                  </div>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1">
                  <div className="font-sans font-bold text-slate-900 mb-1">Tiroir Espèces</div>
                  <div className="flex justify-between">
                    <span>Fond initial :</span>
                    <span>{zReport.cashOpeningDrawer.toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between text-slate-900">
                    <span>Entrées :</span>
                    <span>+{(zReport.cashInTotal || 0).toFixed(2)} €</span>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>Sorties / Dépôts :</span>
                    <span>
                      -
                      {(
                        (zReport.cashOutTotal || 0) +
                        (zReport.bankDepositsTotal || 0)
                      ).toFixed(2)}{' '}
                      €
                    </span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200">
                    <span>Solde attendu :</span>
                    <span>{zReport.cashClosingExpected.toFixed(2)} €</span>
                  </div>
                </div>
              </div>

              {cashMovements.length > 0 && (
                <div className="border border-slate-200 rounded-lg p-3 max-h-36 overflow-y-auto space-y-1.5">
                  <div className="font-bold text-slate-700">Mouvements récents</div>
                  {cashMovements.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between text-[11px] border-b border-slate-100 pb-1 last:border-b-0"
                    >
                      <span className="truncate text-slate-600">{m.reason}</span>
                      <span
                        className={`font-mono font-bold ${
                          m.type === 'in' ? 'text-slate-900' : 'text-rose-700'
                        }`}
                      >
                        {m.type === 'in' ? '+' : '-'}
                        {m.amount.toFixed(2)} €
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 print:hidden">
                <PrintDocumentButton
                  targetId="pos-print-xreport"
                  documentTitle={`Rapport_X_${new Date().toISOString().slice(0, 10)}`}
                  pageSize="A4"
                  label="Imprimer X"
                  className="px-3.5 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 disabled:opacity-75 text-slate-800 font-semibold flex items-center gap-1.5 cursor-pointer"
                  iconClassName="w-3.5 h-3.5"
                />
                <button
                  type="button"
                  onClick={() => setShowXReportModal(false)}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold"
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 12. Clôturer Z-Report Modal (with Closing Float Carryover) */}
      {showZReportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <Lock className="w-4 h-4 text-slate-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Rapport Z — Clôture de Caisse
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowZReportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs">
              <div className="p-4 bg-slate-50 rounded-lg border border-slate-200 font-mono space-y-1.5 tabular-nums">
                <div className="flex justify-between text-slate-600 font-sans">
                  <span>Date session :</span>
                  <span className="font-mono">{zReport.date}</span>
                </div>
                <div className="flex justify-between text-slate-600 font-sans">
                  <span>Ventes réalisées :</span>
                  <span className="font-bold">{zReport.salesCount}</span>
                </div>
                <div className="flex justify-between text-slate-600 font-sans">
                  <span>CA HT / TVA :</span>
                  <span className="font-mono">
                    {zReport.totalHT.toFixed(2)} € / {zReport.totalTVA.toFixed(2)} €
                  </span>
                </div>
                <div className="flex justify-between font-bold text-slate-900 text-sm pt-1 border-t border-slate-300">
                  <span>CA Total TTC :</span>
                  <span>{zReport.totalTTC.toFixed(2)} €</span>
                </div>
              </div>

              <div className="p-3.5 rounded-lg border border-indigo-200/70 bg-indigo-50/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-sans font-semibold text-indigo-950 text-[11px]">
                    Cumuls NF525 scellés à la clôture
                  </span>
                  <span className="text-[10px] font-mono text-indigo-700">Grand Total perpétuel</span>
                </div>
                <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px]">
                  <div className="p-2 rounded bg-white/90 border border-slate-200/70">
                    <div className="font-sans text-[10px] text-slate-500">
                      Jour ({zCumulatives.day.salesCount} v.)
                    </div>
                    <div className="font-bold text-slate-900">
                      {zCumulatives.day.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-slate-500">
                      HT {zCumulatives.day.totalHT.toFixed(2)} € · TVA {zCumulatives.day.totalTVA.toFixed(2)} €
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/90 border border-slate-200/70">
                    <div className="font-sans text-[10px] text-slate-500">
                      Mois ({zCumulatives.month.salesCount} v.)
                    </div>
                    <div className="font-bold text-slate-900">
                      {zCumulatives.month.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-slate-500">
                      HT {zCumulatives.month.totalHT.toFixed(2)} € · TVA {zCumulatives.month.totalTVA.toFixed(2)} €
                    </div>
                  </div>
                  <div className="p-2 rounded bg-white/90 border border-slate-200/70">
                    <div className="font-sans text-[10px] text-slate-500">
                      Année ({zCumulatives.year.salesCount} v.)
                    </div>
                    <div className="font-bold text-slate-900">
                      {zCumulatives.year.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-slate-500">
                      HT {zCumulatives.year.totalHT.toFixed(2)} € · TVA {zCumulatives.year.totalTVA.toFixed(2)} €
                    </div>
                  </div>
                  <div className="p-2 rounded bg-indigo-50/90 border border-indigo-200/80">
                    <div className="font-sans text-[10px] font-semibold text-indigo-800">
                      Perpétuel ({zCumulatives.perpetual.salesCount} v.)
                    </div>
                    <div className="font-bold text-indigo-950">
                      {zCumulatives.perpetual.totalTTC.toFixed(2)} € TTC
                    </div>
                    <div className="text-[10px] text-indigo-700">
                      HT {zCumulatives.perpetual.totalHT.toFixed(2)} € · TVA {zCumulatives.perpetual.totalTVA.toFixed(2)} €
                    </div>
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 rounded-lg border border-slate-200 space-y-2.5 font-mono">
                <div className="flex justify-between text-slate-900">
                  <span>Fond d'ouverture :</span>
                  <span>{zReport.cashOpeningDrawer.toFixed(2)} €</span>
                </div>
                <div className="flex justify-between font-bold text-slate-900">
                  <span>Espèces théoriques attendues :</span>
                  <span>{zReport.cashClosingExpected.toFixed(2)} €</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
                  <div>
                    <label className="block text-slate-900 font-sans font-medium mb-1">
                      Comptage physique total (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={actualCashInput}
                      onChange={(e) => setActualCashInput(Number(e.target.value))}
                      className="w-full p-2 font-bold text-sm rounded border border-slate-300 bg-white text-slate-900 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-900 font-sans font-medium mb-1">
                      Dépôt banque à la clôture (€)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      max={actualCashInput}
                      value={bankDepositAtCloseInput}
                      onChange={(e) => setBankDepositAtCloseInput(Number(e.target.value))}
                      className="w-full p-2 font-bold text-sm rounded border border-slate-300 bg-white text-slate-900 font-mono"
                    />
                  </div>
                </div>

                <div className="flex justify-between text-[11px] text-slate-900">
                  <span>Écart de caisse constaté :</span>
                  <span
                    className={`font-bold ${
                      Math.abs(actualCashInput - zReport.cashClosingExpected) < 0.01
                        ? 'text-slate-900'
                        : 'text-rose-700'
                    }`}
                  >
                    {(actualCashInput - zReport.cashClosingExpected).toFixed(2)} €
                  </span>
                </div>

                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex justify-between items-center font-sans">
                  <span className="font-semibold text-slate-900">
                    Fond conservé pour prochaine ouverture :
                  </span>
                  <span className="font-mono font-bold text-sm text-slate-900">
                    {nextOpeningCarryoverPreview.toFixed(2)} €
                  </span>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowZReportModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleCloseZReport}
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold"
                >
                  Valider Clôture Z & Sceller
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 13. Complete New Client Modal (aligned with SAV intake / Clients) */}
      {showNewClientModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <form
            onSubmit={handleQuickCreateClient}
            className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl my-8 overflow-hidden"
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-slate-700" />
                <h2 className="text-base font-semibold text-slate-900">
                  Nouveau Client (Fiche Complète)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewClientModal(false);
                  setNewClientError(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {newClientError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 flex items-center gap-2 font-medium">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                  <span>{newClientError}</span>
                </div>
              )}

              {/* Client Type Adaptive Toggle */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <span className="font-semibold text-slate-700">Type de client</span>
                <div className="inline-grid grid-cols-2 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() =>
                      setNewClientForm((prev) => ({ ...prev, clientType: 'particulier' }))
                    }
                    className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all ${
                      newClientForm.clientType === 'particulier'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>Particulier</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setNewClientForm((prev) => ({ ...prev, clientType: 'professionnel' }))
                    }
                    className={`flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-all ${
                      newClientForm.clientType === 'professionnel'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Professionnel</span>
                  </button>
                </div>
              </div>

              {/* Adaptive Identity Section */}
              {newClientForm.clientType === 'professionnel' && (
                <>
                  <CompanySearchBox
                    variant="light"
                    label="Rechercher une entreprise (Nom, SIREN ou SIRET)"
                    placeholder="Nom de l'entreprise ou n° SIRET..."
                    onSelect={(company) => {
                      setNewClientForm((prev) => ({
                        ...prev,
                        company: company.commercialName || company.name || prev.company,
                        siret: company.siret || prev.siret,
                        tvaIntracom:
                          company.tvaIntracom || computeFrTvaIntracom(company.siret || prev.siret) || prev.tvaIntracom,
                        address: company.address || prev.address,
                        addressComplement: company.addressComplement || prev.addressComplement,
                        postalCode: company.postalCode || prev.postalCode,
                        city: company.city || prev.city,
                        firstName: prev.firstName.trim()
                          ? prev.firstName
                          : company.dirigeantFirstName || '',
                        lastName: prev.lastName.trim()
                          ? prev.lastName
                          : company.dirigeantLastName || '',
                      }));
                    }}
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-slate-600 mb-1">
                        Société / Raison sociale *
                      </label>
                      <input
                        type="text"
                        required
                        placeholder="ex: SAS Pixelune / Garage Martin"
                        value={newClientForm.company}
                        onChange={(e) =>
                          setNewClientForm({ ...newClientForm, company: e.target.value })
                        }
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">N° SIRET</label>
                      <input
                        type="text"
                        placeholder="ex: 123 456 789 00012"
                        value={newClientForm.siret}
                        onChange={(e) => {
                          const val = e.target.value;
                          const autoTva = computeFrTvaIntracom(val);
                          setNewClientForm((prev) => ({
                            ...prev,
                            siret: val,
                            tvaIntracom:
                              !prev.tvaIntracom || prev.tvaIntracom === computeFrTvaIntracom(prev.siret)
                                ? autoTva
                                : prev.tvaIntracom,
                          }));
                        }}
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-600 mb-1">N° TVA Intracom</label>
                      <input
                        type="text"
                        placeholder="ex: FR12345678901"
                        value={newClientForm.tvaIntracom}
                        onChange={(e) =>
                          setNewClientForm({ ...newClientForm, tvaIntracom: e.target.value })
                        }
                        className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClientForm.clientType === 'professionnel'
                      ? 'Civilité du référent'
                      : 'Civilité'}
                  </label>
                  <select
                    value={newClientForm.civility}
                    onChange={(e) =>
                      setNewClientForm({
                        ...newClientForm,
                        civility: e.target.value as 'M.' | 'Mme',
                      })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  >
                    <option value="M.">M.</option>
                    <option value="Mme">Mme</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClientForm.clientType === 'professionnel'
                      ? 'Prénom du contact'
                      : 'Prénom *'}
                  </label>
                  <input
                    type="text"
                    required={newClientForm.clientType === 'particulier'}
                    placeholder="ex: Jean"
                    value={newClientForm.firstName}
                    onChange={(e) =>
                      setNewClientForm({ ...newClientForm, firstName: e.target.value })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClientForm.clientType === 'professionnel' ? 'Nom du contact' : 'Nom *'}
                  </label>
                  <input
                    type="text"
                    required={newClientForm.clientType === 'particulier'}
                    placeholder="ex: Dupont"
                    value={newClientForm.lastName}
                    onChange={(e) =>
                      setNewClientForm({ ...newClientForm, lastName: e.target.value })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              {/* Phone 1, Phone 2 & Email */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClientForm.clientType === 'professionnel'
                      ? 'Téléphone principal (Pro) *'
                      : 'Téléphone 1 *'}
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="06 12 34 56 78"
                    value={newClientForm.phone}
                    onChange={(e) => setNewClientForm({ ...newClientForm, phone: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClientForm.clientType === 'professionnel'
                      ? 'Téléphone 2 (Direct / Mobile)'
                      : 'Téléphone 2 (optionnel)'}
                  </label>
                  <input
                    type="tel"
                    placeholder="01 23 45 67 89"
                    value={newClientForm.secondaryPhone}
                    onChange={(e) =>
                      setNewClientForm({ ...newClientForm, secondaryPhone: e.target.value })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClientForm.clientType === 'professionnel'
                      ? 'Email professionnel / facturation'
                      : 'Email'}
                  </label>
                  <input
                    type="email"
                    placeholder={
                      newClientForm.clientType === 'professionnel'
                        ? 'ex: contact@entreprise.fr'
                        : 'ex: jean.dupont@email.fr'
                    }
                    value={newClientForm.email}
                    onChange={(e) => setNewClientForm({ ...newClientForm, email: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              {/* Address & Address Complement */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClientForm.clientType === 'professionnel'
                      ? 'Adresse du siège / établissement'
                      : 'Adresse postale'}
                  </label>
                  <input
                    type="text"
                    placeholder="Numéro et nom de la voie (ex: 15 Rue de la Paix)"
                    value={newClientForm.address}
                    onChange={(e) =>
                      setNewClientForm({ ...newClientForm, address: e.target.value })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Complément d'adresse</label>
                  <input
                    type="text"
                    placeholder={
                      newClientForm.clientType === 'professionnel'
                        ? 'ex: ZA Nord, Bâtiment B, Service IT...'
                        : 'ex: Bâtiment A, Étage 3, Digicode...'
                    }
                    value={newClientForm.addressComplement}
                    onChange={(e) =>
                      setNewClientForm({ ...newClientForm, addressComplement: e.target.value })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Code Postal</label>
                  <input
                    type="text"
                    placeholder="ex: 75001"
                    value={newClientForm.postalCode}
                    onChange={(e) =>
                      setNewClientForm({ ...newClientForm, postalCode: e.target.value })
                    }
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-slate-600 mb-1">Ville</label>
                  <input
                    type="text"
                    placeholder="ex: Paris"
                    value={newClientForm.city}
                    onChange={(e) => setNewClientForm({ ...newClientForm, city: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Notes Internes</label>
                <textarea
                  rows={2}
                  placeholder="Observations sur le client..."
                  value={newClientForm.internalNotes}
                  onChange={(e) =>
                    setNewClientForm({ ...newClientForm, internalNotes: e.target.value })
                  }
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewClientModal(false);
                    setNewClientError(null);
                  }}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg font-semibold"
                >
                  Créer & Sélectionner
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Contrôle d'intégrité SHA-256 (Art. 286 CGI) */}
      <AuditIntegrityModal
        isOpen={showAuditIntegrityModal}
        onClose={() => setShowAuditIntegrityModal(false)}
      />
    </div>
  );
};
