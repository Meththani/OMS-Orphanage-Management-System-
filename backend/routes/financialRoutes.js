/* [VIVA] Financial Routes (/api/finances/*)
 * - Edit restrictTo(...) here to change which roles can view/create bank accounts, income, or expenses.
 * - Note: GET /expenses includes 'admin' so Financial Reports works, while POST /expenses is 'accountant'-only.
 */
const express = require('express');
const {
  getFinancialSummary,
  getBankAccounts,
  createBankAccount,
  getAllIncome,
  recordIncome,
  getAllExpenses,
  recordExpense,
} = require('../controllers/financialController');
const { protect, restrictTo } = require('../middleware/auth');

const router = express.Router();

router.use(protect);

router.get('/summary', restrictTo('accountant', 'admin'), getFinancialSummary);

router.route('/bank-accounts')
  .get(restrictTo('accountant', 'admin'), getBankAccounts)
  .post(restrictTo('accountant', 'admin'), createBankAccount);

router.route('/income')
  .get(restrictTo('accountant', 'admin'), getAllIncome)
  .post(restrictTo('accountant', 'admin'), recordIncome);

router.route('/expenses')
  .get(restrictTo('accountant', 'admin'), getAllExpenses)
  .post(restrictTo('accountant'), recordExpense);

module.exports = router;
