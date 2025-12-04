import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

export interface AITaskSuggestion {
  description: string;
  subtasks: string[];
}

export const generateTaskDetails = async (title: string): Promise<AITaskSuggestion> => {
  if (!process.env.API_KEY) {
    console.warn("API Key not found. Returning mock data.");
    return {
      description: "API Key is missing. Please set process.env.API_KEY to use AI features.",
      subtasks: ["Check configuration", "Set API Key"]
    };
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: `あなたは優秀なプロジェクトマネージャーです。
      ユーザーが入力したタスクタイトル: "${title}" に基づいて、
      1. 詳細で専門的なタスクの説明 (description)
      2. 実行可能な3〜5つのサブタスク (subtasks)
      を生成してください。`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            description: {
              type: Type.STRING,
              description: "The detailed description of the task.",
            },
            subtasks: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "A list of actionable subtasks.",
            },
          },
          required: ["description", "subtasks"],
        },
      },
    });

    const text = response.text;
    if (!text) {
        throw new Error("No response text from Gemini");
    }
    return JSON.parse(text) as AITaskSuggestion;

  } catch (error) {
    console.error("Gemini API Error:", error);
    throw new Error("AIによる生成に失敗しました。");
  }
};