import mongoose from "mongoose";

const followUpSchema = new mongoose.Schema({
  question: String,
  answer: { type: String, default: "" },
  feedback: { type: String, default: "" },
  score: { type: Number, default: 0 },
  timeLimit: { type: Number, default: 90 },
  timeTaken: { type: Number, default: 0 },
  confidence: { type: Number, default: 0 },
  communication: { type: Number, default: 0 },
  correctness: { type: Number, default: 0 },
  audioConfidenceLabel: String,
  audioConfidenceScore: { type: Number, default: 0 },
}, { timestamps: true });

const questionsSchema = new mongoose.Schema({
  question: String,
  difficulty: String,
  timeLimit: Number,
  answer: String,
  feedback: String,
  score: { type: Number, default: 0 },
  confidence: { type: Number, default: 0 },
  communication: { type: Number, default: 0 },
  correctness: { type: Number, default: 0 },
  audioConfidenceLabel: String,
  audioConfidenceScore: { type: Number, default: 0 },
  followUps: { type: [followUpSchema], default: [] },
});

const interviewSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  role: { type: String, required: true },
  experience: { type: String, required: true },
  mode: { type: String, enum: ["HR", "Technical"], required: true },
  resumeText: String,
  questions: [questionsSchema],
  finalScore: { type: Number, default: 0 },
  status: { type: String, enum: ["Incompleted", "completed"], default: "Incompleted" },
}, { timestamps: true });

const Interview = mongoose.model("Interview", interviewSchema);
export default Interview;
