/* [VIVA] Income Management (IncomeManagement.jsx)
 * - Lists all income entries (donations, meal deposits, manual entries) and bank balances.
 * - Clicking any table row opens selectedIncome full details modal.
 * - To add/rename income categories, edit the <select name="category"> options in the Record Income modal.
 */
import { useEffect, useState } from 'react';
import { api } from '../api/apiClient';
import { useLanguage } from '../context/LanguageContext';
import { colors, cardStyle, buttonPrimary, buttonSecondary, inputStyle, selectStyle, tableStyle, thStyle, tdStyle, modalOverlay, modalBox } from '../styles';
import { Plus, Calendar, FileSpreadsheet, FileText, Landmark, User, CreditCard, Receipt } from 'lucide-react';
import ModalCloseButton from '../components/ModalCloseButton';
import { formatWithCommas } from '../utils/numberFormat';
import { exportIncomeToExcel } from '../utils/excelExport';

const emptyForm = { category: 'Donation', customCategory: '', amount: '', paymentMethod: 'bank_transfer', donor: '', refReceipt: '', bankAccountId: '', proofOfReceipt: null };

export default function IncomeManagement() {
  const { t } = useLanguage();
  const [incomes, setIncomes] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [selectedIncome, setSelectedIncome] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ amount: '', refReceipt: '', customCategory: '' });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [incomeRes, expenseRes, bankRes] = await Promise.all([
        api.get('/finances/income'),
        api.get('/finances/expenses'),
        api.get('/finances/bank-accounts'),
      ]);
      setIncomes(incomeRes.data);
      setExpenses(expenseRes.data);
      setBankAccounts(bankRes.data);
      if (bankRes.data.length > 0) {
        setForm(f => ({ ...f, bankAccountId: bankRes.data[0]._id }));
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openModal = () => {
    setForm({ ...emptyForm, bankAccountId: bankAccounts[0]?._id || '' });
    setFieldErrors({ amount: '', refReceipt: '' });
    setError('');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setFieldErrors({ amount: '', refReceipt: '' });
    setError('');
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'amount') {
      const formatted = formatWithCommas(value);
      setForm({ ...form, amount: formatted });
      setFieldErrors((prev) => ({ ...prev, amount: '' }));
      return;
    }
    setForm({ ...form, [name]: value });
    if (name === 'refReceipt') {
      setFieldErrors((prev) => ({ ...prev, refReceipt: '' }));
    }
    if (name === 'customCategory') {
      setFieldErrors((prev) => ({ ...prev, customCategory: '' }));
    }
  };

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const MAX_SIZE_MB = 10;
    if (file.size > MAX_SIZE_MB * 1024 * 1024) {
      setError(`File "${file.name}" is too large. Maximum allowed size is ${MAX_SIZE_MB}MB.`);
      e.target.value = '';
      return;
    }

    setError('');
    const reader = new FileReader();
    reader.onloadend = () => {
      setForm((prev) => ({
        ...prev,
        proofOfReceipt: {
          fileData: reader.result, // Base64 data URL
          fileName: file.name,
          fileType: file.type,
        },
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    
    const newErrors = { amount: '', refReceipt: '', customCategory: '' };
    let hasError = false;

    // customCategory validation
    if (form.category === 'Other' && (!form.customCategory || !form.customCategory.trim())) {
      newErrors.customCategory = 'Please specify the category.';
      hasError = true;
    }

    // Amount validation
    const rawAmount = form.amount ? form.amount.toString().trim() : '';
    // Strip commas
    const cleanAmount = rawAmount.replace(/,/g, '');

    if (!cleanAmount) {
      newErrors.amount = 'Amount is required.';
      hasError = true;
    } else {
      if (!/^\d+(\.\d+)?$/.test(cleanAmount)) {
        newErrors.amount = 'Amount must be a valid positive number without special characters or letters.';
        hasError = true;
      } else {
        const num = Number(cleanAmount);
        if (num <= 0) {
          newErrors.amount = 'Amount must be greater than zero.';
          hasError = true;
        }
      }
    }

    // Reference validation
    if (form.refReceipt && form.refReceipt.trim()) {
      const refClean = form.refReceipt.trim();
      const refRegex = /^[a-zA-Z0-9\-_/]+$/;
      if (!refRegex.test(refClean)) {
        newErrors.refReceipt = 'Receipt reference can only contain alphanumeric characters, hyphens, underscores, or slashes.';
        hasError = true;
      }
    }

    setFieldErrors(newErrors);
    if (hasError) return;

    setSaving(true);
    try {
      let categoryToSend = form.category;
      if (form.category === 'Other') {
        if (form.customCategory && form.customCategory.trim()) {
          categoryToSend = `Other: ${form.customCategory.trim()}`;
        } else {
          categoryToSend = 'Other';
        }
      }

      await api.post('/finances/income', {
        category: categoryToSend,
        amount: Number(cleanAmount),
        paymentMethod: form.paymentMethod,
        donor: form.donor,
        refReceipt: form.refReceipt ? form.refReceipt.trim() : '',
        bankAccountId: form.bankAccountId,
        proofOfReceipt: form.proofOfReceipt || undefined,
      });
      setSuccess('Income record saved successfully!');
      setShowModal(false);
      setForm({ ...emptyForm, bankAccountId: bankAccounts[0]?._id || '' });
      setTimeout(() => setSuccess(''), 5000);
      loadData();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const totalIncome = incomes.reduce((sum, item) => sum + (item.amount || 0), 0);
  const totalExpenses = expenses.reduce((sum, item) => sum + (item.amount || 0), 0);
  const netBalance = totalIncome - totalExpenses;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{ margin: 0, color: colors.text, fontSize: '28px', fontWeight: 700, fontFamily: "'Outfit', sans-serif" }}>
            {t("Income Records")}
          </h1>
          <p style={{ margin: '4px 0 0', color: colors.textMuted, fontSize: '15px' }}>
            {t("Manage and track organizational income")}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            style={{ ...buttonSecondary, display: 'flex', alignItems: 'center', gap: '6px' }}
            onClick={() => exportIncomeToExcel(incomes, bankAccounts)}
            title="Export all income records to Excel"
          >
            <FileSpreadsheet size={16} color={colors.primary} /> {t("Export to Excel")}
          </button>
          <button style={buttonPrimary} onClick={openModal}>
            <Plus size={16} style={{ marginRight: '6px' }} /> {t("Record Income")}
          </button>
        </div>
      </div>

      {error && (
        <div style={{
          padding: '12px 16px', backgroundColor: colors.dangerGlow,
          border: '1px solid rgba(239,68,68,0.3)', borderRadius: '10px',
          color: colors.danger, fontSize: '13px', marginBottom: '16px',
        }}>
          ⚠️ {error}
        </div>
      )}

      {success && (
        <div style={{
          padding: '12px 16px', backgroundColor: colors.successGlow,
          border: '1px solid rgba(16,185,129,0.3)', borderRadius: '10px',
          color: colors.success, fontSize: '13px', marginBottom: '16px',
        }}>
          ✅ {success}
        </div>
      )}

      {/* Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '20px', marginBottom: '24px' }}>
        <div style={cardStyle}>
          <div style={{ fontSize: '12px', color: colors.textMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: colors.success }}></span>
            Total Income
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: colors.success, marginTop: '8px', fontFamily: "'Outfit', sans-serif" }}>
            LKR {totalIncome.toLocaleString()}
          </div>
          <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '4px' }}>{incomes.length} records logged</div>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: '12px', color: colors.textMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: colors.danger }}></span>
            Total Expenses
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: colors.danger, marginTop: '8px', fontFamily: "'Outfit', sans-serif" }}>
            LKR {totalExpenses.toLocaleString()}
          </div>
          <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '4px' }}>{expenses.length} records logged</div>
        </div>

        <div style={cardStyle}>
          <div style={{ fontSize: '12px', color: colors.textMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: netBalance >= 0 ? colors.primary : colors.warning }}></span>
            Net Balance
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: netBalance >= 0 ? colors.primary : colors.danger, marginTop: '8px', fontFamily: "'Outfit', sans-serif" }}>
            LKR {netBalance.toLocaleString()}
          </div>
          <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '4px' }}>{t("Overall cash flow")}</div>
        </div>
      </div>

      <div style={cardStyle}>
        {loading ? (
          <div style={{ textAlign: 'center', padding: '40px', color: colors.textMuted }}>
            <div style={{
              width: '32px', height: '32px', borderRadius: '50%', margin: '0 auto 12px',
              border: `3px solid ${colors.border}`, borderTopColor: colors.primary,
              animation: 'spin 0.8s linear infinite',
            }} />
            {t("Loading...")}
          </div>
        ) : incomes.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: colors.textMuted }}>
            <div style={{ fontSize: '48px', marginBottom: '12px' }}>💵</div>
            <p>{t("No inflows logged.")}</p>
          </div>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>{t("Date")}</th>
                <th style={thStyle}>{t("Category")}</th>
                <th style={thStyle}>{t("Amount")}</th>
                <th style={thStyle}>{t("Payment Method")}</th>
                <th style={thStyle}>{t("Donor / Sponsor", "Donor")}</th>
                <th style={thStyle}>{t("Bank Account")}</th>
                <th style={thStyle}>{t("Receipt Reference", "Receipt / Ref")}</th>
              </tr>
            </thead>
            <tbody>
              {incomes.map((inc) => (
                <tr key={inc._id} style={{ transition: 'background-color 0.15s ease', cursor: 'pointer' }}
                  onClick={() => setSelectedIncome(inc)}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(29,112,184,0.04)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <td style={{ ...tdStyle, color: colors.text }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Calendar size={14} color={colors.textSecondary} />
                      {new Date(inc.date).toLocaleDateString()}
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '4px 10px', borderRadius: '6px',
                      background: colors.successGlow, color: colors.success,
                      fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em'
                    }}>
                      {inc.category}
                    </span>
                  </td>
                  <td style={{ ...tdStyle, color: colors.text, fontWeight: 700 }}>
                    LKR {inc.amount?.toLocaleString()}
                  </td>
                  <td style={tdStyle}>
                    <span style={{ textTransform: 'capitalize' }}>
                      {inc.paymentMethod?.replace('_', ' ')}
                    </span>
                  </td>
                  <td style={tdStyle}>{inc.donor}</td>
                  <td style={tdStyle}>{inc.bankAccount?.accountName || 'General Balance'}</td>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '12px', background: colors.primaryGlow, color: colors.primary, padding: '2px 6px', borderRadius: '4px', alignSelf: 'flex-start' }}>
                        {inc.refReceipt || 'N/A'}
                      </span>
                      {inc.proofOfReceipt && inc.proofOfReceipt.fileData && (
                        <a
                          href={inc.proofOfReceipt.fileData}
                          download={inc.proofOfReceipt.fileName}
                          target="_blank"
                          rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          style={{ fontSize: '11px', color: colors.primary, textDecoration: 'underline', fontWeight: 'bold', cursor: 'pointer' }}
                        >
                          View Receipt 📄
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Income Full Details Modal */}
      {selectedIncome && (
        <div style={modalOverlay} onClick={() => setSelectedIncome(null)}>
          <div style={{ ...modalBox, width: '560px', maxWidth: '95vw' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', paddingBottom: '12px', borderBottom: `1px solid ${colors.border}` }}>
              <div>
                <h2 style={{ margin: 0, color: colors.text, fontSize: '20px', fontFamily: "'Outfit', sans-serif", display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FileText size={18} color={colors.success} /> {t("Income Record Details")}
                </h2>
                <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '3px' }}>
                  {new Date(selectedIncome.date).toLocaleString()}
                </div>
              </div>
              <ModalCloseButton onClick={() => setSelectedIncome(null)} />
            </div>

            <div style={{
              padding: '16px',
              borderRadius: '12px',
              backgroundColor: colors.successGlow,
              border: '1px solid rgba(16,185,129,0.25)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '16px',
            }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: colors.success, letterSpacing: '0.05em' }}>
                  {selectedIncome.category}
                </div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: colors.text, marginTop: '4px', fontFamily: "'Outfit', sans-serif" }}>
                  LKR {Number(selectedIncome.amount || 0).toLocaleString()}
                </div>
              </div>
              <span style={{
                padding: '4px 10px', borderRadius: '6px', backgroundColor: '#fff',
                color: colors.success, fontSize: '11px', fontWeight: 700, textTransform: 'capitalize',
                border: '1px solid rgba(16,185,129,0.2)'
              }}>
                {selectedIncome.paymentMethod?.replace('_', ' ') || 'N/A'}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <User size={12} /> {t("Donor / Source")}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: colors.text, marginTop: '4px' }}>
                  {selectedIncome.donor || 'Anonymous'}
                </div>
              </div>

              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Receipt size={12} /> {t("Receipt / Reference")}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: colors.primary, fontFamily: 'monospace', marginTop: '4px', wordBreak: 'break-all' }}>
                  {selectedIncome.refReceipt || 'N/A'}
                </div>
              </div>

              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Landmark size={12} /> {t("Bank Account")}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: colors.text, marginTop: '4px' }}>
                  {selectedIncome.bankAccount
                    ? `${selectedIncome.bankAccount.bankName ? `${selectedIncome.bankAccount.bankName} - ` : ''}${selectedIncome.bankAccount.accountName}`
                    : 'General Balance'}
                </div>
                {selectedIncome.bankAccount?.accountNumber && (
                  <div style={{ fontSize: '11px', color: colors.textMuted, marginTop: '2px' }}>
                    Acc: {selectedIncome.bankAccount.accountNumber}
                  </div>
                )}
              </div>

              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <CreditCard size={12} /> {t("Payment Method")}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: colors.text, marginTop: '4px', textTransform: 'capitalize' }}>
                  {selectedIncome.paymentMethod?.replace('_', ' ') || 'N/A'}
                </div>
              </div>
            </div>

            <div style={{ padding: '12px 14px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}`, marginBottom: '16px' }}>
              <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 700, textTransform: 'uppercase', marginBottom: '4px' }}>
                {t("Full Description")}
              </div>
              <div style={{ fontSize: '13px', color: colors.text, lineHeight: 1.5, whiteSpace: 'pre-wrap' }}>
                {selectedIncome.description ||
                  `Income of LKR ${Number(selectedIncome.amount || 0).toLocaleString()} recorded under "${selectedIncome.category}" from ${selectedIncome.donor || 'Anonymous'} via ${selectedIncome.paymentMethod?.replace('_', ' ') || 'N/A'}${selectedIncome.bankAccount?.accountName ? ` into ${selectedIncome.bankAccount.accountName}` : ''}${selectedIncome.refReceipt ? ` (Ref: ${selectedIncome.refReceipt})` : ''}.`}
              </div>
            </div>

            {selectedIncome.proofOfReceipt?.fileData && (
              <div style={{ padding: '12px 14px', borderRadius: '10px', border: `1px solid ${colors.border}`, marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 700, textTransform: 'uppercase', marginBottom: '8px' }}>
                  {t("Attached Receipt / Proof")}
                </div>
                {selectedIncome.proofOfReceipt.fileType?.startsWith('image/') && (
                  <img
                    src={selectedIncome.proofOfReceipt.fileData}
                    alt={selectedIncome.proofOfReceipt.fileName || 'Receipt'}
                    style={{ maxWidth: '100%', maxHeight: '220px', borderRadius: '8px', display: 'block', marginBottom: '8px', border: `1px solid ${colors.border}` }}
                  />
                )}
                <a
                  href={selectedIncome.proofOfReceipt.fileData}
                  download={selectedIncome.proofOfReceipt.fileName || 'income-receipt'}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: '12px', color: colors.primary, fontWeight: 700, textDecoration: 'underline' }}
                >
                  📥 {t("Download Receipt")} ({selectedIncome.proofOfReceipt.fileName || 'File'})
                </a>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" style={buttonSecondary} onClick={() => setSelectedIncome(null)}>
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Income Modal */}
      {showModal && (
        <div style={modalOverlay}>
          <div style={modalBox} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, color: colors.text, fontFamily: "'Outfit', sans-serif" }}>{t("Record Income")}</h2>
              <ModalCloseButton onClick={closeModal} />
            </div>
            <form onSubmit={handleCreate}>
              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                {t("Category")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select style={selectStyle} name="category" value={form.category} onChange={handleChange}>
                <option value="Donation">{t("Public Donation")}</option>
                <option value="Grant">{t("Government / NGO Grant", "Grant")}</option>
                <option value="Fundraising Event">{t("Fundraising Event")}</option>
                <option value="Other">{t("Other Revenue")}</option>
              </select>

              {form.category === 'Other' && (
                <div style={{ marginTop: '12px' }}>
                  <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                    {t("Category")} <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    style={inputStyle}
                    name="customCategory"
                    placeholder={t("Description")}
                    value={form.customCategory || ''}
                    onChange={handleChange}
                    required
                  />
                  {fieldErrors.customCategory && <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>⚠️ {fieldErrors.customCategory}</div>}
                </div>
              )}

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>
                {t("Amount")} (LKR) <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input type="text" style={inputStyle} name="amount" placeholder={t("Amount")} value={form.amount} onChange={handleChange} required />
              {fieldErrors.amount && <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>⚠️ {fieldErrors.amount}</div>}

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>
                {t("Payment Method")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select style={selectStyle} name="paymentMethod" value={form.paymentMethod} onChange={handleChange}>
                <option value="bank_transfer">{t("Bank Transfer")}</option>
                <option value="cash">{t("Cash In Hand")}</option>
                <option value="cheque">{t("Cheque")}</option>
                <option value="online">{t("Online Checkout")}</option>
              </select>

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>
                {t("Donor / Sponsor", "Donor Name")}
              </label>
              <input style={inputStyle} name="donor" placeholder={t("Donor Name")} value={form.donor} onChange={handleChange} />

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>{t("Receipt Reference")}</label>
              <input style={inputStyle} name="refReceipt" placeholder={t("Receipt Reference")} value={form.refReceipt} onChange={handleChange} />
              {fieldErrors.refReceipt && <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>⚠️ {fieldErrors.refReceipt}</div>}

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>
                {t("Upload Proof of Payment", "Upload Proof of Receipt")}
              </label>
              <input
                type="file"
                style={{ ...inputStyle, padding: '8px' }}
                onChange={handleFileChange}
              />
              {form.proofOfReceipt && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '12px', marginTop: '6px', background: colors.primaryGlow, padding: '6px 10px', borderRadius: '6px' }}>
                  <span>{t("Selected")}: <strong>{form.proofOfReceipt.fileName}</strong></span>
                  <button
                    type="button"
                    style={{ background: 'none', border: 'none', color: colors.danger, cursor: 'pointer', fontWeight: 'bold' }}
                    onClick={() => setForm(f => ({ ...f, proofOfReceipt: null }))}
                  >
                    {t("Remove Photo", "Remove")}
                  </button>
                </div>
              )}

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>
                {t("Bank Account")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select style={selectStyle} name="bankAccountId" value={form.bankAccountId} onChange={handleChange}>
                {bankAccounts.map((acc) => (
                  <option key={acc._id} value={acc._id}>
                    {acc.bankName} - {acc.accountName}
                  </option>
                ))}
              </select>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '18px' }}>
                <button type="button" style={buttonSecondary} onClick={closeModal}>{t("Cancel")}</button>
                <button type="submit" style={buttonPrimary} disabled={saving}>{saving ? t('Saving...') : t('Save')}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
