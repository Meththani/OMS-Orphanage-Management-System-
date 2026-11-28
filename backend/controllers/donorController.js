const Donor = require('../models/Donor');

const generateDonorID = () => `DON-${Date.now()}`;

// GET /api/donors
exports.getAllDonors = async (req, res) => {
  try {
    const donors = await Donor.find().sort('-createdAt');
    res.status(200).json({ status: 'success', results: donors.length, data: donors });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// GET /api/donors/:id
exports.getDonor = async (req, res) => {
  try {
    const donor = await Donor.findById(req.params.id);
    if (!donor) return res.status(404).json({ status: 'fail', message: 'Donor not found.' });
    res.status(200).json({ status: 'success', data: donor });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// POST /api/donors
exports.createDonor = async (req, res) => {
  try {
    const { name, contactDetails, email, type, preference } = req.body;
    if (!name || !contactDetails || !email || !type) {
      return res.status(400).json({ status: 'fail', message: 'Missing required donor fields.' });
    }

    const donor = await Donor.create({
      donorID: generateDonorID(),
      name,
      contactDetails,
      email,
      type,
      preference: preference || undefined,
    });

    res.status(201).json({ status: 'success', data: donor });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};

// PATCH /api/donors/:id
exports.updateDonor = async (req, res) => {
  try {
    const { name, contactDetails, email, type, preference } = req.body;
    const updates = {};
    if (name !== undefined) updates.name = name;
    if (contactDetails !== undefined) updates.contactDetails = contactDetails;
    if (email !== undefined) updates.email = email;
    if (type !== undefined) updates.type = type;
    if (preference !== undefined) updates.preference = preference || undefined;

    const donor = await Donor.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!donor) return res.status(404).json({ status: 'fail', message: 'Donor not found.' });

    res.status(200).json({ status: 'success', data: donor });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};
