import { useEffect, useMemo, useRef, useState } from 'react';
import jsPDF from 'jspdf';

const defaultItems = [
  { id: '1', name: 'Milk', price: 45, category: 'Daily', gstRate: 0, stock: 20 },
  { id: '2', name: 'Bread', price: 35, category: 'Daily', gstRate: 0, stock: 15 },
  { id: '3', name: 'Tea', price: 20, category: 'Beverage', gstRate: 0, stock: 25 },
  { id: '4', name: 'Soap', price: 60, category: 'Household', gstRate: 0, stock: 12 },
];

const defaultCompany = {
  shopName: 'Bright Mart',
  ownerName: 'Aarav Sharma',
  address: 'Main Road, Sector 12, City',
  phone: '9876543210',
  gstin: '22AAAA0000A1Z5',
  note: 'Thank you for shopping with us. Please visit again!',
};

const storageKey = 'quickbill-data-v3';

function loadState() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveState(state) {
  localStorage.setItem(storageKey, JSON.stringify(state));
}

function formatCurrency(amount) {
  return `₹${amount.toFixed(2)}`;
}

function formatDate(value) {
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function hexToRgb(hex) {
  const clean = (hex || '#059669').replace('#', '');
  const normalized = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const value = Number.parseInt(normalized, 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

export default function App() {
  const [items, setItems] = useState(() => {
    const saved = loadState();
    return saved?.items ?? defaultItems;
  });
  const [selectedItems, setSelectedItems] = useState(() => {
    const saved = loadState();
    return saved?.selectedItems ?? [];
  });
  const [companyInfo, setCompanyInfo] = useState(() => {
    const saved = loadState();
    return saved?.companyInfo ?? defaultCompany;
  });
  const [logoData, setLogoData] = useState(() => {
    const saved = loadState();
    return saved?.logoData ?? '';
  });
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('CASH');
  const [taxEnabled, setTaxEnabled] = useState(true);
  const [activeCategory, setActiveCategory] = useState('All');
  const [history, setHistory] = useState(() => {
    const saved = loadState();
    return saved?.history ?? [];
  });
  const [theme, setTheme] = useState(() => {
    const saved = loadState();
    return saved?.theme ?? 'light';
  });
  const [users, setUsers] = useState(() => {
    const saved = loadState();
    return saved?.users ?? [
      { id: 'admin-1', name: 'Admin', role: 'admin' },
      { id: 'cashier-1', name: 'Cashier', role: 'cashier' },
    ];
  });
  const [currentUserId, setCurrentUserId] = useState(() => {
    const saved = loadState();
    return saved?.currentUserId ?? 'admin-1';
  });
  const [newItem, setNewItem] = useState({ name: '', price: '', category: 'Grocery', stock: '10' });
  const [statusMessage, setStatusMessage] = useState('Ready to generate a polished invoice.');
  const [scanInput, setScanInput] = useState('');
  const [inventoryModalOpen, setInventoryModalOpen] = useState(false);
  const [inventoryEditingId, setInventoryEditingId] = useState(null);
  const [billsModalOpen, setBillsModalOpen] = useState(false);
  const [billSearch, setBillSearch] = useState('');
  const [billDate, setBillDate] = useState('');
  const [receiptTheme, setReceiptTheme] = useState(() => {
    const saved = loadState();
    return saved?.receiptTheme ?? { preset: 'green', accent: '#059669', text: '#0f172a', footer: 'Thank you for shopping with us.' };
  });
  const [newUserName, setNewUserName] = useState('');
  const [newUserRole, setNewUserRole] = useState('cashier');
  const [showUserManager, setShowUserManager] = useState(false);
  const backupInputRef = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveState({ items, selectedItems, history, companyInfo, logoData, theme, users, currentUserId, receiptTheme });
  }, [items, selectedItems, history, companyInfo, logoData, theme, users, currentUserId, receiptTheme]);

  const currentUser = users.find((user) => user.id === currentUserId) || users[0];
  const canManageInventory = currentUser?.role === 'admin' || currentUser?.role === 'manager';
  const canManageUsers = currentUser?.role === 'admin' || currentUser?.role === 'manager';
  const canGenerateBills = currentUser?.role === 'admin' || currentUser?.role === 'manager' || currentUser?.role === 'cashier';

  const categories = useMemo(() => {
    const cats = ['All', ...new Set(items.map((item) => item.category || 'General'))];
    return cats;
  }, [items]);

  const visibleItems = useMemo(() => {
    const filtered = activeCategory === 'All' ? items : items.filter((item) => (item.category || 'General') === activeCategory);
    return filtered.sort((a, b) => b.stock - a.stock);
  }, [items, activeCategory]);

  const billItems = useMemo(() => {
    return selectedItems.map((entry) => {
      const item = items.find((it) => it.id === entry.itemId);
      const qty = entry.quantity || 1;
      const base = (item?.price || 0) * qty;
      const tax = taxEnabled ? (base * (item?.gstRate || 0)) / 100 : 0;
      return { ...entry, item, base, tax, total: base + tax };
    });
  }, [selectedItems, items, taxEnabled]);

  const subtotal = billItems.reduce((sum, entry) => sum + entry.base, 0);
  const taxTotal = billItems.reduce((sum, entry) => sum + entry.tax, 0);
  const grandTotal = subtotal + taxTotal;

  const salesTrend = useMemo(() => {
    const buckets = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const key = date.toISOString().split('T')[0];
      const total = history
        .filter((invoice) => (invoice.createdAt || '').split('T')[0] === key)
        .reduce((sum, invoice) => sum + (invoice.grandTotal || 0), 0);
      return { label: date.toLocaleDateString('en-IN', { weekday: 'short' }), total };
    });
    const max = Math.max(...buckets.map((bucket) => bucket.total), 1);
    return buckets.map((bucket) => ({ ...bucket, height: (bucket.total / max) * 100 }));
  }, [history]);

  const bestSellingItems = useMemo(() => {
    const counts = history.reduce((acc, invoice) => {
      invoice.items?.forEach((entry) => {
        const key = entry.name;
        acc[key] = (acc[key] || 0) + (entry.quantity || 0);
      });
      return acc;
    }, {});

    return Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([name, qty]) => ({ name, qty }));
  }, [history]);

  const lowStockItems = useMemo(() => {
    return items.filter((item) => item.stock <= 5).sort((a, b) => a.stock - b.stock);
  }, [items]);

  const switchUser = (userId) => {
    const target = users.find((user) => user.id === userId);
    if (!target) return;
    setCurrentUserId(userId);
    setStatusMessage(`Switched to ${target.name}.`);
  };

  const applyReceiptPreset = (presetName) => {
    const presets = {
      green: { accent: '#059669', text: '#0f172a' },
      blue: { accent: '#2563eb', text: '#0f172a' },
      amber: { accent: '#d97706', text: '#111827' },
    };
    const selected = presets[presetName];
    if (!selected) return;
    setReceiptTheme((prev) => ({ ...prev, preset: presetName, accent: selected.accent, text: selected.text }));
    setStatusMessage(`Receipt theme set to ${presetName}.`);
  };

  const addItem = (item) => {
    if (item.stock <= 0) {
      setStatusMessage(`${item.name} is out of stock.`);
      return;
    }

    setSelectedItems((prev) => {
      const existing = prev.find((entry) => entry.itemId === item.id);
      if (existing) {
        return prev.map((entry) =>
          entry.itemId === item.id ? { ...entry, quantity: entry.quantity + 1 } : entry
        );
      }
      return [...prev, { itemId: item.id, quantity: 1 }];
    });
    setStatusMessage(`Added ${item.name} to the bill.`);
  };

  const updateQuantity = (itemId, delta) => {
    setSelectedItems((prev) =>
      prev.flatMap((entry) => {
        if (entry.itemId !== itemId) return [entry];
        const nextQty = entry.quantity + delta;
        return nextQty > 0 ? [{ ...entry, quantity: nextQty }] : [];
      })
    );
  };

  const handleLogoUpload = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setLogoData(reader.result);
      setStatusMessage('Shop logo added to invoices.');
    };
    reader.readAsDataURL(file);
  };

  const openInventoryModal = () => {
    if (!canManageInventory) {
      setStatusMessage('Only admins or managers can edit inventory.');
      return;
    }
    setInventoryEditingId(null);
    setNewItem({ name: '', price: '', category: 'Grocery', stock: '10' });
    setInventoryModalOpen(true);
  };

  const closeInventoryModal = () => {
    setInventoryModalOpen(false);
    setInventoryEditingId(null);
    setNewItem({ name: '', price: '', category: 'Grocery', stock: '10' });
  };

  const addInventoryItem = () => {
    if (!canManageInventory) {
      setStatusMessage('Only admins or managers can edit inventory.');
      return;
    }
    if (!newItem.name.trim() || !newItem.price || !newItem.stock) return;

    const itemPayload = {
      name: newItem.name.trim(),
      price: Number(newItem.price),
      category: newItem.category.trim() || 'General',
      gstRate: 0,
      stock: Number(newItem.stock),
    };

    if (inventoryEditingId) {
      setItems((prev) =>
        prev.map((item) => (item.id === inventoryEditingId ? { ...item, ...itemPayload } : item))
      );
      setStatusMessage(`Updated ${itemPayload.name} in inventory.`);
    } else {
      const itemToAdd = {
        id: crypto.randomUUID(),
        ...itemPayload,
      };
      setItems((prev) => [itemToAdd, ...prev]);
      setStatusMessage(`Added ${itemToAdd.name} to inventory.`);
    }

    closeInventoryModal();
  };

  const updateStock = (itemId, delta) => {
    setItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, stock: Math.max(0, item.stock + delta) } : item))
    );
    setStatusMessage('Inventory stock adjusted.');
  };

  const startEditInventoryItem = (item) => {
    if (!canManageInventory) {
      setStatusMessage('Only admins or managers can edit inventory.');
      return;
    }
    setInventoryEditingId(item.id);
    setNewItem({ name: item.name, price: String(item.price), category: item.category || 'General', stock: String(item.stock) });
    setInventoryModalOpen(true);
  };

  const deleteInventoryItem = (itemId) => {
    if (!canManageInventory) {
      setStatusMessage('Only admins or managers can edit inventory.');
      return;
    }
    const target = items.find((item) => item.id === itemId);
    if (!target) return;
    setItems((prev) => prev.filter((item) => item.id !== itemId));
    setStatusMessage(`Removed ${target.name} from inventory.`);
  };

  const openBillsModal = () => {
    setBillsModalOpen(true);
    setBillSearch('');
    setBillDate('');
  };

  const closeBillsModal = () => {
    setBillsModalOpen(false);
    setBillSearch('');
    setBillDate('');
  };

  const filteredBills = useMemo(() => {
    const query = billSearch.trim().toLowerCase();
    return history.filter((invoice) => {
      const haystack = `${invoice.customerName} ${invoice.customerPhone}`.toLowerCase();
      const matchesText = !query || haystack.includes(query);
      const createdDate = new Date(invoice.createdAt).toISOString().split('T')[0];
      const matchesDate = !billDate || createdDate === billDate;
      return matchesText && matchesDate;
    });
  }, [history, billSearch, billDate]);

  const exportBillsCsv = () => {
    const rows = [
      ['Invoice ID', 'Customer', 'Phone', 'Date', 'Items', 'Total'],
      ...filteredBills.map((invoice) => [invoice.id, invoice.customerName, invoice.customerPhone, invoice.createdAt, invoice.items.length, invoice.grandTotal.toFixed(2)]),
    ];
    const csv = rows.map((row) => row.map((value) => '"' + String(value).replace(/"/g, '""') + '"').join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quickbill-bills.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportBackup = () => {
    const backup = { items, selectedItems, history, companyInfo, logoData, theme, users, currentUserId, receiptTheme };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'quickbill-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Backup exported successfully.');
  };

  const importBackup = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (parsed.items) setItems(parsed.items);
        if (parsed.history) setHistory(parsed.history);
        if (parsed.companyInfo) setCompanyInfo(parsed.companyInfo);
        if (parsed.logoData) setLogoData(parsed.logoData);
        if (parsed.theme) setTheme(parsed.theme);
        if (parsed.users) setUsers(parsed.users);
        if (parsed.currentUserId) setCurrentUserId(parsed.currentUserId);
        if (parsed.receiptTheme) setReceiptTheme(parsed.receiptTheme);
        if (parsed.selectedItems) setSelectedItems(parsed.selectedItems);
        setStatusMessage('Backup restored successfully.');
      } catch {
        setStatusMessage('The selected backup file could not be restored.');
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  };

  const addUser = () => {
    if (!canManageUsers) {
      setStatusMessage('Only admins or managers can add users.');
      return;
    }
    if (!newUserName.trim()) return;
    const userToAdd = {
      id: `${newUserRole}-${Date.now()}`,
      name: newUserName.trim(),
      role: newUserRole,
    };
    setUsers((prev) => [...prev, userToAdd]);
    setCurrentUserId(userToAdd.id);
    setNewUserName('');
    setNewUserRole('cashier');
    setShowUserManager(false);
    setStatusMessage(`Added ${userToAdd.name} as ${userToAdd.role}.`);
  };

  const openPrintableReceipt = (invoice, company, logo) => {
    const win = window.open('', '_blank', 'width=800,height=900');
    if (!win) {
      setStatusMessage('Please allow popups for the printable receipt.');
      return;
    }

    const logoMarkup = logo ? `<img src="${logo}" alt="logo" class="logo" />` : '<div class="logo placeholder">Q</div>';
    const rows = invoice.items
      .map(
        (entry) => '<tr><td>' + entry.name + '</td><td>' + entry.quantity + '</td><td>₹' + entry.price.toFixed(2) + '</td><td>₹' + (entry.price * entry.quantity).toFixed(2) + '</td></tr>'
      )
      .join('');

    const markup = `
      <html>
        <head>
          <title>Printable Receipt</title>
          <style>
            body { font-family: Inter, Arial, sans-serif; margin: 0; background: #f8fafc; color: #0f172a; }
            .page { max-width: 760px; margin: 24px auto; background: white; padding: 24px; box-shadow: 0 16px 40px rgba(15,23,42,0.1); }
            .header { display: flex; justify-content: space-between; align-items: center; gap: 16px; margin-bottom: 16px; }
            .logo { width: 72px; height: 72px; border-radius: 14px; object-fit: cover; display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 700; color: white; background: linear-gradient(135deg, #059669, #10b981); }
            .logo.placeholder { background: linear-gradient(135deg, #0f172a, #1f2937); }
            .meta { color: #64748b; font-size: 13px; line-height: 1.5; }
            table { width: 100%; border-collapse: collapse; margin-top: 12px; }
            th, td { padding: 10px; border-bottom: 1px solid #e2e8f0; text-align: left; }
            th { background: #f8fafc; }
            .summary { margin-top: 14px; display: flex; flex-direction: column; gap: 6px; align-items: flex-end; }
            .summary div { display: flex; justify-content: space-between; width: 220px; }
            .grand { font-weight: 700; color: #059669; }
            button { margin-top: 15px; padding: 8px 12px; border: none; border-radius: 10px; background: #0f172a; color: white; cursor: pointer; }
            @media print { body { background: white; } .page { box-shadow: none; margin: 0; padding: 0; } button { display: none; } }
          </style>
        </head>
        <body>
          <div class="page">
            <div class="header">
              <div>
                <h2>${company.shopName || 'QuickBill Shop'}</h2>
                <div class="meta">${company.address || 'Address'}<br />Phone: ${company.phone || 'N/A'}<br />GSTIN: ${company.gstin || 'N/A'}</div>
              </div>
              ${logoMarkup}
            </div>
            <h3>Tax Invoice</h3>
            <div class="meta">Invoice No: ${invoice.id}<br />Date: ${formatDate(invoice.createdAt)}<br />Customer: ${invoice.customerName}<br />Phone: ${invoice.customerPhone}</div>
            <table>
              <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
            <div class="summary">
              <div><span>Subtotal</span><strong>₹${invoice.subtotal.toFixed(2)}</strong></div>
              <div><span>Tax</span><strong>₹${invoice.taxTotal.toFixed(2)}</strong></div>
              <div class="grand"><span>Total</span><strong>₹${invoice.grandTotal.toFixed(2)}</strong></div>
            </div>
            <p class="meta">${company.note || 'Thank you for shopping with us.'}</p>
            <button onclick="window.print()">Print</button>
          </div>
        </body>
      </html>
    `;

    win.document.write(markup);
    win.document.close();
  };

  const generateInvoicePdf = (invoice, company, logo) => {
    const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const accent = receiptTheme.accent || '#059669';
    const textColor = receiptTheme.text || '#0f172a';
    const accentRgb = hexToRgb(accent);
    const textRgb = hexToRgb(textColor);

    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, pageWidth, pageHeight, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(28, 28, pageWidth - 56, pageHeight - 56, 18, 18, 'S');

    doc.setFillColor(...accentRgb);
    doc.roundedRect(44, 44, pageWidth - 88, 126, 18, 18, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text(company.shopName || 'QuickBill Shop', 64, 82);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(company.address || 'Address', 64, 106);
    doc.text(`Phone: ${company.phone || 'N/A'} | GSTIN: ${company.gstin || 'N/A'}`, 64, 123);

    doc.setFillColor(255, 255, 255);
    doc.roundedRect(pageWidth - 132, 58, 70, 70, 14, 14, 'F');
    if (logo) {
      doc.addImage(logo, 'PNG', pageWidth - 124, 66, 54, 54);
    } else {
      doc.setFillColor(15, 23, 42);
      doc.circle(pageWidth - 96, 92, 27, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(18);
      doc.text('Q', pageWidth - 104, 99);
    }

    doc.setFillColor(255, 255, 255);
    doc.roundedRect(44, 188, pageWidth - 88, 56, 14, 14, 'F');
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('Tax Invoice', 62, 216);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(`Invoice No: ${invoice.id}`, 62, 236);
    doc.text(`Date: ${formatDate(invoice.createdAt)}`, 62, 252);
    doc.text(`Customer: ${invoice.customerName}`, 290, 236);
    doc.text(`Phone: ${invoice.customerPhone}`, 290, 252);

    doc.setFillColor(5, 150, 105);
    doc.roundedRect(410, 196, 120, 36, 10, 10, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.text(`₹${invoice.grandTotal.toFixed(2)}`, 456, 220);

    const tableY = 276;
    doc.setFillColor(245, 248, 250);
    doc.roundedRect(44, tableY, pageWidth - 88, 26, 6, 6, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.text('Item', 58, tableY + 17);
    doc.text('Qty', 296, tableY + 17);
    doc.text('Price', 370, tableY + 17);
    doc.text('Amount', 440, tableY + 17);

    let y = tableY + 40;
    invoice.items.forEach((entry, index) => {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(51, 65, 85);
      doc.setFontSize(10);
      if (index % 2 === 0) {
        doc.setFillColor(248, 250, 252);
        doc.roundedRect(44, y - 12, pageWidth - 88, 22, 5, 5, 'F');
      }
      doc.text(entry.name, 58, y);
      doc.text(String(entry.quantity), 296, y);
      doc.text(`₹${entry.price.toFixed(2)}`, 370, y);
      doc.text(`₹${(entry.price * entry.quantity).toFixed(2)}`, 440, y);
      y += 24;
    });

    const summaryY = y + 20;
    doc.setDrawColor(226, 232, 240);
    doc.line(44, summaryY, pageWidth - 44, summaryY);

    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text('Subtotal', 360, summaryY + 24);
    doc.text(`₹${invoice.subtotal.toFixed(2)}`, 446, summaryY + 24);
    doc.text('Tax', 360, summaryY + 42);
    doc.text(`₹${invoice.taxTotal.toFixed(2)}`, 446, summaryY + 42);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105);
    doc.text('Grand Total', 360, summaryY + 66);
    doc.text(`₹${invoice.grandTotal.toFixed(2)}`, 446, summaryY + 66);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    doc.text(receiptTheme.footer || company.note || 'Thank you for shopping with us.', 44, pageHeight - 86);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Generated locally with QuickBill WhatsApp', 44, pageHeight - 66);

    const pdfBlob = doc.output('blob');
    const pdfUrl = URL.createObjectURL(pdfBlob);
    return { url: pdfUrl, blob: pdfBlob };
  };

  const generateBill = async () => {
    if (!customerPhone.trim()) {
      alert('Please enter a customer phone number.');
      return;
    }
    if (billItems.length === 0) {
      alert('Please add at least one item.');
      return;
    }

    const insufficientStock = billItems.find((entry) => (entry.item?.stock || 0) < entry.quantity);
    if (insufficientStock) {
      alert(`${insufficientStock.item?.name} does not have enough stock.`);
      return;
    }

    const invoice = {
      id: `INV-${Date.now().toString().slice(-6)}`,
      customerPhone: customerPhone.trim(),
      customerName: customerName.trim() || 'Guest',
      items: billItems.map((entry) => ({
        itemId: entry.itemId,
        name: entry.item?.name || 'Item',
        price: entry.item?.price || 0,
        quantity: entry.quantity,
        gstRate: entry.item?.gstRate || 0,
      })),
      subtotal,
      taxTotal,
      grandTotal,
      paymentMethod,
      createdAt: new Date().toISOString(),
      synced: false,
    };

    setItems((prev) =>
      prev.map((item) => {
        const selected = selectedItems.find((entry) => entry.itemId === item.id);
        if (!selected) return item;
        return { ...item, stock: item.stock - selected.quantity };
      })
    );

    setHistory((prev) => [invoice, ...prev].slice(0, 20));
    setSelectedItems([]);
    setCustomerPhone('');
    setCustomerName('');

    const invoicePdf = generateInvoicePdf(invoice, companyInfo, logoData);
    const pdfUrl = invoicePdf?.url;
    const pdfBlob = invoicePdf?.blob;
    setStatusMessage('Elegant invoice PDF generated and stock updated.');

    const shareText = `Hello ${invoice.customerName}! Your elegant invoice from ${companyInfo.shopName || 'QuickBill'} is ready. Total: ₹${invoice.grandTotal.toFixed(2)}. Please open the attached invoice PDF.`;
    const encoded = encodeURIComponent(shareText);

    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && pdfBlob && typeof navigator.canShare === 'function') {
        const shareFile = new File([pdfBlob], `invoice-${invoice.id}.pdf`, { type: 'application/pdf' });
        if (navigator.canShare({ files: [shareFile] })) {
          await navigator.share({
            title: `${companyInfo.shopName || 'QuickBill'} Invoice`,
            text: shareText,
            files: [shareFile],
          });
        } else {
          window.open(`https://wa.me/${invoice.customerPhone}?text=${encoded}`, '_blank');
        }
      } else {
        window.open(`https://wa.me/${invoice.customerPhone}?text=${encoded}`, '_blank');
      }
    } catch {
      window.open(`https://wa.me/${invoice.customerPhone}?text=${encoded}`, '_blank');
    }

    if (pdfUrl) {
      window.open(pdfUrl, '_blank', 'noopener,noreferrer');
    }
    openPrintableReceipt(invoice, companyInfo, logoData);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Local-first billing • stock-aware invoicing</p>
          <h1>QuickBill WhatsApp</h1>
          <p className="subtext">Create branded bills, track inventory, and review every bill in one place.</p>
        </div>
        <div className="top-actions">
          <button className="ghost-btn" onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}>
            {theme === 'light' ? '🌙 Dark' : '☀️ Light'}
          </button>
          <button className="ghost-btn" onClick={openBillsModal}>🧾 Bills</button>
          <button className="ghost-btn" onClick={openInventoryModal}>📦 Inventory</button>
          <button className="ghost-btn" onClick={openInventoryModal}>+ Add Item</button>
        </div>
      </header>

      <section className="hero-card compact-hero">
        <div>
          <p className="intro-label">Sales overview</p>
          <h2>Track your daily performance in a refined, elegant workspace.</h2>
        </div>
        <div className="status-pill">{statusMessage}</div>
      </section>

      <section className="summary-grid">
        <div className="summary-highlight-card primary">
          <div className="summary-label">Total Sales</div>
          <div className="summary-value">{formatCurrency(history.reduce((sum, invoice) => sum + (invoice.grandTotal || 0), 0))}</div>
          <div className="summary-foot">Across {history.length} bills</div>
        </div>
        <div className="summary-highlight-card secondary">
          <div className="summary-label">Total Bills</div>
          <div className="summary-value">{history.length}</div>
          <div className="summary-foot">Generated locally</div>
        </div>
        <div className="summary-highlight-card tertiary">
          <div className="summary-label">Items in Stock</div>
          <div className="summary-value">{items.reduce((sum, item) => sum + item.stock, 0)}</div>
          <div className="summary-foot">Ready for checkout</div>
        </div>
      </section>

      {inventoryModalOpen && (
        <div className="inventory-modal-backdrop" onClick={closeInventoryModal}>
          <div className="inventory-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="section-head">
              <h2>{inventoryEditingId ? 'Edit inventory item' : 'Inventory manager'}</h2>
              <button className="ghost-btn small" onClick={closeInventoryModal}>Close</button>
            </div>

            <div className="inventory-form">
              <div className="field-group">
                <label>Item name</label>
                <input value={newItem.name} onChange={(event) => setNewItem((prev) => ({ ...prev, name: event.target.value }))} placeholder="Item name" />
              </div>
              <div className="field-group">
                <label>Price</label>
                <input type="number" value={newItem.price} onChange={(event) => setNewItem((prev) => ({ ...prev, price: event.target.value }))} placeholder="0" />
              </div>
              <div className="field-group">
                <label>Category</label>
                <input value={newItem.category} onChange={(event) => setNewItem((prev) => ({ ...prev, category: event.target.value }))} placeholder="Category" />
              </div>
              <div className="field-group">
                <label>Stock</label>
                <input type="number" value={newItem.stock} onChange={(event) => setNewItem((prev) => ({ ...prev, stock: event.target.value }))} placeholder="0" />
              </div>
            </div>

            <div className="action-row">
              <button className="cta-btn small" onClick={addInventoryItem}>{inventoryEditingId ? 'Save changes' : 'Add item'}</button>
              <button className="ghost-btn" onClick={closeInventoryModal}>Cancel</button>
            </div>

            <div className="section-head spaced">
              <h3>Inventory list</h3>
              <span className="pill">{items.length} items</span>
            </div>

            <div className="inventory-list">
              {items.map((item) => (
                <div key={item.id} className="inventory-row">
                  <div>
                    <strong>{item.name}</strong>
                    <div className="muted">{item.category} • ₹{item.price}</div>
                  </div>
                  <div className="inventory-actions">
                    <span className={`stock-pill ${item.stock <= 5 ? 'low' : ''}`}>{item.stock} in stock</span>
                    <button onClick={() => updateStock(item.id, -1)}>-</button>
                    <button onClick={() => updateStock(item.id, 1)}>+</button>
                    <button onClick={() => startEditInventoryItem(item)}>✎</button>
                    <button onClick={() => deleteInventoryItem(item.id)}>🗑</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {billsModalOpen && (
        <div className="inventory-modal-backdrop" onClick={closeBillsModal}>
          <div className="inventory-modal-card" onClick={(event) => event.stopPropagation()}>
            <div className="section-head">
              <h2>All bills</h2>
              <button className="ghost-btn small" onClick={closeBillsModal}>Close</button>
            </div>
            <p className="subtext">Search, filter, and export every generated bill from one place.</p>
            <div className="action-row">
              <input value={billSearch} onChange={(event) => setBillSearch(event.target.value)} placeholder="Search customer or phone" />
              <input type="date" value={billDate} onChange={(event) => setBillDate(event.target.value)} />
              <button className="cta-btn small" onClick={exportBillsCsv}>Export CSV</button>
            </div>
            <div className="bill-list" style={{ marginTop: '12px' }}>
              {filteredBills.length === 0 ? (
                <div className="empty-state">No bills match the current filters.</div>
              ) : (
                filteredBills.map((invoice) => (
                  <div key={invoice.id} className="bill-row" style={{ flexDirection: 'column', alignItems: 'flex-start' }}>
                    <div className="section-head" style={{ width: '100%', marginBottom: 4 }}>
                      <strong>{invoice.customerName}</strong>
                      <span className="pill accent">{formatCurrency(invoice.grandTotal)}</span>
                    </div>
                    <div className="muted">Phone: {invoice.customerPhone} • {new Date(invoice.createdAt).toLocaleString('en-IN')}</div>
                    <div className="muted">Invoice ID: {invoice.id} • Items: {invoice.items.length}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <main className="grid">
        <section className="panel">
          <div className="section-head">
            <h2>Business details</h2>
            <span className="pill">Brand your invoice</span>
          </div>

          <div className="field-grid">
            <div className="field-group">
              <label>Shop name</label>
              <input value={companyInfo.shopName} onChange={(e) => setCompanyInfo((prev) => ({ ...prev, shopName: e.target.value }))} />
            </div>
            <div className="field-group">
              <label>Owner / Contact</label>
              <input value={companyInfo.ownerName} onChange={(e) => setCompanyInfo((prev) => ({ ...prev, ownerName: e.target.value }))} />
            </div>
            <div className="field-group">
              <label>Address</label>
              <input value={companyInfo.address} onChange={(e) => setCompanyInfo((prev) => ({ ...prev, address: e.target.value }))} />
            </div>
            <div className="field-group">
              <label>Phone</label>
              <input value={companyInfo.phone} onChange={(e) => setCompanyInfo((prev) => ({ ...prev, phone: e.target.value }))} />
            </div>
            <div className="field-group">
              <label>GSTIN</label>
              <input value={companyInfo.gstin} onChange={(e) => setCompanyInfo((prev) => ({ ...prev, gstin: e.target.value }))} />
            </div>
            <div className="field-group">
              <label>Thank-you note</label>
              <input value={companyInfo.note} onChange={(e) => setCompanyInfo((prev) => ({ ...prev, note: e.target.value }))} />
            </div>
          </div>

          <div className="upload-card">
            <label className="upload-btn">
              <span>{logoData ? 'Change logo' : 'Upload shop logo'}</span>
              <input type="file" accept="image/*" onChange={handleLogoUpload} />
            </label>
            {logoData ? <img className="logo-preview" src={logoData} alt="Shop logo" /> : <div className="logo-placeholder">PNG / JPG supported</div>}
          </div>

          <div className="operations-stack">
            <div className="operations-card">
              <div className="section-head">
                <h3>Operations & insights</h3>
                <span className="pill">Live analytics</span>
              </div>
              <div className="insight-grid">
                <div className="insight-card">
                  <h4>7-day sales trend</h4>
                  <div className="trend-chart">
                    {salesTrend.map((bucket) => (
                      <div key={bucket.label} className="trend-bar">
                        <div className="trend-fill" style={{ height: `${bucket.total > 0 ? bucket.height : 8}%` }} />
                        <span>{bucket.label}</span>
                        <strong>{formatCurrency(bucket.total)}</strong>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="insight-card">
                  <h4>Best sellers</h4>
                  <div className="mini-list">
                    {bestSellingItems.length === 0 ? (
                      <div className="muted">No sales yet.</div>
                    ) : (
                      bestSellingItems.map((entry) => (
                        <div key={entry.name} className="mini-row">
                          <span>{entry.name}</span>
                          <strong>{entry.qty} sold</strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>
                <div className="insight-card">
                  <h4>Low stock</h4>
                  <div className="mini-list">
                    {lowStockItems.length === 0 ? (
                      <div className="muted">Stock levels look healthy.</div>
                    ) : (
                      lowStockItems.map((item) => (
                        <div key={item.id} className="mini-row">
                          <span>{item.name}</span>
                          <strong>{item.stock} left</strong>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="operations-card">
              <div className="section-head">
                <h3>Multi-user access</h3>
                <button className="ghost-btn small" onClick={() => setShowUserManager((prev) => !prev)}>
                  {showUserManager ? 'Hide users' : 'Manage users'}
                </button>
              </div>
              <div className="muted">Signed in as {currentUser?.name || 'Admin'} • {currentUser?.role || 'admin'}</div>
              {showUserManager && (
                <div className="user-manager">
                  <div className="field-group">
                    <label>New user name</label>
                    <input value={newUserName} onChange={(event) => setNewUserName(event.target.value)} placeholder="Staff name" />
                  </div>
                  <div className="field-group">
                    <label>Role</label>
                    <select value={newUserRole} onChange={(event) => setNewUserRole(event.target.value)}>
                      <option value="cashier">Cashier</option>
                      <option value="manager">Manager</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div className="action-row">
                    <button className="cta-btn small" onClick={addUser}>Add user</button>
                  </div>
                  <div className="user-list">
                    {users.map((user) => (
                      <div key={user.id} className={`user-card ${currentUserId === user.id ? 'active' : ''}`}>
                        <div>
                          <strong>{user.name}</strong>
                          <div className="muted">{user.role}</div>
                        </div>
                        <button className="ghost-btn small" onClick={() => switchUser(user.id)}>
                          {currentUserId === user.id ? 'Active' : 'Switch'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="operations-card">
              <div className="section-head">
                <h3>Backup & restore</h3>
                <div className="backup-actions">
                  <button className="ghost-btn small" onClick={exportBackup}>Export backup</button>
                  <button className="ghost-btn small" onClick={() => backupInputRef.current?.click()}>Restore backup</button>
                  <input ref={backupInputRef} type="file" accept="application/json" style={{ display: 'none' }} onChange={importBackup} />
                </div>
              </div>
              <div className="muted">Backups are saved locally in this browser and can be restored later.</div>
            </div>

            <div className="operations-card">
              <div className="section-head">
                <h3>Receipt customization</h3>
                <span className="pill">PDF styling</span>
              </div>
              <div className="preset-row">
                {['green', 'blue', 'amber'].map((preset) => (
                  <button
                    key={preset}
                    className={`chip ${receiptTheme.preset === preset ? 'active' : ''}`}
                    onClick={() => applyReceiptPreset(preset)}
                  >
                    {preset.charAt(0).toUpperCase() + preset.slice(1)}
                  </button>
                ))}
              </div>
              <div className="field-grid">
                <div className="field-group">
                  <label>Accent color</label>
                  <input type="color" value={receiptTheme.accent || '#059669'} onChange={(event) => setReceiptTheme((prev) => ({ ...prev, accent: event.target.value }))} />
                </div>
                <div className="field-group">
                  <label>Text color</label>
                  <input type="color" value={receiptTheme.text || '#0f172a'} onChange={(event) => setReceiptTheme((prev) => ({ ...prev, text: event.target.value }))} />
                </div>
              </div>
              <div className="field-group">
                <label>Footer message</label>
                <input value={receiptTheme.footer || ''} onChange={(event) => setReceiptTheme((prev) => ({ ...prev, footer: event.target.value }))} placeholder="Thank you for shopping with us." />
              </div>
            </div>
          </div>

          <div className="section-head spaced">
            <h2>Billing</h2>
            <span className="pill">Offline ready</span>
          </div>

          <div className="field-group">
            <label>Customer Phone</label>
            <input value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} placeholder="91xxxxxxxxxx" />
          </div>

          <div className="field-group">
            <label>Customer Name</label>
            <input value={customerName} onChange={(e) => setCustomerName(e.target.value)} placeholder="Optional" />
          </div>

          <div className="quick-scan">
            <label>Quick scan / lookup</label>
            <input
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  const query = scanInput.trim().toLowerCase();
                  const match = items.find((item) => item.name.toLowerCase().includes(query) || item.id.toLowerCase().includes(query));
                  if (match) {
                    addItem(match);
                    setScanInput('');
                  } else {
                    setStatusMessage('No matching item found.');
                  }
                }
              }}
              placeholder="Type name or code and press Enter"
            />
          </div>

          <div className="chip-row">
            {categories.map((category) => (
              <button
                key={category}
                className={`chip ${activeCategory === category ? 'active' : ''}`}
                onClick={() => setActiveCategory(category)}
              >
                {category}
              </button>
            ))}
          </div>

          <div className="item-grid">
            {visibleItems.map((item) => (
              <button key={item.id} className={`item-card ${item.stock <= 0 ? 'out' : ''}`} onClick={() => addItem(item)} disabled={item.stock <= 0}>
                <div className="barcode-tag">#{item.id}</div>
                <strong>{item.name}</strong>
                <span>₹{item.price}</span>
                <small>{item.stock > 0 ? `${item.stock} left` : 'Out of stock'}</small>
              </button>
            ))}
          </div>

          <div className="payment-row">
            {['CASH', 'UPI', 'CARD'].map((method) => (
              <button
                key={method}
                className={`payment-btn ${paymentMethod === method ? 'active' : ''}`}
                onClick={() => setPaymentMethod(method)}
              >
                {method}
              </button>
            ))}
          </div>

          <label className="toggle-row">
            <input type="checkbox" checked={taxEnabled} onChange={() => setTaxEnabled((v) => !v)} />
            <span>Include GST</span>
          </label>
        </section>

        <section className="panel bill-panel">
          <div className="section-head">
            <h2>Receipt preview</h2>
            <span className="pill accent">Live preview</span>
          </div>

          <div className="summary-cards">
            <div className="summary-card">
              <span>Items</span>
              <strong>{billItems.length}</strong>
            </div>
            <div className="summary-card">
              <span>Payment</span>
              <strong>{paymentMethod}</strong>
            </div>
            <div className="summary-card">
              <span>Total</span>
              <strong>{formatCurrency(grandTotal)}</strong>
            </div>
          </div>

          {billItems.length === 0 ? (
            <div className="empty-state">Add items to build a branded bill.</div>
          ) : (
            <div className="bill-list">
              {billItems.map((entry) => (
                <div key={entry.itemId} className="bill-row">
                  <div>
                    <strong>{entry.item?.name}</strong>
                    <div className="muted">₹{entry.item?.price} × {entry.quantity}</div>
                  </div>
                  <div className="qty-control">
                    <button onClick={() => updateQuantity(entry.itemId, -1)}>-</button>
                    <span>{entry.quantity}</span>
                    <button onClick={() => updateQuantity(entry.itemId, 1)}>+</button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="totals">
            <div><span>Subtotal</span><strong>{formatCurrency(subtotal)}</strong></div>
            <div><span>Tax</span><strong>{formatCurrency(taxTotal)}</strong></div>
            <div className="grand"><span>Total</span><strong>{formatCurrency(grandTotal)}</strong></div>
          </div>

          <div className="action-row">
            <button className="cta-btn" onClick={generateBill}>Generate PDF & WhatsApp</button>
            <button className="ghost-btn" onClick={() => {
              if (billItems.length === 0) {
                alert('Add items first to print a receipt.');
                return;
              }
              const invoice = {
                id: `INV-${Date.now().toString().slice(-6)}`,
                customerPhone: customerPhone.trim() || 'N/A',
                customerName: customerName.trim() || 'Guest',
                items: billItems.map((entry) => ({
                  itemId: entry.itemId,
                  name: entry.item?.name || 'Item',
                  price: entry.item?.price || 0,
                  quantity: entry.quantity,
                })),
                subtotal,
                taxTotal,
                grandTotal,
                paymentMethod,
                createdAt: new Date().toISOString(),
              };
              openPrintableReceipt(invoice, companyInfo, logoData);
            }}>🖨️ Print receipt</button>
          </div>

          <div className="history-card">
            <h3>Recent bills</h3>
            {history.length === 0 ? (
              <div className="muted">No bills yet.</div>
            ) : (
              history.map((inv) => (
                <div key={inv.id} className="history-item">
                  <div>
                    <strong>{inv.customerName}</strong>
                    <div className="muted">{inv.customerPhone}</div>
                  </div>
                  <div className="muted">{formatCurrency(inv.grandTotal)}</div>
                </div>
              ))
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
