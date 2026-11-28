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
  .get(restrictTo('accountant', 'admin', 'staff'), getAllExpenses)
  .post(restrictTo('accountant', 'admin', 'staff'), recordExpense);

module.exports = router;
