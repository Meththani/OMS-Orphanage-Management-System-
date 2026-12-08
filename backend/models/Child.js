/* [VIVA] Child Schema (MongoDB collection: children)
 * - To add a new field to a child profile (e.g. schoolName, hobbies), add it to childSchema below,
 *   then include the input in frontend/src/pages/ChildrenManagement.jsx.
 * - isNameUnknown / isDobEstimated / temporaryNotes support unidentified children without full details.
 */
const mongoose = require('mongoose');

const childSchema = new mongoose.Schema(
  {
    childID: { type: String, required: true, unique: true },
    name: { type: String, required: true },
    isNameUnknown: { type: Boolean, default: false },
    DOB: { type: Date, required: true },
    isDobEstimated: { type: Boolean, default: false },
    gender: { type: String, enum: ['male', 'female'], required: true },
    admissionDate: { type: Date, required: true },
    temporaryNotes: { type: String },
    status: { type: String, enum: ['active', 'archived'], default: 'active' },
    guardianInfo: {
      name: String,
      relation: String,
      contact: String,
    },
    bloodType: { type: String },
    allergies: { type: String },
    photo: { type: String },
    assignedStaff: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
  },
  { timestamps: true }
);

module.exports = mongoose.model('Child', childSchema);
