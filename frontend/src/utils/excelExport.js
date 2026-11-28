import * as XLSX from 'xlsx';

/**
 * Utility to calculate column widths dynamically based on content length
 */
function fitColumns(ws, dataArray) {
  if (!dataArray || dataArray.length === 0) return;
  const colWidths = {};
  
  // Header lengths
  const keys = Object.keys(dataArray[0]);
  keys.forEach((key, idx) => {
    colWidths[idx] = Math.max(String(key).length, 12);
  });

  // Data row lengths
  dataArray.forEach(row => {
    keys.forEach((key, idx) => {
      const val = row[key];
      const len = val !== null && val !== undefined ? String(val).length : 0;
      if (len > colWidths[idx]) {
        colWidths[idx] = Math.min(len + 3, 50); // cap max width at 50 for readability
      }
    });
  });

  ws['!cols'] = Object.keys(colWidths).map(idx => ({ wch: colWidths[idx] }));
}

/**
 * Download a single-sheet Excel file
 */
export function exportToExcel(data, fileName, sheetName = 'Sheet1') {
  if (!data || data.length === 0) {
    alert('No data available to export.');
    return;
  }

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(data);
  fitColumns(ws, data);
  XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31)); // Excel limit is 31 chars

  const sanitizedFileName = (fileName || 'export').endsWith('.xlsx')
    ? fileName
    : `${fileName || 'export'}.xlsx`;

  XLSX.writeFile(wb, sanitizedFileName);
}

/**
 * Download a multi-sheet Excel file
 * @param {Array<{ sheetName: string, data: Array<object> }>} sheets
 * @param {string} fileName
 */
export function exportMultipleSheetsToExcel(sheets, fileName) {
  if (!sheets || sheets.length === 0) {
    alert('No sheets data available to export.');
    return;
  }

  const wb = XLSX.utils.book_new();

  sheets.forEach(({ sheetName, data }) => {
    const safeSheetName = (sheetName || 'Sheet').substring(0, 31);
    const safeData = data && data.length > 0 ? data : [{ 'Notice': 'No records found' }];
    const ws = XLSX.utils.json_to_sheet(safeData);
    fitColumns(ws, safeData);
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  });

  const sanitizedFileName = (fileName || 'master_export').endsWith('.xlsx')
    ? fileName
    : `${fileName || 'master_export'}.xlsx`;

  XLSX.writeFile(wb, sanitizedFileName);
}

const formatDate = (val) => {
  if (!val) return 'N/A';
  try {
    const d = new Date(val);
    if (isNaN(d.getTime())) return String(val);
    return d.toISOString().split('T')[0];
  } catch {
    return String(val);
  }
};

const formatCurrency = (val) => {
  const num = Number(val);
  return isNaN(num) ? 0 : num;
};

// ─── 1. CHILDREN DIRECTORY EXPORT ───
export function exportChildrenToExcel(children) {
  const rows = (children || []).map((c, idx) => {
    const birthDate = c.DOB ? new Date(c.DOB) : null;
    let age = 'N/A';
    if (birthDate && !isNaN(birthDate.getTime())) {
      const diff = Date.now() - birthDate.getTime();
      age = Math.floor(diff / (1000 * 60 * 60 * 24 * 365.25));
    }

    return {
      '#': idx + 1,
      'Child ID': c.childID || 'N/A',
      'Full Name': c.name || 'N/A',
      'Gender': (c.gender || '').toUpperCase(),
      'Date of Birth': formatDate(c.DOB),
      'Age (Years)': age,
      'Admission Date': formatDate(c.admissionDate),
      'Status': (c.status || 'active').toUpperCase(),
      'Blood Group': c.bloodType || 'Unknown',
      'Allergies / Special Needs': c.allergies || 'None',
      'Guardian Name': c.guardianInfo?.name || 'N/A',
      'Guardian Relation': c.guardianInfo?.relation || 'N/A',
      'Guardian Contact': c.guardianInfo?.contact || 'N/A',
      'Registered At': formatDate(c.createdAt),
    };
  });

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Children_Directory_${today}.xlsx`, 'Children');
}

// ─── 2. STAFF ROSTER EXPORT ───
export function exportStaffToExcel(staffList) {
  const rows = (staffList || []).map((s, idx) => ({
    '#': idx + 1,
    'Full Name': s.name || 'N/A',
    'Username': s.username || 'N/A',
    'System Role': (s.role || '').toUpperCase(),
    'Job Role / Title': s.jobRole || 'Staff Member',
    'Department': s.department || 'Operations',
    'Contact Number': s.contactDetails || 'N/A',
    'NIC Number': s.nic || 'N/A',
    'Date of Birth': formatDate(s.DOB),
    'Account Status': s.isActive ? 'ACTIVE' : 'DEACTIVATED',
    'Account Created': formatDate(s.createdAt),
  }));

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Staff_Roster_${today}.xlsx`, 'Staff');
}

// ─── 3. EXPENSES LEDGER EXPORT ───
export function exportExpensesToExcel(expenses, bankAccounts = []) {
  const bankMap = {};
  bankAccounts.forEach(acc => {
    bankMap[acc._id] = `${acc.bankName} (${acc.accountName})`;
  });

  const rows = (expenses || []).map((exp, idx) => ({
    '#': idx + 1,
    'Expense Date': formatDate(exp.date),
    'Category': exp.category || 'Other',
    'Amount (LKR)': formatCurrency(exp.amount),
    'Claimed / Recorded By': exp.staffName || 'Staff',
    'Description': exp.description || 'N/A',
    'Bank Account': bankMap[exp.bankAccount] || 'Cash / Default Float',
    'Receipt / Invoice Ref': exp.referenceReceipt || 'N/A',
    'Has Proof Slip': exp.proofOfReceipt?.fileData ? 'YES' : 'NO',
  }));

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Expenses_Ledger_${today}.xlsx`, 'Expenses');
}

// ─── 4. INCOME LEDGER EXPORT ───
export function exportIncomeToExcel(incomes, bankAccounts = []) {
  const bankMap = {};
  bankAccounts.forEach(acc => {
    bankMap[acc._id] = `${acc.bankName} (${acc.accountName})`;
  });

  const rows = (incomes || []).map((inc, idx) => ({
    '#': idx + 1,
    'Income Date': formatDate(inc.date),
    'Category': inc.category || 'General Inflow',
    'Amount (LKR)': formatCurrency(inc.amount),
    'Payment Method': (inc.paymentMethod || 'cash').toUpperCase(),
    'Donor / Payer Source': inc.donor || 'Anonymous',
    'Bank Account Credited': bankMap[inc.bankAccount] || 'Default Bank Account',
    'Receipt Reference': inc.refReceipt || 'N/A',
    'Has Bank Slip': inc.proofOfReceipt?.fileData ? 'YES' : 'NO',
  }));

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Income_Ledger_${today}.xlsx`, 'Income');
}

// ─── 5. DONATIONS REGISTRY EXPORT ───
export function exportDonationsToExcel(donations) {
  const rows = (donations || []).map((d, idx) => {
    let contributionDetails = 'N/A';
    if (d.type === 'cash') contributionDetails = `LKR ${d.amount?.toLocaleString() || 0}`;
    else if (d.type === 'goods') contributionDetails = `${d.quantity || 1} x ${d.itemType || 'Goods'}`;
    else if (d.type === 'meal') contributionDetails = `${d.quantity || 1} x ${d.mealType || 'Meal'}${d.occasion ? ` (${d.occasion})` : ''}`;

    return {
      '#': idx + 1,
      'Donation ID': d.donationID || 'N/A',
      'Date': formatDate(d.date || d.createdAt),
      'Donor Name': d.donorID?.name || 'Anonymous Donor',
      'Donor Email': d.donorID?.email || 'N/A',
      'Donor Type': (d.donorID?.type || 'individual').toUpperCase(),
      'Donation Category': (d.type || 'cash').toUpperCase(),
      'Contribution Value / Items': contributionDetails,
      'Amount (LKR)': d.type === 'cash' ? formatCurrency(d.amount) : (d.estimatedCost ? formatCurrency(d.estimatedCost) : 0),
      'Payment Method': (d.paymentMethod || d.advancePaymentMethod || 'N/A').toUpperCase(),
      'Status': (d.status || 'pending').toUpperCase(),
      'Receipt Reference': d.receiptRef || 'N/A',
      'Meal Slot': d.mealType ? d.mealType.toUpperCase() : 'N/A',
      'Meal Date': d.mealDate ? formatDate(d.mealDate) : 'N/A',
      'Preparation': d.mealDonationType === 'bringyourown' ? 'Self-Catered' : 'Centre-Prepared',
      'Internal Notes': d.notes || d.dietaryNotes || 'N/A',
    };
  });

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Donations_Registry_${today}.xlsx`, 'Donations');
}

// ─── 6. MEAL BOOKINGS EXPORT ───
export function exportMealBookingsToExcel(meals) {
  const rows = (meals || []).map((m, idx) => ({
    '#': idx + 1,
    'Meal Date': formatDate(m.mealDate),
    'Meal Slot': (m.mealType || 'breakfast').toUpperCase(),
    'Donor Name': m.donorID?.name || 'Valued Donor',
    'Donor Phone': m.donorID?.contactDetails || 'N/A',
    'Beneficiary Children (All)': m.quantity || 50,
    'Preparation': m.mealDonationType === 'bringyourown' ? 'Self-Catered' : 'Centre-Prepared',
    'Estimated Cost (LKR)': formatCurrency(m.estimatedCost),
    'Booking Status': (m.status || 'pending').toUpperCase(),
    'Occasion / Reason': m.occasion || 'General Blessing',
    'Dietary / Special Prep Notes': m.dietaryNotes || 'None',
    'SMS Confirmation Sent': m.smsSent ? 'YES' : 'NO',
  }));

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Meal_Schedules_${today}.xlsx`, 'Meal Bookings');
}

// ─── 7. INVENTORY STOCK EXPORT ───
export function exportInventoryToExcel(items) {
  const rows = (items || []).map((it, idx) => ({
    '#': idx + 1,
    'Item No.': it.itemNumber || 'N/A',
    'Item Name': it.name || 'N/A',
    'Category': it.category || 'Other',
    'Current Stock': it.quantity || 0,
    'Unit of Measure': it.unit || 'units',
    'Stock Status': (it.status || 'in-stock').toUpperCase(),
    'Last Updated': formatDate(it.updatedAt),
  }));

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Inventory_Stock_${today}.xlsx`, 'Inventory');
}

// ─── 8. BANK ACCOUNTS EXPORT ───
export function exportBankAccountsToExcel(accounts) {
  const rows = (accounts || []).map((acc, idx) => ({
    '#': idx + 1,
    'Bank Name': acc.bankName || 'N/A',
    'Account Name': acc.accountName || 'N/A',
    'Account Number': acc.accountNumber || 'N/A',
    'Current Balance (LKR)': formatCurrency(acc.balance),
    'Created At': formatDate(acc.createdAt),
  }));

  const today = new Date().toISOString().split('T')[0];
  exportToExcel(rows, `OMS_Bank_Accounts_${today}.xlsx`, 'Bank Accounts');
}

// ─── 9. FINANCIAL STATEMENTS REPORT EXPORT ───
export function exportFinancialStatementToExcel(reportType, data) {
  const today = new Date().toISOString().split('T')[0];
  const {
    incomes = [],
    expenses = [],
    allIncomes,
    allExpenses,
    bankAccounts = [],
    childrenList = [],
    donations = [],
    startDate,
    endDate,
    t: translateFn,
  } = data;

  const t = typeof translateFn === 'function' ? translateFn : (k, fb) => fb || k;
  const fullIncomes = allIncomes || incomes;
  const fullExpenses = allExpenses || expenses;

  const colSec = t('Section');
  const colCatItem = t('Category / Item');
  const colSub = t('Subtotal (LKR)');
  const colTot = t('Total (LKR)');
  const colItemAcc = t('Item / Account');
  const colAmt = t('Amount (LKR)');

  if (reportType === 'income_expenditure') {
    const totalIn = incomes.reduce((s, i) => s + (i.amount || 0), 0);
    const totalOut = expenses.reduce((s, e) => s + (e.amount || 0), 0);
    const net = totalIn - totalOut;

    const rows = [
      { [colSec]: t('FINANCIAL STATUS STATEMENT'), [colCatItem]: t('1. Income & Expenditure Statement'), [colSub]: '', [colTot]: '' },
      { [colSec]: t('REPORTING PERIOD'), [colCatItem]: `${startDate || t('START DATE')} - ${endDate || t('END DATE')}`, [colSub]: '', [colTot]: '' },
      { [colSec]: '', [colCatItem]: '', [colSub]: '', [colTot]: '' },
      { [colSec]: t('Inflows / Revenues'), [colCatItem]: t('Revenue Stream'), [colSub]: '', [colTot]: '' },
    ];

    const incMap = {};
    incomes.forEach(i => {
      const cat = i.category || 'Other';
      incMap[cat] = (incMap[cat] || 0) + (i.amount || 0);
    });
    Object.entries(incMap).forEach(([cat, val]) => {
      rows.push({ [colSec]: t('Income'), [colCatItem]: t(cat, cat), [colSub]: formatCurrency(val), [colTot]: '' });
    });
    rows.push({ [colSec]: t('Total Operating Inflows'), [colCatItem]: t('Total Operating Inflows'), [colSub]: '', [colTot]: formatCurrency(totalIn) });

    rows.push({ [colSec]: '', [colCatItem]: '', [colSub]: '', [colTot]: '' });
    rows.push({ [colSec]: t('Outflows / Expenses'), [colCatItem]: t('Operational Center Costs'), [colSub]: '', [colTot]: '' });

    const expMap = {};
    expenses.forEach(e => {
      const cat = e.category || 'Other';
      expMap[cat] = (expMap[cat] || 0) + (e.amount || 0);
    });
    Object.entries(expMap).forEach(([cat, val]) => {
      rows.push({ [colSec]: t('Expenses'), [colCatItem]: t(cat, cat), [colSub]: formatCurrency(val), [colTot]: '' });
    });
    rows.push({ [colSec]: t('Total Operating Outflows'), [colCatItem]: t('Total Operating Outflows'), [colSub]: '', [colTot]: formatCurrency(totalOut) });

    rows.push({ [colSec]: '', [colCatItem]: '', [colSub]: '', [colTot]: '' });
    rows.push({ [colSec]: t('Net Surplus / (Deficit)'), [colCatItem]: t('NET SURPLUS / (DEFICIT) FOR THE PERIOD'), [colSub]: '', [colTot]: formatCurrency(net) });

    exportToExcel(rows, `OMS_Income_Expenditure_Statement_${today}.xlsx`, t('Income'));
  } else if (reportType === 'balance_sheet') {
    const totalBank = bankAccounts.reduce((s, a) => s + (a.balance || 0), 0);
    const rows = [
      { [colSec]: t('ASSETS & CAPITAL FUNDS'), [colItemAcc]: t('2. Statement of Financial Position (Balance Sheet)'), [colAmt]: '' },
      { [colSec]: t('NON-CURRENT (FIXED) ASSETS'), [colItemAcc]: t('Land & Center Buildings'), [colAmt]: 15000000 },
      { [colSec]: t('NON-CURRENT (FIXED) ASSETS'), [colItemAcc]: t('Center Transport Delivery Van'), [colAmt]: 3825000 },
      { [colSec]: t('NON-CURRENT (FIXED) ASSETS'), [colItemAcc]: t('Equipment & Administrative PCs'), [colAmt]: 520000 },
      { [colSec]: t('NON-CURRENT (FIXED) ASSETS'), [colItemAcc]: t('Dormitory Beds & Center Furniture'), [colAmt]: 360000 },
      { [colSec]: t('Subtotal Fixed Assets'), [colItemAcc]: t('Subtotal Fixed Assets'), [colAmt]: 19705000 },
      { [colSec]: t('CURRENT ASSETS'), [colItemAcc]: t('Inventory Stores Stock Valuation (Est.)'), [colAmt]: 35000 },
      { [colSec]: t('CURRENT ASSETS'), [colItemAcc]: t('Petty Cash Warden Float Hand Balance'), [colAmt]: 10000 },
    ];
    bankAccounts.forEach(acc => {
      rows.push({ [colSec]: t('CURRENT ASSETS'), [colItemAcc]: `${acc.bankName} - ${acc.accountName}`, [colAmt]: formatCurrency(acc.balance) });
    });
    const totalAssets = 19705000 + 45000 + totalBank;
    rows.push({ [colSec]: t('TOTAL ASSETS'), [colItemAcc]: t('TOTAL ASSETS'), [colAmt]: totalAssets });
    rows.push({ [colSec]: t('CAPITAL FUNDS & LIABILITIES'), [colItemAcc]: t('Current Liabilities (Accrued Utilities/Suppliers)'), [colAmt]: 12500 });
    rows.push({ [colSec]: t('CAPITAL FUNDS & LIABILITIES'), [colItemAcc]: t('Accumulated Capital Reserve Trust Fund'), [colAmt]: totalAssets - 12500 });
    rows.push({ [colSec]: t('TOTAL EQUITY & LIABILITIES'), [colItemAcc]: t('TOTAL EQUITY & LIABILITIES'), [colAmt]: totalAssets });

    exportToExcel(rows, `OMS_Balance_Sheet_${today}.xlsx`, 'Balance Sheet');
  } else if (reportType === 'cash_flow') {
    const totalIn = incomes.reduce((s, i) => s + (i.amount || 0), 0);
    const totalOut = expenses.reduce((s, e) => s + (e.amount || 0), 0);
    const net = totalIn - totalOut;
    const totalBank = bankAccounts.reduce((s, a) => s + (a.balance || 0), 0);
    const openingCash = totalBank - net + 10000;
    const closingCash = openingCash + net;

    const colAct = t('Activity');
    const colLine = t('Line Item');
    const rows = [
      { [colAct]: t('CASH FLOWS FROM OPERATING ACTIVITIES'), [colLine]: t('Receipts from Donors, Sponsors & NGO Grants'), [colAmt]: totalIn },
      { [colAct]: t('CASH FLOWS FROM OPERATING ACTIVITIES'), [colLine]: t('Payments for Childcare Operations, Utility & Staff Salaries'), [colAmt]: -totalOut },
      { [colAct]: t('CASH FLOWS FROM OPERATING ACTIVITIES'), [colLine]: t('Net Cash Generated from Operating Activities'), [colAmt]: net },
      { [colAct]: t('CASH & EQUIVALENTS'), [colLine]: t('Cash & Cash Equivalents at Beginning of Period'), [colAmt]: openingCash },
      { [colAct]: t('CASH & EQUIVALENTS'), [colLine]: t('NET INCREASE / (DECREASE) IN CASH RESERVES'), [colAmt]: net },
      { [colAct]: t('CASH & EQUIVALENTS'), [colLine]: t('CASH & CASH EQUIVALENTS AT END OF PERIOD'), [colAmt]: closingCash },
    ];

    exportToExcel(rows, `OMS_Cash_Flow_Statement_${today}.xlsx`, 'Cash Flow');
  } else if (reportType === 'progress_returns') {
    const stateGrants = incomes.filter(inc => inc.category?.toLowerCase()?.includes('grant')).reduce((s, i) => s + (i.amount || 0), 0);
    const foodExp = expenses.filter(exp => exp.category?.toLowerCase()?.includes('food')).reduce((s, e) => s + (e.amount || 0), 0);
    const medExp = expenses.filter(exp => exp.category?.toLowerCase()?.includes('medical')).reduce((s, e) => s + (e.amount || 0), 0);
    const eduExp = expenses.filter(exp => exp.description?.toLowerCase()?.includes('education') || exp.description?.toLowerCase()?.includes('book') || exp.description?.toLowerCase()?.includes('school')).reduce((s, e) => s + (e.amount || 0), 0);
    const staffCare = expenses.filter(exp => exp.category?.toLowerCase()?.includes('salaries')).reduce((s, e) => s + (e.amount || 0), 0) * 0.50;
    const totalUtilized = foodExp + medExp + eduExp + staffCare;
    const utilRate = stateGrants > 0 ? ((totalUtilized / stateGrants) * 100).toFixed(2) : '100.00';

    const colMetric = t('Metric');
    const colVal = t('Value');
    const rows = [
      { [colSec]: t('A. Funding Allocations Received'), [colMetric]: t('Provincial Child Care Maintenance Grants'), [colVal]: stateGrants },
      { [colSec]: t('B. Approved Maintenance Expenditures'), [colMetric]: t('Direct Food & Nutrition Outlays'), [colVal]: foodExp },
      { [colSec]: t('B. Approved Maintenance Expenditures'), [colMetric]: t('Children Specialized Healthcare & Medicine'), [colVal]: medExp },
      { [colSec]: t('B. Approved Maintenance Expenditures'), [colMetric]: t('School Books, Stationery & Uniforms'), [colVal]: eduExp },
      { [colSec]: t('B. Approved Maintenance Expenditures'), [colMetric]: t('Matron & Caregiver Direct Payroll Allocation (50%)'), [colVal]: staffCare },
      { [colSec]: t('Total Maintenance Utilized'), [colMetric]: t('Total Maintenance Utilized'), [colVal]: totalUtilized },
      { [colSec]: t('GRANT UTILIZATION RATE'), [colMetric]: t('GRANT UTILIZATION RATE'), [colVal]: `${utilRate}%` },
      { [colSec]: t('UNUTILIZED SURPLUS BALANCE'), [colMetric]: t('UNUTILIZED SURPLUS BALANCE'), [colVal]: stateGrants - totalUtilized },
    ];
    exportToExcel(rows, `OMS_Progress_Grant_Returns_${today}.xlsx`, 'Progress Returns');
  } else if (reportType === 'board_of_survey') {
    const fixedAssets = [
      { code: 'ASS-VEH-001', name: 'Toyota HiAce Center Delivery Van', acquisition: '2024-03-12', cost: 4500000, rate: 15, depr: 675000, condition: 'Good (Operational)' },
      { code: 'ASS-COM-001', name: 'HP Core-i5 Administrative Desktop PCs', acquisition: '2025-01-20', cost: 180000, rate: 20, depr: 36000, condition: 'Good (Operational)' },
      { code: 'ASS-COM-002', name: 'Dell Warden Core-i7 Laptop Computer', acquisition: '2025-05-15', cost: 120000, rate: 20, depr: 24000, condition: 'Good (Operational)' },
      { code: 'ASS-TAB-001', name: 'Lenovo Caregiver Tablet Devices (x5)', acquisition: '2025-08-10', cost: 150000, rate: 25, depr: 37500, condition: 'Fair (Minor Wear)' },
      { code: 'ASS-FUR-001', name: 'Oak Dining Hall Long Tables & Benches (x8)', acquisition: '2023-06-01', cost: 120000, rate: 10, depr: 12000, condition: 'Fair (Operational)' },
      { code: 'ASS-BED-001', name: 'Iron Dormitory Beds & Ortho Mattresses (x40)', acquisition: '2023-06-15', cost: 60000, rate: 15, depr: 9000, condition: 'Needs Repair' },
      { code: 'ASS-KIT-001', name: 'Commercial Gas Range & Industrial Ovens', acquisition: '2024-07-02', cost: 180000, rate: 10, depr: 18000, condition: 'Good (Operational)' },
    ];
    const rows = fixedAssets.map((a) => ({
      [t('Asset Code')]: a.code,
      [t('Asset Description')]: t(a.name, a.name),
      [t('Acquired')]: a.acquisition,
      [t('Original Cost')]: a.cost,
      [t('Rate')]: `${a.rate}%`,
      [t('Depreciation')]: a.depr,
      [t('Net Value')]: a.cost - a.depr,
      [t('Audit Condition')]: t(a.condition, a.condition),
    }));
    exportToExcel(rows, `OMS_Board_Of_Survey_${today}.xlsx`, 'Board of Survey');
  } else if (reportType === 'income_tracking') {
    const inKindDonations = donations.filter(d => d.type === 'goods' || d.type === 'meal');
    exportMultipleSheetsToExcel([
      {
        sheetName: t('Income Ledger'),
        data: incomes.map(inc => ({
          [t('Date')]: formatDate(inc.date),
          [t('Category')]: t(inc.category, inc.category),
          [t('Donor / Source Entity')]: inc.donor || t('Anonymous'),
          [t('Payment Method')]: t(inc.paymentMethod?.replace('_', ' '), inc.paymentMethod?.replace('_', ' ')),
          [t('Receipt / Ref Code')]: inc.refReceipt || t('N/A'),
          [colAmt]: formatCurrency(inc.amount),
        })),
      },
      {
        sheetName: t('Donations'),
        data: inKindDonations.map(don => ({
          [t('Date')]: formatDate(don.date || don.createdAt),
          [t('Material Type')]: don.type === 'meal' ? `${t('Meal Support')} (${t(don.mealType, don.mealType)})` : t(don.itemType, don.itemType),
          [t('Donor Name')]: don.donorID?.name || t('Anonymous Donor'),
          [t('Units/Qty')]: don.quantity || 0,
          [t('Status')]: t(don.status, don.status),
          [t('Estimated Value (LKR)')]: don.type === 'meal' ? (don.quantity || 0) * 500 : (don.quantity || 0) * 350,
        })),
      },
    ], `OMS_Income_Sponsorship_Log_${today}.xlsx`);
  } else if (reportType === 'expense_tracking') {
    const rows = expenses.map(exp => ({
      [t('Date')]: formatDate(exp.date),
      [t('Expense Category')]: t(exp.category, exp.category),
      [t('Voucher Description')]: exp.description,
      [t('Warden / Logger')]: exp.staffName,
      [t('Receipt Code')]: exp.referenceReceipt || t('N/A'),
      [colAmt]: formatCurrency(exp.amount),
    }));
    exportToExcel(rows, `OMS_Expense_Ledger_${today}.xlsx`, 'Expenses');
  } else if (reportType === 'petty_cash_trust' || reportType === 'special_funds') {
    const pettyCashExp = expenses.filter(e => e.amount < 5000);
    const colDet = t('Detail');
    const colStaffBen = t('Staff / Beneficiary');
    const rows = [
      { [colSec]: t('A. Petty Cash Reconciliation Ledger'), [colDet]: t('Warden Petty Cash Monthly Opening Float Balance'), [colStaffBen]: t('System Admin'), [colAmt]: 10000 }
    ];
    pettyCashExp.forEach(e => {
      rows.push({ [colSec]: t('A. Petty Cash Reconciliation Ledger'), [colDet]: e.description, [colStaffBen]: e.staffName, [colAmt]: -e.amount });
    });
    rows.push({ [colSec]: t("B. Children's Individual Savings Trust Accounts (Maturing at 18)"), [colDet]: '---', [colStaffBen]: '', [colAmt]: '' });
    childrenList.forEach(c => {
      const yearsAdmitted = new Date().getFullYear() - new Date(c.admissionDate).getFullYear();
      const trustBal = 15000 + (yearsAdmitted * 5000);
      const maturityYear = new Date(c.DOB).getFullYear() + 18;
      rows.push({
        [colSec]: t("B. Children's Individual Savings Trust Accounts (Maturing at 18)"),
        [colDet]: `${c.childID} - ${c.name}`,
        [colStaffBen]: `${t('Matures in')} ${maturityYear}`,
        [colAmt]: trustBal
      });
    });

    exportToExcel(rows, `OMS_Petty_Cash_Trust_Report_${today}.xlsx`, 'Petty Cash & Trust');
  } else if (reportType === 'detailed_cash_bank_book') {
    const sortedInc = [...incomes].sort((a, b) => new Date(a.date) - new Date(b.date));
    const sortedExp = [...expenses].sort((a, b) => new Date(a.date) - new Date(b.date));
    const totalIn = sortedInc.reduce((s, i) => s + (i.amount || 0), 0);
    const totalOut = sortedExp.reduce((s, e) => s + (e.amount || 0), 0);

    const incRows = sortedInc.map(inc => ({
      [t('Date')]: formatDate(inc.date),
      [t('Income Category')]: t(inc.category, inc.category),
      [t('Description / Donor')]: `${t(inc.category, inc.category)} - ${inc.donor || t('Anonymous')}`,
      [t('Method / Ref')]: `${t(inc.paymentMethod?.replace('_', ' '), inc.paymentMethod?.replace('_', ' '))}${inc.refReceipt ? ` (${inc.refReceipt})` : ''}`,
      [colAmt]: formatCurrency(inc.amount),
    }));
    incRows.push({ [t('Date')]: '', [t('Income Category')]: '', [t('Description / Donor')]: t('Total Income'), [t('Method / Ref')]: '', [colAmt]: formatCurrency(totalIn) });

    const expRows = sortedExp.map(exp => ({
      [t('Date')]: formatDate(exp.date),
      [t('Expense Category')]: t(exp.category, exp.category),
      [t('Voucher Description')]: exp.description,
      [t('Staff / Ref')]: `${exp.staffName}${exp.referenceReceipt ? ` (${exp.referenceReceipt})` : ''}`,
      [colAmt]: formatCurrency(exp.amount),
    }));
    expRows.push({ [t('Date')]: '', [t('Expense Category')]: '', [t('Voucher Description')]: t('Total Expenditure'), [t('Staff / Ref')]: '', [colAmt]: formatCurrency(totalOut) });

    // Cash Book & Bank Book sheet
    const basePetty = 10000;
    const isCashIn = (i) => i.paymentMethod === 'cash' && !i.bankAccount;
    const isCashOut = (e) => !e.bankAccount;
    const cashOpen = basePetty
      + fullIncomes.filter(i => isCashIn(i) && formatDate(i.date) < startDate).reduce((s, i) => s + (i.amount || 0), 0)
      - fullExpenses.filter(e => isCashOut(e) && formatDate(e.date) < startDate).reduce((s, e) => s + (e.amount || 0), 0);
    const cashClose = cashOpen
      + sortedInc.filter(isCashIn).reduce((s, i) => s + (i.amount || 0), 0)
      - sortedExp.filter(isCashOut).reduce((s, e) => s + (e.amount || 0), 0);

    const bookRows = [
      { [t('Section')]: t('Cash Book'), [t('Date')]: startDate || '', [t('Detail')]: t('Opening Cash in Hand Balance'), [colAmt]: formatCurrency(cashOpen) },
      { [t('Section')]: t('Cash Book'), [t('Date')]: endDate || '', [t('Detail')]: t('Closing Cash in Hand Balance'), [colAmt]: formatCurrency(cashClose) },
    ];
    bankAccounts.forEach(acc => {
      const matchAcc = (ref) => ref && (ref._id || ref) === acc._id;
      const inAfter = fullIncomes.filter(i => matchAcc(i.bankAccount) && formatDate(i.date) > endDate).reduce((s, i) => s + (i.amount || 0), 0);
      const outAfter = fullExpenses.filter(e => matchAcc(e.bankAccount) && formatDate(e.date) > endDate).reduce((s, e) => s + (e.amount || 0), 0);
      const inPer = sortedInc.filter(i => matchAcc(i.bankAccount)).reduce((s, i) => s + (i.amount || 0), 0);
      const outPer = sortedExp.filter(e => matchAcc(e.bankAccount)).reduce((s, e) => s + (e.amount || 0), 0);
      const closeBal = (acc.balance || 0) - inAfter + outAfter;
      const openBal = closeBal - inPer + outPer;
      const label = `${t('Bank Book')} - ${acc.accountNumber} (${acc.bankName})`;
      bookRows.push({ [t('Section')]: label, [t('Date')]: startDate || '', [t('Detail')]: t('Opening Balance'), [colAmt]: formatCurrency(openBal) });
      bookRows.push({ [t('Section')]: label, [t('Date')]: endDate || '', [t('Detail')]: t('Closing Balance'), [colAmt]: formatCurrency(closeBal) });
    });

    exportMultipleSheetsToExcel([
      { sheetName: t('Income Ledger'), data: incRows },
      { sheetName: t('Expense Ledger'), data: expRows },
      { sheetName: t('Cash & Bank Book'), data: bookRows },
    ], `OMS_Detailed_Income_Expense_BankBook_${today}.xlsx`);
  } else {
    // Default / Complete Financial Package
    exportMultipleSheetsToExcel([
      { sheetName: t('Income Ledger'), data: (incomes || []).map(i => ({ [t('Date')]: formatDate(i.date), [t('Category')]: t(i.category, i.category), [colAmt]: i.amount, [t('Donor / Source Entity')]: i.donor || t('Anonymous'), [t('Payment Method')]: t(i.paymentMethod?.replace('_', ' '), i.paymentMethod), [t('Receipt / Ref Code')]: i.refReceipt || t('N/A') })) },
      { sheetName: t('Expense Ledger'), data: (expenses || []).map(e => ({ [t('Date')]: formatDate(e.date), [t('Category')]: t(e.category, e.category), [colAmt]: e.amount, [t('Warden / Logger')]: e.staffName, [t('Description')]: e.description, [t('Receipt Code')]: e.referenceReceipt || t('N/A') })) },
      { sheetName: t('Bank Accounts'), data: (bankAccounts || []).map(a => ({ [t('Bank Account')]: a.bankName, [t('Account Name')]: a.accountName, [t('Account Number')]: a.accountNumber, [t('Current Balance')]: a.balance })) },
    ], `OMS_Financial_Package_${today}.xlsx`);
  }
}

// ─── 10. MASTER SYSTEM BACKUP ("EVERYTHING") EXPORT ───
export function exportMasterSystemBackupToExcel({
  children = [],
  staff = [],
  incomes = [],
  expenses = [],
  donations = [],
  meals = [],
  inventory = [],
  bankAccounts = [],
}) {
  const today = new Date().toISOString().split('T')[0];

  const sheets = [
    {
      sheetName: 'System Overview',
      data: [
        { 'Metric': 'Export Date', 'Value': today },
        { 'Metric': 'Registered Children', 'Value': children.length },
        { 'Metric': 'Staff Members', 'Value': staff.length },
        { 'Metric': 'Income Records Logged', 'Value': incomes.length },
        { 'Metric': 'Total Income (LKR)', 'Value': incomes.reduce((s, i) => s + (i.amount || 0), 0) },
        { 'Metric': 'Expense Records Logged', 'Value': expenses.length },
        { 'Metric': 'Total Expenses (LKR)', 'Value': expenses.reduce((s, e) => s + (e.amount || 0), 0) },
        { 'Metric': 'Donation Records', 'Value': donations.length },
        { 'Metric': 'Meal Bookings Logged', 'Value': meals.length },
        { 'Metric': 'Inventory Stock Items', 'Value': inventory.length },
        { 'Metric': 'Active Bank Accounts', 'Value': bankAccounts.length },
        { 'Metric': 'Total Bank Reserves (LKR)', 'Value': bankAccounts.reduce((s, a) => s + (a.balance || 0), 0) },
      ]
    },
    {
      sheetName: 'Children Records',
      data: children.map((c, i) => ({
        '#': i + 1,
        'Child ID': c.childID,
        'Name': c.name,
        'Gender': c.gender,
        'DOB': formatDate(c.DOB),
        'Admission Date': formatDate(c.admissionDate),
        'Status': c.status,
        'Blood Type': c.bloodType || 'N/A',
        'Allergies': c.allergies || 'None',
        'Guardian Name': c.guardianInfo?.name || 'N/A',
        'Guardian Contact': c.guardianInfo?.contact || 'N/A',
      }))
    },
    {
      sheetName: 'Staff Directory',
      data: staff.map((s, i) => ({
        '#': i + 1,
        'Name': s.name,
        'Username': s.username,
        'Role': s.role,
        'Job Role': s.jobRole || 'Staff',
        'Contact': s.contactDetails || 'N/A',
        'NIC': s.nic || 'N/A',
        'Active': s.isActive ? 'YES' : 'NO',
      }))
    },
    {
      sheetName: 'Income Ledger',
      data: incomes.map((inc, i) => ({
        '#': i + 1,
        'Date': formatDate(inc.date),
        'Category': inc.category,
        'Amount (LKR)': inc.amount,
        'Method': inc.paymentMethod,
        'Donor': inc.donor,
        'Receipt Ref': inc.refReceipt || 'N/A',
      }))
    },
    {
      sheetName: 'Expenses Ledger',
      data: expenses.map((exp, i) => ({
        '#': i + 1,
        'Date': formatDate(exp.date),
        'Category': exp.category,
        'Amount (LKR)': exp.amount,
        'Staff': exp.staffName,
        'Description': exp.description,
        'Invoice Ref': exp.referenceReceipt || 'N/A',
      }))
    },
    {
      sheetName: 'Donations',
      data: donations.map((d, i) => ({
        '#': i + 1,
        'Donation ID': d.donationID,
        'Date': formatDate(d.date || d.createdAt),
        'Donor': d.donorID?.name || 'Anonymous',
        'Type': d.type,
        'Amount / Details': d.type === 'cash' ? `LKR ${d.amount}` : (d.type === 'goods' ? `${d.quantity}x ${d.itemType}` : `${d.quantity}x ${d.mealType}`),
        'Status': d.status,
        'Receipt Ref': d.receiptRef || 'N/A',
      }))
    },
    {
      sheetName: 'Meal Bookings',
      data: meals.map((m, i) => ({
        '#': i + 1,
        'Meal Date': formatDate(m.mealDate),
        'Slot': m.mealType,
        'Donor': m.donorID?.name || 'Valued Donor',
        'Beneficiaries': m.quantity || 50,
        'Preparation': m.mealDonationType === 'bringyourown' ? 'Self-Catered' : 'Centre-Prepared',
        'Cost (LKR)': m.estimatedCost || 0,
        'Status': m.status,
      }))
    },
    {
      sheetName: 'Inventory Stores',
      data: inventory.map((it, i) => ({
        '#': i + 1,
        'Item No.': it.itemNumber || 'N/A',
        'Item Name': it.name,
        'Category': it.category,
        'Quantity': it.quantity,
        'Unit': it.unit,
        'Status': it.status,
      }))
    },
    {
      sheetName: 'Bank Accounts',
      data: bankAccounts.map((b, i) => ({
        '#': i + 1,
        'Bank Name': b.bankName,
        'Account Name': b.accountName,
        'Account Number': b.accountNumber,
        'Balance (LKR)': b.balance,
      }))
    }
  ];

  exportMultipleSheetsToExcel(sheets, `OMS_Complete_System_Master_Backup_${today}.xlsx`);
}
