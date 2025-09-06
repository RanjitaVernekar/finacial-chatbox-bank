import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

// Hugging Face endpoint - let's try a more reliable model
const HF_MODEL = "microsoft/DialoGPT-large"; // More reliable alternative
// const HF_MODEL = "mistralai/Mistral-7B-Instruct-v0.3"; // Original model

// Debug middleware
app.use((req, res, next) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
  next();
});

// Chat endpoint
app.post("/api/chat", async (req, res) => {
  try {
    const { message } = req.body;

    if (!message) {
      return res.status(400).json({ error: "Message is required" });
    }

    // Check if API key is available
    if (!process.env.HF_API_KEY) {
      console.error("HF_API_KEY is missing from environment variables");
      return res.status(500).json({ 
        error: "Server configuration error: Missing API key",
        details: "Add your Hugging Face API key to the .env file as HF_API_KEY=your_key_here"
      });
    }

    const apiUrl = `https://api-inference.huggingface.co/models/${HF_MODEL}`;
    console.log(`Calling Hugging Face API: ${apiUrl}`);

    // Call Hugging Face Inference API
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.HF_API_KEY}`,
      },
      body: JSON.stringify({
        inputs: `You are a financial assistant. Reply in simple financial terms and cite sources when possible.\nUser: ${message}\nAssistant:`,
        parameters: {
          max_new_tokens: 200,
          temperature: 0.7,
        },
      }),
    });

    console.log(`Response status: ${response.status} ${response.statusText}`);

    // Handle different response statuses
    if (response.status === 404) {
      return res.status(404).json({ 
        error: "Model not found",
        details: `The model '${HF_MODEL}' could not be found. This might be because:
        1. The model identifier is incorrect
        2. The model is not available through the inference API
        3. You might need to use a different model`
      });
    } else if (response.status === 503) {
      // Model might be loading
      const retryAfter = response.headers.get('retry-after') || 10;
      return res.status(503).json({ 
        error: "Model is loading",
        details: `The model is currently loading. Please try again in ${retryAfter} seconds.`,
        retryAfter: parseInt(retryAfter)
      });
    } else if (!response.ok) {
      // Other error responses
      const errorText = await response.text();
      console.error("Hugging Face API error:", errorText);
      return res.status(response.status).json({ 
        error: "Error from Hugging Face API",
        details: errorText
      });
    }

    const data = await response.json();
    console.log("Full API response:", JSON.stringify(data, null, 2));

    // Safely extract reply (depends on model output structure)
    let reply;
    if (Array.isArray(data) && data.length > 0 && data[0].generated_text) {
      reply = data[0].generated_text.replace(
        `You are a financial assistant. Reply in simple financial terms and cite sources when possible.\nUser: ${message}\nAssistant:`,
        ""
      );
    } else if (data.generated_text) {
      reply = data.generated_text.replace(
        `You are a financial assistant. Reply in simple financial terms and cite sources when possible.\nUser: ${message}\nAssistant:`,
        ""
      );
    } else {
      console.warn("Unexpected response format:", data);
      reply = "I received an unexpected response format from the AI model.";
    }

    // Clean up the response
    reply = reply.trim();
    if (!reply) {
      reply = "I didn't receive a valid response. Please try again.";
    }

    res.json({ reply });
  } catch (error) {
    console.error("Error:", error.message);
    res.status(500).json({ 
      error: "Something went wrong",
      details: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

// Add a test endpoint to check the Hugging Face connection
app.get("/api/test-model", async (req, res) => {
  try {
    const apiUrl = `https://api-inference.huggingface.co/models/${HF_MODEL}`;
    console.log(`Testing connection to: ${apiUrl}`);
    
    const response = await fetch(apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.HF_API_KEY}`,
      },
      body: JSON.stringify({
        inputs: "Test message to check if the model is working.",
        parameters: {
          max_new_tokens: 50,
          temperature: 0.7,
        },
      }),
    });

    res.json({
      status: response.status,
      statusText: response.statusText,
      model: HF_MODEL,
      apiKeyConfigured: !!process.env.HF_API_KEY
    });
  } catch (error) {
    res.status(500).json({
      error: error.message,
      model: HF_MODEL,
      apiKeyConfigured: !!process.env.HF_API_KEY
    });
  }
});

// Start server
app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`Using model: ${HF_MODEL}`);
  console.log(`API key configured: ${!!process.env.HF_API_KEY}`);
  console.log(`Test the connection at: http://localhost:${PORT}/api/test-model`);
});