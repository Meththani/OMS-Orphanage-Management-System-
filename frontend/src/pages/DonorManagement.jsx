import { useEffect, useState } from 'react';
import { api } from '../api/apiClient';
import { useLanguage } from '../context/LanguageContext';
import {
  colors, cardStyle, buttonPrimary, buttonSecondary,
  inputStyle, selectStyle, tableStyle, thStyle, tdStyle, modalOverlay, modalBox,
} from '../styles';
import { Users, Plus, Edit2, Hash } from 'lucide-react';
import ModalCloseButton from '../components/ModalCloseButton';

const emptyForm = {
  name: '',
  email: '',
  contactDetails: '',
  type: 'individual',
  preference: 'cash',
};

export default function DonorManagement() {
  const { t } = useLanguage();
  const [donors, setDonors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editingDonorID, setEditingDonorID] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);

  const loadDonors = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.get('/donors');
      setDonors(res.data || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDonors();
  }, []);

  const getNextDonorIDPreview = () => {
    const year = new Date().getFullYear();
    const prefix = `DON-${year}-`;
    const pattern = new RegExp(`^${prefix}\\d+$`);
    let maxSeq = 0;
    donors.forEach((d) => {
      if (d.donorID && pattern.test(d.donorID)) {
        const parts = d.donorID.split('-');
        const num = parseInt(parts[parts.length - 1], 10);
        if (!isNaN(num) && num > maxSeq) maxSeq = num;
      }
    });
    return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  };

  const openAddModal = () => {
    setForm(emptyForm);
    setIsEditing(false);
    setEditingId(null);
    setEditingDonorID('');
    setError('');
    setShowModal(true);
  };

  const openEditModal = (donor) => {
    setForm({
      name: donor.name || '',
      email: donor.email || '',
      contactDetails: donor.contactDetails || '',
      type: donor.type || 'individual',
      preference: donor.preference || 'cash',
    });
    setIsEditing(true);
    setEditingId(donor._id);
    setEditingDonorID(donor.donorID || '');
    setError('');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setIsEditing(false);
    setEditingId(null);
    setEditingDonorID('');
    setForm(emptyForm);
  };

  const handleChange = (e) => {
    setForm({ ...form, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      if (isEditing && editingId) {
        await api.patch(`/donors/${editingId}`, form);
      } else {
        await api.post('/donors', form);
      }
      closeModal();
      loadDonors();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h1 style={{
            margin: 0, color: colors.text, fontSize: '28px', fontWeight: 700,
            fontFamily: "'Outfit', sans-serif",
          }}>
            {t("Donor Management")}
          </h1>
          <p style={{ margin: '4px 0 0', color: colors.textMuted, fontSize: '15px' }}>
            {t("Manage donor profiles and contact records")}
          </p>
        </div>
        <button style={buttonPrimary} onClick={openAddModal}>
          <Plus size={16} style={{ marginRight: '6px' }} /> {t("Add Donor")}
        </button>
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
        ) : donors.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '40px', color: colors.textMuted }}>
            <div style={{ fontSize: '48px', marginBottom: '12px' }}>
              <Users size={42} color={colors.textMuted} />
            </div>
            <p>{t("No donors found.")}</p>
          </div>
        ) : (
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={thStyle}>{t("Donor ID")}</th>
                <th style={thStyle}>{t("Name")}</th>
                <th style={thStyle}>{t("Contact Details")}</th>
                <th style={thStyle}>{t("Type")}</th>
                <th style={thStyle}>{t("Preference")}</th>
                <th style={thStyle}>{t("Total Contributed")}</th>
                <th style={thStyle}>{t("Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {donors.map((donor) => (
                <tr key={donor._id}
                  style={{ transition: 'background-color 0.15s ease' }}
                  onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.02)'}
                  onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                >
                  <td style={{ ...tdStyle, color: colors.textSecondary, fontFamily: 'monospace' }}>
                    {donor.donorID}
                  </td>
                  <td style={{ ...tdStyle, color: colors.text, fontWeight: 600 }}>
                    {donor.name}
                  </td>
                  <td style={tdStyle}>
                    <div style={{ fontSize: '13px', color: colors.text }}>{donor.email}</div>
                    <div style={{ fontSize: '11px', color: colors.textMuted, marginTop: '2px' }}>{donor.contactDetails}</div>
                  </td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '4px 8px', borderRadius: '6px',
                      background: donor.type === 'individual' ? colors.successGlow : colors.primaryGlow,
                      color: donor.type === 'individual' ? colors.success : colors.primary,
                      fontWeight: 600, fontSize: '11px', textTransform: 'capitalize'
                    }}>
                      {t(donor.type)}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <span style={{
                      padding: '4px 8px', borderRadius: '6px',
                      background: colors.warningGlow, color: colors.warning,
                      fontWeight: 600, fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em'
                    }}>
                      {donor.preference ? t(donor.preference) : t('N/A')}
                    </span>
                  </td>
                  <td style={{ ...tdStyle, color: colors.success, fontWeight: 700, fontSize: '14px' }}>
                    LKR {donor.totalDonated?.toLocaleString() || 0}
                  </td>
                  <td style={tdStyle}>
                    <button
                      onClick={() => openEditModal(donor)}
                      style={{ ...buttonSecondary, display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 12px', fontSize: '12px' }}
                    >
                      <Edit2 size={12} /> {t("Edit")}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showModal && (
        <div style={modalOverlay}>
          <div style={modalBox} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h2 style={{ margin: 0, color: colors.text, fontFamily: "'Outfit', sans-serif" }}>
                {isEditing ? t("Edit Donor") : t("Add Donor")}
              </h2>
              <ModalCloseButton onClick={closeModal} />
            </div>

            {!isEditing ? (
              <div style={{
                display: 'flex', alignItems: 'center', gap: '10px', padding: '12px 14px',
                borderRadius: '10px', marginBottom: '16px', backgroundColor: colors.primaryGlow,
                border: `1px solid ${colors.primary}40`,
              }}>
                <Hash size={18} color={colors.primary} />
                <div>
                  <div style={{ fontSize: '11px', color: colors.textMuted, marginBottom: '2px' }}>{t("Auto-Generated Donor ID")}</div>
                  <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '16px', color: colors.primary, letterSpacing: '0.05em' }}>
                    {getNextDonorIDPreview()}
                  </div>
                </div>
                <div style={{ marginLeft: 'auto', fontSize: '11px', color: colors.textMuted, textAlign: 'right' }}>{t("Assigned on save")}</div>
              </div>
            ) : (
              <>
                <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                  {t("Donor ID")}
                </label>
                <input style={{ ...inputStyle, fontFamily: 'monospace', fontWeight: 600 }} value={editingDonorID} disabled />
              </>
            )}

            <form onSubmit={handleSubmit}>
              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                {t("Name")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                style={inputStyle}
                name="name"
                placeholder={t("Full name or organization")}
                value={form.name}
                onChange={handleChange}
                required
              />

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                {t("Email")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                style={inputStyle}
                name="email"
                type="email"
                placeholder={t("Email address")}
                value={form.email}
                onChange={handleChange}
                required
              />

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                {t("Contact Details")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                style={inputStyle}
                name="contactDetails"
                placeholder={t("Phone number")}
                value={form.contactDetails}
                onChange={handleChange}
                required
              />

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                {t("Type")} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <select style={selectStyle} name="type" value={form.type} onChange={handleChange}>
                <option value="individual">{t("Individual")}</option>
                <option value="organization">{t("Organization")}</option>
              </select>

              <label style={{ display: 'block', fontSize: '12px', color: colors.textMuted, marginBottom: '6px' }}>
                {t("Preference")}
              </label>
              <select style={selectStyle} name="preference" value={form.preference} onChange={handleChange}>
                <option value="cash">{t("Cash")}</option>
                <option value="goods">{t("Goods")}</option>
                <option value="meal">{t("Meal")}</option>
              </select>

              <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end', marginTop: '16px' }}>
                <button type="button" style={buttonSecondary} onClick={closeModal}>{t("Cancel")}</button>
                <button type="submit" style={buttonPrimary} disabled={saving}>
                  {saving ? t("Saving...") : t("Save")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
