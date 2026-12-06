import React from 'react'
import maleVideo from "../assets/videos/male-ai.mp4"
import femaleVideo from "../assets/videos/female-ai.mp4"
import Timer from './Timer'
import { motion } from "motion/react"
import { FaMicrophone, FaMicrophoneSlash } from "react-icons/fa";
import  { useState, useRef, useEffect } from 'react';
import axios from "axios"
import { ServerUrl } from '../App'
import { BsArrowRight } from 'react-icons/bs'
import { useSelector } from 'react-redux'
import ProctoringPanel from './ProctoringPanel'
import { useProctoring } from "../hooks/useProctoring";


function Step2Interview({ interviewData, onFinish }) {
  const userData = useSelector((state) => state.user.userData)
  const [score, setScore] = useState(null);
 const [totalScore, setTotalScore] = useState(0);
  const { interviewId, questions, userName } = interviewData;
  const [isIntroPhase, setIsIntroPhase] = useState(true);

  const [isMicOn, setIsMicOn] = useState(true);
  
  const [isAIPlaying, setIsAIPlaying] = useState(false);

  const transcriptionVersionRef = useRef(0);
  // Track confidence requests that are still saving results on the backend.
  const pendingConfidenceRequestsRef = useRef(new Set());

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [feedback, setFeedback] = useState("");
  const [timeLeft, setTimeLeft] = useState(
    questions[0]?.timeLimit || 90
  );
  const [selectedVoice, setSelectedVoice] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [voiceGender, setVoiceGender] = useState("female");
  const [subtitle, setSubtitle] = useState("");
  const [followUpCount, setFollowUpCount] = useState(0);

  const [dynamicQuestion, setDynamicQuestion] = useState(null);
  const isMicOnRef = useRef(true);

  
  // ── Audio confidence recording refs ─────────────────────────────────────
  const streamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const isAudioRecordingRef = useRef(false); // whether a recorder exists for the current question
  
  // Live transcription
  const liveTranscriptionIntervalRef = useRef(null);
  const transcriptionInFlightRef = useRef(false);
  const transcriptionPendingRef = useRef(false);
  const manualEditRef = useRef(false);

  const videoRef = useRef(null);
  const currentQuestion = dynamicQuestion || questions[currentIndex];

  const {
    videoRef: proctorVideoRef,
    canvasRef: proctorCanvasRef,
    status: proctorStatus,
    isConnected: proctorConnected,
    latestResult: proctorLatestResult,
    activeWarning: proctorActiveWarning,
    error: proctorError,
    endSession,
  } = useProctoring({
    interviewId,
    userId: userData?._id,
    candidateName: userName,
    active: !isIntroPhase,
    onReportReady: (report) => console.log('Proctoring report:', report),
  });

  useEffect(() => {
    const loadVoices = () => {
      const voices = window.speechSynthesis.getVoices();
      if (!voices.length) return;
      

      // Try known female voices first
      const femaleVoice =
        voices.find(v =>
          v.name.toLowerCase().includes("zira") ||
          v.name.toLowerCase().includes("samantha") ||
          v.name.toLowerCase().includes("female")
        );

      if (femaleVoice) {
        setSelectedVoice(femaleVoice);
        setVoiceGender("female");
        return;
      }

      // Try known male voices
      const maleVoice =
        voices.find(v =>
          v.name.toLowerCase().includes("david") ||
          v.name.toLowerCase().includes("mark") ||
          v.name.toLowerCase().includes("male")
        );

      if (maleVoice) {
        setSelectedVoice(maleVoice);
        setVoiceGender("male");
        return;
      }

      // Fallback: first voice (assume female)
      setSelectedVoice(voices[0]);
      setVoiceGender("female");
    };

    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;

  }, [])
   useEffect(() => {
  isMicOnRef.current = isMicOn;
}, [isMicOn]);

  const videoSource = voiceGender === "male" ? maleVideo : femaleVideo;

  // Acquire one microphone stream for recording and transcription.
  useEffect(() => {
    navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    }).then(stream => {
      streamRef.current = stream;
    }).catch(err => console.error("Mic permission error:", err));

    return () => {
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);


const transcribeBlob = async (blob) => {
    if (!blob || blob.size === 0) return null;

    const formData = new FormData();

    formData.append(
        "audio",
        blob,
        `live_answer_${Date.now()}.webm`
    );

    const response = await axios.post(
        ServerUrl + "/api/interview/transcribe",
        formData,
        { withCredentials: true }
    );

    return response.data.transcript?.trim() || "";
};


const sendLiveTranscription = async () => {
    if (transcriptionInFlightRef.current) {
        transcriptionPendingRef.current = true;
        return;
    }

    if (
        !isAudioRecordingRef.current ||
        audioChunksRef.current.length === 0 ||
        manualEditRef.current
    ) {
        return;
    }

    transcriptionInFlightRef.current = true;
    const requestVersion = transcriptionVersionRef.current;

    try {
        const snapshot = new Blob(
            [...audioChunksRef.current],
            { type: mediaRecorderRef.current?.mimeType || "audio/webm" }
        );

        const transcript = await transcribeBlob(snapshot);

        if (
            transcript &&
            !manualEditRef.current &&
            requestVersion === transcriptionVersionRef.current
        ) {
            setAnswer(transcript);
        }
    } catch (error) {
        console.error("Live transcription error:", error);
    } finally {
        transcriptionInFlightRef.current = false;

        if (transcriptionPendingRef.current) {
            transcriptionPendingRef.current = false;

            if (
                isAudioRecordingRef.current &&
                !manualEditRef.current &&
                requestVersion === transcriptionVersionRef.current
            ) {
                // Send the latest cumulative snapshot after the current request finishes.
                void sendLiveTranscription();
            }
        }
    }
};


const startLiveTranscription = () => {
    if (liveTranscriptionIntervalRef.current) return;

    liveTranscriptionIntervalRef.current = setInterval(() => {
        sendLiveTranscription();
    }, 6000);
};


const stopLiveTranscription = () => {
    if (liveTranscriptionIntervalRef.current) {
        clearInterval(liveTranscriptionIntervalRef.current);
        liveTranscriptionIntervalRef.current = null;
    }

    transcriptionPendingRef.current = false;
};


  // ── Start a fresh recorder for a new question ───────────────────────────
  const startAudioRecording = () => {
    if (!streamRef.current || isAudioRecordingRef.current) return;

    if (typeof MediaRecorder === "undefined") {
      console.error("MediaRecorder is not supported by this browser.");
      return;
    }

    const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
      ? "audio/webm;codecs=opus"
      : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

    if (!mimeType) {
      console.error("This browser does not support a compatible WebM audio format.");
      return;
    }

    transcriptionVersionRef.current++;
    audioChunksRef.current = [];

    try {
      const recorder = new MediaRecorder(streamRef.current, { mimeType });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onerror = (event) => {
        console.error("Audio recording error:", event.error || event);
      };

      recorder.start(1000);
      mediaRecorderRef.current = recorder;
      isAudioRecordingRef.current = true;
      startLiveTranscription();
    } catch (error) {
      console.error("Unable to start audio recording:", error);
      isAudioRecordingRef.current = false;
    }
  };

  // ── Pause/resume around AI-speaking gaps, so one question = one blob ───
  const pauseAudioRecording = () => {
      stopLiveTranscription();

      if (
          mediaRecorderRef.current &&
          mediaRecorderRef.current.state === "recording"
      ) {
          mediaRecorderRef.current.pause();
      }
  };

  const resumeAudioRecording = () => {
    if (
        mediaRecorderRef.current &&
        mediaRecorderRef.current.state === "paused"
    ) {
        mediaRecorderRef.current.resume();
        startLiveTranscription();
    }
};

  // ── Stop recording and return the finished blob for this question ──────
  const stopAudioRecordingAndGetBlob = () => {
    stopLiveTranscription();
    return new Promise((resolve) => {
      if (!mediaRecorderRef.current || !isAudioRecordingRef.current) {
        resolve(null);
        return;
      }
      mediaRecorderRef.current.onstop = () => {
        const blob = new Blob(audioChunksRef.current, {
          type: mediaRecorderRef.current?.mimeType || "audio/webm"
        });
        audioChunksRef.current = [];
        isAudioRecordingRef.current = false;
        resolve(blob);
      };
      mediaRecorderRef.current.stop();
    });
  };

  // ── Upload the answer's audio blob for confidence analysis ─────────────
  const submitAudioForConfidence = async (blob, question, parentQuestionId, isFollowUp) => {
    if (!blob || blob.size === 0) return;
    try {
      const formData = new FormData();
      formData.append("audio", blob, `answer_${Date.now()}.webm`);
      formData.append("interviewId", interviewId);
      formData.append("question", question);
      if (parentQuestionId) formData.append("parentQuestionId", parentQuestionId);
      formData.append("isFollowUp", String(isFollowUp)); 

      await axios.post(ServerUrl + "/api/interview/submit-audio", formData, {
        withCredentials: true
      });
    } catch (err) {
      // Non-fatal: confidence analysis failing shouldn't block the interview flow
      console.log("Audio confidence upload failed:", err);
    }
  };

  /* ---------------- SPEAK FUNCTION ---------------- */
  const speakText = (text) => {
    return new Promise((resolve) => {
      if (!window.speechSynthesis || !selectedVoice) {
        resolve();
        return;
      }

      window.speechSynthesis.cancel();

      // Add natural pauses after commas and periods
      const humanText = text
        .replace(/,/g, ", ... ")
        .replace(/\./g, ". ... ");

      const utterance = new SpeechSynthesisUtterance(humanText);

      utterance.voice = selectedVoice;

      // Human-like pacing
      utterance.rate = 0.92;     // slightly slower than normal
      utterance.pitch = 1.05;    // small warmth
      utterance.volume = 1;

      utterance.onstart = () => {
        setIsAIPlaying(true);
        stopMic()
        videoRef.current?.play();
      };


      utterance.onend = () => {
        videoRef.current?.pause();
        videoRef.current.currentTime = 0;
        setIsAIPlaying(false);



        if (isMicOnRef.current && !isIntroPhase) {
          startMic();
        }
        setTimeout(() => {
          setSubtitle("");
          resolve();
        }, 300);
      };


      setSubtitle(text);

      window.speechSynthesis.speak(utterance);
    });
  };


  useEffect(() => {
    if (!selectedVoice) {
      return;
    }
    const runIntro = async () => {
      if (isIntroPhase) {
        await speakText(
          `Hi ${userName}, it's great to meet you today. I hope you're feeling confident and ready.`
        );

        await speakText(
          "I'll ask you a few questions. Just answer naturally, and take your time. Let's begin."
        );

        setIsIntroPhase(false)
      } else if (currentQuestion) {
        await new Promise(r => setTimeout(r, 800));

        // If last question (hard level)
        if (currentIndex === questions.length - 1) {
          await speakText("Alright, this one might be a bit more challenging.");
        }

        await speakText(currentQuestion.question);

        if (isMicOnRef.current) {
          startMic();
        }
      }

    }

    runIntro()


  }
  , [selectedVoice, isIntroPhase, currentIndex, dynamicQuestion])
  



useEffect(() => {
  if (isIntroPhase || !currentQuestion) return;

  setTimeLeft(currentQuestion.timeLimit || 90);

  const timer = setInterval(() => {
    setTimeLeft((previous) => Math.max(previous - 1, 0));
  }, 1000);

  return () => clearInterval(timer);
}, [isIntroPhase, currentIndex, dynamicQuestion]);


  const startMic = () => {
      if (!streamRef.current) return;

      if (!isAudioRecordingRef.current) {
          startAudioRecording();
      } else {
          resumeAudioRecording();
      }
  };

  const stopMic = () => {
      pauseAudioRecording();
  };

  const toggleMic = () => {
    const nextMicState = !isMicOnRef.current;
    isMicOnRef.current = nextMicState;
    setIsMicOn(nextMicState);

    if (nextMicState) {
      if (!isAIPlaying && !isIntroPhase) startMic();
    } else {
      stopMic();
    }
  };



const submitAnswer = async () => {
    if (isSubmitting) return;

    stopMic();
    stopLiveTranscription();
    transcriptionVersionRef.current++;
    setIsSubmitting(true);

    try {
        const questionForSubmission = currentQuestion;
        let finalAnswer = answer;
        const audioBlob = await stopAudioRecordingAndGetBlob();

        if (audioBlob && audioBlob.size > 0) {
            // Start confidence analysis in the background. Do not make the
            // candidate wait for it before submitting their answer.
            const confidencePromise = submitAudioForConfidence(
                audioBlob,
                questionForSubmission.question,
                dynamicQuestion?.parentQuestionId || questions[currentIndex]._id,
                Boolean(dynamicQuestion)
            );

            pendingConfidenceRequestsRef.current.add(confidencePromise);
            confidencePromise.then(() => {
                pendingConfidenceRequestsRef.current.delete(confidencePromise);
            });

            // Only final transcription is awaited before AI answer evaluation.
            const finalTranscript = !manualEditRef.current
                ? await transcribeBlob(audioBlob).catch(error => {
                    console.error("Final transcription failed:", error);
                    return "";
                })
                : "";

            if (finalTranscript?.trim()) {
                finalAnswer = finalTranscript.trim();
                setAnswer(finalAnswer);
            }
        }

        const result = await axios.post(
            ServerUrl + "/api/interview/submit-answer",
            {
                interviewId,
                question: questionForSubmission.question,
                parentQuestionId: dynamicQuestion?.parentQuestionId || questions[currentIndex]._id,
                isFollowUp: Boolean(dynamicQuestion),
                answer: finalAnswer,
                timeTaken: questionForSubmission.timeLimit - timeLeft,
                keywords: questionForSubmission.keywords || []
            },
            { withCredentials: true }
        );

        setScore(result.data.score);
        setTotalScore(prev => prev + result.data.score);
        setFeedback(result.data.feedback || "");

        if (result.data.nextQuestion && !dynamicQuestion) {
            setDynamicQuestion({
                id: Date.now(),
                question: result.data.nextQuestion,
                timeLimit: 90,
                parentQuestionId: questions[currentIndex]._id,
                keywords: questionForSubmission.keywords || []
            });

            setFollowUpCount(prev => prev + 1);
            setAnswer("");
            manualEditRef.current = false;
            setFeedback("");
            setTimeLeft(90);
            return;
        }

        handleNext();
    } catch (error) {
        console.error("Answer submission failed:", error);
    } finally {
        setIsSubmitting(false);
    }
};

const handleNext = async () => {
  setAnswer("");
  setFeedback("");
  manualEditRef.current = false;

  // 🔥 FOLLOW-UP CASE
  if (dynamicQuestion) {
    setDynamicQuestion(null);
    setFollowUpCount(0);

    // move to next MAIN question
    if (currentIndex + 1 >= questions.length) {
      finishInterview();
      return;
    }

    setCurrentIndex(prev => prev + 1);
    return;
  }

  // 🔥 NORMAL FLOW
  if (currentIndex >= questions.length - 1) {
    finishInterview();
    return;
  }

  setCurrentIndex(prev => prev + 1);
};

  const finishInterview = async () => {
    stopMic()
    setIsMicOn(false)
    await endSession();    // Finalize proctoring while confidence requests continue.
    try {
      // Ensure all confidence results have been saved before the report is read.
      await Promise.all([...pendingConfidenceRequestsRef.current]);

      const result = await axios.post(ServerUrl+ "/api/interview/finish" , { interviewId} , {withCredentials:true})

      console.log(result.data)
      onFinish(result.data)
    } catch (error) {
      console.log(error)
    }
  }


useEffect(() => {
  if (isIntroPhase || !currentQuestion) return;
  if (timeLeft === 0 && !isSubmitting && !feedback) {
    submitAnswer();
  }
}, [timeLeft, isIntroPhase, currentIndex, dynamicQuestion, isSubmitting, feedback]);


  useEffect(() => {
    return () => {
        stopLiveTranscription();

        if (mediaRecorderRef.current?.state !== "inactive") {
            mediaRecorderRef.current?.stop();
        }

        window.speechSynthesis.cancel();

        streamRef.current?.getTracks().forEach(track => {
            track.stop();
        });
    };
  }, []);







  return (
    <div className='min-h-screen bg-linear-to-br from-emerald-50 via-white to-teal-100 flex items-center justify-center p-4 sm:p-6'>
      <div className='w-full max-w-350 min-h-[80vh] bg-white rounded-3xl shadow-2xl border border-gray-200 flex flex-col lg:flex-row overflow-hidden'>

        {/* video section */}
        <div className='w-full lg:w-[35%] bg-white flex flex-col items-center p-6 space-y-6 border-r border-gray-200'>
          <div className='w-full max-w-md rounded-2xl overflow-hidden shadow-xl'>
            <video
              src={videoSource}
              key={videoSource}
              ref={videoRef}
              muted
              playsInline
              preload="auto"
              className="w-full h-auto object-cover"
            />
          </div>

          {/* subtitle */}
          {subtitle && (
            <div className='w-full max-w-md bg-gray-50 border border-gray-200 rounded-xl p-4 shadow-sm'>
              <p className='text-gray-700 text-sm sm:text-base font-medium text-center leading-relaxed'>{subtitle}</p>
            </div>
          )}


          {/* timer Area */}
          <div className='w-full max-w-md bg-white border border-gray-200 rounded-2xl shadow-md p-6 space-y-5'>
            <div className='flex justify-between items-center'>
              <span className='text-sm text-gray-500'>
                Interview Status
              </span>
              {isAIPlaying && <span className='text-sm font-semibold text-emerald-600'>
                {isAIPlaying ? "AI Speaking" : ""}
              </span>}
            </div>

            <div className="h-px bg-gray-200"></div>

            <div className='flex justify-center'>

              <Timer timeLeft={timeLeft} totalTime={currentQuestion?.timeLimit} />
            </div>

            <div className="h-px bg-gray-200"></div>

            <div className='grid grid-cols-2 gap-6 text-center'>
              <div>
                <span className='text-2xl font-bold text-emerald-600'>{currentIndex + 1}</span>
                <span className='text-xs text-gray-400'>Current Questions</span>
              </div>

              <div>
                <span className='text-2xl font-bold text-emerald-600'>{questions.length}</span>
                <span className='text-xs text-gray-400'>Total Questions</span>
              </div>
            </div>


          </div>
        </div>

        {/* Text section */}

        <div className='flex-1 flex flex-col p-4 sm:p-6 md:p-8 relative'>
          <h2 className='text-xl sm:text-2xl font-bold text-emerald-600 mb-6'>
            AI Smart Interview
          </h2>


          {!isIntroPhase && (
            <div className='relative mb-6 bg-gray-50 p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-sm'>

              <div className="flex items-center justify-between gap-3 mb-3">
                <p className='text-xs sm:text-sm text-gray-400'>
                  Question {currentIndex + 1} of {questions.length}
                </p>

                <span className={`text-xs font-semibold px-3 py-1 rounded-full ${
                  dynamicQuestion
                    ? "bg-purple-100 text-purple-700"
                    : "bg-emerald-100 text-emerald-700"
                }`}>
                  {dynamicQuestion ? "Follow-up Question" : "Main Question"}
                </span>
              </div>

              <div className='text-base sm:text-lg font-semibold text-gray-800 leading-relaxed'>
                {currentQuestion?.question}
              </div>

              <div className="mt-4 pt-3 border-t border-gray-200 flex items-center justify-between">
                <span className="text-xs text-gray-500">
                  Follow-up Questions
                </span>
                <span className="text-xs font-semibold text-gray-700">
                  {followUpCount} / 1
                </span>
              </div>

            </div>
          )}
          <div className="flex items-center gap-2 mb-2 text-sm text-gray-500">
              {isMicOn && !isAIPlaying ? (
                  <>
                      <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                      Listening for your answer...
                  </>
              ) : isAIPlaying ? (
                  <>
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      AI is speaking...
                  </>
              ) : (
                  <>
                      <span className="w-2 h-2 rounded-full bg-gray-400" />
                      Microphone paused
                  </>
              )}
          </div>
          <textarea
            placeholder="Your answer will appear here as you speak..."
                        onChange={(e) => {
                manualEditRef.current = true;
                setAnswer(e.target.value);
            }}
            value={answer}
            className="flex-1 bg-gray-100 p-4 sm:p-6 rounded-2xl resize-none outline-none border border-gray-200 focus:ring-2 focus:ring-emerald-500 transition text-gray-800" />


         {(!feedback || dynamicQuestion) ? ( <div className='flex items-center gap-4 mt-6'>
<p className="text-sm text-gray-600 mb-3">
  Total Score: {totalScore} / {questions.length * 10}
</p>
            <motion.button
              onClick={toggleMic}
              whileTap={{ scale: 0.9 }}
              className='w-12 h-12 sm:w-14 sm:h-14 flex items-center justify-center rounded-full bg-black text-white shadow-lg'>
              {isMicOn ? <FaMicrophone size={20} /> : <FaMicrophoneSlash size={20}/>}
            </motion.button>

            <motion.button
            onClick={submitAnswer}
            disabled={isSubmitting}
              whileTap={{ scale: 0.95 }}
              className='flex-1 bg-gradient-to-r from-emerald-600 to-teal-500 text-white py-3 sm:py-4 rounded-2xl shadow-lg hover:opacity-90 transition font-semibold disabled:bg-gray-500'>
              {isSubmitting?"Submitting...":"Submit Answer"}

            </motion.button>

          </div>):(
            <motion.div 
             initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
            className='mt-6 bg-emerald-50 border border-emerald-200 p-5 rounded-2xl shadow-sm'>
              <p className='text-emerald-700 font-medium mb-4'>{feedback}</p>

              <button
              onClick={handleNext}

               className='w-full bg-gradient-to-r from-emerald-600 to-teal-500 text-white py-3 rounded-xl shadow-md hover:opacity-90 transition flex items-center justify-center gap-1'>
                Next Question <BsArrowRight size={18}/>
              </button>

            </motion.div>
          )}
        </div>
      </div>

      <ProctoringPanel
        videoRef={proctorVideoRef}
        canvasRef={proctorCanvasRef}
        status={proctorStatus}
        isConnected={proctorConnected}
        latestResult={proctorLatestResult}
        activeWarning={proctorActiveWarning}
        error={proctorError}
      />

    </div>
  )
}

export default Step2Interview
