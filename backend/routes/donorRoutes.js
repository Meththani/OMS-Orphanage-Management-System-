const express = require('express');
const {
  getAllDonors,
  getDonor,
  createDonor,
  updateDonor,
} = require('../controllers/donorController');
const { protect, restrictTo } = require('../middleware/auth');

const router = express.Router();

router.use(protect, restrictTo('admin', 'staff'));

router.route('/')
  .get(getAllDonors)
  .post(createDonor);

router.route('/:id')
  .get(getDonor)
  .patch(updateDonor);

module.exports = router;
