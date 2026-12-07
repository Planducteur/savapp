/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  User,
  Invoice,
  OperationCategory,
  StandaloneDevis,
  CreditNote,
  Voucher,
  AgendaEvent,
  OnSiteIntervention,
  WarrantyItem,
  PoliceRegisterEntry,
  SAVTicket,
  Client,
} from '../types';
import { api, computeFrTvaIntracom } from '../services/api';
import { PrintDocumentButton } from './common/PrintDocument';
import {
  ClientSearchAndQuickCreate,
  ClientSearchAndQuickCreateHandle,
  getClientDisplayLabel,
} from './common/ClientSearchAndQuickCreate';
import { SendDocumentEmailModal } from './common/SendDocumentEmailModal';
import {
  FileText,
  FileSignature,
  CreditCard,
  Calendar,
  Truck,
  ShieldCheck,
  Scale,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Printer,
  Eye,
  Trash2,
  MapPin,
  Phone,
  Building2,
  X,
  Tag,
  Check,
  ArrowRight,
  ExternalLink,
  RotateCcw,
  Wrench,
  Code,
  Download,
  Ticket as TicketIcon,
  User as UserIcon,
  Navigation,
  Loader2,
  Mail,
} from 'lucide-react';

interface OperationsHubViewProps {
  currentUser: User;
  onDataUpdated: () => void;
  activeSection?: 'invoices' | 'devis' | 'credit_notes' | 'agenda' | 'interventions' | 'warranties' | 'police_register';
  onNavigateSection?: (section: 'invoices' | 'devis' | 'credit_notes' | 'agenda' | 'interventions' | 'warranties' | 'police_register') => void;
  onSelectTicket?: (ticket: SAVTicket) => void;
}

export const OperationsHubView: React.FC<OperationsHubViewProps> = ({
  currentUser,
  onDataUpdated,
  activeSection = 'invoices',
  onNavigateSection,
  onSelectTicket,
}) => {
  const shopInfo = api.getShopInfo();
  const isAdmin = currentUser.role === 'admin';

  // Sub-tabs navigation synchronized with activeSection from sidebar
  const [activeTab, setActiveTab] = useState<
    'invoices' | 'devis' | 'credit_notes' | 'agenda' | 'interventions' | 'warranties' | 'police_register'
  >(activeSection);

  React.useEffect(() => {
    if (activeSection) {
      setActiveTab(activeSection);
    }
  }, [activeSection]);

  const handleTabChange = (tab: 'invoices' | 'devis' | 'credit_notes' | 'agenda' | 'interventions' | 'warranties' | 'police_register') => {
    setActiveTab(tab);
    if (onNavigateSection) {
      onNavigateSection(tab);
    }
  };

  // Search filter
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [selectedInvoiceForPrint, setSelectedInvoiceForPrint] = useState<Invoice | null>(null);
  const [selectedDevisForPrint, setSelectedDevisForPrint] = useState<StandaloneDevis | null>(null);
  const [emailTarget, setEmailTarget] = useState<
    { type: 'invoice'; invoice: Invoice } | { type: 'devis'; devis: StandaloneDevis } | null
  >(null);
  const [selectedCreditNoteForPrint, setSelectedCreditNoteForPrint] = useState<CreditNote | null>(null);
  const [selectedVoucherForPrint, setSelectedVoucherForPrint] = useState<Voucher | null>(null);
  const [showNewInvoiceModal, setShowNewInvoiceModal] = useState(false);
  const [showNewDevisModal, setShowNewDevisModal] = useState(false);
  const [showNewCreditNoteModal, setShowNewCreditNoteModal] = useState(false);
  const [showNewVoucherModal, setShowNewVoucherModal] = useState(false);
  const [showNewAgendaModal, setShowNewAgendaModal] = useState(false);
  const [showNewInterventionModal, setShowNewInterventionModal] = useState(false);
  const [showNewPoliceEntryModal, setShowNewPoliceEntryModal] = useState(false);
  const [showNewWarrantyClaimModal, setShowNewWarrantyClaimModal] = useState<WarrantyItem | null>(null);
  const [showPoliceRegisterPrintModal, setShowPoliceRegisterPrintModal] = useState(false);
  const [selectedPoliceCessionForPrint, setSelectedPoliceCessionForPrint] = useState<PoliceRegisterEntry | null>(null);
  const [invoiceForCreditOrRefund, setInvoiceForCreditOrRefund] = useState<Invoice | null>(null);
  const [creditRefundForm, setCreditRefundForm] = useState<{
    mode: 'avoir' | 'refund';
    amountTTC: number;
    reason: string;
    refundMethod: 'card' | 'cash' | 'transfer' | 'cheque';
  }>({
    mode: 'avoir',
    amountTTC: 0,
    reason: '',
    refundMethod: 'card',
  });
  const [creditRefundError, setCreditRefundError] = useState<string | null>(null);

  // Credit notes vs Vouchers toggle in tab 3
  const [creditSubView, setCreditSubView] = useState<'credit_notes' | 'vouchers'>('credit_notes');

  // Agenda filter
  const [agendaTechFilter, setAgendaTechFilter] = useState<string>('all');

  // Form states for creation modals
  const [invoiceSourceMode, setInvoiceSourceMode] = useState<'direct' | 'ticket'>('direct');
  const [selectedTicketIdForInvoice, setSelectedTicketIdForInvoice] = useState('');
  const [selectedClientIdForInvoice, setSelectedClientIdForInvoice] = useState('');
  const [invoiceSelectedClient, setInvoiceSelectedClient] = useState<Client | null>(null);
  const invoiceClientPickerRef = useRef<ClientSearchAndQuickCreateHandle>(null);
  const [showInvoiceXmlPreview, setShowInvoiceXmlPreview] = useState(false);

  const createDefaultInvoiceForm = () => ({
    paymentDelayDays: 30,
    deliveryAddress: '',
    operationCategory: 'services' as OperationCategory,
    vatOnDebits: false,
    items: [
      {
        id: `line_${Date.now()}`,
        description: '',
        quantity: 1,
        unitPriceHT: 0,
        tvaRate: 20,
      },
    ],
    depositPaid: 0,
    notes: '',
    paymentMethod: 'card' as Invoice['paymentMethod'],
    paymentStatus: 'paid' as Invoice['paymentStatus'],
  });

  const [invoiceForm, setInvoiceForm] = useState(createDefaultInvoiceForm);

  const [devisSelectedClient, setDevisSelectedClient] = useState<Client | null>(null);
  const devisClientPickerRef = useRef<ClientSearchAndQuickCreateHandle>(null);

  const createDefaultDevisForm = () => ({
    validDays: 30,
    clientId: '',
    clientName: '',
    clientEmail: '',
    clientPhone: '',
    deviceDescription: '',
    items: [
      {
        id: `dline_${Date.now()}`,
        description: '',
        quantity: 1,
        unitPriceHT: 0,
        tvaRate: 20,
      },
    ],
    status: 'pending_signature' as StandaloneDevis['status'],
    notes: '',
  });

  const [devisForm, setDevisForm] = useState(createDefaultDevisForm);

  const [selectedPaidPrestationId, setSelectedPaidPrestationId] = useState<string>('');
  const [creditNoteForm, setCreditNoteForm] = useState({
    clientName: '',
    clientPhone: '',
    originalInvoiceNumber: '',
    reason: '',
    amountTTC: 0,
  });
  const [creditNoteFormError, setCreditNoteFormError] = useState<string | null>(null);

  const [voucherForm, setVoucherForm] = useState({
    code: `BON-${Date.now().toString().slice(-4)}`,
    clientName: '',
    amount: 15,
    validDays: 60,
    reason: 'Geste commercial atelier',
    notes: '',
  });

  const [agendaForm, setAgendaForm] = useState({
    title: '',
    type: 'depot' as AgendaEvent['type'],
    clientName: '',
    clientPhone: '',
    technicianId: currentUser.id,
    technicianName: currentUser.name,
    date: new Date().toISOString().slice(0, 10),
    timeStart: '10:00',
    durationMinutes: 30,
    location: 'Comptoir Atelier',
    notes: '',
  });
  const [agendaSelectedClient, setAgendaSelectedClient] = useState<Client | null>(null);
  const agendaClientPickerRef = useRef<ClientSearchAndQuickCreateHandle>(null);

  const [interventionForm, setInterventionForm] = useState(() => {
    const initialTravel = api.calculateTravelFee(0, shopInfo);
    return {
      clientName: '',
      clientPhone: '',
      clientAddress: '',
      addressComplement: '',
      accessInfo: '',
      postalCode: '',
      city: '',
      equipmentDescription: '',
      reportedIssue: '',
      scheduledDate: new Date().toISOString().slice(0, 10),
      scheduledSlot: '14h00 - 16h00',
      distanceKm: 0,
      travelFeeHT: initialTravel.totalHT,
      travelFeeTTC: initialTravel.totalTTC,
      technicianId: currentUser.id,
      technicianName: currentUser.name,
    };
  });
  const [interventionSelectedClient, setInterventionSelectedClient] = useState<Client | null>(null);
  const interventionClientPickerRef = useRef<ClientSearchAndQuickCreateHandle>(null);
  const [interventionFormError, setInterventionFormError] = useState<string | null>(null);
  const [interventionSameAddressAsClient, setInterventionSameAddressAsClient] = useState(true);
  const [interventionDistanceLoading, setInterventionDistanceLoading] = useState(false);
  const [interventionDistanceError, setInterventionDistanceError] = useState<string | null>(null);
  const [interventionDistanceMeta, setInterventionDistanceMeta] = useState<{
    durationMinutes: number;
    source: 'route' | 'estimated';
    destinationLabel: string;
  } | null>(null);

  useEffect(() => {
    const addr = interventionForm.clientAddress.trim();
    const city = interventionForm.city.trim();
    if (addr.length >= 3 || city.length >= 2) {
      const timer = setTimeout(() => {
        void handleCalculateInterventionDistance();
      }, 600);
      return () => clearTimeout(timer);
    }
  }, [interventionForm.clientAddress, interventionForm.postalCode, interventionForm.city]);

  // State for transforming intervention to SAV Ticket
  const [interventionToConvert, setInterventionToConvert] = useState<OnSiteIntervention | null>(null);
  const [conversionForm, setConversionForm] = useState({
    category: 'Informatique',
    brand: 'Synology',
    model: '',
    reportedProblem: '',
    urgency: 'standard' as SAVTicket['urgency'],
    intakeFee: 20,
  });
  const [alsoCreateTicket, setAlsoCreateTicket] = useState(false);

  const [policeForm, setPoliceForm] = useState({
    sellerLastName: '',
    sellerFirstName: '',
    sellerAddress: '',
    sellerPostalCode: '',
    sellerCity: '',
    sellerBirthDate: '',
    sellerBirthPlace: '',
    sellerNationality: 'Française',
    idCardType: 'CNI' as PoliceRegisterEntry['idCardType'],
    idCardNumber: '',
    idCardDeliveredBy: '',
    idCardDeliveredDate: '',
    category: 'Smartphone',
    brand: '',
    model: '',
    serialOrImei: '',
    color: '',
    condition: 'tres_bon_etat' as PoliceRegisterEntry['condition'],
    accessoriesIncluded: '',
    purchaseDate: new Date().toISOString().slice(0, 10),
    purchasePrice: 0,
    paymentMethod: 'virement' as PoliceRegisterEntry['paymentMethod'],
    paymentReference: '',
    estimatedValue: 0,
    destination: 'reconditionnement_boutique' as PoliceRegisterEntry['destination'],
    notes: '',
  });

  const [claimForm, setClaimForm] = useState({
    symptom: '',
    resolution: 'Prise en charge sous garantie sans frais.',
    technician: currentUser.name,
    status: 'repaired_free' as 'under_investigation' | 'repaired_free' | 'excluded' | 'refunded',
  });

  // Get data from store
  const invoices = api.getInvoices();
  const savTickets = api.getTickets();
  const savClients = api.getClients();
  const catalogServices = api.getCatalogServices();
  const inventoryItems = api.getInventory();
  const uninvoicedTickets = savTickets.filter((t) => !api.getTicketInvoice(t) && !t.invoiceNumber);
  const devisList = api.getDevisList();
  const creditNotes = api.getCreditNotes();
  const vouchers = api.getVouchers();
  const agendaEvents = api.getAgendaEvents();
  const interventions = api.getInterventions();
  const warranties = api.getWarranties();
  const policeRegister = api.getPoliceRegister();

  // Liste des prestations payées éligibles à l'émission d'un avoir
  const eligiblePaidPrestations = useMemo(() => {
    const list: Array<{
      id: string;
      type: 'invoice' | 'ticket';
      invoiceId?: string;
      ticketId?: string;
      reference: string;
      clientName: string;
      clientPhone?: string;
      description: string;
      paidAmountTTC: number;
      availableAmountTTC: number;
      date: string;
    }> = [];

    // 1. Factures acquittées (payées) avec solde disponible
    invoices.forEach((inv) => {
      if (inv.paymentStatus === 'cancelled') return;
      const alreadyRefunded = inv.refundAmountTTC || 0;
      const available = Number(Math.max(0, inv.totalTTC - alreadyRefunded).toFixed(2));
      // Prestations facturées et payées
      if (available > 0.009 && (inv.paymentStatus === 'paid' || (inv.depositPaid && inv.depositPaid > 0) || inv.totalTTC > 0)) {
        const desc = inv.items && inv.items.length > 0
          ? inv.items.map((it) => it.description).join(', ')
          : (inv.ticketCode ? `Prestation atelier Ticket ${inv.ticketCode}` : 'Prestation atelier');
        list.push({
          id: `inv_${inv.id}`,
          type: 'invoice',
          invoiceId: inv.id,
          reference: inv.invoiceNumber,
          clientName: inv.clientName || 'Client Facture',
          clientPhone: inv.clientPhone,
          description: desc,
          paidAmountTTC: inv.totalTTC,
          availableAmountTTC: available,
          date: inv.date,
        });
      }
    });

    // 2. Dossiers SAV avec acompte ou prestation payée non encore soldée
    savTickets.forEach((t) => {
      const deposit = t.depositPaid || 0;
      if (deposit > 0) {
        // Si le ticket est déjà rattaché à une facture, la facture gère l'avoir
        const alreadyInvoiced = invoices.some((i) => i.ticketId === t.id || (i.ticketCode && i.ticketCode === t.code));
        if (alreadyInvoiced) return;

        const creditedSoFar = creditNotes
          .filter((cn) => cn.originalInvoiceNumber === `Ticket ${t.code}` || cn.reason.includes(t.code) || cn.notes?.includes(t.code))
          .reduce((acc, c) => acc + c.amountTTC, 0);
        const available = Number(Math.max(0, deposit - creditedSoFar).toFixed(2));
        if (available > 0.009) {
          const desc = `Prestation ${t.device.brand} ${t.device.model} (${t.reportedProblem})`;
          list.push({
            id: `ticket_${t.id}`,
            type: 'ticket',
            ticketId: t.id,
            reference: `Ticket ${t.code}`,
            clientName: `${t.client.firstName} ${t.client.lastName}`.trim() || 'Client SAV',
            clientPhone: t.client.phone,
            description: desc,
            paidAmountTTC: deposit,
            availableAmountTTC: available,
            date: t.createdAt,
          });
        }
      }
    });

    return list;
  }, [invoices, savTickets, creditNotes]);

  const handleSelectPaidPrestation = (id: string) => {
    setSelectedPaidPrestationId(id);
    setCreditNoteFormError(null);
    const found = eligiblePaidPrestations.find((p) => p.id === id);
    if (found) {
      setCreditNoteForm({
        clientName: found.clientName,
        clientPhone: found.clientPhone || '',
        originalInvoiceNumber: found.reference,
        reason: `Avoir sur ${found.reference} (${found.description})`,
        amountTTC: found.availableAmountTTC,
      });
    } else {
      setCreditNoteForm({
        clientName: '',
        clientPhone: '',
        originalInvoiceNumber: '',
        reason: '',
        amountTTC: 0,
      });
    }
  };

  // Handlers
  const handleSelectInvoiceClient = (client: Client | null) => {
    setInvoiceSelectedClient(client);
    setSelectedClientIdForInvoice(client ? client.id : '');
  };

  const handleCreateInvoice = (e: React.FormEvent) => {
    e.preventDefault();

    if (invoiceSourceMode === 'ticket' && selectedTicketIdForInvoice) {
      const selTicket = uninvoicedTickets.find((x) => x.id === selectedTicketIdForInvoice);
      const { invoice } = api.issueTicketInvoice(selectedTicketIdForInvoice, {
        paymentMethod: invoiceForm.paymentMethod,
        operationCategory: invoiceForm.operationCategory,
        vatOnDebits: invoiceForm.vatOnDebits,
        buyerSiret: selTicket?.client.siret || undefined,
        buyerTvaIntracom:
          selTicket?.client.tvaIntracom || computeFrTvaIntracom(selTicket?.client.siret) || undefined,
        deliveryAddress: invoiceForm.deliveryAddress.trim() || undefined,
        notes: invoiceForm.notes.trim() || undefined,
      });
      setShowNewInvoiceModal(false);
      setSelectedTicketIdForInvoice('');
      setInvoiceForm(createDefaultInvoiceForm());
      onDataUpdated();
      setSelectedInvoiceForPrint(invoice);
      return;
    }

    const resolvedClient = invoiceClientPickerRef.current?.resolveClient() || invoiceSelectedClient;
    if (!resolvedClient) return;

    const resolvedClientId = resolvedClient.id;
    const resolvedClientName = getClientDisplayLabel(resolvedClient);
    const resolvedClientEmail = resolvedClient.email || '';
    const resolvedClientPhone = resolvedClient.phone || '';
    const resolvedClientAddress = [
      resolvedClient.address,
      resolvedClient.addressComplement,
      `${resolvedClient.postalCode || ''} ${resolvedClient.city || ''}`.trim(),
    ]
      .filter(Boolean)
      .join(', ');
    const resolvedBuyerSiret = resolvedClient.siret || '';
    const resolvedBuyerTvaIntracom =
      resolvedClient.tvaIntracom || computeFrTvaIntracom(resolvedBuyerSiret);

    const builtItems = invoiceForm.items.map((line, idx) => {
      const qty = Math.max(1, Number(line.quantity) || 1);
      const unitHT = Number(line.unitPriceHT) || 0;
      const tvaRate = Number(line.tvaRate) || 0;
      const lineHT = Number((qty * unitHT).toFixed(2));
      const lineTTC = Number((lineHT * (1 + tvaRate / 100)).toFixed(2));
      return {
        id: `item_${Date.now()}_${idx}`,
        description: line.description.trim() || 'Prestation de réparation / Vente',
        quantity: qty,
        unitPriceHT: unitHT,
        tvaRate,
        totalHT: lineHT,
        totalTTC: lineTTC,
      };
    });

    const totalHT = Number(builtItems.reduce((sum, it) => sum + it.totalHT, 0).toFixed(2));
    const totalTTC = Number(builtItems.reduce((sum, it) => sum + it.totalTTC, 0).toFixed(2));
    const tva = Number((totalTTC - totalHT).toFixed(2));
    const depositPaid = Number(Math.max(0, Math.min(totalTTC, Number(invoiceForm.depositPaid) || 0)).toFixed(2));

    const issueDateIso = new Date().toISOString();
    const dueDateIso = new Date(
      Date.now() + invoiceForm.paymentDelayDays * 24 * 60 * 60 * 1000
    ).toISOString();

    const created = api.createInvoice({
      date: issueDateIso,
      dueDate: dueDateIso,
      clientId: resolvedClientId || undefined,
      clientName: resolvedClientName || 'Client Comptoir',
      clientEmail: resolvedClientEmail || undefined,
      clientPhone: resolvedClientPhone || undefined,
      clientAddress: resolvedClientAddress || undefined,
      buyerSiret: resolvedBuyerSiret || undefined,
      buyerTvaIntracom: resolvedBuyerTvaIntracom || undefined,
      deliveryAddress: invoiceForm.deliveryAddress.trim() || undefined,
      operationCategory: invoiceForm.operationCategory,
      vatOnDebits: invoiceForm.vatOnDebits,
      facturXProfile: 'EN16931',
      items: builtItems,
      totalHT,
      totalTVA: tva,
      totalTTC,
      depositPaid: depositPaid > 0 ? depositPaid : undefined,
      paymentMethod: invoiceForm.paymentMethod,
      paymentStatus: invoiceForm.paymentStatus,
      paidAt: invoiceForm.paymentStatus === 'paid' ? issueDateIso : undefined,
      notes: invoiceForm.notes.trim() || undefined,
      createdBy: currentUser.name,
    });

    setShowNewInvoiceModal(false);
    setSelectedClientIdForInvoice('');
    setInvoiceSelectedClient(null);
    invoiceClientPickerRef.current?.reset();
    setInvoiceForm(createDefaultInvoiceForm());
    onDataUpdated();
    setSelectedInvoiceForPrint(created);
  };

  const handleDownloadInvoiceXml = (inv: Invoice) => {
    const xml = api.generateFacturXXml(inv);
    const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${inv.invoiceNumber}_facturx_en16931.xml`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectDevisClient = (client: Client | null) => {
    setDevisSelectedClient(client);
    if (client) {
      setDevisForm((prev) => ({
        ...prev,
        clientId: client.id,
        clientName: getClientDisplayLabel(client),
        clientEmail: client.email || '',
        clientPhone: client.phone || '',
      }));
    } else {
      setDevisForm((prev) => ({
        ...prev,
        clientId: '',
      }));
    }
  };

  const handleCreateDevis = (e: React.FormEvent) => {
    e.preventDefault();

    const resolvedClient = devisClientPickerRef.current?.resolveClient() || devisSelectedClient;
    if (!resolvedClient) return;

    const resolvedClientId = resolvedClient.id;
    const resolvedClientName = getClientDisplayLabel(resolvedClient);
    const resolvedClientEmail = resolvedClient.email || '';
    const resolvedClientPhone = resolvedClient.phone || '';

    const builtItems = devisForm.items.map((line, idx) => {
      const qty = Math.max(1, Number(line.quantity) || 1);
      const unitHT = Number(line.unitPriceHT) || 0;
      const tvaRate = Number(line.tvaRate) || 0;
      const lineHT = Number((qty * unitHT).toFixed(2));
      const lineTTC = Number((lineHT * (1 + tvaRate / 100)).toFixed(2));
      return {
        id: `ditem_${Date.now()}_${idx}`,
        description: line.description.trim() || 'Devis réparation électronique',
        quantity: qty,
        unitPriceHT: unitHT,
        tvaRate,
        totalHT: lineHT,
        totalTTC: lineTTC,
      };
    });

    const totalHT = Number(builtItems.reduce((sum, it) => sum + it.totalHT, 0).toFixed(2));
    const totalTTC = Number(builtItems.reduce((sum, it) => sum + it.totalTTC, 0).toFixed(2));
    const tva = Number((totalTTC - totalHT).toFixed(2));
    const issueDateIso = new Date().toISOString();
    const validUntilDate = new Date(
      Date.now() + devisForm.validDays * 24 * 60 * 60 * 1000
    )
      .toISOString()
      .slice(0, 10);

    const created = api.createDevis({
      date: issueDateIso,
      validUntil: validUntilDate,
      clientId: resolvedClientId || undefined,
      clientName: resolvedClientName || 'Client Devis',
      clientEmail: resolvedClientEmail || undefined,
      clientPhone: resolvedClientPhone || undefined,
      deviceDescription: devisForm.deviceDescription.trim() || undefined,
      items: builtItems,
      totalHT,
      totalTVA: tva,
      totalTTC,
      status: devisForm.status,
      notes: devisForm.notes.trim() || undefined,
      createdBy: currentUser.name,
    });

    setShowNewDevisModal(false);
    setDevisSelectedClient(null);
    devisClientPickerRef.current?.reset();
    setDevisForm(createDefaultDevisForm());
    onDataUpdated();
    setSelectedDevisForPrint(created);
  };

  const handleCreateCreditNote = (e: React.FormEvent) => {
    e.preventDefault();
    setCreditNoteFormError(null);

    const found = eligiblePaidPrestations.find((p) => p.id === selectedPaidPrestationId);
    if (!found) {
      setCreditNoteFormError("Veuillez sélectionner une prestation ou facture préalablement payée par le client.");
      return;
    }

    const requestedAmount = Number(creditNoteForm.amountTTC);
    if (requestedAmount <= 0) {
      setCreditNoteFormError("Le montant de l'avoir doit être supérieur à 0 €.");
      return;
    }
    if (requestedAmount > found.availableAmountTTC + 0.009) {
      setCreditNoteFormError(
        `Le montant de l'avoir ne peut pas excéder le montant payé disponible (${found.availableAmountTTC.toFixed(2)} € TTC).`
      );
      return;
    }

    try {
      if (found.type === 'invoice' && found.invoiceId) {
        api.convertInvoiceToCreditOrRefund(found.invoiceId, {
          mode: 'avoir',
          amountTTC: requestedAmount,
          reason: creditNoteForm.reason.trim() || `Avoir sur facture ${found.reference}`,
        });
      } else {
        api.createCreditNote({
          date: new Date().toISOString(),
          clientName: found.clientName,
          clientPhone: found.clientPhone,
          originalInvoiceNumber: found.reference,
          reason: creditNoteForm.reason.trim() || `Avoir sur prestation ${found.reference}`,
          amountTTC: requestedAmount,
          remainingAmountTTC: requestedAmount,
          status: 'active',
          createdBy: currentUser.name,
          notes: `Avoir émis sur prestation réglée ${found.reference}`,
        });
      }

      setShowNewCreditNoteModal(false);
      setSelectedPaidPrestationId('');
      onDataUpdated();
    } catch (err: any) {
      setCreditNoteFormError(err?.message || "Erreur lors de l'émission de l'avoir.");
    }
  };

  const handleCreateVoucher = (e: React.FormEvent) => {
    e.preventDefault();
    const expiresAt = new Date(Date.now() + voucherForm.validDays * 24 * 60 * 60 * 1000).toISOString();
    api.createVoucher({
      code: voucherForm.code.toUpperCase(),
      issuedAt: new Date().toISOString(),
      expiresAt,
      clientName: voucherForm.clientName,
      initialAmount: Number(voucherForm.amount),
      remainingAmount: Number(voucherForm.amount),
      status: 'valid',
      reason: voucherForm.reason,
      notes: voucherForm.notes.trim() || undefined,
      createdBy: currentUser.name,
    });

    setShowNewVoucherModal(false);
    onDataUpdated();
  };

  const handleCreateAgendaEvent = (e: React.FormEvent) => {
    e.preventDefault();
    const startIso = `${agendaForm.date}T${agendaForm.timeStart}:00`;
    const startDate = new Date(startIso);
    const endDate = new Date(startDate.getTime() + agendaForm.durationMinutes * 60 * 1000);

    const resolvedClientName = agendaSelectedClient
      ? getClientDisplayLabel(agendaSelectedClient)
      : agendaForm.clientName.trim() || 'Client';

    api.createAgendaEvent({
      title: agendaForm.title || 'Rendez-vous Atelier',
      start: startIso,
      end: endDate.toISOString(),
      type: agendaForm.type,
      technicianId: agendaForm.technicianId,
      technicianName: agendaForm.technicianName,
      clientId: agendaSelectedClient?.id,
      clientName: resolvedClientName,
      clientPhone: agendaSelectedClient?.phone || agendaForm.clientPhone || undefined,
      location: agendaForm.location,
      notes: agendaForm.notes.trim() || undefined,
      status: 'confirmed',
    });

    setAgendaForm((prev) => ({
      ...prev,
      title: '',
      clientName: '',
      clientPhone: '',
      notes: '',
    }));
    setAgendaSelectedClient(null);
    agendaClientPickerRef.current?.reset();
    setShowNewAgendaModal(false);
    onDataUpdated();
  };

  const applyInterventionDistanceKm = (km: number) => {
    const freshShop = api.getShopInfo();
    const calc = api.calculateTravelFee(km, freshShop);
    setInterventionForm((prev) => ({
      ...prev,
      distanceKm: calc.distanceKm,
      travelFeeHT: calc.totalHT,
      travelFeeTTC: calc.totalTTC,
    }));
  };

  const handleCalculateInterventionDistance = async (overrideDest?: {
    address: string;
    postalCode?: string;
    city?: string;
  }) => {
    setInterventionDistanceError(null);
    const dest = overrideDest || {
      address: interventionForm.clientAddress,
      postalCode: interventionForm.postalCode,
      city: interventionForm.city,
    };
    if (!dest.address.trim() && !dest.city?.trim()) {
      setInterventionDistanceError("Renseignez d'abord l'adresse d'intervention.");
      return;
    }

    setInterventionDistanceLoading(true);
    try {
      const result = await api.calculateDistanceFromShop(dest);
      applyInterventionDistanceKm(result.distanceKm);
      setInterventionDistanceMeta({
        durationMinutes: result.durationMinutes,
        source: result.source,
        destinationLabel: result.destinationLabel,
      });
    } catch (err: any) {
      setInterventionDistanceError(err?.message || 'Impossible de calculer la distance.');
      setInterventionDistanceMeta(null);
    } finally {
      setInterventionDistanceLoading(false);
    }
  };

  const syncInterventionAddressFromClient = (client: Client) => {
    setInterventionForm((prev) => ({
      ...prev,
      clientAddress: client.address || '',
      addressComplement: client.addressComplement || '',
      postalCode: client.postalCode || '',
      city: client.city || '',
    }));
    const freshShop = api.getShopInfo();
    if (
      [freshShop.address, freshShop.postalCode, freshShop.city].filter(Boolean).join(' ').trim().length >= 3 &&
      [client.address, client.postalCode, client.city].filter(Boolean).join(' ').trim().length >= 3
    ) {
      void handleCalculateInterventionDistance({
        address: client.address || '',
        postalCode: client.postalCode || '',
        city: client.city || '',
      });
    }
  };

  const handleSelectInterventionClient = (client: Client | null) => {
    setInterventionSelectedClient(client);
    setInterventionFormError(null);
    if (client && interventionSameAddressAsClient) {
      syncInterventionAddressFromClient(client);
    }
  };

  const handleCreateIntervention = (e: React.FormEvent) => {
    e.preventDefault();
    setInterventionFormError(null);

    if (!interventionSelectedClient) {
      setInterventionFormError('Veuillez sélectionner un client existant ou créer une fiche client.');
      return;
    }

    const resolvedClientName = getClientDisplayLabel(interventionSelectedClient);

    const useClientAddress = interventionSameAddressAsClient && Boolean(interventionSelectedClient.address?.trim());
    const resolvedAddress = useClientAddress
      ? interventionSelectedClient.address.trim()
      : interventionForm.clientAddress.trim();
    const resolvedAddressComplement = useClientAddress
      ? (interventionSelectedClient.addressComplement || '').trim()
      : interventionForm.addressComplement.trim();
    const resolvedPostalCode = useClientAddress
      ? interventionSelectedClient.postalCode || interventionForm.postalCode.trim()
      : interventionForm.postalCode.trim();
    const resolvedCity = useClientAddress
      ? interventionSelectedClient.city || interventionForm.city.trim()
      : interventionForm.city.trim();

    if (!resolvedAddress) {
      setInterventionFormError("Veuillez renseigner l'adresse de l'intervention.");
      return;
    }

    const created = api.createIntervention({
      scheduledDate: interventionForm.scheduledDate,
      scheduledSlot: interventionForm.scheduledSlot,
      clientId: interventionSelectedClient.id,
      clientName: resolvedClientName || 'Client Sur Site',
      clientPhone: interventionSelectedClient.phone,
      clientAddress: resolvedAddress,
      addressComplement: resolvedAddressComplement || undefined,
      accessInfo: interventionForm.accessInfo.trim() || undefined,
      postalCode: resolvedPostalCode,
      city: resolvedCity,
      technicianId: interventionForm.technicianId,
      technicianName: interventionForm.technicianName,
      equipmentDescription: interventionForm.equipmentDescription,
      reportedIssue: interventionForm.reportedIssue,
      distanceKm: Number(interventionForm.distanceKm) || 0,
      travelFeeHT: Number(interventionForm.travelFeeHT),
      travelFeeTTC: Number(interventionForm.travelFeeTTC),
      status: 'scheduled',
      totalTTC: Number(interventionForm.travelFeeTTC) + 60, // travel fee + 1h work base
      paymentStatus: 'pending',
    });

    if (alsoCreateTicket) {
      const ticket = api.convertInterventionToTicket(created.id);
      if (onSelectTicket) {
        onSelectTicket(ticket);
      }
    }

    const resetTravel = api.calculateTravelFee(0, api.getShopInfo());
    setInterventionForm((prev) => ({
      ...prev,
      clientName: '',
      clientPhone: '',
      clientAddress: '',
      addressComplement: '',
      accessInfo: '',
      postalCode: '',
      city: '',
      equipmentDescription: '',
      reportedIssue: '',
      distanceKm: 0,
      travelFeeHT: resetTravel.totalHT,
      travelFeeTTC: resetTravel.totalTTC,
    }));
    setInterventionSelectedClient(null);
    interventionClientPickerRef.current?.reset();
    setInterventionFormError(null);
    setInterventionDistanceError(null);
    setInterventionDistanceMeta(null);
    setInterventionSameAddressAsClient(true);
    setShowNewInterventionModal(false);
    setAlsoCreateTicket(false);
    onDataUpdated();
  };

  const handleOpenConvertModal = (item: OnSiteIntervention) => {
    const desc = item.equipmentDescription || '';
    const knownBrands = ['Apple', 'Samsung', 'Dell', 'HP', 'Lenovo', 'Asus', 'Acer', 'Sony', 'Microsoft', 'LG', 'Synology', 'Netgear', 'Nintendo', 'Canon', 'Epson', 'Huawei', 'Xiaomi'];
    const foundBrand = knownBrands.find((b) => desc.toLowerCase().includes(b.toLowerCase())) || 'Multimarque';

    let category = 'Informatique';
    const lowerDesc = desc.toLowerCase();
    if (lowerDesc.includes('pc') || lowerDesc.includes('ordinateur') || lowerDesc.includes('laptop') || lowerDesc.includes('macbook') || lowerDesc.includes('serveur') || lowerDesc.includes('nas')) {
      category = 'Informatique';
    } else if (lowerDesc.includes('iphone') || lowerDesc.includes('smartphone') || lowerDesc.includes('téléphone')) {
      category = 'Téléphone';
    } else if (lowerDesc.includes('ipad') || lowerDesc.includes('tablette')) {
      category = 'Tablette';
    } else if (lowerDesc.includes('tv') || lowerDesc.includes('téléviseur') || lowerDesc.includes('son') || lowerDesc.includes('audio')) {
      category = 'Audio / TV';
    } else if (lowerDesc.includes('switch') || lowerDesc.includes('console') || lowerDesc.includes('playstation') || lowerDesc.includes('xbox')) {
      category = 'Console';
    }

    setConversionForm({
      category,
      brand: foundBrand,
      model: desc,
      reportedProblem: item.reportedIssue,
      urgency: 'standard',
      intakeFee: item.travelFeeTTC || 20,
    });
    setInterventionToConvert(item);
  };

  const handleConfirmConvert = (e: React.FormEvent) => {
    e.preventDefault();
    if (!interventionToConvert) return;
    try {
      const ticket = api.convertInterventionToTicket(interventionToConvert.id, {
        category: conversionForm.category,
        brand: conversionForm.brand,
        model: conversionForm.model,
        reportedProblem: conversionForm.reportedProblem,
        urgency: conversionForm.urgency,
        intakeFee: Number(conversionForm.intakeFee),
      });

      onDataUpdated();
      setInterventionToConvert(null);

      if (onSelectTicket) {
        onSelectTicket(ticket);
      }
    } catch (err: any) {
      alert(err.message || 'Erreur lors de la conversion de l\'intervention en ticket');
    }
  };

  const handleCreatePoliceEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const fullName = `${policeForm.sellerFirstName.trim()} ${policeForm.sellerLastName.trim()}`.trim();
    const purchaseDateIso = policeForm.purchaseDate
      ? new Date(`${policeForm.purchaseDate}T12:00:00`).toISOString()
      : new Date().toISOString();

    api.createPoliceRegisterEntry({
      purchaseDate: purchaseDateIso,
      sellerType: 'particulier',
      sellerFullName: fullName,
      sellerAddress: policeForm.sellerAddress.trim(),
      sellerPostalCode: policeForm.sellerPostalCode.trim(),
      sellerCity: policeForm.sellerCity.trim(),
      sellerBirthDate: policeForm.sellerBirthDate,
      sellerBirthPlace: policeForm.sellerBirthPlace.trim(),
      sellerNationality: policeForm.sellerNationality.trim(),
      idCardType: policeForm.idCardType,
      idCardNumber: policeForm.idCardNumber.trim(),
      idCardDeliveredBy: policeForm.idCardDeliveredBy.trim(),
      idCardDeliveredDate: policeForm.idCardDeliveredDate,
      category: policeForm.category.trim(),
      brand: policeForm.brand.trim(),
      model: policeForm.model.trim(),
      serialOrImei: policeForm.serialOrImei.trim(),
      color: policeForm.color.trim(),
      condition: policeForm.condition,
      accessoriesIncluded: policeForm.accessoriesIncluded.trim(),
      purchasePrice: Number(policeForm.purchasePrice),
      paymentMethod: policeForm.paymentMethod,
      paymentReference: policeForm.paymentReference.trim(),
      estimatedValue: Number(policeForm.estimatedValue) || 0,
      destination: policeForm.destination,
      status: 'in_stock',
      officerName: currentUser.name,
      notes: policeForm.notes.trim() || undefined,
    });

    setPoliceForm({
      sellerLastName: '',
      sellerFirstName: '',
      sellerAddress: '',
      sellerPostalCode: '',
      sellerCity: '',
      sellerBirthDate: '',
      sellerBirthPlace: '',
      sellerNationality: 'Française',
      idCardType: 'CNI',
      idCardNumber: '',
      idCardDeliveredBy: '',
      idCardDeliveredDate: '',
      category: 'Smartphone',
      brand: '',
      model: '',
      serialOrImei: '',
      color: '',
      condition: 'tres_bon_etat',
      accessoriesIncluded: '',
      purchaseDate: new Date().toISOString().slice(0, 10),
      purchasePrice: 0,
      paymentMethod: 'virement',
      paymentReference: '',
      estimatedValue: 0,
      destination: 'reconditionnement_boutique',
      notes: '',
    });
    setShowNewPoliceEntryModal(false);
    onDataUpdated();
  };

  const handleAddWarrantyClaim = (e: React.FormEvent) => {
    e.preventDefault();
    if (!showNewWarrantyClaimModal) return;

    api.addWarrantyClaim(
      showNewWarrantyClaimModal.id,
      claimForm.symptom || 'Dysfonctionnement signalé',
      claimForm.resolution,
      claimForm.technician,
      claimForm.status
    );

    setShowNewWarrantyClaimModal(null);
    onDataUpdated();
  };

  // Convert devis to invoice directly
  const handleConvertDevis = (devisId: string) => {
    try {
      const inv = api.convertDevisToInvoice(devisId);
      onDataUpdated();
      setSelectedInvoiceForPrint(inv);
    } catch (err: any) {
      alert(err.message || 'Erreur conversion devis');
    }
  };

  // Quick mark paid
  const handleMarkInvoicePaid = (id: string) => {
    api.updateInvoiceStatus(id, 'paid', 'card');
    onDataUpdated();
  };

  // Filtered lists
  const filteredInvoices = invoices.filter((inv) => {
    const q = searchQuery.toLowerCase();
    return (
      inv.invoiceNumber.toLowerCase().includes(q) ||
      inv.clientName.toLowerCase().includes(q) ||
      (inv.ticketCode && inv.ticketCode.toLowerCase().includes(q))
    );
  });

  const filteredDevis = devisList.filter((dev) => {
    const q = searchQuery.toLowerCase();
    return (
      dev.devisNumber.toLowerCase().includes(q) ||
      dev.clientName.toLowerCase().includes(q) ||
      (dev.deviceDescription && dev.deviceDescription.toLowerCase().includes(q))
    );
  });

  const filteredCreditNotes = creditNotes.filter((cn) => {
    const q = searchQuery.toLowerCase();
    return cn.creditNumber.toLowerCase().includes(q) || cn.clientName.toLowerCase().includes(q);
  });

  const filteredVouchers = vouchers.filter((v) => {
    const q = searchQuery.toLowerCase();
    return v.code.toLowerCase().includes(q) || (v.clientName && v.clientName.toLowerCase().includes(q));
  });

  const filteredAgenda = agendaEvents.filter((evt) => {
    if (agendaTechFilter !== 'all' && evt.technicianId !== agendaTechFilter) return false;
    const q = searchQuery.toLowerCase();
    return (
      evt.title.toLowerCase().includes(q) ||
      evt.clientName.toLowerCase().includes(q) ||
      (evt.location && evt.location.toLowerCase().includes(q))
    );
  });

  const filteredInterventions = interventions.filter((item) => {
    const q = searchQuery.toLowerCase();
    return (
      item.interventionNumber.toLowerCase().includes(q) ||
      item.clientName.toLowerCase().includes(q) ||
      item.clientAddress.toLowerCase().includes(q)
    );
  });

  const filteredWarranties = warranties.filter((w) => {
    const q = searchQuery.toLowerCase();
    return (
      w.ticketCode.toLowerCase().includes(q) ||
      w.clientName.toLowerCase().includes(q) ||
      w.device.toLowerCase().includes(q) ||
      (w.serialOrImei && w.serialOrImei.toLowerCase().includes(q))
    );
  });

  const filteredPolice = policeRegister.filter((p) => {
    const q = searchQuery.toLowerCase();
    return (
      String(p.entryNumber).includes(q) ||
      p.sellerFullName.toLowerCase().includes(q) ||
      p.model.toLowerCase().includes(q) ||
      p.serialOrImei.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Top Banner / Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 font-mono text-[11px] font-bold">
              {activeTab === 'invoices' && 'Facturation Atelier & Caisse'}
              {activeTab === 'devis' && 'Devis & Chiffrage Réparation'}
              {activeTab === 'credit_notes' && 'Avoirs & Bons d\'Achat'}
              {activeTab === 'agenda' && 'Agenda & Planning des Interventions'}
              {activeTab === 'interventions' && 'Interventions sur Site & Dépannages'}
              {activeTab === 'warranties' && 'SAV & Suivi des Garanties'}
              {activeTab === 'police_register' && 'Registre Légal de Brocante (Art. 321-7)'}
            </span>
            <span className="text-xs text-slate-400">Entreprise : {shopInfo.name}</span>
          </div>
          <h1 className="text-xl font-extrabold text-slate-900 mt-1">
            {activeTab === 'invoices' && 'Factures Clients'}
            {activeTab === 'devis' && 'Devis & Estimations'}
            {activeTab === 'credit_notes' && 'Avoirs & Bons d\'Achat'}
            {activeTab === 'agenda' && 'Agenda & Rendez-vous'}
            {activeTab === 'interventions' && 'Interventions Extérieures'}
            {activeTab === 'warranties' && 'SAV, Garanties & Retours RMA'}
            {activeTab === 'police_register' && 'Rachat d\'Occasion (Livre de Police)'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {activeTab === 'invoices' && 'Enregistrement direct des factures normales (format impots.gouv.fr / Factur-X) sans dépendance externe. Synchronisables ensuite depuis Synchronisation.'}
            {activeTab === 'devis' && 'Gestion des propositions tarifaires, signatures électroniques et conversion en facture.'}
            {activeTab === 'credit_notes' && 'Avoirs pour retours de pièces et bons d\'achat ou cartes cadeaux en cours de validité.'}
            {activeTab === 'agenda' && 'Planning des dépôts, retraits, diagnostics et disponibilités des collaborateurs.'}
            {activeTab === 'interventions' && 'Missions de réparation sur site, déplacements avec localisation GPS et forfaits.'}
            {activeTab === 'warranties' && 'Contrôle des garanties pièces et main-d\'œuvre et traitement des dossiers RMA.'}
            {activeTab === 'police_register' && 'Registre officiel inaltérable pour le rachat de matériel et certificats de cession.'}
          </p>
        </div>

        {/* Search Bar */}
        <div className="relative w-full md:w-72">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher par N°, nom, IMEI..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-blue-600 focus:bg-white transition-all"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 1. FACTURES VIEW */}
      {/* ========================================================================= */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-slate-500 uppercase block">Total Facturé Actif TTC</span>
              <span className="text-xl font-extrabold text-slate-900 mt-1 block">
                {invoices
                  .filter((i) => i.paymentStatus !== 'cancelled')
                  .reduce((s, i) => s + Math.max(0, i.totalTTC - (i.refundAmountTTC || 0)), 0)
                  .toFixed(2)}{' '}
                €
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-emerald-600 uppercase block">Payées / Encaissées</span>
              <span className="text-xl font-extrabold text-emerald-700 mt-1 block">
                {invoices.filter((i) => i.paymentStatus === 'paid').length} factures
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-amber-600 uppercase block">En Attente de Paiement</span>
              <span className="text-xl font-extrabold text-amber-700 mt-1 block">
                {invoices.filter((i) => i.paymentStatus === 'pending').length} factures
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase block">Actions</span>
                <span className="text-xs text-slate-500">Nouvelle émission</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setInvoiceSourceMode('direct');
                  setSelectedTicketIdForInvoice('');
                  setSelectedClientIdForInvoice('');
                  setInvoiceSelectedClient(null);
                  invoiceClientPickerRef.current?.reset();
                  setInvoiceForm(createDefaultInvoiceForm());
                  setShowNewInvoiceModal(true);
                }}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouvelle Facture</span>
              </button>
            </div>
          </div>

          {/* Quick-invoice banner for SAV tickets not yet invoiced */}
          {uninvoicedTickets.length > 0 && (
            <div className="bg-blue-50/70 border border-blue-200/80 rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-blue-950">
                  <FileText className="w-4 h-4 text-blue-600" />
                  <span>
                    {uninvoicedTickets.length} dossier(s) SAV prêt(s) à facturer et enregistrer ici
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const first = uninvoicedTickets[0];
                    setInvoiceSourceMode('ticket');
                    if (first) {
                      setSelectedTicketIdForInvoice(first.id);
                      setInvoiceForm((prev) => ({
                        ...prev,
                        operationCategory: first.allocatedParts.length > 0 ? 'mixed' : 'services',
                      }));
                    }
                    setShowNewInvoiceModal(true);
                  }}
                  className="text-[11px] font-bold text-blue-700 hover:text-blue-900 underline"
                >
                  Choisir un dossier avec options...
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {uninvoicedTickets.slice(0, 5).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      const { invoice } = api.issueTicketInvoice(t.id, { paymentMethod: 'card' });
                      onDataUpdated();
                      setSelectedInvoiceForPrint(invoice);
                    }}
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-white hover:bg-blue-600 hover:text-white text-slate-800 border border-blue-200 rounded-xl text-[11px] font-semibold shadow-2xs transition-colors group"
                    title="Créer et enregistrer immédiatement la facture normale dans Factures"
                  >
                    <span className="font-mono font-bold text-blue-700 group-hover:text-white">{t.code}</span>
                    <span>
                      {t.client.firstName} {t.client.lastName}
                    </span>
                    <span className="font-mono font-bold">{t.totalTTC.toFixed(2)} €</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 group-hover:bg-blue-500 group-hover:text-white font-bold">
                      Facturer ici
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">N° Facture</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Client & Contact</th>
                    <th className="py-3 px-4">Référence</th>
                    <th className="py-3 px-4 text-right">Total HT</th>
                    <th className="py-3 px-4 text-right">Total TTC</th>
                    <th className="py-3 px-4">Règlement</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-10 px-4 text-center text-slate-500">
                        <div className="max-w-md mx-auto space-y-3">
                          <div className="text-sm font-semibold text-slate-700">
                            Aucune facture enregistrée ici pour le moment.
                          </div>
                          <p className="text-xs text-slate-400">
                            Créez une facture normale (Client / Vente directe ou Dossier SAV) pour l'enregistrer localement et en base de données.
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            {uninvoicedTickets.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const first = uninvoicedTickets[0];
                                  setInvoiceSourceMode('ticket');
                                  setSelectedTicketIdForInvoice(first.id);
                                  setShowNewInvoiceModal(true);
                                }}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-xl text-xs font-semibold transition-colors"
                              >
                                <FileText className="w-3.5 h-3.5 text-blue-600" />
                                <span>Facturer un dossier SAV ({uninvoicedTickets.length})</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredInvoices.map((inv) => {
                      const syncedLabels = (inv.externalSyncs || [])
                        .filter((s) => s.status === 'synced')
                        .map((s) => s.platformLabel);
                      return (
                      <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                          <div>{inv.invoiceNumber}</div>
                          <div className="text-[10px] font-sans font-medium text-slate-400">
                            {syncedLabels.length > 0 ? `Synchro : ${syncedLabels.join(', ')}` : 'Enregistrée ici'}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {new Date(inv.date).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{inv.clientName}</div>
                          {inv.clientPhone && <div className="text-[11px] text-slate-500">{inv.clientPhone}</div>}
                        </td>
                        <td className="py-3.5 px-4">
                          {inv.ticketCode ? (
                            <span className="font-mono text-[11px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                              {inv.ticketCode}
                            </span>
                          ) : inv.posSaleId ? (
                            <span className="font-mono text-[11px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                              Caisse {inv.posSaleId}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Vente directe</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-700">{inv.totalHT.toFixed(2)} €</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                          {inv.totalTTC.toFixed(2)} €
                        </td>
                        <td className="py-3.5 px-4 capitalize text-slate-600">
                          {inv.paymentMethod === 'card' && 'Carte Bancaire'}
                          {inv.paymentMethod === 'cash' && 'Espèces'}
                          {inv.paymentMethod === 'transfer' && 'Virement'}
                          {inv.paymentMethod === 'cheque' && 'Chèque'}
                          {inv.paymentMethod === 'avoir' && 'Avoir Client'}
                        </td>
                        <td className="py-3.5 px-4">
                          {inv.paymentStatus === 'paid' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" />
                              Payée
                            </span>
                          ) : inv.paymentStatus === 'cancelled' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                              <RotateCcw className="w-3 h-3" />
                              {inv.refundedAt && inv.refundMethod
                                ? `Remboursée (${inv.creditNoteNumber || 'Avoir'})`
                                : `Avoir (${inv.creditNoteNumber || 'Émis'})`}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              <Clock className="w-3 h-3" />
                              En attente
                            </span>
                          )}
                          {inv.paymentStatus !== 'cancelled' && Boolean(inv.refundAmountTTC && inv.refundAmountTTC > 0) && (
                            <div className="text-[10px] text-rose-600 font-semibold mt-0.5">
                              {inv.creditNoteNumber} (-{inv.refundAmountTTC?.toFixed(2)} €)
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDownloadInvoiceXml(inv)}
                              className="p-1.5 text-blue-700 hover:text-blue-900 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Télécharger XML Factur-X (impots.gouv.fr)"
                            >
                              <Code className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedInvoiceForPrint(inv)}
                              className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Afficher et Imprimer Facture A4"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEmailTarget({ type: 'invoice', invoice: inv })}
                              className="p-1.5 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                              title="Envoyer la facture par e-mail"
                            >
                              <Mail className="w-4 h-4" />
                            </button>
                            {inv.paymentStatus !== 'cancelled' ? (
                              <button
                                type="button"
                                onClick={() => {
                                  const remaining = Number(
                                    Math.max(0, inv.totalTTC - (inv.refundAmountTTC || 0)).toFixed(2)
                                  );
                                  const defaultPm =
                                    inv.paymentMethod === 'cash' ||
                                    inv.paymentMethod === 'transfer' ||
                                    inv.paymentMethod === 'cheque'
                                      ? inv.paymentMethod
                                      : 'card';
                                  setCreditRefundError(null);
                                  setCreditRefundForm({
                                    mode: 'avoir',
                                    amountTTC: remaining,
                                    reason: '',
                                    refundMethod: defaultPm,
                                  });
                                  setInvoiceForCreditOrRefund(inv);
                                }}
                                className="px-2 py-1 text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 transition-colors"
                                title="Transformer cette facture en avoir ou remboursement (NF525 : suppression interdite)"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Avoir / Remb.</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setCreditSubView('credit_notes');
                                  handleTabChange('credit_notes');
                                }}
                                className="px-2 py-1 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg text-[10px] font-semibold inline-flex items-center gap-1 transition-colors"
                                title="Consulter l'avoir ou le remboursement associé"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>{inv.creditNoteNumber || 'Voir Avoir'}</span>
                              </button>
                            )}
                            {inv.paymentStatus === 'pending' && (
                              <button
                                type="button"
                                onClick={() => handleMarkInvoicePaid(inv.id)}
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold transition-colors"
                                title="Marquer comme payée"
                              >
                                Encaisser
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. DEVIS VIEW */}
      {/* ========================================================================= */}
      {activeTab === 'devis' && (
        <div className="space-y-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-slate-500 uppercase block">Total Devis Émis</span>
              <span className="text-xl font-extrabold text-slate-900 mt-1 block">
                {devisList.reduce((s, d) => s + d.totalTTC, 0).toFixed(2)} €
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-emerald-600 uppercase block">Devis Validés / Signés</span>
              <span className="text-xl font-extrabold text-emerald-700 mt-1 block">
                {devisList.filter((d) => d.status === 'approved').length} devis
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-amber-600 uppercase block">En Attente Signature</span>
              <span className="text-xl font-extrabold text-amber-700 mt-1 block">
                {devisList.filter((d) => d.status === 'pending_signature').length} devis
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase block">Actions</span>
                <span className="text-xs text-slate-500">Nouveau devis</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setDevisSelectedClient(null);
                  devisClientPickerRef.current?.reset();
                  setDevisForm(createDefaultDevisForm());
                  setShowNewDevisModal(true);
                }}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Créer un Devis</span>
              </button>
            </div>
          </div>

          {/* Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">N° Devis</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4">Validité</th>
                    <th className="py-3 px-4">Client & Appareil</th>
                    <th className="py-3 px-4 text-right">Montant HT</th>
                    <th className="py-3 px-4 text-right">Montant TTC</th>
                    <th className="py-3 px-4">Statut</th>
                    <th className="py-3 px-4 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredDevis.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Aucun devis trouvé.
                      </td>
                    </tr>
                  ) : (
                    filteredDevis.map((dev) => (
                      <tr key={dev.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900">{dev.devisNumber}</td>
                        <td className="py-3.5 px-4 text-slate-600">
                          {new Date(dev.date).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="py-3.5 px-4 text-slate-500">Jusqu'au {dev.validUntil}</td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{dev.clientName}</div>
                          {dev.deviceDescription && (
                            <div className="text-[11px] text-slate-500 truncate max-w-xs">
                              {dev.deviceDescription}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-slate-700">{dev.totalHT.toFixed(2)} €</td>
                        <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                          {dev.totalTTC.toFixed(2)} €
                        </td>
                        <td className="py-3.5 px-4">
                          {dev.status === 'approved' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <CheckCircle2 className="w-3 h-3" />
                              Validé / Signé
                            </span>
                          )}
                          {dev.status === 'pending_signature' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                              <Clock className="w-3 h-3" />
                              En attente signature
                            </span>
                          )}
                          {dev.status === 'draft' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                              Brouillon
                            </span>
                          )}
                          {dev.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                              Refusé
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedDevisForPrint(dev)}
                              className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Afficher et Imprimer Devis A4"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEmailTarget({ type: 'devis', devis: dev })}
                              className="p-1.5 text-slate-600 hover:text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
                              title="Envoyer le devis par e-mail"
                            >
                              <Mail className="w-4 h-4" />
                            </button>
                            {dev.status === 'pending_signature' && (
                              <button
                                type="button"
                                onClick={() => {
                                  api.updateDevisStatus(dev.id, 'approved', 'Signature client validée');
                                  onDataUpdated();
                                }}
                                className="px-2 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold transition-colors"
                                title="Valider signature client"
                              >
                                Signer
                              </button>
                            )}
                            {dev.status === 'approved' && !dev.convertedToInvoiceId && (
                              <button
                                type="button"
                                onClick={() => handleConvertDevis(dev.id)}
                                className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-[10px] font-bold transition-colors flex items-center gap-1"
                                title="Générer la facture correspondante"
                              >
                                <ArrowRight className="w-3 h-3" />
                                Facturer
                              </button>
                            )}
                            {dev.convertedToInvoiceId && (
                              <span className="text-[10px] font-mono text-slate-400 bg-slate-50 px-1.5 py-0.5 rounded">
                                {dev.convertedToInvoiceId}
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. AVOIRS & BONS D'ACHAT VIEW */}
      {/* ========================================================================= */}
      {activeTab === 'credit_notes' && (
        <div className="space-y-4">
          {/* Sub toggle */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-xl">
              <button
                type="button"
                onClick={() => setCreditSubView('credit_notes')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  creditSubView === 'credit_notes'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Avoirs Clients ({creditNotes.length})
              </button>
              <button
                type="button"
                onClick={() => setCreditSubView('vouchers')}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-all ${
                  creditSubView === 'vouchers'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Bons d'Achat & Cartes Cadeaux ({vouchers.length})
              </button>
            </div>

            <div>
              {creditSubView === 'credit_notes' ? (
                <button
                  type="button"
                  onClick={() => {
                    setCreditNoteFormError(null);
                    setShowNewCreditNoteModal(true);
                  }}
                  title="Émettre un avoir client sur une prestation ou facture réglée"
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Émettre un Avoir</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNewVoucherModal(true)}
                  className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nouveau Bon d'Achat</span>
                </button>
              )}
            </div>
          </div>

          {/* Sub-view: Avoirs */}
          {creditSubView === 'credit_notes' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">N° Avoir</th>
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Client</th>
                      <th className="py-3 px-4">Facture Réf.</th>
                      <th className="py-3 px-4">Motif</th>
                      <th className="py-3 px-4 text-right">Montant Initial</th>
                      <th className="py-3 px-4 text-right">Solde Restant</th>
                      <th className="py-3 px-4">Statut</th>
                      <th className="py-3 px-4 text-center">Imprimer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCreditNotes.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400">
                          Aucun avoir enregistré.
                        </td>
                      </tr>
                    ) : (
                      filteredCreditNotes.map((cn) => (
                        <tr key={cn.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-slate-900">{cn.creditNumber}</td>
                          <td className="py-3.5 px-4 text-slate-600">
                            {new Date(cn.date).toLocaleDateString('fr-FR')}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-slate-900">{cn.clientName}</td>
                          <td className="py-3.5 px-4 font-mono text-[11px] text-slate-500">
                            {cn.originalInvoiceNumber || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600 max-w-xs truncate">{cn.reason}</td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-600">{cn.amountTTC.toFixed(2)} €</td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                            {cn.remainingAmountTTC.toFixed(2)} €
                          </td>
                          <td className="py-3.5 px-4">
                            {cn.status === 'active' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                Actif & Disponible
                              </span>
                            ) : cn.status === 'refunded' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                                Remboursé{cn.refundMethod ? ` (${cn.refundMethod.toUpperCase()})` : ''}
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                Totalement Utilisé
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedCreditNoteForPrint(cn)}
                              className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Imprimer l'avoir"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Sub-view: Bons d'achat */}
          {creditSubView === 'vouchers' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4">Code Bon</th>
                      <th className="py-3 px-4">Émis le</th>
                      <th className="py-3 px-4">Expiration</th>
                      <th className="py-3 px-4">Client Bénéficiaire</th>
                      <th className="py-3 px-4">Motif / Origine</th>
                      <th className="py-3 px-4 text-right">Valeur Initiale</th>
                      <th className="py-3 px-4 text-right">Solde Disponible</th>
                      <th className="py-3 px-4">Statut</th>
                      <th className="py-3 px-4 text-center">Imprimer</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredVouchers.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-8 text-center text-slate-400">
                          Aucun bon d'achat enregistré.
                        </td>
                      </tr>
                    ) : (
                      filteredVouchers.map((v) => (
                        <tr key={v.id} className="hover:bg-slate-50/70 transition-colors">
                          <td className="py-3.5 px-4 font-mono font-bold text-blue-700 bg-blue-50/50 rounded-lg">
                            {v.code}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            {new Date(v.issuedAt).toLocaleDateString('fr-FR')}
                          </td>
                          <td className="py-3.5 px-4 text-slate-500">
                            {new Date(v.expiresAt).toLocaleDateString('fr-FR')}
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-slate-900">{v.clientName || 'Au porteur'}</td>
                          <td className="py-3.5 px-4 text-slate-600">{v.reason}</td>
                          <td className="py-3.5 px-4 text-right font-mono text-slate-600">{v.initialAmount.toFixed(2)} €</td>
                          <td className="py-3.5 px-4 text-right font-mono font-bold text-slate-900">
                            {v.remainingAmount.toFixed(2)} €
                          </td>
                          <td className="py-3.5 px-4">
                            {v.status === 'valid' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                Valide
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                                Épuisé / Expiré
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-center">
                            <button
                              type="button"
                              onClick={() => setSelectedVoucherForPrint(v)}
                              className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                              title="Imprimer le bon d'achat"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. AGENDA & PLANNING VIEW */}
      {/* ========================================================================= */}
      {activeTab === 'agenda' && (
        <div className="space-y-4">
          {/* Header & Tech Filter */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Filtrer par intervenant :</span>
              <select
                value={agendaTechFilter}
                onChange={(e) => setAgendaTechFilter(e.target.value)}
                className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 focus:outline-hidden focus:ring-2 focus:ring-blue-600"
              >
                <option value="all">Tous les collaborateurs</option>
                {(api.getUsers().length > 0 ? api.getUsers() : [currentUser]).map((u) => (
                  <option key={u.id || u.email} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowNewAgendaModal(true)}
              className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors self-start sm:self-auto"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Planifier un Rendez-vous</span>
            </button>
          </div>

          {/* Events cards grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredAgenda.length === 0 ? (
              <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
                Aucun rendez-vous planifié.
              </div>
            ) : (
              filteredAgenda.map((evt) => {
                const startDate = new Date(evt.start);
                return (
                  <div
                    key={evt.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs hover:border-slate-300 transition-all space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                          evt.type === 'depot'
                            ? 'bg-blue-50 text-blue-700 border border-blue-200'
                            : evt.type === 'retrait'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : evt.type === 'intervention'
                            ? 'bg-purple-50 text-purple-700 border border-purple-200'
                            : 'bg-amber-50 text-amber-700 border border-amber-200'
                        }`}
                      >
                        {evt.type === 'depot' && 'Dépôt Appareil'}
                        {evt.type === 'retrait' && 'Retrait Appareil'}
                        {evt.type === 'intervention' && 'Intervention Extérieure'}
                        {evt.type === 'diagnostic' && 'Diagnostic Microscope'}
                        {evt.type === 'reparation' && 'Créneau Réparation'}
                      </span>

                      <span className="text-[11px] font-mono text-slate-500 font-semibold">
                        {startDate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div>
                      <h4 className="font-bold text-slate-900 text-sm leading-tight">{evt.title}</h4>
                      <div className="text-xs text-slate-600 mt-1 flex items-center gap-1.5">
                        <span className="font-semibold">{evt.clientName}</span>
                        {evt.clientPhone && <span>• {evt.clientPhone}</span>}
                      </div>
                    </div>

                    <div className="text-xs text-slate-500 space-y-1 pt-1 border-t border-slate-100">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{evt.location || 'Atelier SAV'}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                        <span>Pris en charge par : <strong>{evt.technicianName}</strong></span>
                      </div>
                      {evt.ticketCode && (
                        <div className="text-[11px] font-mono text-slate-600 bg-slate-50 px-2 py-0.5 rounded inline-block">
                          Ticket : {evt.ticketCode}
                        </div>
                      )}
                    </div>

                    {evt.notes && (
                      <p className="text-[11px] text-slate-500 italic bg-slate-50 p-2 rounded-lg">
                        "{evt.notes}"
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="text-[11px] text-slate-400">
                        Date : {startDate.toLocaleDateString('fr-FR')}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          api.deleteAgendaEvent(evt.id);
                          onDataUpdated();
                        }}
                        className="text-rose-600 hover:text-rose-800 text-[11px] font-medium"
                      >
                        Supprimer
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. INTERVENTIONS EXTÉRIEURES VIEW */}
      {/* ========================================================================= */}
      {activeTab === 'interventions' && (
        <div className="space-y-4">
          {/* Header Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-slate-500 uppercase block">Total Missions sur Site</span>
              <span className="text-xl font-extrabold text-slate-900 mt-1 block">{interventions.length} missions</span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-blue-600 uppercase block">Planifiées & En Route</span>
              <span className="text-xl font-extrabold text-blue-700 mt-1 block">
                {interventions.filter((i) => ['scheduled', 'en_route', 'in_progress'].includes(i.status)).length}
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200">
              <span className="text-[11px] font-semibold text-emerald-600 uppercase block">Terminées avec Succès</span>
              <span className="text-xl font-extrabold text-emerald-700 mt-1 block">
                {interventions.filter((i) => i.status === 'completed').length}
              </span>
            </div>
            <div className="bg-white p-4 rounded-xl border border-slate-200 flex items-center justify-between">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 uppercase block">Actions</span>
                <span className="text-xs text-slate-500">Dépannage à domicile</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const freshTravel = api.calculateTravelFee(interventionForm.distanceKm, api.getShopInfo());
                  setInterventionForm((prev) => ({
                    ...prev,
                    travelFeeHT: freshTravel.totalHT,
                    travelFeeTTC: freshTravel.totalTTC,
                  }));
                  setShowNewInterventionModal(true);
                }}
                className="px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Planifier Intervention</span>
              </button>
            </div>
          </div>

          {/* List of Interventions */}
          <div className="space-y-3">
            {filteredInterventions.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
                Aucune intervention extérieure enregistrée.
              </div>
            ) : (
              filteredInterventions.map((item) => (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs hover:border-slate-300 transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-2 max-w-2xl">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded text-xs">
                        {item.interventionNumber}
                      </span>
                      <span className="text-xs text-slate-500">
                        Date : <strong>{item.scheduledDate}</strong> ({item.scheduledSlot})
                      </span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                          item.status === 'completed'
                            ? 'bg-emerald-100 text-emerald-800'
                            : item.status === 'en_route'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {item.status === 'scheduled' && 'Planifiée'}
                        {item.status === 'en_route' && 'Technicien En Route'}
                        {item.status === 'in_progress' && 'En Cours sur Site'}
                        {item.status === 'completed' && 'Terminée'}
                        {item.status === 'cancelled' && 'Annulée'}
                      </span>
                      {item.ticketCode && (
                        <span className="text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider bg-indigo-100 text-indigo-800 flex items-center gap-1 font-mono">
                          <Wrench className="w-3 h-3 text-indigo-600" />
                          {item.ticketCode}
                        </span>
                      )}
                    </div>

                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">
                        {item.clientName} • {item.equipmentDescription}
                      </h4>
                      <p className="text-xs text-slate-600 mt-0.5">
                        Problème : <strong>{item.reportedIssue}</strong>
                      </p>
                    </div>

                    <div className="flex items-center gap-4 text-xs text-slate-500 flex-wrap">
                      <div className="flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-rose-500" />
                        <span>
                          {item.clientAddress}
                          {item.addressComplement ? ` (${item.addressComplement})` : ''}, {item.postalCode} {item.city}
                        </span>
                        <a
                          href={`https://maps.google.com/?q=${encodeURIComponent(
                            item.clientAddress + ' ' + item.city
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 hover:underline inline-flex items-center gap-0.5 text-[11px] ml-1"
                        >
                          GPS <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                      <div className="flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        <span>{item.clientPhone}</span>
                      </div>
                      <div>
                        Intervenant : <strong>{item.technicianName}</strong>
                      </div>
                    </div>

                    {item.accessInfo && (
                      <div className="text-[11px] text-amber-800 bg-amber-50/80 px-2.5 py-1.5 rounded-lg border border-amber-200/70 inline-block">
                        <strong>Info accès :</strong> {item.accessInfo}
                      </div>
                    )}

                    {item.diagnosticReport && (
                      <div className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                        <strong>Rapport d'intervention :</strong> {item.diagnosticReport}
                      </div>
                    )}
                  </div>

                  {/* Actions & Financial */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-end justify-between gap-3 shrink-0 border-t lg:border-t-0 pt-3 lg:pt-0">
                    <div className="text-right">
                      <span className="text-[10px] text-slate-400 block uppercase">Forfait Déplacement + MO</span>
                      <span className="text-lg font-mono font-bold text-slate-900">
                        {item.totalTTC.toFixed(2)} € TTC
                      </span>
                      <span className="text-[10px] text-slate-500 block">
                        Dont déplacement : {item.travelFeeTTC.toFixed(2)} € TTC
                        {typeof item.distanceKm === 'number' && item.distanceKm > 0 ? ` (${item.distanceKm} km)` : ''}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap justify-end">
                      {item.ticketCode ? (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-50 border border-indigo-200 rounded-xl text-xs">
                          <span className="text-indigo-900 font-semibold font-mono flex items-center gap-1">
                            <Wrench className="w-3.5 h-3.5 text-indigo-600" />
                            Ticket : {item.ticketCode}
                          </span>
                          {onSelectTicket && (
                            <button
                              type="button"
                              onClick={() => {
                                const t = api.getTickets().find((tkt) => tkt.code === item.ticketCode || tkt.id === item.ticketId);
                                if (t) onSelectTicket(t);
                              }}
                              className="text-indigo-600 hover:text-indigo-900 font-bold underline text-[11px] ml-1"
                            >
                              Ouvrir →
                            </button>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleOpenConvertModal(item)}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-colors shadow-2xs flex items-center gap-1.5"
                          title="Transférer cette intervention en atelier et ouvrir un dossier SAV complet"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          <span>Transformer en Ticket SAV</span>
                        </button>
                      )}

                      {item.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => {
                            api.updateInterventionStatus(
                              item.id,
                              'completed',
                              'Intervention sur site effectuée avec succès et validée par le client.',
                              'paid_on_site'
                            );
                            onDataUpdated();
                          }}
                          className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-colors shadow-2xs"
                        >
                          Clôturer Intervention
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. SAV & GARANTIES VIEW */}
      {/* ========================================================================= */}
      {activeTab === 'warranties' && (
        <div className="space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-4 text-xs text-blue-900 flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block text-sm">Registre des Garanties & Suivi SAV Retour (RMA)</strong>
              <span>
                Vérification immédiate de l'éligibilité sous garantie pour toute pièce remplacée ou appareil reconditionné vendu. Les retours sous garantie sont enregistrés avec leur diagnostic et historique.
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredWarranties.length === 0 ? (
              <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
                Aucune garantie enregistrée.
              </div>
            ) : (
              filteredWarranties.map((w) => {
                const expiry = new Date(w.warrantyExpiryDate);
                const isExpired = expiry.getTime() < Date.now();
                const daysLeft = Math.ceil((expiry.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

                return (
                  <div
                    key={w.id}
                    className="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded">
                        {w.ticketCode}
                      </span>
                      {isExpired ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                          Expirée
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          Garantie Active ({daysLeft}j)
                        </span>
                      )}
                    </div>

                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{w.device}</h4>
                      <p className="text-xs text-slate-600 mt-0.5">Client : <strong>{w.clientName}</strong> ({w.clientPhone})</p>
                      {w.serialOrImei && (
                        <p className="text-[11px] font-mono text-slate-400">S/N - IMEI : {w.serialOrImei}</p>
                      )}
                    </div>

                    <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-100 text-xs space-y-1">
                      <div className="text-slate-700">
                        <strong>Prestation couverte :</strong> {w.repairDescription}
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Réparé le : {w.repairDate}</span>
                        <span>Durée : <strong>{w.warrantyMonths} mois</strong></span>
                      </div>
                      <div className="text-[11px] text-slate-600 font-semibold">
                        Échéance garantie : {w.warrantyExpiryDate}
                      </div>
                    </div>

                    {w.claims.length > 0 && (
                      <div className="space-y-1 pt-1">
                        <span className="text-[10px] font-bold text-slate-500 uppercase block">
                          Historique Retours / Réclamations ({w.claims.length})
                        </span>
                        {w.claims.map((c) => (
                          <div key={c.id} className="text-[11px] bg-amber-50 p-2 rounded-lg text-amber-900">
                            <div><strong>{c.date}</strong> : {c.symptom}</div>
                            <div className="text-amber-800 text-[10px] mt-0.5">Résolution : {c.resolution}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {!isExpired && (
                      <button
                        type="button"
                        onClick={() => setShowNewWarrantyClaimModal(w)}
                        className="w-full py-1.5 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-xs font-bold transition-colors flex items-center justify-center gap-1.5"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-slate-600" />
                        <span>Déclarer un Retour SAV</span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. LIVRE DE POLICE (RACHAT D'APPAREILS D'OCCASION) VIEW */}
      {/* ========================================================================= */}
      {activeTab === 'police_register' && (
        <div className="space-y-4">
          {/* Legal Notice */}
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Scale className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <strong className="block text-sm font-bold text-amber-950">
                  Livre de Police Obligatoire des Objets Mobiliers d'Occasion (Code Pénal Art. 321-7)
                </strong>
                <span>
                  Numérotation continue inaltérable, contrôle d'identité certifié du vendeur particulier et interdiction stricte de paiement en espèces.
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
              <button
                type="button"
                onClick={() => setShowPoliceRegisterPrintModal(true)}
                className="px-3 py-2 bg-white hover:bg-amber-100 border border-amber-300 text-amber-900 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Imprimer Registre</span>
              </button>
              <button
                type="button"
                onClick={() => setShowNewPoliceEntryModal(true)}
                className="px-3 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors shadow-2xs"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Nouveau Rachat</span>
              </button>
            </div>
          </div>

          {/* Police Register Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">N° Ordre</th>
                    <th className="py-3 px-4">Date Rachat</th>
                    <th className="py-3 px-4">Identité Vendeur</th>
                    <th className="py-3 px-4">Pièce d'Identité</th>
                    <th className="py-3 px-4">Description de l'Objet</th>
                    <th className="py-3 px-4">Numéro de Série / IMEI</th>
                    <th className="py-3 px-4 text-right">Prix Achat</th>
                    <th className="py-3 px-4">Règlement Légal</th>
                    <th className="py-3 px-4">Statut / Sortie</th>
                    <th className="py-3 px-4 text-center">Certificat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono text-[11px]">
                  {filteredPolice.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-8 text-center text-slate-400 font-sans">
                        Aucun rachat inscrit au registre.
                      </td>
                    </tr>
                  ) : (
                    filteredPolice.map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-bold text-slate-900">
                          #{String(entry.entryNumber).padStart(4, '0')}
                        </td>
                        <td className="py-3.5 px-4 text-slate-600 font-sans">
                          {new Date(entry.purchaseDate).toLocaleDateString('fr-FR')}
                        </td>
                        <td className="py-3.5 px-4 font-sans">
                          <div className="font-bold text-slate-900">{entry.sellerFullName}</div>
                          <div className="text-[10px] text-slate-500">
                            {entry.sellerAddress}, {entry.sellerCity}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-sans text-slate-600">
                          <span className="font-semibold text-slate-800">{entry.idCardType}</span> N° {entry.idCardNumber}
                        </td>
                        <td className="py-3.5 px-4 font-sans">
                          <div className="font-semibold text-slate-900">
                            {entry.brand} {entry.model}
                          </div>
                          <div className="text-[10px] text-slate-500 capitalize">
                            État : {entry.condition.replace(/_/g, ' ')}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-slate-700 font-mono select-all">
                          {entry.serialOrImei}
                        </td>
                        <td className="py-3.5 px-4 text-right font-bold text-slate-900 font-mono">
                          {entry.purchasePrice.toFixed(2)} €
                        </td>
                        <td className="py-3.5 px-4 font-sans">
                          <span className="capitalize font-semibold text-slate-800">{entry.paymentMethod}</span>
                          <div className="text-[10px] text-slate-400 font-mono">{entry.paymentReference}</div>
                        </td>
                        <td className="py-3.5 px-4 font-sans">
                          {entry.status === 'in_stock' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                              En Stock
                            </span>
                          ) : (
                            <div>
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                Vendu ({entry.salePrice} €)
                              </span>
                              {entry.saleDate && (
                                <div className="text-[10px] text-slate-400">le {entry.saleDate}</div>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-center font-sans">
                          <button
                            type="button"
                            onClick={() => setSelectedPoliceCessionForPrint(entry)}
                            className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition-colors"
                            title="Imprimer Certificat de Cession & Rachat"
                          >
                            <Printer className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : NOUVELLE FACTURE DIRECTE */}
      {/* ========================================================================= */}
      {showNewInvoiceModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Créer une Facture Normale</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Facturation conforme Factur-X EN 16931 / impots.gouv.fr
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewInvoiceModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateInvoice} className="space-y-5 mt-4 text-xs">
              {/* Source Switcher: Direct vs From SAV Ticket */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceSourceMode('direct');
                    setSelectedTicketIdForInvoice('');
                  }}
                  className={`py-2 px-3 rounded-lg font-semibold transition-all ${
                    invoiceSourceMode === 'direct'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Facture Client / Vente
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInvoiceSourceMode('ticket');
                    const first = uninvoicedTickets[0];
                    if (first) {
                      setSelectedTicketIdForInvoice(first.id);
                      setInvoiceForm((prev) => ({
                        ...prev,
                        operationCategory: first.allocatedParts.length > 0 ? 'mixed' : 'services',
                      }));
                    }
                  }}
                  className={`py-2 px-3 rounded-lg font-semibold transition-all ${
                    invoiceSourceMode === 'ticket'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Depuis Dossier SAV ({uninvoicedTickets.length})
                </button>
              </div>

              {invoiceSourceMode === 'ticket' ? (
                <div className="space-y-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Dossier SAV à facturer *</label>
                    {uninvoicedTickets.length === 0 ? (
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl text-slate-500 italic">
                        Tous les dossiers SAV ont déjà été facturés. Utilisez "Facture Client / Vente".
                      </div>
                    ) : (
                      <select
                        required
                        value={selectedTicketIdForInvoice}
                        onChange={(e) => {
                          const tid = e.target.value;
                          setSelectedTicketIdForInvoice(tid);
                          const t = uninvoicedTickets.find((x) => x.id === tid);
                          if (t) {
                            setInvoiceForm((prev) => ({
                              ...prev,
                              operationCategory: t.allocatedParts.length > 0 ? 'mixed' : 'services',
                            }));
                          }
                        }}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="">-- Sélectionner un dossier SAV --</option>
                        {uninvoicedTickets.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.code} — {t.client.firstName} {t.client.lastName} ({t.device.brand} {t.device.model}) · {t.totalTTC.toFixed(2)} € TTC
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  {selectedTicketIdForInvoice && (() => {
                    const selT = uninvoicedTickets.find((x) => x.id === selectedTicketIdForInvoice);
                    if (!selT) return null;
                    return (
                      <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 font-mono">
                        <div className="font-sans font-bold text-slate-900">
                          {selT.client.civility} {selT.client.firstName} {selT.client.lastName}
                          {selT.client.company ? ` (${selT.client.company})` : ''}
                        </div>
                        <div className="font-sans text-slate-600">
                          Matériel : {selT.device.brand} {selT.device.model} · {selT.allocatedParts.length} pièce(s), {selT.laborItems.length} main(s) d'œuvre
                        </div>
                        <div className="flex justify-between pt-1.5 border-t border-slate-200 text-slate-800 font-bold">
                          <span>Total HT : {selT.totalHT.toFixed(2)} € · TVA : {selT.totalTVA.toFixed(2)} €</span>
                          <span>Total TTC : {selT.totalTTC.toFixed(2)} €</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              ) : (
                <>
                  {/* 1. Client & Livraison */}
                  <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                    <ClientSearchAndQuickCreate
                      ref={invoiceClientPickerRef}
                      selectedClient={invoiceSelectedClient}
                      onSelectClient={handleSelectInvoiceClient}
                      clients={savClients}
                      label="1. Client (recherche / création rapide) *"
                      submitMode="inline"
                      showLoyaltyBadge={false}
                      searchPlaceholder="Rechercher un client par nom, téléphone, entreprise, SIRET..."
                    />

                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Adresse de livraison (si différente)</label>
                      <input
                        type="text"
                        value={invoiceForm.deliveryAddress}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, deliveryAddress: e.target.value })}
                        placeholder="Identique à l'adresse de facturation si vide"
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                      />
                    </div>
                  </div>

                  {/* 2. Délai de paiement */}
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Délai rapide</label>
                    <select
                      value={invoiceForm.paymentDelayDays}
                      onChange={(e) => {
                        const days = parseInt(e.target.value, 10);
                        if (Number.isNaN(days)) return;
                        setInvoiceForm((prev) => ({ ...prev, paymentDelayDays: days }));
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="0">À réception</option>
                      <option value="15">15 jours</option>
                      <option value="30">30 jours (Standard)</option>
                      <option value="45">45 jours</option>
                      <option value="60">60 jours</option>
                    </select>
                  </div>

                  {/* 3. Lignes de Prestations / Produits */}
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="font-semibold text-slate-700">
                        2. Prestations / Articles facturés *
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        {(catalogServices.length > 0 || inventoryItems.length > 0) && (
                          <select
                            value=""
                            onChange={(e) => {
                              const val = e.target.value;
                              if (!val) return;
                              const [kind, itemId] = val.split('::');
                              let picked: { description: string; unitPriceHT: number; tvaRate: number } | null = null;
                              if (kind === 'srv') {
                                const srv = catalogServices.find((s) => s.id === itemId);
                                if (srv) {
                                  picked = {
                                    description: `${srv.name}${srv.brand && !srv.isUniversal ? ` (${srv.brand} ${srv.model})` : ''}`,
                                    unitPriceHT: Number(srv.priceHT.toFixed(2)),
                                    tvaRate: 20,
                                  };
                                }
                              } else if (kind === 'inv') {
                                const inv = inventoryItems.find((i) => i.id === itemId);
                                if (inv) {
                                  picked = {
                                    description: `${inv.name}${inv.sku ? ` (${inv.sku})` : ''}`,
                                    unitPriceHT: Number(inv.sellPriceHT.toFixed(2)),
                                    tvaRate: inv.tvaRate ?? 20,
                                  };
                                }
                              }
                              if (!picked) return;
                              setInvoiceForm((prev) => {
                                const hasSingleEmpty =
                                  prev.items.length === 1 && !prev.items[0].description.trim();
                                if (hasSingleEmpty) {
                                  return {
                                    ...prev,
                                    items: [
                                      {
                                        ...prev.items[0],
                                        description: picked!.description,
                                        unitPriceHT: picked!.unitPriceHT,
                                        tvaRate: picked!.tvaRate,
                                      },
                                    ],
                                  };
                                }
                                return {
                                  ...prev,
                                  items: [
                                    ...prev.items,
                                    {
                                      id: `line_${Date.now()}_${prev.items.length}`,
                                      description: picked!.description,
                                      quantity: 1,
                                      unitPriceHT: picked!.unitPriceHT,
                                      tvaRate: picked!.tvaRate,
                                    },
                                  ],
                                };
                              });
                            }}
                            className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium max-w-[230px]"
                          >
                            <option value="">+ Importer Catalogue / Stock...</option>
                            {catalogServices.length > 0 && (
                              <optgroup label="Prestations Catalogue">
                                {catalogServices.slice(0, 30).map((srv) => (
                                  <option key={`srv_${srv.id}`} value={`srv::${srv.id}`}>
                                    {srv.name} ({srv.priceTTC.toFixed(2)} € TTC)
                                  </option>
                                ))}
                              </optgroup>
                            )}
                            {inventoryItems.length > 0 && (
                              <optgroup label="Produits & Pièces Stock">
                                {inventoryItems.slice(0, 30).map((inv) => (
                                  <option key={`inv_${inv.id}`} value={`inv::${inv.id}`}>
                                    {inv.name} ({inv.sellPriceTTC.toFixed(2)} € TTC)
                                  </option>
                                ))}
                              </optgroup>
                            )}
                          </select>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setInvoiceForm((prev) => ({
                              ...prev,
                              items: [
                                ...prev.items,
                                {
                                  id: `line_${Date.now()}_${prev.items.length}`,
                                  description: '',
                                  quantity: 1,
                                  unitPriceHT: 0,
                                  tvaRate: 20,
                                },
                              ],
                            }))
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold border border-blue-200 transition-colors"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Ajouter une prestation</span>
                        </button>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {invoiceForm.items.map((line, idx) => {
                        const lineHT = (Number(line.quantity) || 0) * (Number(line.unitPriceHT) || 0);
                        const lineTTC = lineHT * (1 + (Number(line.tvaRate) || 0) / 100);
                        return (
                          <div
                            key={line.id}
                            className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                required
                                value={line.description}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setInvoiceForm((prev) => ({
                                    ...prev,
                                    items: prev.items.map((it, i) =>
                                      i === idx ? { ...it, description: val } : it
                                    ),
                                  }));
                                }}
                                placeholder={`Prestation / Article ${idx + 1} (Ex : Remplacement écran iPhone + Main d'œuvre)`}
                                className="flex-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
                              />
                              {invoiceForm.items.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setInvoiceForm((prev) => ({
                                      ...prev,
                                      items: prev.items.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  title="Supprimer cette ligne"
                                  className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                              <div>
                                <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                                  Qté
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  required
                                  value={line.quantity}
                                  onChange={(e) => {
                                    const qty = Math.max(1, parseInt(e.target.value, 10) || 1);
                                    setInvoiceForm((prev) => ({
                                      ...prev,
                                      items: prev.items.map((it, i) =>
                                        i === idx ? { ...it, quantity: qty } : it
                                      ),
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                                />
                              </div>

                              <div>
                                <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                                  P.U HT (€) *
                                </label>
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  required
                                  value={line.unitPriceHT}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value) || 0;
                                    setInvoiceForm((prev) => ({
                                      ...prev,
                                      items: prev.items.map((it, i) =>
                                        i === idx ? { ...it, unitPriceHT: val } : it
                                      ),
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                                />
                              </div>

                              <div>
                                <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                                  TVA (%)
                                </label>
                                <select
                                  value={line.tvaRate}
                                  onChange={(e) => {
                                    const val = parseFloat(e.target.value);
                                    setInvoiceForm((prev) => ({
                                      ...prev,
                                      items: prev.items.map((it, i) =>
                                        i === idx ? { ...it, tvaRate: Number.isNaN(val) ? 20 : val } : it
                                      ),
                                    }));
                                  }}
                                  className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                                >
                                  <option value="20">20%</option>
                                  <option value="10">10%</option>
                                  <option value="5.5">5.5%</option>
                                  <option value="2.1">2.1%</option>
                                  <option value="0">0% (Exonéré / 293B)</option>
                                </select>
                              </div>

                              <div className="text-right pb-1.5 font-mono">
                                <span className="text-[10px] text-slate-500 block">Total HT</span>
                                <span className="font-semibold text-slate-700">{lineHT.toFixed(2)} €</span>
                              </div>

                              <div className="text-right pb-1.5 font-mono">
                                <span className="text-[10px] text-slate-500 block">Total TTC</span>
                                <span className="font-bold text-slate-900">{lineTTC.toFixed(2)} €</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {(() => {
                      const sumHT = invoiceForm.items.reduce(
                        (s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPriceHT) || 0),
                        0
                      );
                      const sumTTC = invoiceForm.items.reduce(
                        (s, l) =>
                          s +
                          (Number(l.quantity) || 0) *
                            (Number(l.unitPriceHT) || 0) *
                            (1 + (Number(l.tvaRate) || 0) / 100),
                        0
                      );
                      const sumTVA = Math.max(0, sumTTC - sumHT);
                      const deposit = Math.max(0, Math.min(sumTTC, Number(invoiceForm.depositPaid) || 0));
                      const netDue = Math.max(0, sumTTC - deposit);

                      return (
                        <div className="p-3 rounded-xl bg-slate-900 text-white font-mono text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                            <span className="font-sans">
                              {invoiceForm.items.length} ligne(s) · Total HT :{' '}
                              <strong className="text-white font-mono">{sumHT.toFixed(2)} €</strong> · TVA :{' '}
                              <strong className="text-white font-mono">{sumTVA.toFixed(2)} €</strong>
                            </span>
                            <span className="font-bold text-amber-300 text-sm">
                              Total TTC : {sumTTC.toFixed(2)} €
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-700/80">
                            <label className="flex items-center gap-2 font-sans text-slate-300">
                              <span>Acompte déjà perçu (€ TTC) :</span>
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                max={Number(sumTTC.toFixed(2))}
                                value={invoiceForm.depositPaid}
                                onChange={(e) =>
                                  setInvoiceForm({
                                    ...invoiceForm,
                                    depositPaid: parseFloat(e.target.value) || 0,
                                  })
                                }
                                className="w-24 px-2 py-1 rounded bg-slate-800 border border-slate-600 text-white font-mono text-right"
                              />
                            </label>
                            <span className="font-bold text-emerald-300">
                              Net à payer : {netDue.toFixed(2)} € TTC
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </>
              )}

              {/* 4. Mentions fiscales & Règlement */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                    Mentions Obligatoires (impots.gouv.fr) & Règlement
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">Factur-X EN 16931</span>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Catégorie d'opération *</label>
                  <select
                    value={invoiceForm.operationCategory}
                    onChange={(e) =>
                      setInvoiceForm({ ...invoiceForm, operationCategory: e.target.value as OperationCategory })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="services">Prestation de services</option>
                    <option value="goods">Livraison de biens</option>
                    <option value="mixed">Mixte (Biens & Services)</option>
                  </select>
                </div>

                {invoiceSourceMode === 'ticket' && (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Adresse de livraison (si différente)</label>
                    <input
                      type="text"
                      value={invoiceForm.deliveryAddress}
                      onChange={(e) => setInvoiceForm({ ...invoiceForm, deliveryAddress: e.target.value })}
                      placeholder="Identique à l'adresse de facturation si vide"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    />
                  </div>
                )}

                <label className="flex items-center gap-2 p-2.5 bg-white rounded-xl border border-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={invoiceForm.vatOnDebits}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, vatOnDebits: e.target.checked })}
                    className="rounded border-slate-300 text-blue-600"
                  />
                  <span className="font-medium text-slate-700">
                    Option pour le paiement de la TVA d'après les débits
                  </span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Mode de Règlement</label>
                    <select
                      value={invoiceForm.paymentMethod}
                      onChange={(e) => setInvoiceForm({ ...invoiceForm, paymentMethod: e.target.value as any })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="card">Carte Bancaire</option>
                      <option value="cash">Espèces</option>
                      <option value="transfer">Virement Bancaire (SEPA)</option>
                      <option value="cheque">Chèque</option>
                    </select>
                  </div>
                  {invoiceSourceMode === 'direct' && (
                    <div>
                      <label className="font-semibold text-slate-700 block mb-1">Statut Paiement</label>
                      <select
                        value={invoiceForm.paymentStatus}
                        onChange={(e) => setInvoiceForm({ ...invoiceForm, paymentStatus: e.target.value as any })}
                        className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                      >
                        <option value="paid">Payée immédiatement (Acquittée)</option>
                        <option value="pending">En attente de paiement</option>
                      </select>
                    </div>
                  )}
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Notes, N° de bon de commande ou conditions particulières (imprimées sur la facture)
                  </label>
                  <textarea
                    rows={2}
                    value={invoiceForm.notes}
                    onChange={(e) => setInvoiceForm({ ...invoiceForm, notes: e.target.value })}
                    placeholder="Ex : Garantie 6 mois pièces et main-d'œuvre, N° Bon de commande..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white resize-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewInvoiceModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  disabled={invoiceSourceMode === 'ticket' && !selectedTicketIdForInvoice}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold shadow-xs"
                >
                  Générer la Facture
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : TRANSFORMER FACTURE EN AVOIR OU REMBOURSEMENT (NF525) */}
      {/* ========================================================================= */}
      {invoiceForCreditOrRefund && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-base">
                  Transformer en Avoir ou Remboursement
                </h3>
                <p className="text-xs text-slate-500 font-mono mt-0.5">
                  Facture {invoiceForCreditOrRefund.invoiceNumber} · {invoiceForCreditOrRefund.clientName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInvoiceForCreditOrRefund(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                <strong>Inaltérabilité NF525 :</strong> une facture émise ne peut pas être effacée. Émettez un avoir client ou enregistrez un remboursement pour la compenser comptablement.
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setCreditRefundError(null);
                try {
                  api.convertInvoiceToCreditOrRefund(invoiceForCreditOrRefund.id, {
                    mode: creditRefundForm.mode,
                    amountTTC: Number(creditRefundForm.amountTTC),
                    reason: creditRefundForm.reason,
                    refundMethod: creditRefundForm.refundMethod,
                  });
                  setInvoiceForCreditOrRefund(null);
                  onDataUpdated();
                } catch (err: any) {
                  setCreditRefundError(err?.message || 'Erreur lors de la transformation de la facture.');
                }
              }}
              className="space-y-4 mt-4 text-xs"
            >
              <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setCreditRefundForm((prev) => ({ ...prev, mode: 'avoir' }))}
                  className={`py-2 px-3 rounded-lg font-semibold transition-all ${
                    creditRefundForm.mode === 'avoir'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Avoir Client (Crédit atelier)
                </button>
                <button
                  type="button"
                  onClick={() => setCreditRefundForm((prev) => ({ ...prev, mode: 'refund' }))}
                  className={`py-2 px-3 rounded-lg font-semibold transition-all ${
                    creditRefundForm.mode === 'refund'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Remboursement Client
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Montant TTC (€) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={Number(
                      Math.max(
                        0.01,
                        invoiceForCreditOrRefund.totalTTC - (invoiceForCreditOrRefund.refundAmountTTC || 0)
                      ).toFixed(2)
                    )}
                    required
                    value={creditRefundForm.amountTTC}
                    onChange={(e) =>
                      setCreditRefundForm((prev) => ({
                        ...prev,
                        amountTTC: parseFloat(e.target.value) || 0,
                      }))
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                  />
                  <span className="text-[10px] text-slate-400 mt-0.5 block">
                    Solde facturé :{' '}
                    {(invoiceForCreditOrRefund.totalTTC - (invoiceForCreditOrRefund.refundAmountTTC || 0)).toFixed(2)} €
                  </span>
                </div>

                {creditRefundForm.mode === 'refund' ? (
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">
                      Mode de Remboursement
                    </label>
                    <select
                      value={creditRefundForm.refundMethod}
                      onChange={(e) =>
                        setCreditRefundForm((prev) => ({
                          ...prev,
                          refundMethod: e.target.value as 'card' | 'cash' | 'transfer' | 'cheque',
                        }))
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="card">Carte Bancaire (Recrédit)</option>
                      <option value="cash">Espèces (Caisse)</option>
                      <option value="transfer">Virement SEPA</option>
                      <option value="cheque">Chèque</option>
                    </select>
                  </div>
                ) : (
                  <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center text-[11px] text-emerald-900">
                    Un numéro d'avoir séquentiel AV-... sera généré et crédité au client.
                  </div>
                )}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">
                  Motif légal de régularisation *
                </label>
                <input
                  type="text"
                  required
                  value={creditRefundForm.reason}
                  onChange={(e) => setCreditRefundForm((prev) => ({ ...prev, reason: e.target.value }))}
                  placeholder="Ex : Annulation réparation, retour matériel, erreur de saisie..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              {creditRefundError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-medium">
                  {creditRefundError}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInvoiceForCreditOrRefund(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow-xs flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>
                    {creditRefundForm.mode === 'refund'
                      ? 'Valider le Remboursement'
                      : "Émettre l'Avoir (AV-...)"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : NOUVEAU DEVIS */}
      {/* ========================================================================= */}
      {showNewDevisModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 my-8 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div>
                <h3 className="font-bold text-slate-900 text-base">Créer un Devis Réparation</h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Proposition commerciale détaillée avec suivi de validité et signature client
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNewDevisModal(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateDevis} className="space-y-5 mt-4 text-xs">
              {/* 1. Client */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60">
                <ClientSearchAndQuickCreate
                  ref={devisClientPickerRef}
                  selectedClient={devisSelectedClient}
                  onSelectClient={handleSelectDevisClient}
                  clients={savClients}
                  label="1. Client (recherche / création rapide) *"
                  submitMode="inline"
                  showLoyaltyBadge={false}
                  searchPlaceholder="Rechercher un client par nom, téléphone, email, entreprise..."
                />
              </div>

              {/* 2. Appareil */}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Appareil Confié / Matériel concerné</label>
                <input
                  type="text"
                  value={devisForm.deviceDescription}
                  onChange={(e) => setDevisForm({ ...devisForm, deviceDescription: e.target.value })}
                  placeholder="Ex : Sony PlayStation 5, iPhone 14 Pro, MacBook Air..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                />
              </div>

              {/* 3. Lignes de Prestations / Pièces */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="font-semibold text-slate-700">
                    2. Prestations & Pièces Prévues *
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {(catalogServices.length > 0 || inventoryItems.length > 0) && (
                      <select
                        value=""
                        onChange={(e) => {
                          const val = e.target.value;
                          if (!val) return;
                          const [kind, itemId] = val.split('::');
                          let picked: { description: string; unitPriceHT: number; tvaRate: number } | null = null;
                          if (kind === 'srv') {
                            const srv = catalogServices.find((s) => s.id === itemId);
                            if (srv) {
                              picked = {
                                description: `${srv.name}${srv.brand && !srv.isUniversal ? ` (${srv.brand} ${srv.model})` : ''}`,
                                unitPriceHT: Number(srv.priceHT.toFixed(2)),
                                tvaRate: 20,
                              };
                            }
                          } else if (kind === 'inv') {
                            const inv = inventoryItems.find((i) => i.id === itemId);
                            if (inv) {
                              picked = {
                                description: `${inv.name}${inv.sku ? ` (${inv.sku})` : ''}`,
                                unitPriceHT: Number(inv.sellPriceHT.toFixed(2)),
                                tvaRate: inv.tvaRate ?? 20,
                              };
                            }
                          }
                          if (!picked) return;
                          setDevisForm((prev) => {
                            const hasSingleEmpty =
                              prev.items.length === 1 && !prev.items[0].description.trim();
                            if (hasSingleEmpty) {
                              return {
                                ...prev,
                                items: [
                                  {
                                    ...prev.items[0],
                                    description: picked!.description,
                                    unitPriceHT: picked!.unitPriceHT,
                                    tvaRate: picked!.tvaRate,
                                  },
                                ],
                              };
                            }
                            return {
                              ...prev,
                              items: [
                                ...prev.items,
                                {
                                  id: `dline_${Date.now()}_${prev.items.length}`,
                                  description: picked!.description,
                                  quantity: 1,
                                  unitPriceHT: picked!.unitPriceHT,
                                  tvaRate: picked!.tvaRate,
                                },
                              ],
                            };
                          });
                        }}
                        className="px-2.5 py-1 rounded-lg border border-slate-200 bg-white text-slate-700 font-medium max-w-[230px]"
                      >
                        <option value="">+ Importer Catalogue / Stock...</option>
                        {catalogServices.length > 0 && (
                          <optgroup label="Prestations Catalogue">
                            {catalogServices.slice(0, 30).map((srv) => (
                              <option key={`dsrv_${srv.id}`} value={`srv::${srv.id}`}>
                                {srv.name} ({srv.priceTTC.toFixed(2)} € TTC)
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {inventoryItems.length > 0 && (
                          <optgroup label="Produits & Pièces Stock">
                            {inventoryItems.slice(0, 30).map((inv) => (
                              <option key={`dinv_${inv.id}`} value={`inv::${inv.id}`}>
                                {inv.name} ({inv.sellPriceTTC.toFixed(2)} € TTC)
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setDevisForm((prev) => ({
                          ...prev,
                          items: [
                            ...prev.items,
                            {
                              id: `dline_${Date.now()}_${prev.items.length}`,
                              description: '',
                              quantity: 1,
                              unitPriceHT: 0,
                              tvaRate: 20,
                            },
                          ],
                        }))
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold border border-blue-200 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Ajouter une ligne</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {devisForm.items.map((line, idx) => {
                    const lineHT = (Number(line.quantity) || 0) * (Number(line.unitPriceHT) || 0);
                    const lineTTC = lineHT * (1 + (Number(line.tvaRate) || 0) / 100);
                    return (
                      <div
                        key={line.id}
                        className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            required
                            value={line.description}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDevisForm((prev) => ({
                                ...prev,
                                items: prev.items.map((it, i) =>
                                  i === idx ? { ...it, description: val } : it
                                ),
                              }));
                            }}
                            placeholder={`Prestation / Pièce ${idx + 1} (Ex : Remplacement port HDMI + Désoxydation)`}
                            className="flex-1 px-3 py-2 border border-slate-200 rounded-xl bg-white"
                          />
                          {devisForm.items.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setDevisForm((prev) => ({
                                  ...prev,
                                  items: prev.items.filter((_, i) => i !== idx),
                                }))
                              }
                              title="Supprimer cette ligne"
                              className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
                          <div>
                            <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                              Qté
                            </label>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              required
                              value={line.quantity}
                              onChange={(e) => {
                                const qty = Math.max(1, parseInt(e.target.value, 10) || 1);
                                setDevisForm((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it, i) =>
                                    i === idx ? { ...it, quantity: qty } : it
                                  ),
                                }));
                              }}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                            />
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                              P.U HT (€) *
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              required
                              value={line.unitPriceHT}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                setDevisForm((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it, i) =>
                                    i === idx ? { ...it, unitPriceHT: val } : it
                                  ),
                                }));
                              }}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white font-mono"
                            />
                          </div>

                          <div>
                            <label className="text-[11px] font-medium text-slate-600 block mb-0.5">
                              TVA (%)
                            </label>
                            <select
                              value={line.tvaRate}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value);
                                setDevisForm((prev) => ({
                                  ...prev,
                                  items: prev.items.map((it, i) =>
                                    i === idx ? { ...it, tvaRate: Number.isNaN(val) ? 20 : val } : it
                                  ),
                                }));
                              }}
                              className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                            >
                              <option value="20">20%</option>
                              <option value="10">10%</option>
                              <option value="5.5">5.5%</option>
                              <option value="2.1">2.1%</option>
                              <option value="0">0% (Exonéré)</option>
                            </select>
                          </div>

                          <div className="text-right pb-1.5 font-mono">
                            <span className="text-[10px] text-slate-500 block">Total HT</span>
                            <span className="font-semibold text-slate-700">{lineHT.toFixed(2)} €</span>
                          </div>

                          <div className="text-right pb-1.5 font-mono">
                            <span className="text-[10px] text-slate-500 block">Total TTC</span>
                            <span className="font-bold text-slate-900">{lineTTC.toFixed(2)} €</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {(() => {
                  const sumHT = devisForm.items.reduce(
                    (s, l) => s + (Number(l.quantity) || 0) * (Number(l.unitPriceHT) || 0),
                    0
                  );
                  const sumTTC = devisForm.items.reduce(
                    (s, l) =>
                      s +
                      (Number(l.quantity) || 0) *
                        (Number(l.unitPriceHT) || 0) *
                        (1 + (Number(l.tvaRate) || 0) / 100),
                    0
                  );
                  const sumTVA = Math.max(0, sumTTC - sumHT);
                  return (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-slate-900 text-white font-mono text-xs">
                      <span className="font-sans text-slate-300">
                        {devisForm.items.length} ligne(s) · Total HT :{' '}
                        <strong className="text-white font-mono">{sumHT.toFixed(2)} €</strong> · TVA :{' '}
                        <strong className="text-white font-mono">{sumTVA.toFixed(2)} €</strong>
                      </span>
                      <span className="font-bold text-amber-300 text-sm">
                        Total Estimé TTC : {sumTTC.toFixed(2)} €
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* 4. Validité rapide, Statut & Observations */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Durée de validité</label>
                    <select
                      value={devisForm.validDays}
                      onChange={(e) => {
                        const days = parseInt(e.target.value, 10) || 30;
                        setDevisForm({ ...devisForm, validDays: days });
                      }}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="15">15 jours</option>
                      <option value="30">30 jours (Standard)</option>
                      <option value="60">60 jours</option>
                      <option value="90">90 jours</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Statut du Devis</label>
                    <select
                      value={devisForm.status}
                      onChange={(e) =>
                        setDevisForm({ ...devisForm, status: e.target.value as StandaloneDevis['status'] })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="pending_signature">En attente de signature client</option>
                      <option value="draft">Brouillon</option>
                      <option value="approved">Validé / Accord client reçu</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Notes, délai estimé ou conditions particulières (imprimées sur le devis)
                  </label>
                  <textarea
                    rows={2}
                    value={devisForm.notes}
                    onChange={(e) => setDevisForm({ ...devisForm, notes: e.target.value })}
                    placeholder="Ex : Délai d'approvisionnement pièce 48h, acompte de 30% à la commande, garantie 6 mois..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white resize-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewDevisModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-xs"
                >
                  Émettre le Devis
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : NOUVEL AVOIR SUR PRESTATION PAYÉE */}
      {/* ========================================================================= */}
      {showNewCreditNoteModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                  <CreditCard className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">Émettre un Avoir Client</h3>
                  <p className="text-[11px] text-slate-500">Rattaché obligatoirement à une prestation ou facture réglée</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowNewCreditNoteModal(false);
                  setCreditNoteFormError(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Compliance callout */}
            <div className="mt-4 p-3 bg-blue-50/70 border border-blue-200/80 rounded-xl text-[11px] text-blue-900 flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <span>
                <strong>Conformité comptable :</strong> Un avoir ne peut être émis que si le client a préalablement réglé une prestation (facture acquittée ou acompte ticket validé).
              </span>
            </div>

            {creditNoteFormError && (
              <div className="mt-3 p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{creditNoteFormError}</span>
              </div>
            )}

            {eligiblePaidPrestations.length === 0 ? (
              <div className="mt-4 p-5 bg-amber-50 border border-amber-200/90 rounded-2xl text-center space-y-3">
                <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <AlertTriangle className="w-5 h-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-amber-900">Aucune prestation payée éligible</h4>
                  <p className="text-[11px] text-amber-800 mt-1 leading-relaxed">
                    Aucun client n'a de prestation ou facture réglée avec solde remboursable disponible. Pour émettre un avoir, enregistrez d'abord le paiement d'une prestation ou d'une facture.
                  </p>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setShowNewCreditNoteModal(false)}
                    className="px-4 py-2 bg-white border border-amber-300 text-amber-900 text-xs font-semibold rounded-xl hover:bg-amber-100/50 shadow-2xs"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleCreateCreditNote} className="space-y-4 mt-4 text-xs">
                {/* Select paid prestation */}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">
                    Prestation ou Facture Payée Concernée *
                  </label>
                  <select
                    required
                    value={selectedPaidPrestationId}
                    onChange={(e) => handleSelectPaidPrestation(e.target.value)}
                    className="w-full px-3 py-2.5 border border-slate-200 rounded-xl text-xs font-medium focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 bg-white"
                  >
                    <option value="">-- Choisir la prestation payée ({eligiblePaidPrestations.length} disponibles) --</option>
                    {eligiblePaidPrestations.map((p) => (
                      <option key={p.id} value={p.id}>
                        [{p.reference}] {p.clientName} — {p.description.slice(0, 45)} (Payé: {p.paidAmountTTC.toFixed(2)} € | Dispo: {p.availableAmountTTC.toFixed(2)} €)
                      </option>
                    ))}
                  </select>
                </div>

                {/* Prestation info recap if selected */}
                {selectedPaidPrestationId && (() => {
                  const selected = eligiblePaidPrestations.find((p) => p.id === selectedPaidPrestationId);
                  if (!selected) return null;
                  return (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-1.5 text-[11px]">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Client bénéficiaire :</span>
                        <span className="font-bold text-slate-900">{selected.clientName}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Prestation réglée :</span>
                        <span className="font-mono font-semibold text-slate-800">{selected.reference}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500">Détail prestation :</span>
                        <span className="text-slate-700 italic truncate max-w-[240px]">{selected.description}</span>
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-slate-200">
                        <span className="text-slate-500">Montant payé d'origine :</span>
                        <span className="font-mono text-slate-700">{selected.paidAmountTTC.toFixed(2)} € TTC</span>
                      </div>
                      <div className="flex items-center justify-between font-bold text-emerald-700">
                        <span>Plafond disponible pour avoir :</span>
                        <span className="font-mono">{selected.availableAmountTTC.toFixed(2)} € TTC</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Amount input */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-700">Montant de l'Avoir TTC (€) *</label>
                    {selectedPaidPrestationId && (() => {
                      const sel = eligiblePaidPrestations.find((p) => p.id === selectedPaidPrestationId);
                      return sel ? (
                        <span className="text-[10px] text-slate-400 font-mono">
                          Max : {sel.availableAmountTTC.toFixed(2)} € TTC
                        </span>
                      ) : null;
                    })()}
                  </div>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={
                      selectedPaidPrestationId
                        ? eligiblePaidPrestations.find((p) => p.id === selectedPaidPrestationId)?.availableAmountTTC || 99999
                        : undefined
                    }
                    required
                    disabled={!selectedPaidPrestationId}
                    value={creditNoteForm.amountTTC || ''}
                    onChange={(e) => setCreditNoteForm({ ...creditNoteForm, amountTTC: parseFloat(e.target.value) || 0 })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-base font-bold disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                {/* Reason */}
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Motif de l'Avoir *</label>
                  <input
                    type="text"
                    required
                    disabled={!selectedPaidPrestationId}
                    value={creditNoteForm.reason}
                    onChange={(e) => setCreditNoteForm({ ...creditNoteForm, reason: e.target.value })}
                    placeholder="Ex : Remboursement / Geste commercial sur réparation écran"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>

                <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewCreditNoteModal(false);
                      setCreditNoteFormError(null);
                    }}
                    className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={!selectedPaidPrestationId || creditNoteForm.amountTTC <= 0}
                    className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-bold shadow-xs cursor-pointer"
                  >
                    Générer l'Avoir
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : NOUVEAU BON D'ACHAT */}
      {/* ========================================================================= */}
      {showNewVoucherModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Créer un Bon d'Achat / Cadeau</h3>
              <button
                type="button"
                onClick={() => setShowNewVoucherModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateVoucher} className="space-y-4 mt-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Code Bon</label>
                  <input
                    type="text"
                    required
                    value={voucherForm.code}
                    onChange={(e) => setVoucherForm({ ...voucherForm, code: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Montant (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={voucherForm.amount}
                    onChange={(e) => setVoucherForm({ ...voucherForm, amount: parseFloat(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Bénéficiaire (Optionnel)</label>
                <input
                  type="text"
                  value={voucherForm.clientName}
                  onChange={(e) => setVoucherForm({ ...voucherForm, clientName: e.target.value })}
                  placeholder="Ex : Nom du client (ou vide pour au porteur)"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Motif / Contexte</label>
                <input
                  type="text"
                  value={voucherForm.reason}
                  onChange={(e) => setVoucherForm({ ...voucherForm, reason: e.target.value })}
                  placeholder="Ex : Récompense fidélité / Carte cadeau"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Note (Optionnel)</label>
                <textarea
                  rows={2}
                  value={voucherForm.notes}
                  onChange={(e) => setVoucherForm({ ...voucherForm, notes: e.target.value })}
                  placeholder="Remarques internes ou conditions particulières..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Durée de Validité</label>
                <select
                  value={voucherForm.validDays}
                  onChange={(e) => setVoucherForm({ ...voucherForm, validDays: parseInt(e.target.value) || 60 })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                >
                  <option value="30">30 jours (1 mois)</option>
                  <option value="60">60 jours (2 mois)</option>
                  <option value="90">90 jours (3 mois)</option>
                  <option value="180">180 jours (6 mois)</option>
                  <option value="365">365 jours (1 an)</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewVoucherModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-xs"
                >
                  Créer le Bon
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : NOUVEAU RENDEZ-VOUS AGENDA */}
      {/* ========================================================================= */}
      {showNewAgendaModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Planifier un Rendez-vous</h3>
              <button
                type="button"
                onClick={() => {
                  setShowNewAgendaModal(false);
                  agendaClientPickerRef.current?.reset();
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAgendaEvent} className="space-y-4 mt-4 text-xs">
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Intitulé du Rendez-vous *</label>
                <input
                  type="text"
                  required
                  value={agendaForm.title}
                  onChange={(e) => setAgendaForm({ ...agendaForm, title: e.target.value })}
                  placeholder="Ex : Dépôt PC Portable Gamer - Nettoyage"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Type de RDV</label>
                  <select
                    value={agendaForm.type}
                    onChange={(e) => setAgendaForm({ ...agendaForm, type: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  >
                    <option value="depot">Dépôt Appareil</option>
                    <option value="retrait">Retrait Appareil Réparé</option>
                    <option value="diagnostic">Diagnostic Comptoir</option>
                    <option value="reparation">Créneau Réparation</option>
                    <option value="intervention">Intervention Extérieure</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Collaborateur Assigné</label>
                  <select
                    value={agendaForm.technicianName}
                    onChange={(e) => setAgendaForm({ ...agendaForm, technicianName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  >
                    {(api.getUsers().length > 0 ? api.getUsers() : [currentUser]).map((u) => (
                      <option key={u.id || u.email} value={u.name}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={agendaForm.date}
                    onChange={(e) => setAgendaForm({ ...agendaForm, date: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Heure Début</label>
                  <input
                    type="time"
                    required
                    value={agendaForm.timeStart}
                    onChange={(e) => setAgendaForm({ ...agendaForm, timeStart: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Durée (min)</label>
                  <select
                    value={agendaForm.durationMinutes}
                    onChange={(e) => setAgendaForm({ ...agendaForm, durationMinutes: parseInt(e.target.value) || 30 })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  >
                    <option value="15">15 min</option>
                    <option value="30">30 min</option>
                    <option value="45">45 min</option>
                    <option value="60">1h00</option>
                    <option value="120">2h00</option>
                  </select>
                </div>
              </div>

              {/* Client : Recherche ou Ajout Rapide */}
              <ClientSearchAndQuickCreate
                ref={agendaClientPickerRef}
                clients={savClients}
                selectedClient={agendaSelectedClient}
                onSelectClient={setAgendaSelectedClient}
                onClientCreated={() => onDataUpdated()}
                label="Client"
                createButtonLabel="Nouveau client (Fiche complète)"
                backToSearchLabel="Rechercher un client existant"
                submitMode="inline"
                showInternalNotes
              />

              {/* Champ Note */}
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Note</label>
                <textarea
                  rows={2}
                  value={agendaForm.notes}
                  onChange={(e) => setAgendaForm({ ...agendaForm, notes: e.target.value })}
                  placeholder="Remarques, code d'accès, pièces à prévoir..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                />
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewAgendaModal(false);
                    agendaClientPickerRef.current?.reset();
                  }}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-xs"
                >
                  Enregistrer RDV
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : NOUVELLE INTERVENTION EXTÉRIEURE */}
      {/* ========================================================================= */}
      {showNewInterventionModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Planifier une Intervention Sur Site</h3>
              <button
                type="button"
                onClick={() => {
                  setShowNewInterventionModal(false);
                  interventionClientPickerRef.current?.reset();
                  setInterventionFormError(null);
                }}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateIntervention} className="space-y-4 mt-4 text-xs">
              {interventionFormError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-[11px] font-medium">
                  {interventionFormError}
                </div>
              )}

              {/* Client : Recherche ou Création Fiche Complète */}
              <ClientSearchAndQuickCreate
                ref={interventionClientPickerRef}
                clients={savClients}
                selectedClient={interventionSelectedClient}
                onSelectClient={handleSelectInterventionClient}
                onClientCreated={() => onDataUpdated()}
                label="Client *"
                createButtonLabel="Nouveau client (Fiche complète)"
                backToSearchLabel="Rechercher un client existant"
                submitMode="inline"
                showInternalNotes
              />

              {/* Adresse d'intervention (option même adresse que le client) */}
              <div className="space-y-2.5 p-3 bg-slate-50/80 border border-slate-200 rounded-xl">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-700">Adresse de l'Intervention *</span>
                  <label className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={interventionSameAddressAsClient}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setInterventionSameAddressAsClient(checked);
                        if (checked && interventionSelectedClient) {
                          syncInterventionAddressFromClient(interventionSelectedClient);
                        }
                      }}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer w-3.5 h-3.5"
                    />
                    <span>Même adresse que le client</span>
                  </label>
                </div>

                {interventionSameAddressAsClient &&
                  interventionSelectedClient &&
                  !interventionSelectedClient.address?.trim() && (
                    <div className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      Aucune adresse postale renseignée sur la fiche de ce client. Veuillez la saisir ci-dessous.
                    </div>
                  )}

                {(() => {
                  const lockedToClientAddress =
                    interventionSameAddressAsClient &&
                    Boolean(interventionSelectedClient?.address?.trim());
                  return (
                    <>
                      <div>
                        <input
                          type="text"
                          required
                          readOnly={lockedToClientAddress}
                          value={interventionForm.clientAddress}
                          onChange={(e) => setInterventionForm({ ...interventionForm, clientAddress: e.target.value })}
                          placeholder="Ex : Adresse complète du lieu d'intervention"
                          className={`w-full px-3 py-2 border border-slate-200 rounded-xl ${
                            lockedToClientAddress ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'
                          }`}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">Complément d'adresse</label>
                          <input
                            type="text"
                            readOnly={lockedToClientAddress}
                            value={interventionForm.addressComplement}
                            onChange={(e) =>
                              setInterventionForm({ ...interventionForm, addressComplement: e.target.value })
                            }
                            placeholder="Ex : Bâtiment B, ZA Nord..."
                            className={`w-full px-3 py-2 border border-slate-200 rounded-xl ${
                              lockedToClientAddress ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">
                            Info accès (digicode, étage, etc.)
                          </label>
                          <input
                            type="text"
                            value={interventionForm.accessInfo}
                            onChange={(e) => setInterventionForm({ ...interventionForm, accessInfo: e.target.value })}
                            placeholder="Ex : Digicode 4820A, 3e étage..."
                            className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">Code Postal</label>
                          <input
                            type="text"
                            readOnly={lockedToClientAddress}
                            value={interventionForm.postalCode}
                            onChange={(e) => setInterventionForm({ ...interventionForm, postalCode: e.target.value })}
                            className={`w-full px-3 py-2 border border-slate-200 rounded-xl font-mono ${
                              lockedToClientAddress ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'
                            }`}
                          />
                        </div>
                        <div>
                          <label className="font-semibold text-slate-700 block mb-1">Ville</label>
                          <input
                            type="text"
                            readOnly={lockedToClientAddress}
                            value={interventionForm.city}
                            onChange={(e) => setInterventionForm({ ...interventionForm, city: e.target.value })}
                            className={`w-full px-3 py-2 border border-slate-200 rounded-xl ${
                              lockedToClientAddress ? 'bg-slate-100 text-slate-600 cursor-not-allowed' : 'bg-white'
                            }`}
                          />
                        </div>
                      </div>
                    </>
                  );
                })()}
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Équipements à Dépanner *</label>
                <input
                  type="text"
                  required
                  value={interventionForm.equipmentDescription}
                  onChange={(e) => setInterventionForm({ ...interventionForm, equipmentDescription: e.target.value })}
                  placeholder="Ex : Serveur NAS + 5 postes PC"
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Panne Signalée</label>
                <textarea
                  rows={2}
                  value={interventionForm.reportedIssue}
                  onChange={(e) => setInterventionForm({ ...interventionForm, reportedIssue: e.target.value })}
                  placeholder="Description du dysfonctionnement..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={interventionForm.scheduledDate}
                    onChange={(e) => setInterventionForm({ ...interventionForm, scheduledDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Créneau Horaire</label>
                  <input
                    type="text"
                    value={interventionForm.scheduledSlot}
                    onChange={(e) => setInterventionForm({ ...interventionForm, scheduledSlot: e.target.value })}
                    placeholder="14h00 - 16h00"
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* Distance depuis la boutique & Calcul des frais de déplacement */}
              {(() => {
                const liveShop = api.getShopInfo();
                const shopAddrLabel = [liveShop.address, liveShop.postalCode, liveShop.city].filter(Boolean).join(', ');
                const travelBreakdown = api.calculateTravelFee(interventionForm.distanceKm, liveShop);
                const tvaRate = liveShop.defaultTvaRate ?? 20;
                return (
                  <div className="p-3.5 bg-blue-50/60 border border-blue-200/90 rounded-xl space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                          <Navigation className="w-3.5 h-3.5 text-blue-600" />
                          <span>Kilomètres & Frais de déplacement</span>
                        </span>
                      </div>
                    </div>

                    {interventionDistanceError && (
                      <div className="p-2 bg-rose-50 border border-rose-200 text-rose-700 rounded-lg text-[11px]">
                        {interventionDistanceError}
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Distance (km)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.1"
                          value={interventionForm.distanceKm}
                          onChange={(e) => {
                            const val = Math.max(0, parseFloat(e.target.value) || 0);
                            setInterventionDistanceMeta(null);
                            applyInterventionDistanceKm(val);
                          }}
                          className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono font-semibold text-slate-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Frais de déplacement (€ TTC)
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={interventionForm.travelFeeTTC}
                          onChange={(e) => {
                            const ttc = Math.max(0, parseFloat(e.target.value) || 0);
                            const ht = Math.round((ttc / (1 + tvaRate / 100)) * 100) / 100;
                            setInterventionForm((prev) => ({
                              ...prev,
                              travelFeeTTC: ttc,
                              travelFeeHT: ht,
                            }));
                          }}
                          className="w-full px-2.5 py-1.5 border border-blue-300 rounded-lg bg-white font-mono font-bold text-blue-900"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Montant HT (€)
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={`${interventionForm.travelFeeHT.toFixed(2)} € HT`}
                          className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-slate-100 font-mono text-slate-600"
                        />
                      </div>
                    </div>

                    <div className="text-[11px] text-slate-600 flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <span>
                        Zone {travelBreakdown.baseZoneKm} km :{' '}
                        <strong>{travelBreakdown.baseFeeTTC.toFixed(2)} €</strong>
                        {travelBreakdown.extraKm > 0 ? (
                          <>
                            {' '}
                            + {travelBreakdown.extraKm} km suppl. (
                            {travelBreakdown.extraFeeTTC.toFixed(2)} € /{' '}
                            {travelBreakdown.extraStepKm === 1 ? 'km' : `${travelBreakdown.extraStepKm} km`}) ={' '}
                            <strong>+{travelBreakdown.extraSupplementTTC.toFixed(2)} €</strong>
                          </>
                        ) : (
                          ' (dans la zone incluse)'
                        )}
                      </span>
                      {interventionDistanceMeta && (
                        <span className="text-[10px] text-blue-700 font-medium">
                          ~{interventionDistanceMeta.durationMinutes} min de trajet (
                          {interventionDistanceMeta.source === 'route' ? 'itinéraire routier' : 'estimation'})
                        </span>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-xl flex items-center gap-2.5">
                <input
                  type="checkbox"
                  id="alsoCreateTicketCheck"
                  checked={alsoCreateTicket}
                  onChange={(e) => setAlsoCreateTicket(e.target.checked)}
                  className="rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer w-4 h-4"
                />
                <label htmlFor="alsoCreateTicketCheck" className="text-xs text-indigo-950 font-medium cursor-pointer">
                  Ouvrir simultanément un <strong>Ticket SAV Atelier</strong> lié à cette intervention
                </label>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowNewInterventionModal(false);
                    interventionClientPickerRef.current?.reset();
                    setInterventionFormError(null);
                    setInterventionDistanceError(null);
                    setInterventionDistanceMeta(null);
                  }}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-xs"
                >
                  Confirmer Mission
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : TRANSFORMER INTERVENTION EN TICKET SAV */}
      {/* ========================================================================= */}
      {interventionToConvert && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
                  <Wrench className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-base">
                    Transformer en Ticket SAV Atelier
                  </h3>
                  <p className="text-xs text-slate-500 font-mono">
                    Intervention {interventionToConvert.interventionNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInterventionToConvert(null)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmConvert} className="space-y-4 mt-4 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">
                  Client & Coordonnées
                </div>
                <div className="font-bold text-slate-900 text-sm">
                  {interventionToConvert.clientName}
                </div>
                <div className="text-slate-600 flex items-center gap-2 mt-0.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400" />
                  <span className="font-mono">{interventionToConvert.clientPhone}</span>
                  <span aria-hidden="true">·</span>
                  <MapPin className="w-3.5 h-3.5 text-slate-400" />
                  <span>{interventionToConvert.clientAddress}, {interventionToConvert.city}</span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Catégorie Matériel *</label>
                  <select
                    value={conversionForm.category}
                    onChange={(e) => setConversionForm({ ...conversionForm, category: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="Informatique">Informatique / PC / Serveur</option>
                    <option value="Téléphone">Téléphone / Smartphone</option>
                    <option value="Tablette">Tablette</option>
                    <option value="Audio / TV">Audio / TV / Vidéo</option>
                    <option value="Console">Console de Jeux</option>
                    <option value="Matériel Réseau">Réseau & NAS</option>
                    <option value="Matériel Électronique">Autre Matériel Électronique</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Marque *</label>
                  <input
                    type="text"
                    required
                    value={conversionForm.brand}
                    onChange={(e) => setConversionForm({ ...conversionForm, brand: e.target.value })}
                    placeholder="Ex : Dell, Synology, Apple..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Modèle / Équipement *</label>
                <input
                  type="text"
                  required
                  value={conversionForm.model}
                  onChange={(e) => setConversionForm({ ...conversionForm, model: e.target.value })}
                  placeholder="Ex : NAS DS920+, PC Portable..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Panne / Problème Constaté *</label>
                <textarea
                  rows={2}
                  required
                  value={conversionForm.reportedProblem}
                  onChange={(e) => setConversionForm({ ...conversionForm, reportedProblem: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Degré d'Urgence</label>
                  <select
                    value={conversionForm.urgency}
                    onChange={(e) => setConversionForm({ ...conversionForm, urgency: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                  >
                    <option value="standard">Standard (48h - 72h)</option>
                    <option value="express">Express (24h)</option>
                    <option value="urgent">Urgent (&lt; 4h)</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Prise en Charge / Déplacement (€ TTC)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={conversionForm.intakeFee}
                    onChange={(e) => setConversionForm({ ...conversionForm, intakeFee: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                  />
                </div>
              </div>

              <div className="p-3 bg-indigo-50/70 border border-indigo-200/80 rounded-xl text-slate-600 text-[11px] leading-relaxed">
                Le dossier SAV sera créé immédiatement, le client sera synchronisé dans votre base, et l'intervention restera liée au numéro de ticket.
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setInterventionToConvert(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-xs"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  <span>Générer le Ticket SAV Atelier</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : NOUVEAU RACHAT D'APPAREIL (LIVRE DE POLICE) */}
      {/* ========================================================================= */}
      {showNewPoliceEntryModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Scale className="w-5 h-5 text-amber-600" />
                <h3 className="font-bold text-slate-900 text-base">
                  Inscription Rachat au Livre de Police (Légal)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowNewPoliceEntryModal(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePoliceEntry} className="space-y-4 mt-4 text-xs">
              <div className="p-3 bg-amber-50 rounded-xl text-amber-900 text-[11px] border border-amber-200">
                ⚠️ <strong>Rappel légal :</strong> Le vendeur doit présenter un titre d'identité original valide. Le règlement ne peut s'effectuer qu'exclusivement par <strong>virement bancaire ou chèque barré</strong> (les espèces sont strictement interdites par la loi).
              </div>

              {/* 1. Identité complète du vendeur */}
              <div className="space-y-2.5">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  1. Identité Complète du Vendeur Particulier
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Nom *</label>
                    <input
                      type="text"
                      required
                      value={policeForm.sellerLastName}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerLastName: e.target.value })}
                      placeholder="Ex : Marchand"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Prénom *</label>
                    <input
                      type="text"
                      required
                      value={policeForm.sellerFirstName}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerFirstName: e.target.value })}
                      placeholder="Ex : Julien"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Date de naissance</label>
                    <input
                      type="date"
                      value={policeForm.sellerBirthDate}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerBirthDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Lieu de naissance</label>
                    <input
                      type="text"
                      value={policeForm.sellerBirthPlace}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerBirthPlace: e.target.value })}
                      placeholder="Ex : Lyon (69)"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Nationalité</label>
                    <input
                      type="text"
                      value={policeForm.sellerNationality}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerNationality: e.target.value })}
                      placeholder="Ex : Française"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="font-semibold text-slate-700 block mb-1">Adresse *</label>
                    <input
                      type="text"
                      required
                      value={policeForm.sellerAddress}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerAddress: e.target.value })}
                      placeholder="12 Rue Saint-Maur"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Code postal</label>
                    <input
                      type="text"
                      value={policeForm.sellerPostalCode}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerPostalCode: e.target.value })}
                      placeholder="75011"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Ville</label>
                    <input
                      type="text"
                      value={policeForm.sellerCity}
                      onChange={(e) => setPoliceForm({ ...policeForm, sellerCity: e.target.value })}
                      placeholder="Paris"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Type de pièce *</label>
                    <select
                      value={policeForm.idCardType}
                      onChange={(e) => setPoliceForm({ ...policeForm, idCardType: e.target.value as any })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="CNI">Carte Nationale d'Identité</option>
                      <option value="Passeport">Passeport</option>
                      <option value="Permis">Permis de Conduire</option>
                      <option value="Titre de Séjour">Titre de Séjour</option>
                    </select>
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">N° de pièce *</label>
                    <input
                      type="text"
                      required
                      value={policeForm.idCardNumber}
                      onChange={(e) => setPoliceForm({ ...policeForm, idCardNumber: e.target.value })}
                      placeholder="190675201948"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Délivrée par</label>
                    <input
                      type="text"
                      value={policeForm.idCardDeliveredBy}
                      onChange={(e) => setPoliceForm({ ...policeForm, idCardDeliveredBy: e.target.value })}
                      placeholder="Préfecture de Police"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Délivrée le</label>
                    <input
                      type="date"
                      value={policeForm.idCardDeliveredDate}
                      onChange={(e) => setPoliceForm({ ...policeForm, idCardDeliveredDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {/* 2. Objet acheté */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  2. Objet acheté
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Catégorie</label>
                    <input
                      type="text"
                      value={policeForm.category}
                      onChange={(e) => setPoliceForm({ ...policeForm, category: e.target.value })}
                      placeholder="Ex : Smartphone, PC Portable..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Marque *</label>
                    <input
                      type="text"
                      required
                      value={policeForm.brand}
                      onChange={(e) => setPoliceForm({ ...policeForm, brand: e.target.value })}
                      placeholder="Ex : Apple"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Modèle *</label>
                    <input
                      type="text"
                      required
                      value={policeForm.model}
                      onChange={(e) => setPoliceForm({ ...policeForm, model: e.target.value })}
                      placeholder="Ex : iPhone 13 128Go"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">N° de série / IMEI *</label>
                    <input
                      type="text"
                      required
                      value={policeForm.serialOrImei}
                      onChange={(e) => setPoliceForm({ ...policeForm, serialOrImei: e.target.value })}
                      placeholder="354820194820184 ou S/N"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Couleur</label>
                    <input
                      type="text"
                      value={policeForm.color}
                      onChange={(e) => setPoliceForm({ ...policeForm, color: e.target.value })}
                      placeholder="Ex : Noir, Argent..."
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">État</label>
                    <select
                      value={policeForm.condition}
                      onChange={(e) => setPoliceForm({ ...policeForm, condition: e.target.value as any })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="comme_neuf">Comme neuf (A+)</option>
                      <option value="tres_bon_etat">Très bon état (A)</option>
                      <option value="bon_etat">Bon état avec micro-rayures (B)</option>
                      <option value="pour_pieces">Défectueux / Pour pièces</option>
                      <option value="bloque">Bloqué / Oxydé</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Accessoires</label>
                  <input
                    type="text"
                    value={policeForm.accessoriesIncluded}
                    onChange={(e) => setPoliceForm({ ...policeForm, accessoriesIncluded: e.target.value })}
                    placeholder="Ex : Boîte d'origine, câble USB-C, chargeur..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              {/* 3. Règlement */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100">
                <h4 className="font-bold text-slate-800 uppercase tracking-wider text-[11px]">
                  3. Règlement
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Date d'achat *</label>
                    <input
                      type="date"
                      required
                      value={policeForm.purchaseDate}
                      onChange={(e) => setPoliceForm({ ...policeForm, purchaseDate: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Prix d'achat TTC (€) *</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={policeForm.purchasePrice}
                      onChange={(e) => setPoliceForm({ ...policeForm, purchasePrice: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono text-sm font-bold text-amber-700"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Paiement *</label>
                    <select
                      required
                      value={policeForm.paymentMethod}
                      onChange={(e) => setPoliceForm({ ...policeForm, paymentMethod: e.target.value as any })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="virement">Virement Bancaire (Recommandé)</option>
                      <option value="cheque">Chèque Bancaire Barré</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Référence</label>
                    <input
                      type="text"
                      value={policeForm.paymentReference}
                      onChange={(e) => setPoliceForm({ ...policeForm, paymentReference: e.target.value })}
                      placeholder="Ex : VIR-123456 / N° chèque"
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Valeur estimée (€)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={policeForm.estimatedValue}
                      onChange={(e) => setPoliceForm({ ...policeForm, estimatedValue: parseFloat(e.target.value) || 0 })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Destination du Matériel</label>
                    <select
                      value={policeForm.destination}
                      onChange={(e) => setPoliceForm({ ...policeForm, destination: e.target.value as any })}
                      className="w-full px-3 py-2 border border-slate-200 rounded-xl bg-white"
                    >
                      <option value="reconditionnement_boutique">Reconditionnement &amp; Vente en Vitrine Boutique</option>
                      <option value="pieces_atelier">Démontage &amp; Réserve de Pièces Atelier</option>
                      <option value="recyclage">Filière Recyclage DEEE</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Notes</label>
                  <textarea
                    rows={2}
                    value={policeForm.notes}
                    onChange={(e) => setPoliceForm({ ...policeForm, notes: e.target.value })}
                    placeholder="Observations, vérifications IMEI/iCloud, état détaillé..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewPoliceEntryModal(false)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl font-bold shadow-xs"
                >
                  Inscrire au Livre de Police
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL : RETOUR SAV SOUS GARANTIE */}
      {/* ========================================================================= */}
      {showNewWarrantyClaimModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-base">Déclarer un Retour SAV (RMA)</h3>
              <button
                type="button"
                onClick={() => setShowNewWarrantyClaimModal(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleAddWarrantyClaim} className="space-y-4 mt-4 text-xs">
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div className="font-bold text-slate-900">{showNewWarrantyClaimModal.device}</div>
                <div className="text-slate-500">Ticket initial : {showNewWarrantyClaimModal.ticketCode}</div>
                <div className="text-slate-500">Client : {showNewWarrantyClaimModal.clientName}</div>
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Symptôme Constaté *</label>
                <textarea
                  required
                  rows={2}
                  value={claimForm.symptom}
                  onChange={(e) => setClaimForm({ ...claimForm, symptom: e.target.value })}
                  placeholder="Ex : Écran scintille ou problème tactile survenu après 1 mois..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl resize-none"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Résolution / Action Prévue</label>
                <input
                  type="text"
                  value={claimForm.resolution}
                  onChange={(e) => setClaimForm({ ...claimForm, resolution: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="font-semibold text-slate-700 block mb-1">Décision Garantie</label>
                <select
                  value={claimForm.status}
                  onChange={(e) => setClaimForm({ ...claimForm, status: e.target.value as any })}
                  className="w-full px-3 py-2 border border-slate-200 rounded-xl"
                >
                  <option value="repaired_free">Prise en charge totale 100% Gratuite (Sous Garantie)</option>
                  <option value="under_investigation">En cours d'expertise technique banc d'essai</option>
                  <option value="excluded">Exclusion de garantie (Casse physique, choc ou oxydation)</option>
                  <option value="refunded">Remboursement / Avoir commercial</option>
                </select>
              </div>

              <div className="pt-3 border-t border-slate-100 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewWarrantyClaimModal(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-700 rounded-xl font-semibold hover:bg-slate-50"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold shadow-xs"
                >
                  Enregistrer Réclamation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL PRINT : FACTURE A4 OFFICIELLE */}
      {/* ========================================================================= */}
      {selectedInvoiceForPrint && (() => {
        const inv = selectedInvoiceForPrint;
        const vatBreakdownMap = new Map<number, { baseHT: number; vat: number; ttc: number }>();
        for (const item of inv.items) {
          const rate = Number(item.tvaRate) || 0;
          const prev = vatBreakdownMap.get(rate) || { baseHT: 0, vat: 0, ttc: 0 };
          const vatAmt = Number((item.totalTTC - item.totalHT).toFixed(2));
          vatBreakdownMap.set(rate, {
            baseHT: Number((prev.baseHT + item.totalHT).toFixed(2)),
            vat: Number((prev.vat + vatAmt).toFixed(2)),
            ttc: Number((prev.ttc + item.totalTTC).toFixed(2)),
          });
        }
        if (vatBreakdownMap.size === 0) {
          vatBreakdownMap.set(20, {
            baseHT: inv.totalHT,
            vat: inv.totalTVA,
            ttc: inv.totalTTC,
          });
        }
        const vatBreakdownRows = Array.from(vatBreakdownMap.entries()).sort((a, b) => b[0] - a[0]);

        const paymentMethodLabel =
          inv.paymentMethod === 'card'
            ? 'Carte Bancaire'
            : inv.paymentMethod === 'cash'
            ? 'Espèces'
            : inv.paymentMethod === 'transfer'
            ? 'Virement SEPA'
            : inv.paymentMethod === 'cheque'
            ? 'Chèque'
            : 'Avoir Client';

        const paymentStatusLabel =
          inv.paymentStatus === 'paid'
            ? 'Acquittée'
            : inv.paymentStatus === 'cancelled'
            ? `Soldée / ${inv.creditNoteNumber || 'Avoir'}`
            : inv.paymentStatus === 'overdue'
            ? 'En retard'
            : 'En attente de règlement';

        const depositPaid = Number(inv.depositPaid || 0);
        const netRemaining = Math.max(0, Number((inv.totalTTC - depositPaid).toFixed(2)));
        const facturXXmlPreview = showInvoiceXmlPreview ? api.generateFacturXXml(inv) : '';

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 print:hidden">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide truncate">
                  Aperçu Facture · Factur-X
                </span>
                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownloadInvoiceXml(inv)}
                    className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 shrink-0" />
                    <span>XML Factur-X</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowInvoiceXmlPreview((prev) => !prev)}
                    className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Code className="w-3.5 h-3.5 shrink-0" />
                    <span>{showInvoiceXmlPreview ? 'Masquer XML' : 'Voir XML'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmailTarget({ type: 'invoice', invoice: inv })}
                    className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span>Envoyer par mail</span>
                  </button>
                  <PrintDocumentButton
                    targetId="ops-print-invoice"
                    documentTitle={`Facture_${inv.invoiceNumber}`}
                    pageSize="A4"
                    label="Imprimer Facture"
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-75 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    iconClassName="w-3.5 h-3.5 shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedInvoiceForPrint(null);
                      setShowInvoiceXmlPreview(false);
                    }}
                    className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg inline-flex items-center justify-center shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Document Content */}
              <div id="ops-print-invoice" className="p-4 sm:p-6 text-slate-900 font-sans space-y-6 printable-doc">
                {/* Header */}
                <div className="flex justify-between items-end border-b border-slate-200 pb-4 gap-4">
                  <div className="flex flex-col items-start gap-4">
                    {shopInfo.logoUrl && (
                      <img
                        src={shopInfo.logoUrl}
                        alt={shopInfo.name || 'Logo entreprise'}
                        className="h-20 w-auto max-w-[240px] object-contain shrink-0"
                      />
                    )}
                    <div>
                      <h2 className="text-base font-bold text-slate-900 tracking-wide uppercase">
                        {shopInfo.name || 'Mon Atelier SAV'}
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {[shopInfo.address, `${shopInfo.postalCode} ${shopInfo.city}`.trim()]
                          .filter(Boolean)
                          .join(', ') || 'Adresse à configurer'}
                      </p>
                      <p className="text-slate-600 text-[11px] mt-0.5">
                        {[
                          shopInfo.phone ? `Tél : ${shopInfo.phone}` : '',
                          shopInfo.email ? `Email : ${shopInfo.email}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Téléphone et email à configurer dans Paramètres'}
                      </p>
                      {(shopInfo.legalForm || shopInfo.rcsCity) && (
                        <p className="text-slate-500 text-[11px] mt-0.5">
                          {[shopInfo.legalForm, shopInfo.rcsCity].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                        {shopInfo.siret ? `SIRET : ${shopInfo.siret}` : 'SIRET à configurer dans Paramètres'}
                      </p>
                      {shopInfo.tvaIntracom && (
                        <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                          TVA : {shopInfo.tvaIntracom}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-blue-600 block">
                      Facture
                    </span>
                    <div className="text-lg font-mono font-bold text-slate-900">
                      N° {inv.invoiceNumber}
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      Date d'émission : {new Date(inv.date).toLocaleDateString('fr-FR')}
                    </div>
                    <div className="text-xs text-slate-600">
                      Échéance : {new Date(inv.dueDate).toLocaleDateString('fr-FR')}
                    </div>
                    <div className="text-xs font-semibold text-slate-800 pt-0.5">
                      Règlement : {paymentMethodLabel} ({paymentStatusLabel})
                    </div>
                  </div>
                </div>

                {/* Buyer & Operation Info */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-1">
                    <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                      Facturé à (Acheteur) :
                    </span>
                    <div className="font-bold text-slate-900 text-sm">{inv.clientName}</div>
                    {inv.buyerSiret && (
                      <div className="text-xs font-mono text-slate-700">SIREN / SIRET : {inv.buyerSiret}</div>
                    )}
                    {inv.buyerTvaIntracom && (
                      <div className="text-xs font-mono text-slate-700">TVA Intracom : {inv.buyerTvaIntracom}</div>
                    )}
                    {inv.clientAddress && (
                      <div className="text-xs text-slate-600">{inv.clientAddress}</div>
                    )}
                    {inv.clientPhone && (
                      <div className="text-xs font-mono text-slate-600">Tél : {inv.clientPhone}</div>
                    )}
                    {inv.clientEmail && (
                      <div className="text-xs text-slate-500">{inv.clientEmail}</div>
                    )}
                  </div>

                  <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 space-y-2 text-xs">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        Nature / Catégorie de l'opération :
                      </span>
                      <span className="font-semibold text-slate-900">
                        {inv.operationCategory === 'goods'
                          ? 'Livraison de biens'
                          : inv.operationCategory === 'mixed'
                          ? 'Mixte (Biens & Services)'
                          : 'Prestation de services'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        Adresse de livraison :
                      </span>
                      <span className="text-slate-700">
                        {inv.deliveryAddress || 'Identique à l’adresse de facturation'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                        Référence / Origine :
                      </span>
                      <span className="font-mono font-semibold text-slate-800">
                        {inv.ticketCode
                          ? `Dossier Atelier ${inv.ticketCode}`
                          : inv.posSaleId
                          ? `Vente Caisse ${inv.posSaleId}`
                          : 'Facturation Directe'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Items Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Désignation</th>
                        <th className="py-2.5 px-3 text-right">Qté</th>
                        <th className="py-2.5 px-3 text-right">P.U. HT</th>
                        <th className="py-2.5 px-3 text-right">TVA</th>
                        <th className="py-2.5 px-3 text-right">Total HT</th>
                        <th className="py-2.5 px-3 text-right">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {inv.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2.5 px-3 font-sans font-medium text-slate-800">{it.description}</td>
                          <td className="py-2.5 px-3 text-right">{it.quantity}</td>
                          <td className="py-2.5 px-3 text-right">{it.unitPriceHT.toFixed(2)} €</td>
                          <td className="py-2.5 px-3 text-right">{it.tvaRate}%</td>
                          <td className="py-2.5 px-3 text-right">{it.totalHT.toFixed(2)} €</td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900">{it.totalTTC.toFixed(2)} €</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* VAT Breakdown & Totals */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                  <div className="border border-slate-200 rounded-xl p-3">
                    <span className="font-bold text-slate-700 text-[11px] block mb-2">
                      Ventilation fiscale TVA :
                    </span>
                    <table className="w-full text-[11px] font-mono tabular-nums">
                      <thead>
                        <tr className="text-slate-500 border-b border-slate-100">
                          <th className="pb-1 text-left">Taux</th>
                          <th className="pb-1 text-right">Base HT</th>
                          <th className="pb-1 text-right">TVA</th>
                          <th className="pb-1 text-right">TTC</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vatBreakdownRows.map(([rate, row]) => (
                          <tr key={rate}>
                            <td className="py-1">{rate.toFixed(2)} %</td>
                            <td className="text-right">{row.baseHT.toFixed(2)} €</td>
                            <td className="text-right">{row.vat.toFixed(2)} €</td>
                            <td className="text-right font-bold">{row.ttc.toFixed(2)} €</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="space-y-1.5 font-mono text-xs tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <span>Total Net HT :</span>
                      <span>{inv.totalHT.toFixed(2)} €</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Total TVA :</span>
                      <span>{inv.totalTVA.toFixed(2)} €</span>
                    </div>
                    <div className="flex justify-between text-sm font-bold text-slate-900 border-t border-slate-300 pt-1.5 font-sans">
                      <span>Total TTC :</span>
                      <span className="font-mono text-blue-700">{inv.totalTTC.toFixed(2)} €</span>
                    </div>
                    {depositPaid > 0 && (
                      <>
                        <div className="flex justify-between text-blue-700">
                          <span>Acompte déjà versé :</span>
                          <span>-{depositPaid.toFixed(2)} €</span>
                        </div>
                        <div className="flex justify-between font-bold text-slate-900 pt-1 border-t border-slate-200 font-sans">
                          <span>{inv.paymentStatus === 'paid' ? 'Solde Réglé :' : 'Net à payer :'}</span>
                          <span className="font-mono">{netRemaining.toFixed(2)} €</span>
                        </div>
                      </>
                    )}
                    {inv.creditNoteNumber && (inv.refundAmountTTC || 0) > 0 && (
                      <div className="flex justify-between text-rose-700 pt-1 border-t border-rose-100">
                        <span>Régularisation ({inv.creditNoteNumber}) :</span>
                        <span>-{(inv.refundAmountTTC || 0).toFixed(2)} €</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Notes / Conditions */}
                {inv.notes && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700">
                    <span className="font-bold text-slate-800 block text-[11px] uppercase mb-1">
                      Observations & Conditions :
                    </span>
                    <p className="whitespace-pre-line">{inv.notes}</p>
                  </div>
                )}

                {/* Footer legal */}
                <div className="pt-4 border-t border-slate-200 text-[10px] text-slate-500 text-center space-y-0.5">
                  <div>
                    {inv.vatOnDebits
                      ? "Option pour le paiement de la TVA d'après les débits."
                      : 'TVA exigible sur les encaissements (droit commun).'}
                    {inv.totalTVA === 0 && inv.items.every((i) => Number(i.tvaRate) === 0)
                      ? ' • TVA non applicable, art. 293 B du CGI (ou opération exonérée).'
                      : ''}
                    {' • '}Format normalisé Factur-X EN 16931 (impots.gouv.fr).
                  </div>
                  <div>
                    Pas d'escompte pour paiement anticipé. En cas de retard de paiement : pénalité de 3 fois le taux d'intérêt légal + indemnité forfaitaire de 40 € (Art. L441-10 C. com.).
                  </div>
                  <div>
                    {[
                      shopInfo.name,
                      shopInfo.legalForm,
                      shopInfo.rcsCity,
                      shopInfo.siret ? `SIRET ${shopInfo.siret}` : '',
                      shopInfo.tvaIntracom ? `TVA ${shopInfo.tvaIntracom}` : '',
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </div>
              </div>

              {showInvoiceXmlPreview && facturXXmlPreview && (
                <div className="mt-4 bg-slate-950 text-emerald-400 p-4 rounded-xl font-mono text-[11px] border border-slate-800 overflow-x-auto whitespace-pre print:hidden">
                  {facturXXmlPreview}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL PRINT : DEVIS A4 OFFICIEL */}
      {/* ========================================================================= */}
      {selectedDevisForPrint && (() => {
        const dev = selectedDevisForPrint;
        const vatMap = new Map<number, { baseHT: number; vat: number; ttc: number }>();
        for (const it of dev.items) {
          const rate = Number(it.tvaRate) || 0;
          const prev = vatMap.get(rate) || { baseHT: 0, vat: 0, ttc: 0 };
          const vatAmt = Number((it.totalTTC - it.totalHT).toFixed(2));
          vatMap.set(rate, {
            baseHT: Number((prev.baseHT + it.totalHT).toFixed(2)),
            vat: Number((prev.vat + vatAmt).toFixed(2)),
            ttc: Number((prev.ttc + it.totalTTC).toFixed(2)),
          });
        }
        const vatRows = Array.from(vatMap.entries()).sort((a, b) => b[0] - a[0]);

        return (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl border border-slate-200 max-h-[92vh] overflow-y-auto">
              <div className="flex items-center justify-between gap-3 pb-4 border-b border-slate-200 print:hidden">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wide truncate">
                  Aperçu Devis Prise en Charge
                </span>
                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEmailTarget({ type: 'devis', devis: dev })}
                    className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span>Envoyer par mail</span>
                  </button>
                  <PrintDocumentButton
                    targetId="ops-print-devis"
                    documentTitle={`Devis_${dev.devisNumber}`}
                    pageSize="A4"
                    label="Imprimer Devis"
                    className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-75 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    iconClassName="w-3.5 h-3.5 shrink-0"
                  />
                  <button
                    type="button"
                    onClick={() => setSelectedDevisForPrint(null)}
                    className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg inline-flex items-center justify-center shrink-0"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              <div id="ops-print-devis" className="p-4 sm:p-6 text-slate-900 font-sans space-y-6 printable-doc">
                <div className="flex justify-between items-end border-b border-slate-200 pb-4 gap-4">
                  <div className="flex flex-col items-start gap-4">
                    {shopInfo.logoUrl && (
                      <img
                        src={shopInfo.logoUrl}
                        alt={shopInfo.name || 'Logo entreprise'}
                        className="h-20 w-auto max-w-[240px] object-contain shrink-0"
                      />
                    )}
                    <div>
                      <h2 className="text-base font-bold text-slate-900 tracking-wide uppercase">
                        {shopInfo.name || 'Mon Atelier SAV'}
                      </h2>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {[shopInfo.address, `${shopInfo.postalCode} ${shopInfo.city}`.trim()]
                          .filter(Boolean)
                          .join(', ') || 'Adresse à configurer'}
                      </p>
                      <p className="text-slate-600 text-[11px] mt-0.5">
                        {[
                          shopInfo.phone ? `Tél : ${shopInfo.phone}` : '',
                          shopInfo.email ? `Email : ${shopInfo.email}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Téléphone et email à configurer dans Paramètres'}
                      </p>
                      {(shopInfo.legalForm || shopInfo.rcsCity) && (
                        <p className="text-slate-500 text-[11px] mt-0.5">
                          {[shopInfo.legalForm, shopInfo.rcsCity].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                        {shopInfo.siret ? `SIRET : ${shopInfo.siret}` : 'SIRET à configurer dans Paramètres'}
                      </p>
                      {shopInfo.tvaIntracom && (
                        <p className="text-slate-500 text-[11px] font-mono mt-0.5">
                          TVA : {shopInfo.tvaIntracom}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <span className="text-xs font-bold uppercase tracking-wider text-purple-600 block">
                      Devis Réparation
                    </span>
                    <div className="text-lg font-mono font-bold text-slate-900">{dev.devisNumber}</div>
                    <div className="text-xs text-slate-600 mt-1">
                      Date d'émission : {new Date(dev.date).toLocaleDateString('fr-FR')}
                    </div>
                    <div className="text-xs text-slate-600">
                      Valable jusqu'au :{' '}
                      {/^\d{4}-\d{2}-\d{2}$/.test(dev.validUntil)
                        ? new Date(`${dev.validUntil}T12:00:00`).toLocaleDateString('fr-FR')
                        : dev.validUntil}
                    </div>
                    <div className="text-xs font-semibold text-slate-800 pt-0.5">
                      Statut :{' '}
                      {dev.status === 'approved'
                        ? 'Validé / Signé'
                        : dev.status === 'rejected'
                        ? 'Refusé'
                        : dev.status === 'draft'
                        ? 'Brouillon'
                        : 'En attente de signature'}
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 p-4 rounded-xl border border-slate-100 flex flex-col sm:flex-row justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-bold text-slate-500 uppercase block">Client</span>
                    <div className="font-bold text-slate-900 text-sm">{dev.clientName}</div>
                    {dev.clientPhone && (
                      <div className="text-xs font-mono text-slate-600">Tél : {dev.clientPhone}</div>
                    )}
                    {dev.clientEmail && (
                      <div className="text-xs text-slate-500">{dev.clientEmail}</div>
                    )}
                  </div>
                  {dev.deviceDescription && (
                    <div className="sm:text-right space-y-0.5">
                      <span className="text-[10px] font-bold text-slate-500 uppercase block">Appareil Confié</span>
                      <span className="text-xs font-bold text-slate-800 block">
                        {dev.deviceDescription}
                      </span>
                      {dev.ticketCode && (
                        <span className="text-[11px] font-mono text-slate-500 block">
                          Dossier : {dev.ticketCode}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                      <tr>
                        <th className="py-2.5 px-3">Désignation</th>
                        <th className="py-2.5 px-3 text-right">Qté</th>
                        <th className="py-2.5 px-3 text-right">P.U. HT</th>
                        <th className="py-2.5 px-3 text-right">TVA</th>
                        <th className="py-2.5 px-3 text-right">Total HT</th>
                        <th className="py-2.5 px-3 text-right">Total TTC</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                      {dev.items.map((it) => (
                        <tr key={it.id}>
                          <td className="py-2.5 px-3 font-sans font-medium text-slate-800">{it.description}</td>
                          <td className="py-2.5 px-3 text-right">{it.quantity}</td>
                          <td className="py-2.5 px-3 text-right">{it.unitPriceHT.toFixed(2)} €</td>
                          <td className="py-2.5 px-3 text-right">{it.tvaRate}%</td>
                          <td className="py-2.5 px-3 text-right">{it.totalHT.toFixed(2)} €</td>
                          <td className="py-2.5 px-3 text-right font-bold text-slate-900">{it.totalTTC.toFixed(2)} €</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-end gap-4 pt-2 border-t border-slate-200">
                  <div className="border border-slate-300 rounded-xl p-3 w-full sm:w-64 text-center">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block mb-8">
                      Bon pour accord, Date & Signature Client :
                    </span>
                    {dev.signedAt ? (
                      <span className="text-xs font-bold text-emerald-700 block">
                        ✓ Signé / Validé le {new Date(dev.signedAt).toLocaleDateString('fr-FR')}
                      </span>
                    ) : (
                      <span className="text-xs text-slate-400 italic block">Signature du client</span>
                    )}
                  </div>

                  <div className="w-full sm:w-72 space-y-1.5 font-mono text-xs text-right tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <span>Total HT :</span>
                      <span>{dev.totalHT.toFixed(2)} €</span>
                    </div>
                    {vatRows.length > 1 ? (
                      vatRows.map(([rate, row]) => (
                        <div key={rate} className="flex justify-between text-slate-600">
                          <span>TVA ({rate}%) :</span>
                          <span>{row.vat.toFixed(2)} €</span>
                        </div>
                      ))
                    ) : (
                      <div className="flex justify-between text-slate-600">
                        <span>TVA ({vatRows[0]?.[0] ?? 20}%) :</span>
                        <span>{dev.totalTVA.toFixed(2)} €</span>
                      </div>
                    )}
                    <div className="flex justify-between text-base font-black text-slate-900 border-t border-slate-300 pt-1.5 font-sans">
                      <span>Total TTC :</span>
                      <span className="font-mono text-purple-700">{dev.totalTTC.toFixed(2)} €</span>
                    </div>
                  </div>
                </div>

                {dev.notes && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-700">
                    <span className="font-bold text-slate-800 block text-[11px] uppercase mb-1">
                      Observations & Conditions :
                    </span>
                    <p className="whitespace-pre-line">{dev.notes}</p>
                  </div>
                )}

                <div className="pt-4 border-t border-slate-200 text-[10px] text-slate-500 text-center space-y-0.5">
                  <div>
                    Devis valable jusqu'au{' '}
                    {/^\d{4}-\d{2}-\d{2}$/.test(dev.validUntil)
                      ? new Date(`${dev.validUntil}T12:00:00`).toLocaleDateString('fr-FR')
                      : dev.validUntil}
                    . L'acceptation et la signature du devis valent bon pour commande et réparation.
                  </div>
                  <div>
                    {[
                      shopInfo.name,
                      shopInfo.legalForm,
                      shopInfo.rcsCity,
                      shopInfo.siret ? `SIRET ${shopInfo.siret}` : '',
                      shopInfo.tvaIntracom ? `TVA ${shopInfo.tvaIntracom}` : '',
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ========================================================================= */}
      {/* MODAL PRINT : LIVRE DE POLICE OFFICIEL */}
      {/* ========================================================================= */}
      {showPoliceRegisterPrintModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden">
              <span className="text-xs font-bold text-slate-500 uppercase">
                Registre des Brocantes & Objets Mobiliers (Livre de Police Officiel)
              </span>
              <div className="flex items-center gap-2">
                <PrintDocumentButton
                  targetId="ops-print-police"
                  documentTitle="Livre_de_Police_Registre"
                  pageSize="A4-landscape"
                  label="Imprimer Registre"
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-75 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  iconClassName="w-3.5 h-3.5"
                />
                <button
                  type="button"
                  onClick={() => setShowPoliceRegisterPrintModal(false)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div id="ops-print-police" className="p-4 sm:p-6 text-slate-900 font-sans space-y-4 printable-doc">
              <div className="text-center border-b pb-4">
                <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                  Livre de Police des Objets Mobiliers d'Occasion
                </h2>
                <div className="text-xs text-slate-600 mt-1">
                  Établissement : <strong>{shopInfo.name}</strong> • SIRET : {shopInfo.siret}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Conforme aux articles 321-7 et R. 321-1 à R. 321-10 du Code Pénal.
                </div>
              </div>

              <table className="w-full text-left text-[10px] border border-slate-300">
                <thead className="bg-slate-100 font-bold border-b border-slate-300">
                  <tr>
                    <th className="p-2 border-r">N° Ordre</th>
                    <th className="p-2 border-r">Date</th>
                    <th className="p-2 border-r">Identité du Vendeur (Nom, Adresse, Pièce d'identité)</th>
                    <th className="p-2 border-r">Description de l'Objet & N° Série / IMEI</th>
                    <th className="p-2 border-r text-right">Prix (€)</th>
                    <th className="p-2 border-r">Règlement Légal</th>
                    <th className="p-2">Destination / Sortie</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-mono">
                  {policeRegister.map((e) => (
                    <tr key={e.id}>
                      <td className="p-2 border-r font-bold">#{e.entryNumber}</td>
                      <td className="p-2 border-r">{new Date(e.purchaseDate).toLocaleDateString('fr-FR')}</td>
                      <td className="p-2 border-r font-sans">
                        <strong>{e.sellerFullName}</strong>, {e.sellerAddress} {e.sellerCity}
                        <div className="text-[9px] text-slate-500">
                          {e.idCardType} N° {e.idCardNumber} ({e.idCardDeliveredBy})
                        </div>
                      </td>
                      <td className="p-2 border-r font-sans">
                        <strong>{e.brand} {e.model}</strong> ({e.color})
                        <div className="font-mono text-[9px] text-slate-600">S/N: {e.serialOrImei}</div>
                      </td>
                      <td className="p-2 border-r text-right font-bold">{e.purchasePrice.toFixed(2)} €</td>
                      <td className="p-2 border-r font-sans capitalize">
                        {e.paymentMethod}
                        <div className="font-mono text-[9px] text-slate-500">{e.paymentReference}</div>
                      </td>
                      <td className="p-2 font-sans">
                        {e.status === 'sold' ? `Vendu ${e.salePrice} € le ${e.saleDate}` : 'En Stock atelier'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL PRINT : CERTIFICAT DE CESSION & RACHAT INDIVIDUEL */}
      {/* ========================================================================= */}
      {selectedPoliceCessionForPrint && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-200 print:hidden">
              <span className="text-xs font-bold text-slate-500 uppercase">
                Certificat de Cession & Rachat d'Occasion
              </span>
              <div className="flex items-center gap-2">
                <PrintDocumentButton
                  targetId="ops-print-cession"
                  documentTitle={`Contrat_Cession_${selectedPoliceCessionForPrint.entryNumber}`}
                  pageSize="A4"
                  label="Imprimer Contrat"
                  className="px-3 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-75 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  iconClassName="w-3.5 h-3.5"
                />
                <button
                  type="button"
                  onClick={() => setSelectedPoliceCessionForPrint(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div id="ops-print-cession" className="p-4 sm:p-6 text-slate-900 font-sans space-y-4 printable-doc text-xs">
              <div className="text-center border-b pb-3">
                <h3 className="font-bold text-base uppercase text-slate-900">
                  Certificat de Vente & Cession d'Appareil Électronique
                </h3>
                <div className="text-[11px] text-slate-500">
                  Inscription Registre de Police N° #{selectedPoliceCessionForPrint.entryNumber} • Date : {new Date(selectedPoliceCessionForPrint.purchaseDate).toLocaleDateString('fr-FR')}
                </div>
              </div>

              <div className="space-y-1">
                <strong className="block text-slate-800">1. L'Acheteur Professionnel :</strong>
                <div className="bg-slate-50 p-2.5 rounded-lg border text-[11px]">
                  <strong>{shopInfo.name}</strong> • {shopInfo.address}, {shopInfo.postalCode} {shopInfo.city} • SIRET : {shopInfo.siret}
                </div>
              </div>

              <div className="space-y-1">
                <strong className="block text-slate-800">2. Le Cédant (Vendeur) :</strong>
                <div className="bg-slate-50 p-2.5 rounded-lg border text-[11px] space-y-0.5">
                  <div>Nom & Prénom : <strong>{selectedPoliceCessionForPrint.sellerFullName}</strong></div>
                  <div>Adresse : {selectedPoliceCessionForPrint.sellerAddress}, {selectedPoliceCessionForPrint.sellerCity}</div>
                  <div>Pièce d'Identité : {selectedPoliceCessionForPrint.idCardType} N° {selectedPoliceCessionForPrint.idCardNumber} délivrée par {selectedPoliceCessionForPrint.idCardDeliveredBy}</div>
                </div>
              </div>

              <div className="space-y-1">
                <strong className="block text-slate-800">3. Matériel Cédé :</strong>
                <div className="bg-slate-50 p-2.5 rounded-lg border text-[11px] space-y-0.5">
                  <div>Appareil : <strong>{selectedPoliceCessionForPrint.brand} {selectedPoliceCessionForPrint.model}</strong></div>
                  <div>Numéro de Série / IMEI : <strong className="font-mono">{selectedPoliceCessionForPrint.serialOrImei}</strong></div>
                  <div>Accessoires remis : {selectedPoliceCessionForPrint.accessoriesIncluded}</div>
                  <div>Prix d'achat convenu : <strong className="text-amber-700">{selectedPoliceCessionForPrint.purchasePrice} €</strong> ({selectedPoliceCessionForPrint.paymentMethod})</div>
                </div>
              </div>

              <div className="text-[10px] text-slate-500 border-t pt-2">
                Le cédant certifie sur l'honneur être le propriétaire exclusif de l'appareil désigné ci-dessus, que ce dernier n'est gagé auprès d'aucun organisme et ne provient d'aucune infraction pénale.
              </div>

              <div className="flex justify-between pt-4 border-t gap-4">
                <div className="w-1/2 border rounded-xl p-2.5 text-center">
                  <span className="text-[10px] font-bold text-slate-400 block mb-6">Signature du Vendeur</span>
                  <span className="text-slate-400 italic text-[11px]">Lu et approuvé</span>
                </div>
                <div className="w-1/2 border rounded-xl p-2.5 text-center">
                  <span className="text-[10px] font-bold text-slate-400 block mb-6">Signature de l'Atelier</span>
                  <span className="text-slate-800 font-bold text-[11px]">{selectedPoliceCessionForPrint.officerName}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODAL : IMPRIMER AVOIR */}
      {selectedCreditNoteForPrint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl my-8 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 print:hidden shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center font-bold">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Avoir N° {selectedCreditNoteForPrint.creditNumber}</h3>
                  <p className="text-xs text-slate-500">Document comptable &amp; valeur d'échange client</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <PrintDocumentButton
                  targetId="ops-print-credit-note"
                  documentTitle={`Avoir_${selectedCreditNoteForPrint.creditNumber}`}
                  pageSize="A4"
                  label="Imprimer Avoir"
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-75 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  iconClassName="w-3.5 h-3.5"
                />
                <button
                  type="button"
                  onClick={() => setSelectedCreditNoteForPrint(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div id="ops-print-credit-note" className="p-8 text-slate-900 font-sans space-y-6 printable-doc overflow-y-auto flex-1 bg-white">
              <div className="flex justify-between items-start border-b border-slate-200 pb-6">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 tracking-wide uppercase">{shopInfo.name}</h1>
                  <p className="text-xs text-slate-500 mt-0.5">{shopInfo.address}, {shopInfo.postalCode} {shopInfo.city}</p>
                  <p className="text-xs text-slate-500">Tél : {shopInfo.phone} • Email : {shopInfo.email}</p>
                  {shopInfo.siret && <p className="text-xs font-mono text-slate-500">SIRET : {shopInfo.siret}</p>}
                </div>
                <div className="text-right">
                  <span className="inline-block px-3 py-1 rounded-lg bg-emerald-100 text-emerald-800 font-bold text-xs uppercase tracking-wider mb-2">
                    Avoir Client
                  </span>
                  <div className="text-xl font-mono font-black text-slate-900">{selectedCreditNoteForPrint.creditNumber}</div>
                  <div className="text-xs text-slate-500 mt-1">Date : {new Date(selectedCreditNoteForPrint.date).toLocaleDateString('fr-FR')}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-6 bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs">
                <div>
                  <span className="text-slate-400 uppercase font-bold text-[10px] block mb-1">Émis au bénéfice de :</span>
                  <div className="font-bold text-slate-900 text-sm">{selectedCreditNoteForPrint.clientName}</div>
                  {selectedCreditNoteForPrint.clientPhone && <div>Tél : {selectedCreditNoteForPrint.clientPhone}</div>}
                </div>
                <div>
                  <span className="text-slate-400 uppercase font-bold text-[10px] block mb-1">Facture d'Origine :</span>
                  <div className="font-mono font-bold text-slate-900">{selectedCreditNoteForPrint.originalInvoiceNumber || '—'}</div>
                  <div className="text-[11px] text-slate-600 mt-1">Motif : {selectedCreditNoteForPrint.reason}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold">
                    <tr>
                      <th className="py-3 px-4">Libellé du Document</th>
                      <th className="py-3 px-4 text-right">Montant Initial TTC</th>
                      <th className="py-3 px-4 text-right">Solde Disponible TTC</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono">
                    <tr>
                      <td className="py-4 px-4 font-sans font-medium text-slate-900">
                        Avoir / Compensation — {selectedCreditNoteForPrint.reason}
                      </td>
                      <td className="py-4 px-4 text-right">{selectedCreditNoteForPrint.amountTTC.toFixed(2)} €</td>
                      <td className="py-4 px-4 text-right font-bold text-emerald-700">
                        {selectedCreditNoteForPrint.remainingAmountTTC.toFixed(2)} €
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs text-slate-600 space-y-1">
                <div className="font-semibold text-slate-800">Conditions d'utilisation :</div>
                <p>
                  Cet avoir est utilisable en une ou plusieurs fois sur l'ensemble des prestations et produits de l'atelier, ou remboursable sur demande selon les conditions générales de vente.
                </p>
                <div className="text-[11px] text-slate-400 font-mono mt-2">
                  Émis par {selectedCreditNoteForPrint.createdBy} • Conforme NF525
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL : IMPRIMER BON D'ACHAT */}
      {selectedVoucherForPrint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 w-full max-w-2xl my-8 overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50 print:hidden shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
                  <TicketIcon className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm">Bon d'Achat N° {selectedVoucherForPrint.code}</h3>
                  <p className="text-xs text-slate-500">Chèque cadeau / Geste commercial atelier</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <PrintDocumentButton
                  targetId="ops-print-voucher"
                  documentTitle={`Bon_Achat_${selectedVoucherForPrint.code}`}
                  pageSize="A4"
                  label="Imprimer Bon"
                  className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-75 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer"
                  iconClassName="w-3.5 h-3.5"
                />
                <button
                  type="button"
                  onClick={() => setSelectedVoucherForPrint(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div id="ops-print-voucher" className="p-8 text-slate-900 font-sans space-y-6 printable-doc overflow-y-auto flex-1 bg-white">
              <div className="flex justify-between items-start border-b border-slate-200 pb-6">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 tracking-wide uppercase">{shopInfo.name}</h1>
                  <p className="text-xs text-slate-500 mt-0.5">{shopInfo.address}, {shopInfo.postalCode} {shopInfo.city}</p>
                  <p className="text-xs text-slate-500">Tél : {shopInfo.phone}</p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-3 py-1 rounded-lg bg-blue-100 text-blue-800 font-bold text-xs uppercase tracking-wider mb-2">
                    Bon d'Achat / Carte Cadeau
                  </span>
                  <div className="text-xl font-mono font-black text-blue-700">{selectedVoucherForPrint.code}</div>
                  <div className="text-xs text-slate-500 mt-1">Valide jusqu'au : {new Date(selectedVoucherForPrint.expiresAt).toLocaleDateString('fr-FR')}</div>
                </div>
              </div>

              <div className="p-6 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-2xl border border-blue-200 text-center space-y-3">
                <span className="text-xs font-bold text-blue-900 uppercase tracking-widest block">Valeur du Bon</span>
                <span className="text-4xl font-mono font-extrabold text-blue-700 block">
                  {selectedVoucherForPrint.initialAmount.toFixed(2)} €
                </span>
                <p className="text-xs text-blue-950 font-medium">
                  Bénéficiaire : <strong>{selectedVoucherForPrint.clientName || 'Au porteur'}</strong>
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4 text-xs text-slate-600 bg-slate-50 p-4 rounded-xl border border-slate-200">
                <div>
                  <span className="text-slate-400 font-bold text-[10px] uppercase block">Motif / Origine :</span>
                  <span className="font-semibold text-slate-900">{selectedVoucherForPrint.reason}</span>
                </div>
                <div>
                  <span className="text-slate-400 font-bold text-[10px] uppercase block">Solde Disponible :</span>
                  <span className="font-mono font-bold text-emerald-700">{selectedVoucherForPrint.remainingAmount.toFixed(2)} €</span>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 text-center border-t pt-4">
                Ce bon d'achat est présentable en boutique ou imputable directement sur votre prochain ticket de réparation.
              </div>
            </div>
          </div>
        </div>
      )}

      {emailTarget && (
        <SendDocumentEmailModal
          isOpen={Boolean(emailTarget)}
          onClose={() => setEmailTarget(null)}
          documentType={emailTarget.type}
          invoice={emailTarget.type === 'invoice' ? emailTarget.invoice : undefined}
          devis={emailTarget.type === 'devis' ? emailTarget.devis : undefined}
          shopInfo={shopInfo}
          currentUser={currentUser}
        />
      )}
    </div>
  );
};
