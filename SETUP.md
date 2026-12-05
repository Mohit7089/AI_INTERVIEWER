# AI Interviewer – Setup Guide

This guide explains how to set up and run the AI Interviewer project on your local machine.

The project consists of a React frontend, an Express backend, and four Python-based AI services.

---

## Prerequisites

Make sure the following software is installed:

- Node.js (v18 or later)
- npm
- Python 3.10 or later
- Git

---

## 1. Clone the Repository

```bash
git clone https://github.com/Mohit7089/AI_INTERVIEWER.git
cd AI_INTERVIEWER
```

---

## 2. Install Node.js Dependencies

### Root Dependencies

From the project root:

```bash
npm install
```

This installs the root development dependencies, including `concurrently`, which is used to start all project services together.

### Frontend

```bash
cd client
npm install
```

### Backend

```bash
cd ../server
npm install
```

Return to the project root before proceeding:

```bash
cd ..
```

---

## 3. Set Up Python Services

Each Python service maintains its own virtual environment to keep dependencies isolated.

### 3.1 Resume Analyzer (Flask API)

Navigate to the Resume Analyzer directory:

```bash
cd resume-analyzer-api
```

Create a virtual environment:

```bash
python -m venv venv
```

Activate the virtual environment.

**Windows:**

```bash
venv\Scripts\activate
```

**macOS / Linux:**

```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Deactivate the environment and return to the project root:

```bash
deactivate
cd ..
```

### 3.2 AI Proctoring

The AI Proctoring module provides interview monitoring and proctoring functionality.

Navigate to the directory:

```bash
cd ai_proctoring
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate the virtual environment.

**Windows:**

```bash
.venv\Scripts\activate
```

**macOS / Linux:**

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Deactivate the environment and return to the project root:

```bash
deactivate
cd ..
```

### 3.3 Audio Confidence

The Audio Confidence module analyzes interview audio and uses a trained machine learning model to perform confidence classification.

Navigate to the directory:

```bash
cd Audio_Confidence
```

Create a virtual environment:

```bash
python -m venv venv
```

Activate the virtual environment.

**Windows:**

```bash
venv\Scripts\activate
```

**macOS / Linux:**

```bash
source venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

The following pretrained model files must be present in the `Audio_Confidence` directory:

- `model.pkl`
- `scaler.pkl`
- `label_encoder.pkl`

These files are required for loading the trained model and performing predictions.

Deactivate the environment and return to the project root:

```bash
deactivate
cd ..
```

### 3.4 Faster-Whisper API

The Faster-Whisper service provides speech-to-text functionality for real-time interview transcription.

Navigate to the directory:

```bash
cd whisper-api
```

Create a virtual environment:

```bash
python -m venv .venv
```

Activate the virtual environment.

**Windows:**

```bash
.venv\Scripts\activate
```

**macOS / Linux:**

```bash
source .venv/bin/activate
```

Install dependencies:

```bash
pip install -r requirements.txt
```

Deactivate the environment and return to the project root:

```bash
deactivate
cd ..
```

**Note:** Faster-Whisper downloads its selected model the first time it is initialized if the model is not already available locally. An internet connection may be required for this initial download.

GPU acceleration requires compatible NVIDIA GPU drivers and CUDA/cuDNN runtime libraries. If GPU acceleration is unavailable, configure or use the service's CPU fallback.

---

## 4. Frontend Environment Configuration

The required frontend environment configuration (`client/.env`) is already included in the repository.

No additional Firebase setup is required.

---

## 5. Backend Environment Variables

Create a file named:

```text
server/.env
```

Add the following variables:

```env
PORT=8000

MONGODB_URI=YOUR_MONGODB_CONNECTION_STRING

JWT_SECRET=YOUR_JWT_SECRET

OPENROUTER_API_KEY=YOUR_OPENROUTER_API_KEY

CLIENT_URL=http://localhost:5173

WHISPER_API_URL=http://127.0.0.1:8006
```

Replace the placeholder values with your own credentials.

The `WHISPER_API_URL` variable connects the Express backend to the local Faster-Whisper API.

---

## 6. AI Proctoring Environment

The AI Proctoring module includes an `.env.example` file.

Create a `.env` file inside the `ai_proctoring` directory using the example configuration.

```bash
cd ai_proctoring
```

Copy `.env.example` to `.env` and configure the required environment variables.

Return to the project root after configuration:

```bash
cd ..
```

---

## 7. Run the Entire Project

Once all dependencies, virtual environments, model files, and environment variables have been configured, navigate to the project root.

Start the complete application using:

```bash
npm run dev
```

The root `package.json` uses `concurrently` to start all six services simultaneously.

### Services Started

| Service | Description |
|---|---|
| CLIENT | React frontend |
| SERVER | Express backend |
| RESUME | Flask Resume Analyzer API |
| PROCTOR | AI Proctoring API |
| AUDIO | Audio Confidence service |
| WHISPER | Faster-Whisper speech-to-text API |

### Service Ports

| Service | Port |
|---|---:|
| React Frontend | 5173 |
| Express Backend | 8000 |
| Faster-Whisper API | 8006 |
| AI Proctoring API | 8001 |

Other Python service ports depend on their respective application configurations.

To stop all running services, press:

```text
Ctrl + C
```

---

## Project Structure

```text
AI_INTERVIEWER/
│
├── client/
│   ├── node_modules/
│   └── ...
│
├── server/
│   ├── node_modules/
│   ├── .env
│   └── ...
│
├── resume-analyzer-api/
│   ├── venv/
│   └── ...
│
├── ai_proctoring/
│   ├── .venv/
│   ├── .env
│   └── ...
│
├── Audio_Confidence/
│   ├── venv/
│   ├── model.pkl
│   ├── scaler.pkl
│   ├── label_encoder.pkl
│   └── ...
│
├── whisper-api/
│   ├── .venv/
│   ├── app.py
│   └── requirements.txt
│
├── package.json
├── package-lock.json
├── SETUP.md
└── .gitignore
```

---

## Common Issues

### 1. Python Packages Missing

Navigate to the required Python service, activate its virtual environment, and install its dependencies:

```bash
pip install -r requirements.txt
```

### 2. Port Already in Use

If a service fails to start because its port is already occupied, identify and stop the process using that port.

**Windows:**

```powershell
netstat -ano | findstr :PORT_NUMBER
taskkill /PID <PID> /F
```

Replace `PORT_NUMBER` with the relevant port.

### 3. Node Modules Missing

Run the following command inside the required directory:

```bash
npm install
```

### 4. Python Virtual Environment Issues

If a virtual environment is missing or corrupted, recreate it:

```bash
python -m venv venv
```

Activate it and reinstall dependencies:

```bash
pip install -r requirements.txt
```

Use the appropriate virtual environment name for each service.

### 5. Faster-Whisper CUDA Issues

If Faster-Whisper cannot initialize with CUDA:

- Verify that compatible NVIDIA drivers are installed.
- Verify that the required CUDA and cuDNN runtime libraries are available.
- Check the Whisper API terminal logs.
- Use CPU mode if GPU initialization is unsuccessful.

### 6. MongoDB Connection Issues

Verify that:

- The MongoDB connection string is correct.
- The database cluster is running.
- Your network connection is working.
- Your current IP address is allowed in MongoDB Atlas Network Access.

### 7. Faster-Whisper API Connection Issues

Verify that:

- The Whisper service has started successfully.
- The API is accessible at `http://127.0.0.1:8006/health`.
- `WHISPER_API_URL` in `server/.env` points to the correct address.

---

## Notes

- Do not commit `server/.env`, `ai_proctoring/.env`, or other files containing sensitive credentials.
- The frontend environment (`client/.env`) is already included in the repository.
- Each Python service maintains its own virtual environment.
- Do not commit `venv/`, `.venv/`, `node_modules/`, or `__pycache__/` directories.
- Ensure all required pretrained model files are available before running the Audio Confidence service.
- Install Python dependencies separately for each service using its respective `requirements.txt`.
- Faster-Whisper may require additional CUDA/cuDNN configuration for GPU acceleration.
- The root `npm run dev` command starts all six services. Individual services can also be started using their respective npm scripts.
- Refer to individual module README files for additional configuration and service-specific instructions.
