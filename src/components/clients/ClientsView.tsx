/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect } from 'react';
import { Client, SAVTicket, Invoice, StandaloneDevis } from '@/src/types';
import { api, computeFrTvaIntracom } from '@/src/services/api';
import { CompanySearchBox } from './CompanySearchBox';
import { PaginationBar } from '@/src/components/common/PaginationBar';
import {
  Users,
  Search,
  Plus,
  Download,
  Upload,
  UserX,
  Phone,
  Mail,
  MapPin,
  FileText,
  Clock,
  ShieldCheck,
  X,
  Check,
  Edit,
  Coins,
  Trash2,
  ArrowLeft,
  CreditCard,
  Gift,
  TrendingUp,
  Wrench,
  FileCheck,
  Calendar,
  AlertCircle,
  ExternalLink,
  RotateCcw,
  Building,
  UserCheck,
} from 'lucide-react';

interface ClientsViewProps {
  clients: Client[];
  tickets: SAVTicket[];
  onClientUpdated: () => void;
  onSelectTicket: (ticket: SAVTicket) => void;
}

type DetailTab =
  | 'synthese'
  | 'documents'
  | 'contacts'
  | 'tickets'
  | 'factures'
  | 'devis'
  | 'fidelite';

export const ClientsView: React.FC<ClientsViewProps> = ({
  clients,
  tickets,
  onClientUpdated,
  onSelectTicket,
}) => {
  // Navigation state: 'list' (Image 1) or 'detail' (Image 2)
  const [viewMode, setViewMode] = useState<'list' | 'detail'>('list');
  const [statusFilter, setStatusFilter] = useState<'active' | 'archived'>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<string>(
    clients.find((c) => c.lastName.toLowerCase().includes('martin'))?.id || clients[0]?.id || ''
  );
  const [selectedRowIds, setSelectedRowIds] = useState<string[]>([]);
  const [activeTab, setActiveTab] = useState<DetailTab>('synthese');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showCardModal, setShowCardModal] = useState(false);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [showDevisModal, setShowDevisModal] = useState(false);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [importText, setImportText] = useState('');
  const [loyaltyAdjustDelta, setLoyaltyAdjustDelta] = useState<string>('50');
  const [loyaltyAdjustReason, setLoyaltyAdjustReason] = useState<string>('');
  const [loyaltyRedeemPoints, setLoyaltyRedeemPoints] = useState<string>('100');
  const [loyaltyFeedback, setLoyaltyFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Selected client object
  const selectedClient = useMemo(() => {
    return clients.find((c) => c.id === selectedClientId) || clients[0] || null;
  }, [clients, selectedClientId]);

  const loyaltyBreakdown = useMemo(() => {
    if (!selectedClient) {
      return { totalSpent: 0, earnedPoints: 0, adjustmentPoints: 0, availablePoints: 0, euroValue: 0 };
    }
    return api.getClientLoyaltyBreakdown(selectedClient.id);
  }, [selectedClient, clients, tickets]);

  // Active / Archived counts
  const activeClients = useMemo(() => clients.filter((c) => !c.archived), [clients]);
  const archivedClients = useMemo(() => clients.filter((c) => !!c.archived), [clients]);

  // Filtered clients for list view
  const filteredClients = useMemo(() => {
    const source = statusFilter === 'active' ? activeClients : archivedClients;
    if (!searchQuery.trim()) return source;
    const q = searchQuery.toLowerCase().trim();
    return source.filter((c) => {
      const fullName = `${c.firstName} ${c.lastName}`.toLowerCase();
      const company = (c.company || '').toLowerCase();
      const phone = c.phone.toLowerCase();
      const email = c.email.toLowerCase();
      const city = (c.city || '').toLowerCase();
      const address = (c.address || '').toLowerCase();
      return (
        fullName.includes(q) ||
        company.includes(q) ||
        phone.includes(q) ||
        (c.secondaryPhone || '').toLowerCase().includes(q) ||
        email.includes(q) ||
        city.includes(q) ||
        address.includes(q)
      );
    });
  }, [statusFilter, activeClients, archivedClients, searchQuery]);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchQuery]);

  const paginatedClients = useMemo(
    () => filteredClients.slice((page - 1) * pageSize, page * pageSize),
    [filteredClients, page, pageSize]
  );

  // Forms
  const [newClient, setNewClient] = useState({
    clientType: 'particulier' as 'particulier' | 'professionnel',
    civility: 'M.' as 'M.' | 'Mme',
    firstName: '',
    lastName: '',
    company: '',
    siret: '',
    tvaIntracom: '',
    email: '',
    phone: '',
    secondaryPhone: '',
    address: '',
    addressComplement: '',
    postalCode: '',
    city: '',
    internalNotes: '',
  });

  const [editClientForm, setEditClientForm] = useState({
    clientType: 'particulier' as 'particulier' | 'professionnel',
    civility: 'M.' as 'M.' | 'Mme',
    firstName: '',
    lastName: '',
    company: '',
    siret: '',
    tvaIntracom: '',
    email: '',
    phone: '',
    secondaryPhone: '',
    address: '',
    addressComplement: '',
    postalCode: '',
    city: '',
    internalNotes: '',
  });

  // Fast Intake / Ticket Form
  const [fastTicketForm, setFastTicketForm] = useState(() => {
    const cats = api.getCategories();
    const cat = cats[0] || 'Console';
    const brs = api.getBrands(cat);
    const br = brs[0] || '';
    const mods = br ? api.getModels(br, cat) : [];
    return {
      category: cat,
      brand: br,
      model: mods[0] || '',
      problem: 'Écran cassé suite à chute',
      urgency: 'standard' as SAVTicket['urgency'],
      intakeFee: 20,
    };
  });

  // Fast Invoice Form
  const [fastInvoiceForm, setFastInvoiceForm] = useState({
    description: 'Remplacement écran OLED & main d\'œuvre',
    totalTTC: 149.0,
    paymentMethod: 'card' as Invoice['paymentMethod'],
    paymentStatus: 'paid' as Invoice['paymentStatus'],
  });

  // Fast Devis Form
  const [fastDevisForm, setFastDevisForm] = useState({
    description: 'Devis réparation connecteur de charge + batterie',
    totalTTC: 89.0,
    validityDays: 30,
  });

  // Client's associated items
  const clientTickets = useMemo(() => {
    if (!selectedClient) return [];
    return tickets.filter((t) => t.clientId === selectedClient.id);
  }, [tickets, selectedClient]);

  const clientInvoices = useMemo(() => {
    if (!selectedClient) return [];
    const all = api.getInvoices();
    return all.filter((inv) => inv.clientId === selectedClient.id || inv.clientName.toLowerCase().includes(selectedClient.lastName.toLowerCase()));
  }, [selectedClient, clients]);

  const clientDevis = useMemo(() => {
    if (!selectedClient) return [];
    const all = api.getDevisList();
    return all.filter((d) => d.clientId === selectedClient.id || d.clientName.toLowerCase().includes(selectedClient.lastName.toLowerCase()));
  }, [selectedClient, clients]);

  // Metrics for the 4 KPI cards (as requested in screenshot 2)
  const clientKPIs = useMemo(() => {
    if (!selectedClient) {
      return {
        caTotal: 0,
        paidCount: 0,
        enAttente: 0,
        pendingCount: 0,
        activeTicketsCount: 0,
        totalTicketsCount: 0,
        montantMoyen: 0,
      };
    }

    const paidInvoices = clientInvoices.filter((i) => i.paymentStatus === 'paid');
    const pendingInvoices = clientInvoices.filter((i) => i.paymentStatus === 'pending' || i.paymentStatus === 'overdue');
    const activeTickets = clientTickets.filter((t) => t.status !== 'closed');

    const ca = paidInvoices.reduce((acc, i) => acc + i.totalTTC, 0);
    const pending = pendingInvoices.reduce((acc, i) => acc + i.totalTTC, 0);
    const count = paidInvoices.length;
    const avg = count > 0 ? ca / count : (ca > 0 ? ca : 0);

    return {
      caTotal: ca,
      paidCount: count,
      enAttente: pending,
      pendingCount: pendingInvoices.length,
      activeTicketsCount: activeTickets.length,
      totalTicketsCount: clientTickets.length,
      montantMoyen: avg,
    };
  }, [selectedClient, clientInvoices, clientTickets]);

  // Open detailed client profile
  const handleOpenDetail = (client: Client) => {
    setSelectedClientId(client.id);
    setViewMode('detail');
    setActiveTab('synthese');
    setLoyaltyFeedback(null);
  };

  // Open edit modal
  const handleOpenEdit = (client: Client) => {
    setEditClientForm({
      clientType: client.clientType || (client.company ? 'professionnel' : 'particulier'),
      civility: client.civility || 'M.',
      firstName: client.firstName || '',
      lastName: client.lastName || '',
      company: client.company || '',
      siret: client.siret || '',
      tvaIntracom: client.tvaIntracom || computeFrTvaIntracom(client.siret) || '',
      email: client.email || '',
      phone: client.phone || '',
      secondaryPhone: client.secondaryPhone || '',
      address: client.address || '',
      addressComplement: client.addressComplement || '',
      postalCode: client.postalCode || '',
      city: client.city || '',
      internalNotes: client.internalNotes || '',
    });
    setShowEditModal(true);
  };

  // Save edited client
  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;

    if (editClientForm.clientType === 'professionnel') {
      if (!editClientForm.company.trim() || !editClientForm.phone.trim()) {
        alert('Veuillez renseigner la société et le téléphone principal du client professionnel.');
        return;
      }
    } else if (!editClientForm.firstName.trim() || !editClientForm.lastName.trim() || !editClientForm.phone.trim()) {
      alert('Veuillez renseigner au moins le prénom, le nom et le numéro de téléphone.');
      return;
    }

    try {
      api.updateClient(selectedClient.id, {
        clientType: editClientForm.clientType,
        civility: editClientForm.civility,
        firstName: editClientForm.firstName.trim(),
        lastName: editClientForm.lastName.trim(),
        company: editClientForm.clientType === 'professionnel' ? (editClientForm.company.trim() || undefined) : undefined,
        siret: editClientForm.clientType === 'professionnel' ? (editClientForm.siret.trim() || undefined) : undefined,
        tvaIntracom:
          editClientForm.clientType === 'professionnel'
            ? editClientForm.tvaIntracom.trim() || computeFrTvaIntracom(editClientForm.siret) || undefined
            : undefined,
        email: editClientForm.email.trim(),
        phone: editClientForm.phone.trim(),
        secondaryPhone: editClientForm.secondaryPhone.trim() || undefined,
        address: editClientForm.address.trim(),
        addressComplement: editClientForm.addressComplement.trim() || undefined,
        postalCode: editClientForm.postalCode.trim(),
        city: editClientForm.city.trim(),
        internalNotes: editClientForm.internalNotes.trim(),
      });

      setShowEditModal(false);
      onClientUpdated();
    } catch (err: any) {
      alert(err.message || 'Erreur lors de la modification');
    }
  };

  // Create new client
  const handleCreateClient = (e: React.FormEvent) => {
    e.preventDefault();
    if (newClient.clientType === 'professionnel') {
      if (!newClient.company.trim() || !newClient.phone.trim()) {
        alert('Veuillez renseigner la société et le téléphone principal du client professionnel.');
        return;
      }
    } else if (!newClient.firstName.trim() || !newClient.lastName.trim() || !newClient.phone.trim()) {
      alert('Veuillez renseigner au moins le prénom, le nom et le téléphone.');
      return;
    }

    const created = api.createClient({
      clientType: newClient.clientType,
      civility: newClient.civility,
      firstName: newClient.firstName.trim(),
      lastName: newClient.lastName.trim(),
      company: newClient.clientType === 'professionnel' ? (newClient.company.trim() || undefined) : undefined,
      siret: newClient.clientType === 'professionnel' ? (newClient.siret.trim() || undefined) : undefined,
      tvaIntracom:
        newClient.clientType === 'professionnel'
          ? newClient.tvaIntracom.trim() || computeFrTvaIntracom(newClient.siret) || undefined
          : undefined,
      email: newClient.email.trim(),
      phone: newClient.phone.trim(),
      secondaryPhone: newClient.secondaryPhone.trim() || undefined,
      address: newClient.address.trim(),
      addressComplement: newClient.addressComplement.trim() || undefined,
      postalCode: newClient.postalCode.trim(),
      city: newClient.city.trim(),
      internalNotes: newClient.internalNotes.trim(),
      rgpdConsentDate: new Date().toISOString(),
    });

    setSelectedClientId(created.id);
    setShowAddModal(false);
    onClientUpdated();
    handleOpenDetail(created);
  };

  // Delete client
  const handleDeleteClient = () => {
    if (!selectedClient) return;
    if (
      confirm(
        `Êtes-vous certain de vouloir supprimer définitivement le client "${selectedClient.firstName} ${selectedClient.lastName}" ?\nCette opération est irréversible.`
      )
    ) {
      api.deleteClient(selectedClient.id);
      onClientUpdated();
      setViewMode('list');
    }
  };

  // Anonymize client (RGPD Right to be forgotten)
  const handleAnonymize = () => {
    if (!selectedClient) return;
    if (
      confirm(
        `Confirmation Droit à l'oubli (RGPD Art. 17) :\n\nCette action va anonymiser irréversiblement les coordonnées de ce client (Nom, Téléphone, Email, Adresse), tout en conservant les traces comptables obligatoires.\n\nConfirmer ?`
      )
    ) {
      api.anonymizeClient(selectedClient.id);
      onClientUpdated();
    }
  };

  // Toggle archive
  const handleToggleArchive = () => {
    if (!selectedClient) return;
    const isNowArchived = api.toggleArchiveClient(selectedClient.id);
    onClientUpdated();
    alert(isNowArchived ? 'Client archivé avec succès.' : 'Client restauré dans les actifs.');
  };

  // Export RGPD JSON
  const handleExportRGPD = () => {
    if (!selectedClient) return;
    const data = {
      rgpdExportDate: new Date().toISOString(),
      reglementation: 'RGPD Art. 15 & 20 (Droit d\'accès et portabilité)',
      clientProfile: selectedClient,
      associatedTickets: clientTickets,
      associatedInvoices: clientInvoices,
      associatedDevis: clientDevis,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `export_rgpd_${selectedClient.lastName}_${selectedClient.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Export All Clients (CSV)
  const handleExportAllClientsCSV = () => {
    const headers = ['ID', 'Civilité', 'Nom', 'Prénom', 'Société', 'Téléphone', 'Email', 'Adresse', 'Code Postal', 'Ville', 'Points Fidélité'];
    const rows = clients.map((c) => [
      c.id,
      c.civility,
      c.lastName,
      c.firstName,
      c.company || '',
      c.phone,
      c.email,
      c.address,
      c.postalCode,
      c.city,
      c.loyaltyPoints,
    ]);
    const csvContent = [headers.join(';'), ...rows.map((r) => r.map((val) => `"${String(val).replace(/"/g, '""')}"`).join(';'))].join('\n');
    const blob = new Blob(['\ufeff' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `clients_savio_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Import Clients
  const handleImportClientsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!importText.trim()) return;
    try {
      let count = 0;
      if (importText.trim().startsWith('[') || importText.trim().startsWith('{')) {
        const parsed = JSON.parse(importText);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        for (const item of list) {
          api.createClient({
            civility: item.civility || 'M.',
            firstName: item.firstName || item.prenom || 'Prénom',
            lastName: item.lastName || item.nom || 'Nom',
            company: item.company || item.societe || undefined,
            siret: item.siret || undefined,
            email: item.email || '',
            phone: item.phone || item.telephone || '',
            address: item.address || item.adresse || '',
            postalCode: item.postalCode || item.codePostal || '',
            city: item.city || item.ville || '',
            internalNotes: item.internalNotes || '',
            rgpdConsentDate: new Date().toISOString(),
          });
          count++;
        }
      } else {
        // Simple CSV parse (lines)
        const lines = importText.split('\n').filter((l) => l.trim().length > 0);
        for (const line of lines) {
          const cols = line.split(/[,;\t]/).map((c) => c.replace(/^"|"$/g, '').trim());
          if (cols.length >= 2 && cols[0].toLowerCase() !== 'nom') {
            api.createClient({
              civility: 'M.',
              lastName: cols[0] || 'Nom',
              firstName: cols[1] || 'Prénom',
              phone: cols[2] || '',
              email: cols[3] || '',
              address: cols[4] || '',
              postalCode: cols[5] || '',
              city: cols[6] || '',
              company: cols[7] || undefined,
              rgpdConsentDate: new Date().toISOString(),
            });
            count++;
          }
        }
      }
      onClientUpdated();
      setShowImportModal(false);
      setImportText('');
      alert(`${count} client(s) importé(s) avec succès !`);
    } catch (err: any) {
      alert('Format d\'import invalide. Vérifiez vos données JSON ou CSV.');
    }
  };

  // Quick Ticket Creation
  const handleCreateFastTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    const ticket = api.createTicket({
      clientId: selectedClient.id,
      device: {
        category: fastTicketForm.category,
        brand: fastTicketForm.brand,
        model: fastTicketForm.model,
        aestheticCondition: 'Bon état général',
        accessoriesLeft: ['Chargeur'],
      },
      reportedProblem: fastTicketForm.problem,
      symptoms: [fastTicketForm.problem],
      urgency: fastTicketForm.urgency,
      intakeFee: Number(fastTicketForm.intakeFee),
    });
    setShowTicketModal(false);
    onClientUpdated();
    onSelectTicket(ticket);
  };

  // Quick Invoice Creation
  const handleCreateFastInvoice = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    const ttc = Number(fastInvoiceForm.totalTTC);
    const ht = Number((ttc / 1.2).toFixed(2));
    const tva = Number((ttc - ht).toFixed(2));

    api.createInvoice({
      date: new Date().toISOString().slice(0, 10),
      dueDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      clientId: selectedClient.id,
      clientName: `${selectedClient.civility} ${selectedClient.firstName} ${selectedClient.lastName}`,
      clientEmail: selectedClient.email,
      clientPhone: selectedClient.phone,
      clientAddress: `${selectedClient.address} ${selectedClient.postalCode} ${selectedClient.city}`.trim(),
      items: [
        {
          id: `item_${Date.now()}`,
          description: fastInvoiceForm.description,
          quantity: 1,
          unitPriceHT: ht,
          tvaRate: 20,
          totalHT: ht,
          totalTTC: ttc,
        },
      ],
      totalHT: ht,
      totalTVA: tva,
      totalTTC: ttc,
      paymentMethod: fastInvoiceForm.paymentMethod,
      paymentStatus: fastInvoiceForm.paymentStatus,
      paidAt: fastInvoiceForm.paymentStatus === 'paid' ? new Date().toISOString() : undefined,
      createdBy: api.getCurrentUser().name || 'Système',
    });

    setShowInvoiceModal(false);
    onClientUpdated();
  };

  // Quick Devis Creation
  const handleCreateFastDevis = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClient) return;
    const ttc = Number(fastDevisForm.totalTTC);
    const ht = Number((ttc / 1.2).toFixed(2));
    const tva = Number((ttc - ht).toFixed(2));

    api.createDevis({
      date: new Date().toISOString().slice(0, 10),
      validUntil: new Date(Date.now() + fastDevisForm.validityDays * 86400000).toISOString().slice(0, 10),
      clientId: selectedClient.id,
      clientName: `${selectedClient.civility} ${selectedClient.firstName} ${selectedClient.lastName}`,
      clientEmail: selectedClient.email,
      clientPhone: selectedClient.phone,
      items: [
        {
          id: `item_${Date.now()}`,
          description: fastDevisForm.description,
          quantity: 1,
          unitPriceHT: ht,
          tvaRate: 20,
          totalHT: ht,
          totalTTC: ttc,
        },
      ],
      totalHT: ht,
      totalTVA: tva,
      totalTTC: ttc,
      status: 'pending_signature',
      createdBy: api.getCurrentUser().name || 'Système',
    });

    setShowDevisModal(false);
    onClientUpdated();
  };

  // Row selection helper
  const toggleSelectRow = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedRowIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (selectedRowIds.length === filteredClients.length) {
      setSelectedRowIds([]);
    } else {
      setSelectedRowIds(filteredClients.map((c) => c.id));
    }
  };

  // Calculate points euro value: 1 pt = 0.05 € (e.g. 670 pts = 33,50 €)
  const getPointsEuroValue = (pts: number) => {
    return (pts * 0.05).toFixed(2).replace('.', ',');
  };

  return (
    <div className="space-y-5">
      {/* ============================================================== */}
      {/* MODE 1: LIST / DIRECTORY VIEW (Mirrors image_92368b99.png) */}
      {/* ============================================================== */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          {/* Header Row: Title & Top Action Buttons */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold text-slate-800 tracking-tight">
                Gérez vos clients
              </h1>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Exporter Button (Light green/mint) */}
              <button
                type="button"
                onClick={handleExportAllClientsCSV}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-100 hover:bg-emerald-200 text-emerald-800 border border-emerald-300 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Exporter</span>
              </button>

              {/* Importer des clients Button (Warm peach/amber) */}
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-semibold shadow-2xs transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Importer des clients</span>
              </button>

              {/* + Nouveau client Button (Royal blue) */}
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Nouveau client</span>
              </button>
            </div>
          </div>

          {/* Filter Bar: Actifs / Archivés Pills + Search Input */}
          <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-2xs flex flex-col md:flex-row md:items-center gap-3">
            {/* Status Pills */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Actifs Pill */}
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  statusFilter === 'active'
                    ? 'bg-blue-50 text-blue-700 border border-blue-200 shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-transparent'
                }`}
              >
                <span>Actifs</span>
                <span
                  className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                    statusFilter === 'active' ? 'bg-blue-100 text-blue-800' : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {activeClients.length}
                </span>
              </button>

              {/* Archivés Pill */}
              <button
                type="button"
                onClick={() => setStatusFilter('archived')}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  statusFilter === 'archived'
                    ? 'bg-slate-200 text-slate-900 border border-slate-300 shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-transparent'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5 text-slate-500" />
                <span>Archivés</span>
                <span className="px-1.5 py-0.2 rounded-full text-[11px] font-mono bg-slate-200 text-slate-600">
                  {archivedClients.length}
                </span>
              </button>
            </div>

            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                placeholder="Rechercher par nom, société, numéro, e-mail, ville..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full text-xs pl-9 pr-8 py-2 rounded-lg border border-slate-200 bg-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Table Container */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/60 text-slate-600 font-semibold text-[11px] uppercase tracking-wider">
                    <th className="py-3 px-4 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={selectedRowIds.length === filteredClients.length && filteredClients.length > 0}
                        onChange={toggleSelectAll}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <span>NOM / SOCIÉTÉ</span>
                        <span className="text-[10px] text-slate-400">↕</span>
                      </div>
                    </th>
                    <th className="py-3 px-4">TÉLÉPHONE</th>
                    <th className="py-3 px-4">EMAIL</th>
                    <th className="py-3 px-4">ADRESSE</th>
                    <th className="py-3 px-4 text-right">ACTION</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-700">
                  {filteredClients.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400 italic">
                        Aucun client trouvé pour cette recherche.
                      </td>
                    </tr>
                  ) : (
                    paginatedClients.map((client) => {
                      const isChecked = selectedRowIds.includes(client.id);
                      const displayName = client.company
                        ? client.company
                        : `${client.firstName} ${client.lastName}`;
                      const hasIndividualName = client.company && (client.firstName || client.lastName);

                      return (
                        <tr
                          key={client.id}
                          onClick={() => handleOpenDetail(client)}
                          className="hover:bg-blue-50/40 cursor-pointer transition-colors group"
                        >
                          <td
                            className="py-3.5 px-4 text-center"
                            onClick={(e) => toggleSelectRow(client.id, e)}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => {}}
                              className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                            />
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors flex items-center gap-2">
                              <span>{displayName}</span>
                              {client.anonymized && (
                                <span className="text-[10px] px-1.5 py-0.2 bg-amber-50 text-amber-800 rounded border border-amber-200">
                                  Anonymisé
                                </span>
                              )}
                              {client.archived && (
                                <span className="text-[10px] px-1.5 py-0.2 bg-slate-100 text-slate-700 rounded border border-slate-200">
                                  Archivé
                                </span>
                              )}
                            </div>
                            {hasIndividualName && (
                              <div className="text-[11px] text-slate-500">
                                Contact : {client.civility} {client.firstName} {client.lastName}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                            {client.phone || '-'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            {client.email || '-'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            {client.address ? (
                              <span>
                                {client.address}
                                {client.city ? `, ${client.postalCode} ${client.city}` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenDetail(client);
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold text-blue-600 hover:text-blue-800 bg-blue-50 hover:bg-blue-100 rounded-md border border-blue-200 transition-colors"
                            >
                              Fiche →
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer with Pagination */}
            <PaginationBar
              page={page}
              pageSize={pageSize}
              totalItems={filteredClients.length}
              onPageChange={setPage}
              onPageSizeChange={(next) => {
                setPageSize(next);
                setPage(1);
              }}
              itemLabel="clients"
            />
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODE 2: DETAILED CLIENT PROFILE (Mirrors image_a7f29f84.png) */}
      {/* ============================================================== */}
      {viewMode === 'detail' && selectedClient && (
        <div className="space-y-5">
          {/* Top Bar: Return Link & Action Buttons */}
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            {/* Left: Return & Identity */}
            <div>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className="inline-flex items-center gap-1.5 text-blue-600 hover:text-blue-800 text-xs font-semibold mb-2 transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Retour à la liste</span>
              </button>

              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                {selectedClient.company ? selectedClient.company : `${selectedClient.firstName} ${selectedClient.lastName}`}
              </h1>
              <p className="text-xs text-slate-500 font-medium mt-0.5">
                {selectedClient.clientType === 'professionnel' || selectedClient.company ? 'Professionnel' : 'Particulier'}
                {selectedClient.company && (selectedClient.firstName || selectedClient.lastName) && (
                  <span className="ml-2 text-slate-400 font-normal">
                    (Contact : {selectedClient.civility} {selectedClient.firstName} {selectedClient.lastName})
                  </span>
                )}
              </p>

              
            </div>

            {/* Right: Actions Buttons Grid */}
            <div className="flex flex-col items-end gap-2">
              {/* Primary Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
          






                {/* Modifier (Yellow/Stone) */}
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedClient)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 rounded-lg text-xs font-medium transition-colors"
                >
                  <Edit className="w-3.5 h-3.5" />
                  <span>Modifier</span>
                </button>

                {/* Supprimer (Light Red) */}
                <button
                  type="button"
                  onClick={handleDeleteClient}
                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 rounded-lg text-xs font-medium transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer</span>
                </button>
                 <button
                  type="button"
                  onClick={handleExportRGPD}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-blue-600" />
                  <span>Export RGPD</span>
                </button>

                <button
                  type="button"
                  onClick={handleAnonymize}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-medium transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5 text-amber-600" />
                  <span>Effacer données</span>
                </button>
              </div>

            
            </div>
          </div>

          {/* Navigation Tabs (Mirrors Image 2 tab bar) */}
          <div className="border-b border-slate-200">
            <nav className="flex items-center gap-2 sm:gap-6 overflow-x-auto text-xs font-semibold py-1">
              {/* Synthèse */}
              <button
                type="button"
                onClick={() => setActiveTab('synthese')}
                className={`flex items-center gap-1.5 py-2 px-1 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === 'synthese'
                    ? 'border-blue-600 text-blue-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Synthèse</span>
              </button>

              {/* Documents & notes */}
              <button
                type="button"
                onClick={() => setActiveTab('documents')}
                className={`flex items-center gap-1.5 py-2 px-1 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === 'documents'
                    ? 'border-blue-600 text-blue-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileCheck className="w-4 h-4" />
                <span>Documents & notes</span>
              </button>

              {/* Contacts */}
              <button
                type="button"
                onClick={() => setActiveTab('contacts')}
                className={`flex items-center gap-1.5 py-2 px-1 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === 'contacts'
                    ? 'border-blue-600 text-blue-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Contacts</span>
              </button>

              {/* Tickets */}
              <button
                type="button"
                onClick={() => setActiveTab('tickets')}
                className={`flex items-center gap-1.5 py-2 px-1 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === 'tickets'
                    ? 'border-blue-600 text-blue-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Wrench className="w-4 h-4" />
                <span>Tickets ({clientTickets.length})</span>
              </button>



              {/* Factures */}
              <button
                type="button"
                onClick={() => setActiveTab('factures')}
                className={`flex items-center gap-1.5 py-2 px-1 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === 'factures'
                    ? 'border-blue-600 text-blue-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <TrendingUp className="w-4 h-4" />
                <span>Factures ({clientInvoices.length})</span>
              </button>

              {/* Devis */}
              <button
                type="button"
                onClick={() => setActiveTab('devis')}
                className={`flex items-center gap-1.5 py-2 px-1 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === 'devis'
                    ? 'border-blue-600 text-blue-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>Devis ({clientDevis.length})</span>
              </button>

              {/* Fidélité */}
              <button
                type="button"
                onClick={() => setActiveTab('fidelite')}
                className={`flex items-center gap-1.5 py-2 px-1 border-b-2 whitespace-nowrap transition-colors ${
                  activeTab === 'fidelite'
                    ? 'border-blue-600 text-blue-700 font-bold'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <Gift className="w-4 h-4" />
                <span>Fidélité</span>
              </button>
            </nav>
          </div>

          {/* TAB 1: SYNTHÈSE (Main View Framed in Red in Screenshot 2) */}
          {activeTab === 'synthese' && (
            <div className="space-y-6">
              {/* 4 KPI CARDS (Framed in Red in User Reference Screenshot 2) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {/* 1. CA Total (Emerald Green) */}
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div className="flex items-center gap-2 text-slate-800 text-xs font-semibold">
                    <TrendingUp className="w-4 h-4 text-slate-600" />
                    <span>CA Total</span>
                  </div>
                  <div className="my-2.5">
                    <span className="text-2xl font-bold font-mono text-slate-950">
                      {clientKPIs.caTotal.toFixed(2).replace('.', ',')} €
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 font-medium">
                    {clientKPIs.paidCount} facture{clientKPIs.paidCount > 1 ? 's' : ''} payée{clientKPIs.paidCount > 1 ? 's' : ''}
                  </div>
                </div>

                {/* 2. En attente (Peach / Amber) */}
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div className="flex items-center gap-2 text-slate-800 text-xs font-semibold">
                    <FileText className="w-4 h-4 text-slate-600" />
                    <span>En attente</span>
                  </div>
                  <div className="my-2.5">
                    <span className="text-2xl font-bold font-mono text-slate-950">
                      {clientKPIs.enAttente.toFixed(2).replace('.', ',')} €
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 font-medium">
                    {clientKPIs.pendingCount} facture(s)
                  </div>
                </div>

                {/* 3. Tickets actifs (Light Blue) */}
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div className="flex items-center gap-2 text-slate-800 text-xs font-semibold">
                    <FileCheck className="w-4 h-4 text-slate-600" />
                    <span>Tickets actifs</span>
                  </div>
                  <div className="my-2.5">
                    <span className="text-2xl font-bold font-mono text-slate-950">
                      {clientKPIs.activeTicketsCount}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 font-medium">
                    {clientKPIs.totalTicketsCount} ticket(s) au total
                  </div>
                </div>

                {/* 4. Montant moyen (Light Purple) */}
                <div className="p-4 rounded-2xl bg-slate-50/90 border border-slate-200/90 shadow-2xs flex flex-col justify-between">
                  <div className="flex items-center gap-2 text-slate-800 text-xs font-semibold">
                    <TrendingUp className="w-4 h-4 text-slate-600" />
                    <span>Montant moyen</span>
                  </div>
                  <div className="my-2.5">
                    <span className="text-2xl font-bold font-mono text-slate-950">
                      {clientKPIs.montantMoyen.toFixed(2).replace('.', ',')} €
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 font-medium">
                    par facture
                  </div>
                </div>
              </div>

              {/* Section Informations (Exact Layout from Screenshot 2) */}
              <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 space-y-5">
                <h2 className="text-sm font-bold text-slate-800">
                  Informations
                </h2>

                {/* IDENTITÉ */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    IDENTITÉ
                  </div>
                  <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5">
                    <div className="text-[10px] text-slate-400 font-medium">Nom complet</div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      {selectedClient.civility} {selectedClient.firstName} {selectedClient.lastName}
                    </div>
                    {selectedClient.company && (
                      <div className="text-xs text-slate-600 mt-1 flex items-center gap-2">
                        <Building className="w-3.5 h-3.5 text-slate-400" />
                        <span>{selectedClient.company}</span>
                        {selectedClient.siret && (
                          <span className="font-mono text-slate-400">(SIRET: {selectedClient.siret})</span>
                        )}
                        {(selectedClient.tvaIntracom || computeFrTvaIntracom(selectedClient.siret)) && (
                          <span className="font-mono text-slate-400">
                            (TVA: {selectedClient.tvaIntracom || computeFrTvaIntracom(selectedClient.siret)})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* CONTACTS */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    CONTACTS
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {/* Téléphone box */}
                    <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 flex items-start gap-3">
                      <Phone className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[10px] text-slate-400 font-medium">Téléphone(s)</div>
                        <div className="text-xs font-mono font-semibold text-slate-600 mt-0.5">
                          {selectedClient.phone || 'Non renseigné'}
                        </div>
                        {selectedClient.secondaryPhone && (
                          <div className="text-xs font-mono text-slate-500 mt-0.5">
                            Tél. 2 : {selectedClient.secondaryPhone}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Email box */}
                    <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 flex items-start gap-3">
                      <Mail className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[10px] text-slate-400 font-medium">Email</div>
                        <div className="text-xs font-medium text-slate-800 mt-0.5">
                          {selectedClient.email || 'Non renseigné'}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ADRESSE */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                    ADRESSE
                  </div>
                  <div className="bg-slate-50/70 border border-slate-200 rounded-xl p-3.5 flex items-start gap-3">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    <div>
                      {selectedClient.address || selectedClient.addressComplement ? (
                        <>
                          {selectedClient.address && (
                            <div className="text-xs font-medium text-slate-900">
                              {selectedClient.address}
                            </div>
                          )}
                          {selectedClient.addressComplement && (
                            <div className="text-xs text-slate-600 mt-0.5">
                              {selectedClient.addressComplement}
                            </div>
                          )}
                          {(selectedClient.postalCode || selectedClient.city) && (
                            <div className="text-xs text-slate-600 mt-0.5">
                              {selectedClient.postalCode} {selectedClient.city}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="text-xs text-slate-400 italic">
                          Aucune adresse postale renseignée
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* RGPD & Notes Internes */}
                <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Consentement RGPD validé le {new Date(selectedClient.rgpdConsentDate).toLocaleDateString('fr-FR')}</span>
                  </div>
                  <div>
                    Archivage fiscal conforme 10 ans (NF525)
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: DOCUMENTS & NOTES */}
          {activeTab === 'documents' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              <div>
                <h3 className="text-sm font-bold text-slate-900 mb-1">Notes Internes Atelier</h3>
                <p className="text-xs text-slate-500 mb-3">
                  Ces notes ne sont visibles que par votre équipe et ne figurent sur aucun document client.
                </p>
                <textarea
                  rows={4}
                  value={selectedClient.internalNotes || ''}
                  onChange={(e) => {
                    api.updateClient(selectedClient.id, { internalNotes: e.target.value });
                    onClientUpdated();
                  }}
                  placeholder="Notes, historique relationnel, consignes spéciales ou préférences..."
                  className="w-full text-xs p-3 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
                />
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h3 className="text-sm font-bold text-slate-900">Pièces Jointes & Contrats</h3>
                <div className="border border-dashed border-slate-300 rounded-xl p-6 text-center text-xs text-slate-500 hover:border-blue-400 hover:bg-blue-50/20 cursor-pointer transition-colors">
                  <Upload className="w-6 h-6 text-slate-400 mx-auto mb-2" />
                  <p className="font-semibold text-slate-800">Glissez-déposez vos fichiers ici</p>
                  <p className="text-slate-400 mt-1">Devis signé, carte grise, pièce d'identité ou justificatif de domicile (PDF, PNG, JPG)</p>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: CONTACTS */}
          {activeTab === 'contacts' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">Coordonnées et Contacts Liés</h3>
                <button
                  type="button"
                  onClick={() => handleOpenEdit(selectedClient)}
                  className="px-3 py-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition-colors"
                >
                  Modifier les coordonnées
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-blue-600" />
                    <span>Contact Principal</span>
                  </div>
                  <div className="text-slate-700">
                    {selectedClient.civility} {selectedClient.firstName} {selectedClient.lastName}
                  </div>
                  <div className="text-slate-500 font-mono">Tél : {selectedClient.phone}</div>
                  <div className="text-slate-500">Email : {selectedClient.email || 'Aucun'}</div>
                </div>

                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                  <div className="font-semibold text-slate-900 flex items-center gap-2">
                    <Building className="w-4 h-4 text-slate-600" />
                    <span>Entreprise / Facturation</span>
                  </div>
                  <div className="text-slate-700">
                    {selectedClient.company || 'Particulier'}
                  </div>
                  {selectedClient.siret && (
                    <div className="text-slate-500 font-mono">SIRET : {selectedClient.siret}</div>
                  )}
                  {(selectedClient.tvaIntracom || computeFrTvaIntracom(selectedClient.siret)) && (
                    <div className="text-slate-500 font-mono">
                      TVA Intracom : {selectedClient.tvaIntracom || computeFrTvaIntracom(selectedClient.siret)}
                    </div>
                  )}
                  <div className="text-slate-500">
                    Adresse : {selectedClient.address} {selectedClient.postalCode} {selectedClient.city}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: TICKETS (SAV) */}
          {activeTab === 'tickets' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Dossiers de Réparation SAV ({clientTickets.length})
                </h3>

              </div>

              {clientTickets.length === 0 ? (
                <div className="text-center py-12 text-slate-400 italic text-xs border border-dashed border-slate-200 rounded-xl">
                  Aucun ticket SAV ouvert pour ce client.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {clientTickets.map((t) => (
                    <div
                      key={t.id}
                      onClick={() => onSelectTicket(t)}
                      className="py-3 px-2 flex items-center justify-between hover:bg-slate-50 rounded-lg cursor-pointer transition-colors text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">{t.code}</span>
                          <span className="text-slate-700 font-medium">
                            {t.device.brand} {t.device.model}
                          </span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            t.status === 'closed'
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-blue-100 text-blue-800'
                          }`}>
                            {t.status.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1 italic">
                          "{t.reportedProblem}"
                        </div>
                      </div>

                      <div className="text-right">
                        <div className="font-mono font-bold text-slate-900">
                          {t.totalTTC.toFixed(2)} € TTC
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(t.createdAt).toLocaleDateString('fr-FR')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          

          {/* TAB 6: FACTURES */}
          {activeTab === 'factures' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Factures ({clientInvoices.length})
                </h3>

              </div>

              {clientInvoices.length === 0 ? (
                <div className="text-center py-12 text-slate-400 italic text-xs border border-dashed border-slate-200 rounded-xl">
                  Aucune facture enregistrée pour ce client.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {clientInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="py-3 px-2 flex items-center justify-between hover:bg-slate-50 rounded-lg text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">{inv.invoiceNumber}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            inv.paymentStatus === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {inv.paymentStatus === 'paid' ? 'Payée' : 'En attente'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Émise le {new Date(inv.date).toLocaleDateString('fr-FR')} · {inv.items.length} ligne(s)
                        </div>
                      </div>

                      <div className="text-right font-mono">
                        <div className="font-bold text-slate-900">{inv.totalTTC.toFixed(2)} €</div>
                        <div className="text-[10px] text-slate-400 font-sans">
                          Règlement: {inv.paymentMethod}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 7: DEVIS */}
          {activeTab === 'devis' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">
                  Devis ({clientDevis.length})
                </h3>
              </div>

              {clientDevis.length === 0 ? (
                <div className="text-center py-12 text-slate-400 italic text-xs border border-dashed border-slate-200 rounded-xl">
                  Aucun devis en cours pour ce client.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {clientDevis.map((d) => (
                    <div
                      key={d.id}
                      className="py-3 px-2 flex items-center justify-between hover:bg-slate-50 rounded-lg text-xs"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900">{d.devisNumber}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            d.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : d.status === 'rejected'
                              ? 'bg-rose-100 text-rose-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}>
                            {d.status.toUpperCase()}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Valable jusqu'au {new Date(d.validUntil).toLocaleDateString('fr-FR')}
                        </div>
                      </div>

                      <div className="text-right font-mono">
                        <div className="font-bold text-slate-900">{d.totalTTC.toFixed(2)} €</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 8: FIDÉLITÉ */}
          {activeTab === 'fidelite' && (
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Solde & Avantages Fidélité</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    1 € dépensé par ce client (atelier, factures, caisse) = 1 point fidélité. Chaque tranche de 20 points = 1,00 € de remise.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCardModal(true)}
                  className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg flex items-center gap-1.5 transition-colors self-start sm:self-auto"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Gérer la carte</span>
                </button>
              </div>

              {/* Solde principal */}
              <div className="p-4 bg-gradient-to-r from-rose-50/80 via-white to-amber-50/60 rounded-xl border border-rose-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-2">
                    <Gift className="w-4 h-4 text-rose-600" />
                    <span>Solde actuel : {selectedClient.loyaltyPoints} points</span>
                  </div>
                  <div className="text-xs text-slate-600 mt-1">
                    Valeur de remise applicable en caisse :{' '}
                    <strong className="text-slate-900 font-mono">
                      {getPointsEuroValue(selectedClient.loyaltyPoints)} €
                    </strong>
                  </div>
                </div>

                {/* Détail calcul strict par client */}
                <div className="grid grid-cols-3 gap-2 text-center bg-white/90 border border-rose-100 rounded-lg px-3 py-2 text-[11px]">
                  <div>
                    <div className="text-slate-400 font-medium">Dépenses client</div>
                    <div className="font-bold font-mono text-slate-800">
                      {loyaltyBreakdown.totalSpent.toFixed(2).replace('.', ',')} €
                    </div>
                  </div>
                  <div className="border-x border-slate-100 px-2">
                    <div className="text-slate-400 font-medium">Acquis</div>
                    <div className="font-bold font-mono text-emerald-700">
                      +{loyaltyBreakdown.earnedPoints} pts
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium">Ajust./Utilisés</div>
                    <div
                      className={`font-bold font-mono ${
                        loyaltyBreakdown.adjustmentPoints >= 0 ? 'text-blue-700' : 'text-amber-700'
                      }`}
                    >
                      {loyaltyBreakdown.adjustmentPoints >= 0
                        ? `+${loyaltyBreakdown.adjustmentPoints}`
                        : loyaltyBreakdown.adjustmentPoints}{' '}
                      pts
                    </div>
                  </div>
                </div>
              </div>

              {loyaltyFeedback && (
                <div
                  className={`p-3 rounded-lg border text-xs flex items-center justify-between ${
                    loyaltyFeedback.type === 'success'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  <span>{loyaltyFeedback.text}</span>
                  <button
                    type="button"
                    onClick={() => setLoyaltyFeedback(null)}
                    className="text-current opacity-70 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Actions : Ajustement manuel & Conversion en bon d'achat */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                  <div className="text-xs font-bold text-slate-800">Ajuster le solde de points</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Nombre de points
                      </label>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        value={loyaltyAdjustDelta}
                        onChange={(e) => setLoyaltyAdjustDelta(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Motif (optionnel)
                      </label>
                      <input
                        type="text"
                        value={loyaltyAdjustReason}
                        onChange={(e) => setLoyaltyAdjustReason(e.target.value)}
                        placeholder="Ex : Geste commercial..."
                        className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const qty = Math.floor(Number(loyaltyAdjustDelta) || 0);
                        if (qty <= 0) {
                          setLoyaltyFeedback({ type: 'error', text: 'Saisissez un nombre de points supérieur à 0.' });
                          return;
                        }
                        api.adjustClientLoyaltyPoints(
                          selectedClient.id,
                          qty,
                          loyaltyAdjustReason || 'Crédit manuel de points fidélité'
                        );
                        setLoyaltyAdjustReason('');
                        setLoyaltyFeedback({ type: 'success', text: `+${qty} points crédités sur le compte de ${selectedClient.firstName} ${selectedClient.lastName}.` });
                        onClientUpdated();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-2xs transition-colors"
                    >
                      + Ajouter points
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const qty = Math.floor(Number(loyaltyAdjustDelta) || 0);
                        if (qty <= 0) {
                          setLoyaltyFeedback({ type: 'error', text: 'Saisissez un nombre de points supérieur à 0.' });
                          return;
                        }
                        if (selectedClient.loyaltyPoints <= 0) {
                          setLoyaltyFeedback({ type: 'error', text: 'Le solde de points est déjà à 0.' });
                          return;
                        }
                        api.adjustClientLoyaltyPoints(
                          selectedClient.id,
                          -qty,
                          loyaltyAdjustReason || 'Déduction manuelle de points fidélité'
                        );
                        setLoyaltyAdjustReason('');
                        setLoyaltyFeedback({ type: 'success', text: `-${Math.min(qty, selectedClient.loyaltyPoints)} points déduits du compte.` });
                        onClientUpdated();
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shadow-2xs transition-colors"
                    >
                      - Déduire points
                    </button>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                  <div className="text-xs font-bold text-slate-800">Convertir en bon d'achat caisse / SAV</div>
                  <p className="text-[11px] text-slate-500">
                    Transformez des points disponibles en bon d'achat nominatif utilisable immédiatement en caisse ou sur un dossier SAV.
                  </p>
                  <div className="flex items-end gap-2">
                    <div className="flex-1">
                      <label className="text-[11px] font-medium text-slate-600 block mb-1">
                        Points à convertir (min. 20 pts = 1,00 €)
                      </label>
                      <input
                        type="number"
                        min="20"
                        step="20"
                        max={Math.max(20, selectedClient.loyaltyPoints)}
                        value={loyaltyRedeemPoints}
                        onChange={(e) => setLoyaltyRedeemPoints(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={selectedClient.loyaltyPoints < 20}
                      onClick={() => {
                        try {
                          const pts = Math.floor(Number(loyaltyRedeemPoints) || 0);
                          const { voucher } = api.redeemClientLoyaltyPoints(selectedClient.id, pts);
                          setLoyaltyFeedback({
                            type: 'success',
                            text: `Bon d'achat ${voucher.code} de ${voucher.initialAmount.toFixed(2)} € créé (${pts} points utilisés).`,
                          });
                          onClientUpdated();
                        } catch (err: any) {
                          setLoyaltyFeedback({
                            type: 'error',
                            text: err?.message || 'Impossible de convertir les points.',
                          });
                        }
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shadow-2xs transition-colors whitespace-nowrap"
                    >
                      Générer bon ({((Math.floor(Number(loyaltyRedeemPoints) || 0)) * 0.05).toFixed(2).replace('.', ',')} €)
                    </button>
                  </div>
                </div>
              </div>

              {/* Historique des mouvements de fidélité */}
              {selectedClient.loyaltyHistory && selectedClient.loyaltyHistory.length > 0 && (
                <div className="pt-3 border-t border-slate-100 space-y-2">
                  <div className="text-xs font-bold text-slate-700">Historique des ajustements & utilisations</div>
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white">
                    {selectedClient.loyaltyHistory.slice(0, 10).map((entry) => (
                      <div key={entry.id} className="px-3 py-2 flex items-center justify-between text-xs gap-3">
                        <div>
                          <div className="font-medium text-slate-800">{entry.reason}</div>
                          <div className="text-[11px] text-slate-400">
                            {new Date(entry.date).toLocaleString('fr-FR')} • par {entry.author}
                          </div>
                        </div>
                        <span
                          className={`font-mono font-bold whitespace-nowrap ${
                            entry.delta >= 0 ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {entry.delta >= 0 ? `+${entry.delta}` : entry.delta} pts
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* MODALS */}
      {/* ============================================================== */}

      {/* 1. Modal: Nouveau Client */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">Créer un Nouveau Client</h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateClient} className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {/* Type de client adaptatif */}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <span className="font-semibold text-slate-700">Type de client</span>
                <div className="inline-grid grid-cols-2 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setNewClient({ ...newClient, clientType: 'particulier' })}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-all ${
                      newClient.clientType === 'particulier'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Particulier
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewClient({ ...newClient, clientType: 'professionnel' })}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-all ${
                      newClient.clientType === 'professionnel'
                        ? 'bg-white text-blue-700 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Professionnel
                  </button>
                </div>
              </div>

              {newClient.clientType === 'professionnel' && (
                <>
                  <CompanySearchBox
                    variant="light"
                    label="Rechercher une entreprise (Nom, SIREN ou SIRET)"
                    placeholder="Nom de l'entreprise ou n° SIRET..."
                    onSelect={(company) => {
                      setNewClient((prev) => ({
                        ...prev,
                        company: company.commercialName || company.name || prev.company,
                        siret: company.siret || prev.siret,
                        tvaIntracom:
                          company.tvaIntracom || computeFrTvaIntracom(company.siret || prev.siret) || prev.tvaIntracom,
                        address: company.address || prev.address,
                        addressComplement: company.addressComplement || prev.addressComplement,
                        postalCode: company.postalCode || prev.postalCode,
                        city: company.city || prev.city,
                        firstName: prev.firstName.trim() ? prev.firstName : company.dirigeantFirstName || '',
                        lastName: prev.lastName.trim() ? prev.lastName : company.dirigeantLastName || '',
                      }));
                    }}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 mb-1">Société / Raison sociale *</label>
                    <input
                      type="text"
                      required
                      placeholder="ex: SAS Pixelune"
                      value={newClient.company}
                      onChange={(e) => setNewClient({ ...newClient, company: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Numéro SIRET</label>
                    <input
                      type="text"
                      placeholder="ex: 123 456 789 00012"
                      value={newClient.siret}
                      onChange={(e) => {
                        const val = e.target.value;
                        const autoTva = computeFrTvaIntracom(val);
                        setNewClient((prev) => ({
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
                      value={newClient.tvaIntracom}
                      onChange={(e) => setNewClient({ ...newClient, tvaIntracom: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                    />
                  </div>
                </div>
                </>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClient.clientType === 'professionnel' ? 'Civilité référent' : 'Civilité'}
                  </label>
                  <select
                    value={newClient.civility}
                    onChange={(e) => setNewClient({ ...newClient, civility: e.target.value as 'M.' | 'Mme' })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  >
                    <option value="M.">M.</option>
                    <option value="Mme">Mme</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClient.clientType === 'professionnel' ? 'Prénom contact' : 'Prénom *'}
                  </label>
                  <input
                    type="text"
                    required={newClient.clientType === 'particulier'}
                    value={newClient.firstName}
                    onChange={(e) => setNewClient({ ...newClient, firstName: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClient.clientType === 'professionnel' ? 'Nom contact' : 'Nom *'}
                  </label>
                  <input
                    type="text"
                    required={newClient.clientType === 'particulier'}
                    value={newClient.lastName}
                    onChange={(e) => setNewClient({ ...newClient, lastName: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClient.clientType === 'professionnel' ? 'Téléphone principal (Pro) *' : 'Téléphone 1 *'}
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="ex: +33 6 12 34 56 78"
                    value={newClient.phone}
                    onChange={(e) => setNewClient({ ...newClient, phone: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClient.clientType === 'professionnel' ? 'Téléphone 2 (Direct / Mobile)' : 'Téléphone 2 (optionnel)'}
                  </label>
                  <input
                    type="tel"
                    placeholder="ex: 01 23 45 67 89"
                    value={newClient.secondaryPhone}
                    onChange={(e) => setNewClient({ ...newClient, secondaryPhone: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">
                  {newClient.clientType === 'professionnel' ? 'Email professionnel / facturation' : 'Adresse Email'}
                </label>
                <input
                  type="email"
                  placeholder="ex: client@domaine.fr"
                  value={newClient.email}
                  onChange={(e) => setNewClient({ ...newClient, email: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {newClient.clientType === 'professionnel' ? 'Adresse du siège' : 'Adresse Postale'}
                  </label>
                  <input
                    type="text"
                    placeholder="ex: 8 rue Mercière"
                    value={newClient.address}
                    onChange={(e) => setNewClient({ ...newClient, address: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Complément d'adresse</label>
                  <input
                    type="text"
                    placeholder={
                      newClient.clientType === 'professionnel'
                        ? 'ex: ZA Nord, Bât. B, Service IT'
                        : 'ex: Bât. A, Étage 3, Digicode...'
                    }
                    value={newClient.addressComplement}
                    onChange={(e) => setNewClient({ ...newClient, addressComplement: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Code Postal</label>
                  <input
                    type="text"
                    placeholder="ex: 69002"
                    value={newClient.postalCode}
                    onChange={(e) => setNewClient({ ...newClient, postalCode: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Ville</label>
                  <input
                    type="text"
                    placeholder="ex: Lyon"
                    value={newClient.city}
                    onChange={(e) => setNewClient({ ...newClient, city: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Notes Internes</label>
                <textarea
                  rows={2}
                  placeholder="Observations sur le client..."
                  value={newClient.internalNotes}
                  onChange={(e) => setNewClient({ ...newClient, internalNotes: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                >
                  Enregistrer Client
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 2. Modal: Modifier Client */}
      {showEditModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">Modifier la Fiche Client</h2>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-6 space-y-4 text-xs max-h-[75vh] overflow-y-auto">
              {/* Type de client adaptatif */}
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200">
                <span className="font-semibold text-slate-700">Type de client</span>
                <div className="inline-grid grid-cols-2 p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setEditClientForm({ ...editClientForm, clientType: 'particulier' })}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-all ${
                      editClientForm.clientType === 'particulier'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Particulier
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditClientForm({ ...editClientForm, clientType: 'professionnel' })}
                    className={`px-3 py-1.5 rounded-md font-semibold transition-all ${
                      editClientForm.clientType === 'professionnel'
                        ? 'bg-white text-blue-700 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    Professionnel
                  </button>
                </div>
              </div>

              {editClientForm.clientType === 'professionnel' && (
                <>
                  <CompanySearchBox
                    variant="light"
                    label="Rechercher une entreprise (Nom, SIREN ou SIRET)"
                    placeholder="Nom de l'entreprise ou n° SIRET..."
                    onSelect={(company) => {
                      setEditClientForm((prev) => ({
                        ...prev,
                        company: company.commercialName || company.name || prev.company,
                        siret: company.siret || prev.siret,
                        tvaIntracom:
                          company.tvaIntracom || computeFrTvaIntracom(company.siret || prev.siret) || prev.tvaIntracom,
                        address: company.address || prev.address,
                        addressComplement: company.addressComplement || prev.addressComplement,
                        postalCode: company.postalCode || prev.postalCode,
                        city: company.city || prev.city,
                        firstName: prev.firstName.trim() ? prev.firstName : company.dirigeantFirstName || '',
                        lastName: prev.lastName.trim() ? prev.lastName : company.dirigeantLastName || '',
                      }));
                    }}
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-slate-600 mb-1">Société / Raison sociale *</label>
                    <input
                      type="text"
                      required
                      value={editClientForm.company}
                      onChange={(e) => setEditClientForm({ ...editClientForm, company: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Numéro SIRET</label>
                    <input
                      type="text"
                      value={editClientForm.siret}
                      onChange={(e) => {
                        const val = e.target.value;
                        const autoTva = computeFrTvaIntracom(val);
                        setEditClientForm((prev) => ({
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
                      value={editClientForm.tvaIntracom}
                      onChange={(e) => setEditClientForm({ ...editClientForm, tvaIntracom: e.target.value })}
                      className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                    />
                  </div>
                </div>
                </>
              )}

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {editClientForm.clientType === 'professionnel' ? 'Civilité référent' : 'Civilité'}
                  </label>
                  <select
                    value={editClientForm.civility}
                    onChange={(e) => setEditClientForm({ ...editClientForm, civility: e.target.value as 'M.' | 'Mme' })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  >
                    <option value="M.">M.</option>
                    <option value="Mme">Mme</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {editClientForm.clientType === 'professionnel' ? 'Prénom contact' : 'Prénom *'}
                  </label>
                  <input
                    type="text"
                    required={editClientForm.clientType === 'particulier'}
                    value={editClientForm.firstName}
                    onChange={(e) => setEditClientForm({ ...editClientForm, firstName: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {editClientForm.clientType === 'professionnel' ? 'Nom contact' : 'Nom *'}
                  </label>
                  <input
                    type="text"
                    required={editClientForm.clientType === 'particulier'}
                    value={editClientForm.lastName}
                    onChange={(e) => setEditClientForm({ ...editClientForm, lastName: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {editClientForm.clientType === 'professionnel' ? 'Téléphone principal (Pro) *' : 'Téléphone 1 *'}
                  </label>
                  <input
                    type="tel"
                    required
                    value={editClientForm.phone}
                    onChange={(e) => setEditClientForm({ ...editClientForm, phone: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">
                    {editClientForm.clientType === 'professionnel' ? 'Téléphone 2 (Direct / Mobile)' : 'Téléphone 2 (optionnel)'}
                  </label>
                  <input
                    type="tel"
                    value={editClientForm.secondaryPhone}
                    onChange={(e) => setEditClientForm({ ...editClientForm, secondaryPhone: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">
                  {editClientForm.clientType === 'professionnel' ? 'Email professionnel / facturation' : 'Email'}
                </label>
                <input
                  type="email"
                  value={editClientForm.email}
                  onChange={(e) => setEditClientForm({ ...editClientForm, email: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">
                    {editClientForm.clientType === 'professionnel' ? 'Adresse du siège' : 'Adresse Postale'}
                  </label>
                  <input
                    type="text"
                    value={editClientForm.address}
                    onChange={(e) => setEditClientForm({ ...editClientForm, address: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Complément d'adresse</label>
                  <input
                    type="text"
                    value={editClientForm.addressComplement}
                    onChange={(e) => setEditClientForm({ ...editClientForm, addressComplement: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Code Postal</label>
                  <input
                    type="text"
                    value={editClientForm.postalCode}
                    onChange={(e) => setEditClientForm({ ...editClientForm, postalCode: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Ville</label>
                  <input
                    type="text"
                    value={editClientForm.city}
                    onChange={(e) => setEditClientForm({ ...editClientForm, city: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Notes Internes</label>
                <textarea
                  rows={2}
                  value={editClientForm.internalNotes}
                  onChange={(e) => setEditClientForm({ ...editClientForm, internalNotes: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                >
                  Enregistrer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. Modal: Importer des Clients */}
      {showImportModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">Importer des clients</h2>
              <button
                type="button"
                onClick={() => setShowImportModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleImportClientsSubmit} className="p-6 space-y-4 text-xs">
              <p className="text-slate-600">
                Collez vos données au format <strong>CSV</strong> (Nom;Prénom;Téléphone;Email;Adresse;CodePostal;Ville) ou <strong>JSON</strong> :
              </p>

              <textarea
                rows={8}
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder={'Dupont;Jean;+33611223344;jean.dupont@test.fr;12 rue Neuve;69001;Lyon\nMartin;Claire;+33655667788;claire@test.fr;4 place Bellecour;69002;Lyon'}
                className="w-full p-3 font-mono rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowImportModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold"
                >
                  Lancer l'importation
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Modal: Remettre la carte fidélité */}
      {showCardModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden text-center p-6 space-y-4">
            <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
              <CreditCard className="w-6 h-6" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900">Carte de Fidélité Client</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedClient.civility} {selectedClient.firstName} {selectedClient.lastName}
              </p>
            </div>

            {/* Virtual Card representation */}
            <div className="p-5 rounded-2xl bg-gradient-to-tr from-slate-900 via-indigo-950 to-rose-950 text-white text-left shadow-lg relative overflow-hidden">
              <div className="flex justify-between items-start">
                <div className="text-[10px] tracking-widest uppercase opacity-80">CARTE FIDÉLITÉ ATELIER</div>
                <Gift className="w-4 h-4 text-rose-300" />
              </div>
              <div className="mt-6 font-mono text-sm tracking-widest">
                SAV-CLI-{(selectedClient.id).slice(-8).toUpperCase()}
              </div>
              <div className="mt-4 flex justify-between items-end">
                <div>
                  <div className="text-[9px] opacity-70">TITULAIRE</div>
                  <div className="text-xs font-semibold">{selectedClient.firstName} {selectedClient.lastName}</div>
                </div>
                <div className="text-right">
                  <div className="text-[9px] opacity-70">POINTS CUMULÉS</div>
                  <div className="text-base font-bold font-mono text-rose-300">{selectedClient.loyaltyPoints} pts</div>
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              Scannez le code client au comptoir ou saisissez le numéro de téléphone pour cumuler et déduire les remises.
            </p>

            <div className="flex justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCardModal(false)}
                className="px-5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Modal: + Facture Rapide */}
      {showInvoiceModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">Émettre une Facture</h2>
              <button
                type="button"
                onClick={() => setShowInvoiceModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateFastInvoice} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Description de la prestation / vente</label>
                <input
                  type="text"
                  required
                  value={fastInvoiceForm.description}
                  onChange={(e) => setFastInvoiceForm({ ...fastInvoiceForm, description: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Montant TTC (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={fastInvoiceForm.totalTTC}
                    onChange={(e) => setFastInvoiceForm({ ...fastInvoiceForm, totalTTC: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Statut</label>
                  <select
                    value={fastInvoiceForm.paymentStatus}
                    onChange={(e) => setFastInvoiceForm({ ...fastInvoiceForm, paymentStatus: e.target.value as any })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  >
                    <option value="paid">Payée</option>
                    <option value="pending">En attente</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Moyen de paiement</label>
                <select
                  value={fastInvoiceForm.paymentMethod}
                  onChange={(e) => setFastInvoiceForm({ ...fastInvoiceForm, paymentMethod: e.target.value as any })}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white"
                >
                  <option value="card">Carte bancaire</option>
                  <option value="cash">Espèces</option>
                  <option value="transfer">Virement</option>
                  <option value="cheque">Chèque</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowInvoiceModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold"
                >
                  Créer la facture
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Modal: + Devis Rapide */}
      {showDevisModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">Établir un Devis</h2>
              <button
                type="button"
                onClick={() => setShowDevisModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateFastDevis} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Description des travaux prévus</label>
                <input
                  type="text"
                  required
                  value={fastDevisForm.description}
                  onChange={(e) => setFastDevisForm({ ...fastDevisForm, description: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Montant estimé TTC (€)</label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={fastDevisForm.totalTTC}
                    onChange={(e) => setFastDevisForm({ ...fastDevisForm, totalTTC: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Validité (jours)</label>
                  <input
                    type="number"
                    value={fastDevisForm.validityDays}
                    onChange={(e) => setFastDevisForm({ ...fastDevisForm, validityDays: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowDevisModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold"
                >
                  Créer le devis
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Modal: + Ticket / SAV Rapide */}
      {showTicketModal && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md my-8 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
              <h2 className="text-base font-semibold text-slate-900">Prise en charge</h2>
              <button
                type="button"
                onClick={() => setShowTicketModal(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateFastTicket} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 mb-1">Catégorie de matériel *</label>
                <select
                  required
                  value={fastTicketForm.category}
                  onChange={(e) => {
                    const nextCat = e.target.value;
                    const nextBrands = api.getBrands(nextCat);
                    const nextBrand = nextBrands[0] || '';
                    const nextModels = nextBrand ? api.getModels(nextBrand, nextCat) : [];
                    setFastTicketForm({
                      ...fastTicketForm,
                      category: nextCat,
                      brand: nextBrand,
                      model: nextModels[0] || '',
                    });
                  }}
                  className="w-full p-2 rounded-md border border-slate-300 bg-white font-medium"
                >
                  {api.getCategories().map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Marque *</label>
                  <select
                    required
                    value={fastTicketForm.brand}
                    onChange={(e) => {
                      const nextBrand = e.target.value;
                      const nextModels = nextBrand ? api.getModels(nextBrand, fastTicketForm.category) : [];
                      setFastTicketForm({
                        ...fastTicketForm,
                        brand: nextBrand,
                        model: nextModels[0] || '',
                      });
                    }}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  >
                    <option value="">-- Choisir marque --</option>
                    {api.getBrands(fastTicketForm.category).map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Modèle *</label>
                  <select
                    required
                    value={fastTicketForm.model}
                    onChange={(e) => setFastTicketForm({ ...fastTicketForm, model: e.target.value })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  >
                    <option value="">-- Choisir modèle --</option>
                    {api.getModels(fastTicketForm.brand, fastTicketForm.category).map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-600 mb-1">Panne / Problème constaté</label>
                <input
                  type="text"
                  required
                  value={fastTicketForm.problem}
                  onChange={(e) => setFastTicketForm({ ...fastTicketForm, problem: e.target.value })}
                  className="w-full p-2 rounded-md border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 mb-1">Urgence</label>
                  <select
                    value={fastTicketForm.urgency}
                    onChange={(e) => setFastTicketForm({ ...fastTicketForm, urgency: e.target.value as any })}
                    className="w-full p-2 rounded-md border border-slate-300 bg-white"
                  >
                    <option value="standard">Standard</option>
                    <option value="express">Express</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 mb-1">Prise en charge (€ TTC)</label>
                  <input
                    type="number"
                    value={fastTicketForm.intakeFee}
                    onChange={(e) => setFastTicketForm({ ...fastTicketForm, intakeFee: Number(e.target.value) })}
                    className="w-full p-2 rounded-md border border-slate-300 font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setShowTicketModal(false)}
                  className="px-4 py-2 text-slate-600 hover:text-slate-900"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-semibold"
                >
                  Ouvrir le ticket
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
