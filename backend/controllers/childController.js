/* [VIVA] Child Controller
 * - Auto-generates childID (CH-YYYY-NNN) via generateChildID().
 * - Age limit rule (age > 18) is checked in BOTH createChild() and updateChild() below.
 * - Unknown-name fallback ('Unnamed Boy/Girl (CH-YYYY-NNN)') is handled in createChild().
 */
const Child = require('../models/Child');
const MedicalRecord = require('../models/MedicalRecord');
const EducationRecord = require('../models/EducationRecord');

// Helper: generate a unique child ID like CH-2026-001
const generateChildID = async () => {
  const year = new Date().getFullYear();
  const prefix = `CH-${year}-`;
  const last = await Child.findOne({ childID: new RegExp(`^${prefix}`) })
    .sort({ childID: -1 })
    .select('childID');

  let seq = 1;
  if (last && last.childID) {
    const parts = last.childID.split('-');
    const lastNum = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(lastNum)) seq = lastNum + 1;
  }
  return `${prefix}${String(seq).padStart(3, '0')}`;
};

// Helper: check if DOB is a future calendar date
const isFutureDOB = (dobVal) => {
  if (!dobVal) return false;
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (typeof dobVal === 'string' && /^\d{4}-\d{2}-\d{2}/.test(dobVal)) {
    return dobVal.slice(0, 10) > todayStr;
  }
  const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
  return new Date(dobVal) > endOfToday;
};

// Helper: build estimated DOB from age in years (0-18)
const dobFromEstimatedAge = (estimatedAge) => {
  const ageNum = Number(estimatedAge);
  if (isNaN(ageNum) || ageNum < 0) return null;
  const approxYear = new Date().getFullYear() - Math.floor(ageNum);
  return new Date(`${approxYear}-01-01`);
};

// POST /api/children
exports.createChild = async (req, res) => {
  try {
    const payload = { ...req.body };

    if (!payload.DOB && payload.estimatedAge !== undefined && payload.estimatedAge !== '') {
      const approxDob = dobFromEstimatedAge(payload.estimatedAge);
      if (approxDob) {
        payload.DOB = approxDob;
        payload.isDobEstimated = true;
      }
    }

    // [VIVA] Age Validation Rule: change 18 here (and in updateChild + ChildrenManagement.jsx) if max age changes
    if (payload.DOB) {
      if (isFutureDOB(payload.DOB)) {
        return res.status(400).json({
          status: 'error',
          message: 'Date of birth cannot be in the future.',
        });
      }
      const birthYear = new Date(payload.DOB).getFullYear();
      const currentYear = new Date().getFullYear();
      const age = currentYear - birthYear;
      if (age > 18) {
        return res.status(400).json({
          status: 'error',
          message: `Cannot register child older than 18 years (calculated age is ${age} years based on birth year ${birthYear}).`,
        });
      }
    }

    const childID = await generateChildID();

    if (payload.isNameUnknown || !String(payload.name || '').trim()) {
      payload.isNameUnknown = true;
      if (!String(payload.name || '').trim()) {
        const prefix = payload.gender === 'female' ? 'Unnamed Girl' : payload.gender === 'male' ? 'Unnamed Boy' : 'Unnamed Child';
        payload.name = `${prefix} (${childID})`;
      }
      if (!payload.admissionDate) {
        payload.admissionDate = new Date();
      }
    }

    delete payload.estimatedAge;
    const child = await Child.create({ ...payload, childID });
    res.status(201).json({ status: 'success', data: child });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};

// GET /api/children?status=active
exports.getAllChildren = async (req, res) => {
  try {
    const filter = {};
    if (req.query.status) filter.status = req.query.status;

    const children = await Child.find(filter).populate('assignedStaff', 'name jobRole');
    res.status(200).json({ status: 'success', results: children.length, data: children });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// GET /api/children/:id — returns the profile plus its medical/education history
exports.getChild = async (req, res) => {
  try {
    const child = await Child.findById(req.params.id).populate('assignedStaff', 'name jobRole');
    if (!child) return res.status(404).json({ status: 'fail', message: 'Child not found.' });

    const [medicalRecords, educationRecords] = await Promise.all([
      MedicalRecord.find({ childID: child._id }).sort('-recordDate'),
      EducationRecord.find({ childID: child._id }),
    ]);

    res.status(200).json({ status: 'success', data: { child, medicalRecords, educationRecords } });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// PATCH /api/children/:id
exports.updateChild = async (req, res) => {
  try {
    const payload = { ...req.body };

    if (!payload.DOB && payload.estimatedAge !== undefined && payload.estimatedAge !== '') {
      const approxDob = dobFromEstimatedAge(payload.estimatedAge);
      if (approxDob) {
        payload.DOB = approxDob;
        payload.isDobEstimated = true;
      }
    }

    // [VIVA] Age Validation Rule: change 18 here (and in updateChild + ChildrenManagement.jsx) if max age changes
    if (payload.DOB) {
      if (isFutureDOB(payload.DOB)) {
        return res.status(400).json({
          status: 'error',
          message: 'Date of birth cannot be in the future.',
        });
      }
      const birthYear = new Date(payload.DOB).getFullYear();
      const currentYear = new Date().getFullYear();
      const age = currentYear - birthYear;
      if (age > 18) {
        return res.status(400).json({
          status: 'error',
          message: `Cannot register child older than 18 years (calculated age is ${age} years based on birth year ${birthYear}).`,
        });
      }
    }

    if (payload.isNameUnknown && !String(payload.name || '').trim()) {
      const existing = await Child.findById(req.params.id).select('childID gender');
      if (existing) {
        const g = payload.gender || existing.gender;
        const prefix = g === 'female' ? 'Unnamed Girl' : g === 'male' ? 'Unnamed Boy' : 'Unnamed Child';
        payload.name = `${prefix} (${existing.childID})`;
      }
    }

    delete payload.estimatedAge;
    const child = await Child.findByIdAndUpdate(req.params.id, payload, {
      new: true,
      runValidators: true,
    });
    if (!child) return res.status(404).json({ status: 'fail', message: 'Child not found.' });
    res.status(200).json({ status: 'success', data: child });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};

// PATCH /api/children/:id/archive — soft delete, admin-only (see childRoutes.js)
exports.archiveChild = async (req, res) => {
  try {
    const child = await Child.findByIdAndUpdate(req.params.id, { status: 'archived' }, { new: true });
    if (!child) return res.status(404).json({ status: 'fail', message: 'Child not found.' });
    res.status(200).json({ status: 'success', message: 'Child record archived.', data: child });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// POST /api/children/:id/medical-records
exports.addMedicalRecord = async (req, res) => {
  try {
    const record = await MedicalRecord.create({ ...req.body, childID: req.params.id });
    res.status(201).json({ status: 'success', data: record });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};

// POST /api/children/:id/education-records
exports.addEducationRecord = async (req, res) => {
  try {
    const record = await EducationRecord.create({ ...req.body, childID: req.params.id });
    res.status(201).json({ status: 'success', data: record });
  } catch (err) {
    res.status(400).json({ status: 'error', message: err.message });
  }
};

// DELETE /api/children/:id — permanent delete (admin only)
exports.deleteChild = async (req, res) => {
  try {
    const child = await Child.findByIdAndDelete(req.params.id);
    if (!child) return res.status(404).json({ status: 'fail', message: 'Child not found.' });

    // Delete associated medical and education history
    await Promise.all([
      MedicalRecord.deleteMany({ childID: child._id }),
      EducationRecord.deleteMany({ childID: child._id })
    ]);

    res.status(200).json({ status: 'success', message: 'Child record permanently deleted.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// DELETE /api/children/medical-records/:id
exports.deleteMedicalRecord = async (req, res) => {
  try {
    const record = await MedicalRecord.findByIdAndDelete(req.params.id);
    if (!record) return res.status(404).json({ status: 'fail', message: 'Medical record not found.' });
    res.status(200).json({ status: 'success', message: 'Medical record deleted.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};

// DELETE /api/children/education-records/:id
exports.deleteEducationRecord = async (req, res) => {
  try {
    const record = await EducationRecord.findByIdAndDelete(req.params.id);
    if (!record) return res.status(404).json({ status: 'fail', message: 'Academic record not found.' });
    res.status(200).json({ status: 'success', message: 'Academic record deleted.' });
  } catch (err) {
    res.status(500).json({ status: 'error', message: err.message });
  }
};
