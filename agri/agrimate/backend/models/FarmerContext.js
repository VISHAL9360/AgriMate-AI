import mongoose from 'mongoose';

const farmerContextSchema = new mongoose.Schema({
  user:             { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
  crop:             { type: String, required: true, default: 'Paddy' },
  variety:          { type: String, default: '' },
  sowingDate:       { type: Date, default: null },
  growthStage:      {
    type: String,
    enum: ['Seedling', 'Vegetative', 'Tillering', 'Flowering', 'Fruiting', 'Grain Filling', 'Maturity'],
    default: 'Tillering',
  },
  irrigationMethod: { type: String, default: 'Canal / Flood' },
  soilType:         { type: String, default: 'Loamy' },
  areaAcres:        { type: Number, default: 12 },
  location: {
    state:    { type: String, default: 'Tamil Nadu' },
    district: { type: String, default: 'Thanjavur' },
    village:  { type: String, default: '' },
  },
  active: { type: Boolean, default: true },
}, { timestamps: true });

export default mongoose.model('FarmerContext', farmerContextSchema);
