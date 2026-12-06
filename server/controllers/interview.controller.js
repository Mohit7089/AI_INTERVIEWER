import fs from "fs"
import { askAi } from "../services/openRouter.service.js";
import User from "../models/user.model.js";
import Interview from "../models/interview.model.js";
import axios from "axios";
import FormData from "form-data";
import ffmpeg from "fluent-ffmpeg";
import ffmpegInstaller from "@ffmpeg-installer/ffmpeg";
import path from "path";
import { transcribeAudio } from "../services/whisper.service.js";

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

const callResumeAnalyzer = async (filePath) => {
  const formData = new FormData();

  formData.append("file", fs.createReadStream(filePath));

  const res = await axios.post(
    "http://127.0.0.1:5000/analyze",
    formData,
    {
      headers: formData.getHeaders(),
    }
  );

  return res.data;
};

export const submitAudio = async (req, res) => {
  const webmPath = req.file?.path;
  const wavPath = webmPath?.replace(/\.webm$/, ".wav");

  try {
    const { interviewId, question, parentQuestionId, isFollowUp } = req.body;

    if (!webmPath) {
      return res.status(400).json({
        success: false,
        message: "Audio file is required"
      });
    }

    await new Promise((resolve, reject) => {
      ffmpeg(webmPath)
        .toFormat("wav")
        .audioFrequency(22050)
        .on("end", resolve)
        .on("error", reject)
        .save(wavPath);
    });

    const form = new FormData();
    form.append("audio", fs.createReadStream(wavPath));
    form.append("question_id", question || "interview-answer");

    const { data } = await axios.post(
      `${process.env.CONFIDENCE_API_URL}/analyse`,
      form,
      { headers: form.getHeaders() }
    );

    const interview = await Interview.findById(interviewId);

    if (!interview) {
      return res.status(404).json({
        success: false,
        message: "Interview not found"
      });
    }

    const parent = parentQuestionId
      ? interview.questions.id(parentQuestionId)
      : interview.questions.find(
          q => q.question?.trim() === question?.trim()
        );

    if (parent && (isFollowUp === "true" || isFollowUp === true)) {
      const followUp = parent.followUps.find(
        f => f.question?.trim() === question?.trim()
      );

      if (followUp) {
        followUp.audioConfidenceLabel = data.predicted_label;
        followUp.audioConfidenceScore =
          Number(data.confidence_score || 0) * 10;
      }
    } else if (parent) {
      parent.audioConfidenceLabel = data.predicted_label;
      parent.audioConfidenceScore =
        Number(data.confidence_score || 0) * 10;
    }

    if (parent) await interview.save();

    return res.status(200).json({
      success: true,
      confidence: data
    });

  } catch (err) {
    console.error("Confidence analysis failed:", err.message);

    return res.status(500).json({
      success: false,
      message: "Audio analysis failed"
    });

  } finally {
    if (webmPath) fs.unlink(webmPath, () => {});
    if (wavPath) fs.unlink(wavPath, () => {});
  }
};


export const transcribeSpeech = async (req, res) => {
  let filePath = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        message: "No audio file uploaded"
      });
    }

    filePath = req.file.path;

    const fileBuffer = fs.readFileSync(filePath);

    const result = await transcribeAudio(
      fileBuffer,
      req.file.originalname || "answer.webm"
    );

    return res.status(200).json({
      transcript: result.transcript,
      language: result.language,
      language_probability: result.language_probability
    });

  } catch (error) {
    console.error("Transcription controller error:", error);

    return res.status(500).json({
      message: "Transcription failed",
      transcript: ""
    });

  } finally {
    if (filePath && fs.existsSync(filePath)) {
      fs.unlink(filePath, (err) => {
        if (err) {
          console.error("Temporary audio cleanup failed:", err);
        }
      });
    }
  }
};


export const analyzeResume = async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({
        message: "Resume required"
      });
    }

    const filepath = req.file.path;

    const result = await callResumeAnalyzer(filepath);

    const resumeText = result.resumeText;

    const safeText = resumeText?.slice(0, 2000);

    if (!resumeText || resumeText.trim().length < 50) {
      console.log("Resume text is empty or too short");

      return res.status(400).json({
        message: "Resume text extraction failed"
      });
    }

    const aiResponse = await askAi([
      {
        role: "system",
        content: `
You are an expert ATS resume reviewer.

Analyze the resume and return ONLY valid JSON.

{
  "summary": "Generate an AI evaluation of the candidate.

Rules:
- DO NOT copy or paraphrase the resume summary.
- Ignore any Summary, Profile, or Objective section already present in the resume.
- Write a new evaluation based on the candidate's skills, projects, education, and experience.
- Write from a recruiter's perspective.
- Mention candidate honest resume analysis, with both pros and cons.
- Keep it to 3-4 sentences.",

  "projects": [
    {
      "project_name": "string",
      "summary": "Brief explanation of the project in 2-3 sentences."
    }
  ],

  "strengths": [
    "...",
    "...",
    "...",
    "..."
  ],

  "weaknesses": [
    "...",
    "...",
    "...",
    "..."
  ]
}

Rules:
- Write a professional summary in 4-5 sentences.
- Extract at most 3 important projects.
- For each project, provide a concise summary.
- Provide exactly 5 strengths based ONLY on the resume.
- Provide exactly 5 weaknesses based on missing information or areas for improvement.
- Do not invent projects, experience, or skills.
- If no projects are found, return an empty array.
- Return ONLY valid JSON without markdown.
`
      },
      {
        role: "user",
        content: safeText
      }
    ]);

    console.log("Flask Response:", result);
    console.log("AI Response:", aiResponse);

    if (fs.existsSync(filepath)) {
      fs.unlinkSync(filepath);
    }

    const role = result.roles?.[0]?.[0]?.toUpperCase() || "DEVELOPER";

    let summary = "";
    let strengths = [];
    let weaknesses = [];
    let projects = [];

    try {
      if (!aiResponse || !aiResponse.trim()) {
        throw new Error("Empty AI response");
      }

      const clean = aiResponse
        .replace(/```json/g, "")
        .replace(/```/g, "")
        .trim();

      const parsed = JSON.parse(clean);

      console.log("Parsed LLM:", parsed);

      summary = parsed.summary || "";
      strengths = parsed.strengths || [];
      weaknesses = parsed.weaknesses || [];

      projects = (parsed.projects || []).map(project => ({
        name: project.project_name,
        description: project.summary
      }));

    } catch (err) {
      console.error("LLM Parsing Failed", err);

      projects = (result.projects || []).map(project => ({
        name: project.project_name,
        description: project.summary
      }));

      summary = "";
      strengths = [];
      weaknesses = [];
    }

    const skills = (result.skills || [])
      .map(s => s.toUpperCase())
      .sort();

    const softSkills = (result.soft_skills || [])
      .map(s => s.toUpperCase())
      .sort();

    return res.json({
      role,
      experience: "",
      projects,
      summary,
      strengths,
      weaknesses,
      skills,
      softSkills,
      score: result.resume_score || result.score || 0,
      atsScore: result.analysis?.ats_score || 0,
      topSkills: result.analysis?.top_skills || [],
      missingSkills: result.analysis?.missing_skills || [],
      suggestions: result.analysis?.suggestions || [],
      careerRecommendation:
        result.analysis?.career_recommendation || [],
      contact: result.contact || {}
    });

  } catch (error) {
    console.error(error);

    if (req.file && fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }

    return res.status(500).json({
      message: error.message
    });
  }
};


export const generateQuestion = async (req, res) => {
  try {
    let { role, experience, mode, resumeText, projects, skills } = req.body;

    role = role?.trim();
    experience = experience?.trim();
    mode = mode?.trim();

    if (!role || !experience || !mode) {
      return res.status(400).json({
        message: "Role, Experience and Mode are required."
      });
    }

    const user = await User.findById(req.userId);

    if (!user) {
      return res.status(404).json({
        message: "User not found."
      });
    }

    const projectText = Array.isArray(projects) && projects.length
      ? projects.join(", ")
      : "None";

    const skillsText = Array.isArray(skills) && skills.length
      ? skills.join(", ")
      : "None";

    const safeResume = resumeText?.trim() || "None";

    const userPrompt = `
Role: ${role}
Experience: ${experience}
InterviewMode: ${mode}
Projects: ${projectText}
Skills: ${skillsText}
Resume: ${safeResume}
`;

    if (!userPrompt.trim()) {
      return res.status(400).json({
        message: "Prompt content is empty."
      });
    }

    const messages = [
      {
        role: "system",
        content: `
You are a real human interviewer conducting a professional interview.

Speak in simple, natural English as if you are directly talking to the candidate.

Generate exactly 5 interview questions.

Strict Rules:
- Ask technical questions.
- Each question must contain between 15 and 25 words.
- Each question must be a single complete sentence.
- Do NOT number them.
- Do NOT add explanations.
- Do NOT add extra text before or after.
- One question per line only.
- Keep language simple and conversational.
- Questions must feel practical and realistic.

Difficulty progression:
Question 1 → easy
Question 2 → easy
Question 3 → medium
Question 4 → medium
Question 5 → hard

Make questions based on the candidate's role, experience,
interview mode, projects, skills, and resume details.
`
      },
      {
        role: "user",
        content: userPrompt
      }
    ];

    const aiResponse = await askAi(messages);

    if (!aiResponse || !aiResponse.trim()) {
      return res.status(500).json({
        message: "AI returned empty response."
      });
    }

    const questionsArray = aiResponse
      .split("\n")
      .map(q => q.trim())
      .filter(q => q.length > 0)
      .slice(0, 5);

    if (questionsArray.length === 0) {
      return res.status(500).json({
        message: "AI failed to generate questions."
      });
    }

    user.credits -= 50;
    await user.save();

    const interview = await Interview.create({
      userId: user._id,
      role,
      experience,
      mode,
      resumeText: safeResume,
      questions: questionsArray.map((q, index) => ({
        question: q,
        difficulty: ["easy", "easy", "medium", "medium", "hard"][index],
        timeLimit: [60, 60, 90, 90, 120][index],
      }))
    });

    res.json({
      interviewId: interview._id,
      creditsLeft: user.credits,
      userName: user.name,
      questions: interview.questions
    });

  } catch (error) {
    return res.status(500).json({
      message: `failed to create interview ${error}`
    });
  }
};


export const submitAnswer = async (req, res) => {
  try {
    const {
      interviewId,
      question,
      answer,
      timeTaken,
      parentQuestionId,
      isFollowUp = false
    } = req.body;

    const interview = await Interview.findById(interviewId);

    if (!interview) {
      return res.status(404).json({
        message: "Interview not found"
      });
    }

    const parent = parentQuestionId
      ? interview.questions.id(parentQuestionId)
      : interview.questions.find(
          q => q.question?.trim() === question?.trim()
        );

    if (!parent) {
      return res.status(404).json({
        message: "Interview question not found"
      });
    }

    const isFollowUpAnswer =
      isFollowUp === true || isFollowUp === "true";

    const target = isFollowUpAnswer
      ? parent.followUps.find(
          f => f.question?.trim() === question?.trim()
        )
      : parent;

    if (!target) {
      return res.status(404).json({
        message: "Follow-up question not found"
      });
    }

    if (!answer?.trim()) {
      target.answer = "";
      target.score = 0;
      target.feedback = "You did not submit an answer.";

      await interview.save();

      return res.json({
        score: 0,
        feedback: target.feedback,
        nextQuestion: null
      });
    }

    if (timeTaken > (target.timeLimit || (isFollowUpAnswer ? 90 : 60))) {
      target.answer = answer;
      target.score = 0;
      target.feedback = "Time limit exceeded.";

      await interview.save();

      return res.json({
        score: 0,
        feedback: target.feedback,
        nextQuestion: null
      });
    }

    // One LLM request evaluates the answer and generates an optional follow-up.
    const prompt = `
You are a fair professional interviewer.

Evaluate the candidate's answer out of 10 based on correctness, relevance,
clarity and depth. Give concise, constructive feedback in one sentence.

${
  isFollowUpAnswer
    ? "This is already a follow-up answer. Do not generate another follow-up."
    : "Also generate ONE relevant follow-up question based on the candidate's answer. If no useful follow-up is appropriate, return an empty string."
}

Question: ${question}
Candidate answer: ${answer}

Return ONLY valid JSON:
{"score": 0, "feedback": "concise feedback", "nextQuestion": ""}
`;
    const aiStartTime = Date.now();
    const raw = await askAi([
      {
        role: "user",
        content: prompt
      }
    ]);
    console.log(
        "AI EVALUATION TIME:",
        ((Date.now() - aiStartTime) / 1000).toFixed(2),
        "seconds"
    );
    const clean = String(raw || "")
      .replace(/```json|```/g, "")
      .trim();

    const parsed = JSON.parse(clean);

    const score = Math.max(
      0,
      Math.min(10, Number(parsed.score) || 0)
    );

    const feedback = String(
      parsed.feedback || "Could not evaluate this answer."
    );

    const generatedFollowUp = String(parsed.nextQuestion || "")
      .trim()
      .replace(/^["']|["']$/g, "");

    target.answer = answer;
    target.score = score;
    target.feedback = feedback;
    target.confidence = score;
    target.communication = score;
    target.correctness = score;

    if (isFollowUpAnswer) {
      target.timeTaken = Number(timeTaken || 0);
    }

    let nextQuestion = null;

    if (
      !isFollowUpAnswer &&
      parent.followUps.length === 0 &&
      generatedFollowUp
    ) {
      nextQuestion = generatedFollowUp;

      parent.followUps.push({
        question: nextQuestion,
        timeLimit: 90
      });
    }

    await interview.save();

    return res.status(200).json({
      score,
      feedback,
      nextQuestion
    });

  } catch (error) {
    console.error("submitAnswer error:", error);

    return res.status(500).json({
      message: `failed to submit answer ${error.message}`
    });
  }
};


export const finishInterview = async (req, res) => {
  try {
    const { interviewId } = req.body;

    const interview = await Interview.findById(interviewId);

    if (!interview) {
      return res.status(404).json({
        message: "Interview not found"
      });
    }

    const answers = interview.questions.flatMap(
      q => [q, ...(q.followUps || [])]
    );

    const avg = key => answers.length
      ? answers.reduce(
          (sum, item) => sum + (Number(item[key]) || 0),
          0
        ) / answers.length
      : 0;

    const audioAnswers = answers.filter(
      item => Boolean(item.audioConfidenceLabel)
    );

    const questionWiseScore = interview.questions.map(q => ({
      _id: q._id,
      question: q.question,
      answer: q.answer || "",
      score: q.score || 0,
      feedback: q.feedback || "",
      audioConfidenceScore: q.audioConfidenceScore || 0,
      audioConfidenceLabel: q.audioConfidenceLabel || null,

      followUps: (q.followUps || []).map(f => ({
        _id: f._id,
        question: f.question,
        answer: f.answer || "",
        score: f.score || 0,
        feedback: f.feedback || "",
        audioConfidenceScore: f.audioConfidenceScore || 0,
        audioConfidenceLabel: f.audioConfidenceLabel || null,
      })),
    }));

    const finalScore = Number(avg("score").toFixed(1));
    const confidence = Number(avg("confidence").toFixed(1));
    const communication = Number(avg("communication").toFixed(1));
    const correctness = Number(avg("correctness").toFixed(1));

    const audioConfidence = audioAnswers.length
      ? Number((
          audioAnswers.reduce(
            (sum, item) =>
              sum + Number(item.audioConfidenceScore || 0),
            0
          ) / audioAnswers.length
        ).toFixed(2))
      : 0;

    interview.finalScore = finalScore;
    interview.status = "completed";

    await interview.save();

    return res.json({
      finalScore,
      confidence,
      communication,
      correctness,
      audioConfidence,
      questionWiseScore
    });

  } catch (error) {
    console.error("finishInterview error:", error);

    return res.status(500).json({
      message: error.message
    });
  }
};


export const getMyInterviews = async (req, res) => {
  try {
    const interviews = await Interview.find({
      userId: req.userId
    })
      .sort({ createdAt: -1 })
      .select("role experience mode finalScore status createdAt");

    return res.status(200).json(interviews);

  } catch (error) {
    return res.status(500).json({
      message: `failed to find currentUser Interview ${error}`
    });
  }
};


export const getInterviewReport = async (req, res) => {
  try {
    const interview = await Interview.findById(req.params.id);

    if (!interview) {
      return res.status(404).json({
        message: "Interview not found"
      });
    }

    const answers = interview.questions.flatMap(
      q => [q, ...(q.followUps || [])]
    );

    const avg = key => answers.length
      ? answers.reduce(
          (sum, item) => sum + (Number(item[key]) || 0),
          0
        ) / answers.length
      : 0;

    const audioAnswers = answers.filter(
      item => Boolean(item.audioConfidenceLabel)
    );

    const audioConfidence = audioAnswers.length
      ? audioAnswers.reduce(
          (sum, item) =>
            sum + Number(item.audioConfidenceScore || 0),
          0
        ) / audioAnswers.length
      : 0;

    return res.json({
      finalScore: interview.finalScore || Number(avg("score").toFixed(1)),
      confidence: Number(avg("confidence").toFixed(1)),
      communication: Number(avg("communication").toFixed(1)),
      correctness: Number(avg("correctness").toFixed(1)),
      audioConfidence: Number(audioConfidence.toFixed(2)),
      questionWiseScore: interview.questions,
    });

  } catch (error) {
    return res.status(500).json({
      message: `failed to find currentUser Interview report ${error.message}`
    });
  }
};