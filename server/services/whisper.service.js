
import axios from "axios";
import FormData from "form-data";

export const transcribeAudio = async (
    fileBuffer,
    filename = "answer.webm"
) => {
    if (!fileBuffer || fileBuffer.length === 0) {
        throw new Error("No audio provided");
    }

    const formData = new FormData();

    formData.append("audio", fileBuffer, {
        filename,
        contentType: "audio/webm"
    });

    try {
        const response = await axios.post(
            `${process.env.WHISPER_API_URL}/transcribe`,
            formData,
            {
                headers: formData.getHeaders(),
                timeout: 120000,
                maxBodyLength: Infinity
            }
        );

        return response.data;
    } catch (error) {
        console.error(
            "Whisper service error:",
            error.response?.data || error.message
        );

        throw new Error("Whisper transcription failed");
    }
};
