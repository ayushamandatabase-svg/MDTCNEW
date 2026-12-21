import React, { useMemo, useState } from 'react';
import {
  Edit3,
  FilePlus2,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { cleanWhatsAppPhone, formatINR } from '../lib/format';
import { deleteCustomer, saveCustomer } from '../lib/firestoreService';
import type { Customer, Quotation } from '../lib/types';

interface CustomersViewProps {
  ownerId: string;
  customers: Customer[];
  quotations: Quotation[];
  onCustomerSaved: (customer: Customer) => void;
  onCustomerDeleted: (customerId: string) => void;
  onStartQuoteForCustomer: (customer: Customer) => void;
  onNotify: (msg: string, tone?: 'info' | 'success' | 'error') => void;
}

export function CustomersView({
  ownerId,
  customers,
  quotations,
  onCustomerSaved,
  onCustomerDeleted,
  onStartQuoteForCustomer,
  onNotify,
}: CustomersViewProps) {
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Customer | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Customer | null>(null);
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [projectName, setProjectName] = useState('');
  const [address, setAddress] = useState('');
  const [gstNumber, setGstNumber] = useState('');

  // Compute quote counts & total quoted value per customer
  const statsByCustomer = useMemo(() => {
    const map = new Map<string, { count: number; total: number }>();
    for (const q of quotations) {
      const key = q.customerId || '';
      if (!key) continue;
      const cur = map.get(key) || { count: 0, total: 0 };
      cur.count += 1;
      cur.total += Number(q.grandTotal) || 0;
      map.set(key, cur);
    }
    return map;
  }, [quotations]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.projectName.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.gstNumber.toLowerCase().includes(q)
    );
  }, [customers, search]);

  const openAdd = () => {
    setEditing(null);
    setName('');
    setPhone('');
    setEmail('');
    setProjectName('');
    setAddress('');
    setGstNumber('');
    setModalOpen(true);
  };

  const openEdit = (c: Customer) => {
    setEditing(c);
    setName(c.name);
    setPhone(c.phone);
    setEmail(c.email);
    setProjectName(c.projectName);
    setAddress(c.address);
    setGstNumber(c.gstNumber);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onNotify('Customer name is required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const saved = await saveCustomer(ownerId, {
        id: editing?.id,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        projectName: projectName.trim(),
        address: address.trim(),
        gstNumber: gstNumber.trim().toUpperCase(),
      });
      onCustomerSaved(saved);
      setModalOpen(false);
      onNotify(editing ? `Updated "${saved.name}".` : `Added "${saved.name}".`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save customer.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: Customer) => {
    try {
      await deleteCustomer(c.id);
      onCustomerDeleted(c.id);
      setConfirmDelete(null);
      onNotify(`Deleted "${c.name}".`, 'info');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not delete customer.', 'error');
    }
  };

  const withPhoneCount = useMemo(() => customers.filter((c) => Boolean(c.phone.trim())).length, [customers]);
  const totalLinkedQuotes = useMemo(() => {
    let sum = 0;
    statsByCustomer.forEach((v) => {
      sum += v.count;
    });
    return sum;
  }, [statsByCustomer]);

  return (
    <div className="space-y-5 pb-28 lg:pb-12">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#0F1B2D]">
            Saved Customers
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            Quickly start a new quotation, call, or open WhatsApp directly with saved clients.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0F1B2D] text-white text-sm font-medium hover:bg-[#182942] inline-flex items-center justify-center gap-2 whitespace-nowrap"
        >
          <Plus className="w-4 h-4 text-[#CCA96B]" />
          Add Customer
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Total Saved</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F1B2D] tabular-nums">
            {customers.length}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">With Mobile</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#0F1B2D] tabular-nums">
            {withPhoneCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500">Linked Quotes</p>
          <p className="mt-1 font-mono text-2xl font-semibold text-[#9C7838] tabular-nums">
            {totalLinkedQuotes}
          </p>
        </div>
      </div>

      {/* Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by customer name, phone, site/project, or address..."
            className="w-full min-h-[42px] pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0F1B2D]"
          />
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-xl bg-[#F7F1E3] text-[#9C7838] flex items-center justify-center mx-auto">
            <Users className="w-6 h-6" />
          </div>
          <h2 className="font-serif text-xl font-semibold text-[#0F1B2D]">
            {customers.length === 0 ? 'No saved customers yet' : 'No matching customers'}
          </h2>
          <p className="text-xs text-slate-500 max-w-sm mx-auto">
            {customers.length === 0
              ? 'Save customer details from the Billing Details panel inside Create Quote, or add them directly here.'
              : 'Try a different name, mobile number, or project keyword.'}
          </p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((c) => {
            const stat = statsByCustomer.get(c.id) || { count: 0, total: 0 };
            const waPhone = cleanWhatsAppPhone(c.phone);
            return (
              <div
                key={c.id}
                className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-[#B89352]/70 transition-colors"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-serif text-lg font-semibold text-[#0F1B2D] leading-snug truncate">
                      {c.name}
                    </h3>
                    {stat.count > 0 && (
                      <span className="text-[11px] font-mono font-medium text-[#9C7838] shrink-0">
                        {stat.count} quote{stat.count === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>

                  {c.projectName && (
                    <p className="text-xs font-medium text-slate-700 truncate">{c.projectName}</p>
                  )}

                  {c.phone && (
                    <p className="text-xs font-mono text-slate-600 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {c.phone}
                    </p>
                  )}

                  {c.address && (
                    <p className="text-xs text-slate-500 flex items-start gap-1.5 line-clamp-2">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                      <span>{c.address}</span>
                    </p>
                  )}

                  {c.gstNumber && (
                    <p className="text-[11px] font-mono text-slate-500">GSTIN: {c.gstNumber}</p>
                  )}

                  {stat.total > 0 && (
                    <p className="text-[11px] text-slate-500 pt-1">
                      Quoted Total:{' '}
                      <strong className="font-mono text-[#0F1B2D] tabular-nums">
                        {formatINR(stat.total)}
                      </strong>
                    </p>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onStartQuoteForCustomer(c)}
                    className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <FilePlus2 className="w-3.5 h-3.5 text-[#CCA96B]" />
                    New Quote
                  </button>

                  {waPhone && (
                    <a
                      href={`https://wa.me/${waPhone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#16A34A] text-white text-xs font-medium hover:bg-[#15803D] inline-flex items-center justify-center"
                      title="Open WhatsApp chat"
                      aria-label={`WhatsApp ${c.name}`}
                    >
                      <MessageCircle className="w-4 h-4" />
                    </a>
                  )}

                  {c.phone && (
                    <a
                      href={`tel:${c.phone.replace(/\s+/g, '')}`}
                      className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center"
                      title="Call customer"
                      aria-label={`Call ${c.name}`}
                    >
                      <Phone className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => openEdit(c)}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center"
                    title="Edit customer"
                    aria-label={`Edit ${c.name}`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmDelete(c)}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:bg-red-50 inline-flex items-center justify-center"
                    title="Delete customer"
                    aria-label={`Delete ${c.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl border border-slate-200 w-full sm:max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-serif text-lg font-semibold text-[#0F1B2D]">
                {editing ? 'Edit Customer' : 'Add Customer'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Customer Name *</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mobile (+91)</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit number"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">GST No.</label>
                  <input
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value.toUpperCase())}
                    placeholder="Optional"
                    className="w-full min-h-[42px] px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Site / Project Name</label>
                <input
                  value={projectName}
                  onChange={(e) => setProjectName(e.target.value)}
                  placeholder="e.g. Residence Khurja"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Email (optional)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="customer@example.com"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Billing Address</label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, city, PIN"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 py-2 rounded-lg bg-[#0F1B2D] text-white text-xs font-medium hover:bg-[#182942] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : editing ? 'Update Customer' : 'Save Customer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {confirmDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6">
            <h3 className="font-serif text-lg font-semibold text-[#0F1B2D]">Delete Customer?</h3>
            <p className="mt-2 text-xs text-slate-600">
              Remove <strong>{confirmDelete.name}</strong> from your saved customers? Past quotations will remain safe.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDelete(confirmDelete)}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-medium hover:bg-red-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
