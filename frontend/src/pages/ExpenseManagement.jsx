/* [VIVA] Expense Management (ExpenseManagement.jsx)
 * - canRecordExpense restricts the '+ Record Expense' button to 'accountant' only (hidden for 'admin' & 'staff').
 * - Clicking any table row opens selectedExpense full details modal.
 * - To add/rename expense categories, edit the <select name="category"> options in the Record Expense modal.
 */
import { useEffect, useState } from 'react';
import { api } from '../api/apiClient';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { colors, cardStyle, buttonPrimary, buttonSecondary, inputStyle, selectStyle, tableStyle, thStyle, tdStyle, modalOverlay, modalBox } from '../styles';
import { Plus, Calendar, FileSpreadsheet, FileText, Landmark, User, Receipt } from 'lucide-react';
import ModalCloseButton from '../components/ModalCloseButton';
import { formatWithCommas } from '../utils/numberFormat';
import { exportExpensesToExcel } from '../utils/excelExport';

const emptyForm = { category: 'Food & Nutrition', customCategory: '', amount: '', referenceReceipt: '', description: '', bankAccountId: '', proofOfReceipt: null };

export default function ExpenseManagement() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const isStaff = user?.role === 'staff';
  const canRecordExpense = user?.role === 'accountant';
  const [expenses, setExpenses] = useState([]);
  const [incomes, setIncomes] = useState([]);
  const [bankAccounts, setBankAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [selectedExpense, setSelectedExpense] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({ amount: '', referenceReceipt: '', customCategory: '' });

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [expenseRes, incomeRes, bankRes] = await Promise.all([
        api.get('/finances/expenses'),
        api.get('/finances/income').catch(() => ({ data: [] })),
        api.get('/finances/bank-accounts').catch(() => ({ data: [] })),
      ]);
      setExpenses(expenseRes.data);
      setIncomes(incomeRes.data || []);
      setBankAccounts(bankRes.data || []);
      if (bankRes.data && bankRes.data.length > 0) {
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
    setFieldErrors({ amount: '', referenceReceipt: '', customCategory: '' });
    setError('');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setFieldErrors({ amount: '', referenceReceipt: '', customCategory: '' });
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
    if (name === 'referenceReceipt') {
      setFieldErrors((prev) => ({ ...prev, referenceReceipt: '' }));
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
          fileData: reader.result,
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
    
    const newErrors = { amount: '', referenceReceipt: '', customCategory: '' };
    let hasError = false;

    // customCategory validation
    if (form.category === 'Other' && (!form.customCategory || !form.customCategory.trim())) {
      newErrors.customCategory = 'Please specify the category.';
      hasError = true;
    }

    // Amount validation
    const rawAmount = form.amount ? form.amount.toString().trim() : '';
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
    if (form.referenceReceipt && form.referenceReceipt.trim()) {
      const refClean = form.referenceReceipt.trim();
      const refRegex = /^[a-zA-Z0-9\-_/]+$/;
      if (!refRegex.test(refClean)) {
        newErrors.referenceReceipt = 'Receipt reference can only contain alphanumeric characters, hyphens, underscores, or slashes.';
        hasError = true;
      }
    }

    setFieldErrors(newErrors);
    if (hasError) return;

    const numericAmount = Number(cleanAmount);

    // Quick client-side balance validation
    const chosenAcc = bankAccounts.find(a => a._id === form.bankAccountId);
    if (chosenAcc && chosenAcc.balance < numericAmount) {
      setError(`Insufficient balance in ${chosenAcc.bankName} (${chosenAcc.accountName}). Available: LKR ${chosenAcc.balance.toLocaleString()}`);
      return;
    }

    setSaving(true);
    try {
      let categoryToSend = form.category;
      if (form.category === 'Other') {
        categoryToSend = form.customCategory && form.customCategory.trim()
          ? `Other: ${form.customCategory.trim()}`
          : 'Other';
      }

      await api.post('/finances/expenses', {
        category: categoryToSend,
        amount: numericAmount,
        referenceReceipt: form.referenceReceipt ? form.referenceReceipt.trim() : '',
        description: form.description,
        bankAccountId: form.bankAccountId,
        proofOfReceipt: form.proofOfReceipt || undefined,
      });
      setSuccess('Expense record saved successfully!');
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
            {t("Expense Records")}
          </h1>
          <p style={{ margin: '4px 0 0', color: colors.textMuted, fontSize: '15px' }}>
            {t("Manage operational expenses and ledger")}
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button
            style={{ ...buttonSecondary, display: 'flex', alignItems: 'center', gap: '6px' }}
            onClick={() => exportExpensesToExcel(expenses, bankAccounts)}
            title="Export all expense records to Excel"
          >
            <FileSpreadsheet size={16} color={colors.primary} /> {t("Export to Excel")}
          </button>
          {canRecordExpense && (
            <button style={buttonPrimary} onClick={openModal}>
              <Plus size={16} style={{ marginRight: '6px' }} /> {t("Record Expense")}
            </button>
          )}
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
        {!isStaff && (
          <div style={cardStyle}>
            <div style={{ fontSize: '12px', color: colors.textMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: colors.success }}></span>
              {t("Total Income")}
            </div>
            <div style={{ fontSize: '24px', fontWeight: 700, color: colors.success, marginTop: '8px', fontFamily: "'Outfit', sans-serif" }}>
              LKR {totalIncome.toLocaleString()}
            </div>
            <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '4px' }}>{incomes.length} {t("records logged")}</div>
          </div>
        )}

        <div style={cardStyle}>
          <div style={{ fontSize: '12px', color: colors.textMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: colors.danger }}></span>
            {t("Total Expenses")}
          </div>
          <div style={{ fontSize: '24px', fontWeight: 700, color: colors.danger, marginTop: '8px', fontFamily: "'Outfit', sans-serif" }}>
            LKR {totalExpenses.toLocaleString()}
          </div>
          <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '4px' }}>{expenses.length} {t("records logged")}</div>
        </div>

        {!isStaff && (
          <div style={cardStyle}>
            <div style={{ fontSize: '12px', color: colors.textMuted, fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em', display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', backgroundColor: netBalance >= 0 ? colors.primary : colors.warning }}></span>
              {t("Net Balance")}
            </div>
            <div style={{ fontSize: '24px', fontWeight: 700, color: netBalance >= 0 ? colors.primary : colors.danger, marginTop: '8px', fontFamily: "'Outfit', sans-serif" }}>
              LKR {netBalance.toLocaleString()}
            </div>
            <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '4px' }}>{t("Overall cash flow")}</div>
          </div>
        )}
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
        ) : expenses.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: colors.textMuted }}>
            <div style={{ fontSize: '48px', marginBottom: '12px' }}>💸</div>
            <p>{t("No expenditures logged.")}</p>
          </div>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>{t("Date")}</th>
                <th style={thStyle}>{t("Category")}</th>
                <th style={thStyle}>{t("Description")}</th>
                <th style={thStyle}>{t("Amount")}</th>
                <th style={thStyle}>{t("Staff Member")}</th>
                <th style={thStyle}>{t("Bank Account")}</th>
                <th style={thStyle}>{t("Receipt Reference", "Receipt / Ref")}</th>
              </tr>
            </thead>
            <tbody>
              {expenses.map((exp) => (
                <tr key={exp._id} style={{ transition: 'background-color 0.15s ease', cursor: 'pointer' }}
                  onClick={() => setSelectedExpense(exp)}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(29,112,184,0.04)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <td style={{ ...tdStyle, color: colors.text }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <Calendar size={14} color={colors.textSecondary} />
                      {new Date(exp.date).toLocaleDateString()}
                    </div>
                  </td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '4px 10px', borderRadius: '6px',
                      background: colors.dangerGlow, color: colors.danger,
                      fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em'
                    }}>
                      {exp.category}
                    </span>
                  </td>
                  <td style={{ ...tdStyle, color: colors.textSecondary, maxWidth: '240px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={exp.description}>
                    {exp.description}
                  </td>
                  <td style={{ ...tdStyle, color: colors.text, fontWeight: 700 }}>
                    LKR {exp.amount?.toLocaleString()}
                  </td>
                  <td style={tdStyle}>{exp.staffName}</td>
                  <td style={tdStyle}>{exp.bankAccount?.accountName || 'Cash In Hand'}</td>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <span style={{ fontFamily: 'monospace', fontSize: '12px', background: colors.primaryGlow, color: colors.primary, padding: '2px 6px', borderRadius: '4px', alignSelf: 'flex-start' }}>
                        {exp.referenceReceipt || 'N/A'}
                      </span>
                      {exp.proofOfReceipt && exp.proofOfReceipt.fileData && (
                        <a
                          href={exp.proofOfReceipt.fileData}
                          download={exp.proofOfReceipt.fileName}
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

      {/* Expense Full Details Modal */}
      {selectedExpense && (
        <div style={modalOverlay} onClick={() => setSelectedExpense(null)}>
          <div style={{ ...modalBox, width: '560px', maxWidth: '95vw' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '18px', paddingBottom: '12px', borderBottom: `1px solid ${colors.border}` }}>
              <div>
                <h2 style={{ margin: 0, color: colors.text, fontSize: '20px', fontFamily: "'Outfit', sans-serif", display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <FileText size={18} color={colors.danger} /> {t("Expense Record Details")}
                </h2>
                <div style={{ fontSize: '12px', color: colors.textMuted, marginTop: '3px' }}>
                  {new Date(selectedExpense.date).toLocaleString()}
                </div>
              </div>
              <ModalCloseButton onClick={() => setSelectedExpense(null)} />
            </div>

            <div style={{
              padding: '16px',
              borderRadius: '12px',
              backgroundColor: colors.dangerGlow,
              border: '1px solid rgba(239,68,68,0.25)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '16px',
            }}>
              <div>
                <div style={{ fontSize: '11px', fontWeight: 700, textTransform: 'uppercase', color: colors.danger, letterSpacing: '0.05em' }}>
                  {selectedExpense.category}
                </div>
                <div style={{ fontSize: '24px', fontWeight: 800, color: colors.text, marginTop: '4px', fontFamily: "'Outfit', sans-serif" }}>
                  LKR {Number(selectedExpense.amount || 0).toLocaleString()}
                </div>
              </div>
              <span style={{
                padding: '4px 10px', borderRadius: '6px', backgroundColor: '#fff',
                color: colors.danger, fontSize: '11px', fontWeight: 700,
                border: '1px solid rgba(239,68,68,0.2)'
              }}>
                {t("Expense")}
              </span>
            </div>

            <div style={{ padding: '14px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}`, marginBottom: '16px' }}>
              <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 700, textTransform: 'uppercase', marginBottom: '6px' }}>
                {t("Full Description")}
              </div>
              <div style={{ fontSize: '13.5px', color: colors.text, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {selectedExpense.description || 'No description provided.'}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '16px' }}>
              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <User size={12} /> {t("Recorded By (Staff)")}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: colors.text, marginTop: '4px' }}>
                  {selectedExpense.staffName || 'N/A'}
                </div>
              </div>

              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}` }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Receipt size={12} /> {t("Receipt / Reference")}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: colors.primary, fontFamily: 'monospace', marginTop: '4px', wordBreak: 'break-all' }}>
                  {selectedExpense.referenceReceipt || 'N/A'}
                </div>
              </div>

              <div style={{ padding: '12px', borderRadius: '10px', backgroundColor: colors.surface, border: `1px solid ${colors.border}`, gridColumn: '1 / -1' }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Landmark size={12} /> {t("Bank Account")}
                </div>
                <div style={{ fontSize: '13px', fontWeight: 600, color: colors.text, marginTop: '4px' }}>
                  {selectedExpense.bankAccount
                    ? `${selectedExpense.bankAccount.bankName ? `${selectedExpense.bankAccount.bankName} - ` : ''}${selectedExpense.bankAccount.accountName}${selectedExpense.bankAccount.accountNumber ? ` (${selectedExpense.bankAccount.accountNumber})` : ''}`
                    : 'Cash In Hand'}
                </div>
              </div>
            </div>

            {selectedExpense.proofOfReceipt?.fileData && (
              <div style={{ padding: '12px 14px', borderRadius: '10px', border: `1px solid ${colors.border}`, marginBottom: '16px' }}>
                <div style={{ fontSize: '11px', color: colors.textMuted, fontWeight: 700, textTransform: 'uppercase', marginBottom: '8px' }}>
                  {t("Attached Receipt / Proof")}
                </div>
                {selectedExpense.proofOfReceipt.fileType?.startsWith('image/') && (
                  <img
                    src={selectedExpense.proofOfReceipt.fileData}
                    alt={selectedExpense.proofOfReceipt.fileName || 'Receipt'}
                    style={{ maxWidth: '100%', maxHeight: '220px', borderRadius: '8px', display: 'block', marginBottom: '8px', border: `1px solid ${colors.border}` }}
                  />
                )}
                <a
                  href={selectedExpense.proofOfReceipt.fileData}
                  download={selectedExpense.proofOfReceipt.fileName || 'expense-receipt'}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: '12px', color: colors.primary, fontWeight: 700, textDecoration: 'underline' }}
                >
                  📥 {t("Download Receipt")} ({selectedExpense.proofOfReceipt.fileName || 'File'})
                </a>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" style={buttonSecondary} onClick={() => setSelectedExpense(null)}>
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Expense Modal */}
      {showModal && (
        <div style={modalOverlay}>
          <div style={modalBox} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, color: colors.text, fontFamily: "'Outfit', sans-serif" }}>{t("Record Expense")}</h2>
              <ModalCloseButton onClick={closeModal} />
            </div>
            <form onSubmit={handleCreate}>
              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                {t("Category")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select style={selectStyle} name="category" value={form.category} onChange={handleChange}>
                <option value="Food & Nutrition">{t("Food & Nutrition")}</option>
                <option value="Salaries">{t("Staff Salaries")}</option>
                <option value="Utility Bills">{t("Utility Bills")}</option>
                <option value="Medical">{t("Medical Care")}</option>
                <option value="Maintenance">{t("Facility Maintenance")}</option>
                <option value="Other">{t("Other Expenses")}</option>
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
                {t("Description")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input style={inputStyle} name="description" placeholder={t("Description")} value={form.description} onChange={handleChange} required />

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>{t("Receipt Reference")}</label>
              <input style={inputStyle} name="referenceReceipt" placeholder={t("Receipt Reference")} value={form.referenceReceipt} onChange={handleChange} />
              {fieldErrors.referenceReceipt && <div style={{ color: '#ef4444', fontSize: '11px', marginTop: '4px', display: 'flex', alignItems: 'center', gap: '4px' }}>⚠️ {fieldErrors.referenceReceipt}</div>}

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

              {!isStaff && (
                <>
                  <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px', marginTop: '12px' }}>
                    {t("Bank Account")} <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select style={selectStyle} name="bankAccountId" value={form.bankAccountId} onChange={handleChange}>
                    {bankAccounts.map((acc) => (
                      <option key={acc._id} value={acc._id}>
                        {acc.bankName} - {acc.accountName} ({t("Balance")}: LKR {acc.balance.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </>
              )}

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
