
from fastapi import FastAPI, UploadFile, File, HTTPException
from faster_whisper import WhisperModel
import tempfile
import os
import ctranslate2

app = FastAPI(title="AI Interviewer - Whisper API")


def load_whisper_model():
    requested_device = os.getenv("WHISPER_DEVICE", "auto").lower()

    if requested_device not in ("auto", "cuda", "cpu"):
        raise ValueError(
            "WHISPER_DEVICE must be auto, cuda, or cpu"
        )

    # Explicit CPU mode
    if requested_device == "cpu":
        print("Loading Whisper on CPU (INT8)...")

        model = WhisperModel(
            "small",
            device="cpu",
            compute_type="int8"
        )

        return model, "cpu", "int8"

    # Check NVIDIA GPU availability
    try:
        gpu_count = ctranslate2.get_cuda_device_count()
    except Exception as e:
        print("CUDA detection failed:", e)
        gpu_count = 0

    if gpu_count > 0:
        try:
            print("NVIDIA GPU detected. Loading Whisper on CUDA...")

            model = WhisperModel(
                "small",
                device="cuda",
                compute_type="float16"
            )

            print("Whisper successfully loaded on GPU!")
            return model, "cuda", "float16"

        except Exception as e:
            print("GPU initialization failed:", e)

            if requested_device == "cuda":
                raise RuntimeError(
                    "CUDA was explicitly requested but initialization failed."
                ) from e

            print("Falling back to CPU...")

    elif requested_device == "cuda":
        raise RuntimeError(
            "CUDA was requested, but no CUDA device is available."
        )

    # CPU fallback
    print("Loading Whisper on CPU (INT8)...")

    model = WhisperModel(
        "small",
        device="cpu",
        compute_type="int8"
    )

    print("Whisper successfully loaded on CPU!")
    return model, "cpu", "int8"


print("Initializing Faster-Whisper...")

model, DEVICE, COMPUTE_TYPE = load_whisper_model()

print(f"Active device: {DEVICE}")
print(f"Compute type: {COMPUTE_TYPE}")



@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "model": "small",
        "device": DEVICE,
        "compute_type": COMPUTE_TYPE
    }


@app.post("/transcribe")
async def transcribe(audio: UploadFile = File(...)):
    if not audio.filename:
        raise HTTPException(status_code=400, detail="No audio file provided")

    tmp_path = None

    try:
        suffix = os.path.splitext(audio.filename)[1] or ".webm"

        with tempfile.NamedTemporaryFile(
            suffix=suffix,
            delete=False
        ) as tmp:
            tmp.write(await audio.read())
            tmp_path = tmp.name

        segments, info = model.transcribe(
            tmp_path,
            language="en",
            beam_size=5,
            vad_filter=True,
            initial_prompt=(
                "This is an Indian English technical job interview. "
                "Technical terms include Python, Java, JavaScript, "
                "React, Node.js, SQL, MongoDB, machine learning, "
                "deep learning, neural networks, and algorithms."
            )
        )

        transcript = " ".join(
            segment.text.strip() for segment in segments
        )

        return {
            "transcript": transcript.strip(),
            "language": info.language,
            "language_probability": info.language_probability
        }

    except Exception as e:
        print("Transcription error:", str(e))
        raise HTTPException(
            status_code=500,
            detail="Transcription failed"
        )

    finally:
        if tmp_path and os.path.exists(tmp_path):
            os.remove(tmp_path)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8006)
